import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';

process.env.PRISM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-engine-'));
const { bindSql, bindJson } = await import('../server/connectors/params.js');
const { assertReadOnlySql } = await import('../server/connectors/readonly.js');
const { compile } = await import('../server/etl/expr.js');
const { applySteps } = await import('../server/etl/steps.js');
const { toJalali, toGregorian } = await import('../server/etl/jalali.js');
const { processUpload, validateManifest } = await import('../server/hosting/upload.js');

test('bindSql converts placeholders to native bind parameters', () => {
  assert.deepEqual(bindSql('a = {{x}} AND b = {{x}}', { x: 5 }, 'dollar'), { text: 'a = $1 AND b = $2', params: [5, 5] });
  assert.deepEqual(bindSql('a IN ({{ids}})', { ids: [1, 2, 3] }, 'question'), { text: 'a IN (?, ?, ?)', params: [1, 2, 3] });
  assert.deepEqual(bindSql('a = {{x}}', { x: 'v' }, 'at'), { text: 'a = @p0', params: { p0: 'v' } });
  assert.deepEqual(bindSql('a = {{x}}', { x: 'v' }, 'colon'), { text: 'a = :p0', params: { p0: 'v' } });
  assert.equal(bindSql('a IN ({{ids}})', { ids: [] }, 'question').params[0], null);
  assert.throws(() => bindSql('a = {{missing}}', {}, 'dollar'), /missing/);
});

test('PostgreSQL placeholders carry declared types (so `$1 IS NULL` works)', () => {
  const r = bindSql('({{r}} IS NULL OR region = {{r}}) AND n > {{n}} AND d >= {{d}} AND x = {{u}}', { r: null, n: 5, d: '2026-01-01', u: null }, 'dollar', { r: 'text', n: 'number', d: 'date' });
  assert.equal(r.text, '($1::text IS NULL OR region = $2::text) AND n > $3::numeric AND d >= $4::date AND x = $5::text');
});

test('injection payloads stay data, never SQL text', () => {
  const evil = "x' OR '1'='1";
  const { text, params } = bindSql('WHERE region = {{r}}', { r: evil }, 'question');
  assert.equal(text, 'WHERE region = ?');
  assert.deepEqual(params, [evil]);
  assert.equal(bindSql('{{r}}', { r: evil }, 'inline').text, "'x'' OR ''1''=''1'");
});

test('bindJson substitutes typed values in JSON queries', () => {
  const q = bindJson({ filter: { year: '{{y}}', name: 'a-{{y}}' } }, { y: 2026 });
  assert.deepEqual(q, { filter: { year: 2026, name: 'a-2026' } });
});

test('read-only guard', () => {
  for (const ok of ['SELECT 1', 'with t as (select 1) select * from t', "select 'drop table x' as s", 'SELECT "update" FROM t;']) assertReadOnlySql(ok);
  for (const bad of ['DROP TABLE x', 'select 1; delete from t', 'WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d', 'INSERT INTO t VALUES (1)', 'select * into t2 from t', 'update t set a=1']) {
    assert.throws(() => assertReadOnlySql(bad), undefined, bad);
  }
});

test('expression language', () => {
  assert.equal(compile('price * qty')({ price: 2, qty: 3 }), 6);
  assert.equal(compile("if(amount > 100, 'بزرگ', 'کوچک')")({ amount: 150 }), 'بزرگ');
  assert.equal(compile("concat(a, ' ', [نام ستون])")({ a: 'x', 'نام ستون': 'y' }), 'x y');
  assert.equal(compile('round(10 / 3, 2)')({}), 3.33);
  assert.equal(compile('to_jalali(d)')({ d: '2026-03-21' }), '1405/01/01');
  assert.throws(() => compile('process.exit()'), /ناشناخته|نامعتبر/);
  assert.throws(() => compile('evil(1)'));
  assert.throws(() => compile('missing + 1')({ a: 1 }));
});

test('jalali conversion both ways', () => {
  assert.equal(toJalali('2025-03-21'), '1404/01/01');
  assert.equal(toGregorian('۱۴۰۴/۰۱/۰۱'), '2025-03-21');
  assert.equal(toGregorian('1404/13/01'), null);
});

test('ETL steps', async () => {
  const rows = [
    { region: 'تهران ', cat: 'A', amount: 10, d: '2026-01-05' },
    { region: 'اصفهان', cat: 'A', amount: 5, d: '2026-02-05' },
    { region: 'تهران ', cat: 'B', amount: 7, d: '2026-02-09' },
    { region: 'تهران ', cat: 'B', amount: 7, d: '2026-02-09' },
  ];
  const lookup = [{ name: 'تهران', manager: 'علی' }, { name: 'اصفهان', manager: 'مریم' }];
  const out = await applySteps(rows, [
    { type: 'dedupe' },
    { type: 'clean', columns: ['region'], ops: ['trim'] },
    { type: 'filter', conditions: [{ column: 'amount', op: '>=', value: 6 }] },
    { type: 'aggregate', groupBy: ['region'], metrics: [{ column: 'amount', fn: 'sum', as: 'total' }, { fn: 'count', as: 'n' }] },
    { type: 'join', how: 'left', on: [{ left: 'region', right: 'name' }], source: { kind: 'mock' } },
    { type: 'sort', by: [{ column: 'total', dir: 'desc' }] },
  ], { extract: async () => lookup });
  assert.deepEqual(out, [{ region: 'تهران', total: 17, n: 2, manager: 'علی' }]); // right-hand join key is not duplicated

  const pivot = await applySteps(rows.slice(0, 3), [{ type: 'pivot', index: ['cat'], column: 'region', value: 'amount', fn: 'sum' }]);
  assert.deepEqual(pivot.find((r) => r.cat === 'A'), { cat: 'A', 'تهران ': 10, 'اصفهان': 5 });

  const j = await applySteps([{ d: '2026-03-21' }], [{ type: 'jalali', column: 'd', target: 'jd' }]);
  assert.equal(j[0].jd, '1405/01/01');

  const sql = await applySteps(rows, [{ type: 'sql', query: 'SELECT cat, SUM(amount) AS s FROM input GROUP BY cat ORDER BY cat' }]);
  assert.deepEqual(sql, [{ cat: 'A', s: 15 }, { cat: 'B', s: 14 }]);
  await assert.rejects(applySteps(rows, [{ type: 'sql', query: 'DELETE FROM input' }]));
});

test('manifest validation', () => {
  const { errors } = validateManifest({ datasets: [{ key: 'ok' }, { key: '1bad' }, { key: 'ok' }], filters: [{ key: 'f', type: 'weird' }] });
  assert.equal(errors.length, 3);
  const { manifest } = validateManifest({ datasets: [{ key: 'a', columns: ['x', { name: 'y', type: 'number' }] }], filters: [{ key: 'r', type: 'select', optionsFrom: { dataset: 'a', value: 'x' } }] });
  assert.equal(manifest.datasets[0].columns[1].name, 'y');
  assert.equal(manifest.filters[0].optionsFrom.label, 'x');
});

test('upload processing: zip, wrapping folder, zip-slip and file types', () => {
  const html = '<html lang="fa" dir="rtl"><script src="/vendor/prism-sdk.js"></script><script type="application/prism-manifest">{"datasets":[{"key":"k"}]}</script></html>';
  const zip = Buffer.from(zipSync({ 'build/index.html': strToU8(html), 'build/app.js': strToU8('fetch("https://evil")') }));
  const b = processUpload(zip, 'd.zip');
  assert.equal(b.entry, 'index.html');
  assert.ok(b.files['app.js']);
  assert.deepEqual(b.manifest.datasets.map((d) => d.key), ['k']);
  assert.ok(b.warnings.some((w) => w.code === 'network_call'));
  assert.throws(() => processUpload(Buffer.from(zipSync({ 'index.html': strToU8(html), 'x.exe': strToU8('MZ') })), 'd.zip'), /مجاز/);
  assert.throws(() => processUpload(Buffer.from(zipSync({ '../../etc/passwd': strToU8('x'), 'index.html': strToU8(html) })), 'd.zip'), /نامعتبر/);
  assert.throws(() => processUpload(Buffer.from('x'), 'd.exe'));
});

test('Jalali periods: ranges, leap Esfand, current/previous', async () => {
  const J = await import('../server/etl/jalali.js');
  assert.deepEqual(J.periodRange('jalali_month', '1403-12'), { from: '2025-02-19', to: '2025-03-20', end: '2025-03-21' }, 'Esfand 1403 is a leap month (30 days)');
  assert.deepEqual(J.periodRange('jalali_month', '1404-12'), { from: '2026-02-20', to: '2026-03-20', end: '2026-03-21' }, 'Esfand 1404 has 29 days');
  assert.deepEqual(J.periodRange('jalali_quarter', '1403-4'), { from: '2024-12-21', to: '2025-03-20', end: '2025-03-21' });
  assert.deepEqual(J.periodRange('jalali_year', '1404'), { from: '2025-03-21', to: '2026-03-20', end: '2026-03-21' });
  const now = new Date('2026-11-26T12:00:00Z'); // 5 Azar 1405
  assert.equal(J.normalizePeriod('jalali_month', 'current', now), '1405-09');
  assert.equal(J.normalizePeriod('jalali_month', 'previous', new Date('2026-03-25T12:00:00Z')), '1404-12', 'previous of Farvardin is Esfand of last year');
  assert.equal(J.normalizePeriod('jalali_quarter', 'previous', now), '1405-2');
  assert.equal(J.normalizePeriod('jalali_year', 'previous', now), '1404');
  assert.equal(J.normalizePeriod('jalali_month', '۱۴۰۴/۷'), '1404-07', 'Persian digits and slash accepted');
  assert.equal(J.normalizePeriod('jalali_month', '1404-13'), null);
  assert.equal(J.normalizePeriod('jalali_quarter', '1404-5'), null);
});

test('Jalali schedules: parse, match, next run', async () => {
  const J = await import('../server/etl/jalali.js');
  assert.equal(J.parseJalaliSchedule('jalali:day=32@01:00'), null);
  assert.equal(J.parseJalaliSchedule('jalali:weekly@01:00'), null);
  assert.equal(J.parseJalaliSchedule('jalali:month_end@24:00'), null);
  const end = J.parseJalaliSchedule('jalali:month_end@02:00');
  assert.ok(J.matchesJalaliRule(end, { jy: 1403, jm: 12, jd: 30 }), '30 Esfand in leap 1403');
  assert.ok(!J.matchesJalaliRule(end, { jy: 1403, jm: 12, jd: 29 }));
  assert.ok(J.matchesJalaliRule(end, { jy: 1404, jm: 12, jd: 29 }), '29 Esfand in common 1404');
  assert.ok(J.matchesJalaliRule(J.parseJalaliSchedule('jalali:day=31@02:00'), { jy: 1404, jm: 7, jd: 30 }), 'day=31 runs on the last day of a 30-day month');
  const from = new Date('2026-11-26T12:00:00Z');
  assert.equal(J.nextJalaliRun('jalali:month_end@02:00', from).toISOString(), '2026-12-20T22:30:00.000Z', '30 Azar 1405 02:00 Tehran');
  assert.equal(J.nextJalaliRun('jalali:quarter_start@03:30', from).toISOString(), '2026-12-22T00:00:00.000Z', '1 Dey 1405');
  assert.equal(J.nextJalaliRun('jalali:year_start@00:05', from).toISOString(), '2027-03-20T20:35:00.000Z', '1 Farvardin 1406');
  const runner = await import('../server/etl/runner.js');
  assert.ok(runner.isValidSchedule('0 2 * * *'));
  assert.ok(runner.isValidSchedule('jalali:month_start@06:00'));
  assert.ok(!runner.isValidSchedule('jalali:month_start'));
});

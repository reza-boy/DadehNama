import crypto from 'node:crypto';
import { badRequest } from '../lib/http.js';

/** Infer a logical column type from sample values. */
export function inferType(values) {
  let t = null;
  for (const v of values) {
    if (v === null || v === undefined || v === '') continue;
    let vt;
    if (typeof v === 'boolean') vt = 'boolean';
    else if (typeof v === 'number') vt = Number.isInteger(v) ? 'integer' : 'real';
    else if (typeof v === 'bigint') vt = 'integer';
    else if (v instanceof Date) vt = 'datetime';
    else vt = 'text';
    if (!t) t = vt;
    else if (t !== vt) t = (t === 'integer' && vt === 'real') || (t === 'real' && vt === 'integer') ? 'real' : 'text';
    if (t === 'text') break;
  }
  return t || 'text';
}

export function inferColumns(rows, names) {
  const cols = names || [...new Set(rows.slice(0, 1000).flatMap((r) => Object.keys(r)))];
  const sample = rows.slice(0, 2000);
  return cols.map((name) => ({ name, type: inferType(sample.map((r) => r[name])) }));
}

const nonKeys = (cols, keys) => cols.filter((c) => !keys.includes(c));

const DIALECTS = {
  postgres: {
    q: (id) => `"${id.replace(/"/g, '""')}"`,
    types: { integer: 'BIGINT', real: 'DOUBLE PRECISION', text: 'TEXT', boolean: 'BOOLEAN', datetime: 'TIMESTAMP' },
    keyType: {},
    ph: (i) => `$${i}`,
    upsert: (cols, keys, q) => {
      const rest = nonKeys(cols, keys);
      return `ON CONFLICT (${keys.map(q).join(', ')}) DO ${rest.length ? 'UPDATE SET ' + rest.map((c) => `${q(c)} = EXCLUDED.${q(c)}`).join(', ') : 'NOTHING'}`;
    },
    maxParams: 60000,
  },
  sqlite: {
    q: (id) => `"${id.replace(/"/g, '""')}"`,
    types: { integer: 'INTEGER', real: 'REAL', text: 'TEXT', boolean: 'INTEGER', datetime: 'TEXT' },
    keyType: {},
    ph: () => '?',
    upsert: (cols, keys, q) => {
      const rest = nonKeys(cols, keys);
      return `ON CONFLICT (${keys.map(q).join(', ')}) DO ${rest.length ? 'UPDATE SET ' + rest.map((c) => `${q(c)} = excluded.${q(c)}`).join(', ') : 'NOTHING'}`;
    },
    maxParams: 30000,
  },
  mysql: {
    q: (id) => '`' + id.replace(/`/g, '``') + '`',
    types: { integer: 'BIGINT', real: 'DOUBLE', text: 'TEXT', boolean: 'BOOLEAN', datetime: 'DATETIME' },
    keyType: { text: 'VARCHAR(191)' },
    ph: () => '?',
    upsert: (cols, keys, q) => {
      const rest = nonKeys(cols, keys);
      return `ON DUPLICATE KEY UPDATE ${(rest.length ? rest : keys).map((c) => `${q(c)} = VALUES(${q(c)})`).join(', ')}`;
    },
    maxParams: 60000,
  },
  mssql: {
    q: (id) => `[${id.replace(/]/g, ']]')}]`,
    types: { integer: 'BIGINT', real: 'FLOAT', text: 'NVARCHAR(MAX)', boolean: 'BIT', datetime: 'DATETIME2' },
    keyType: { text: 'NVARCHAR(450)' },
    ph: (i) => `@p${i}`,
    maxParams: 2000, // SQL Server allows at most 2100 parameters per request
    createTable: (qt, body, ifNotExists, table) => (ifNotExists ? `IF OBJECT_ID(N'${table.replace(/'/g, "''")}', N'U') IS NULL ` : '') + `CREATE TABLE ${qt} (${body})`,
    // A key column created as NVARCHAR(MAX) (e.g. by an earlier 'replace' load) cannot be indexed: narrow it first.
    prepareKeys: (qt, keys, table, q) => keys.map((k) => `IF COL_LENGTH(N'${table.replace(/'/g, "''")}', N'${k.replace(/'/g, "''")}') = -1 ALTER TABLE ${qt} ALTER COLUMN ${q(k)} NVARCHAR(450)`),
    uniqueIndex: (idxRaw, qt, keyCols, table) => `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'${idxRaw}' AND object_id = OBJECT_ID(N'${table.replace(/'/g, "''")}')) CREATE UNIQUE INDEX [${idxRaw}] ON ${qt} (${keyCols.join(', ')})`,
    insertSql: (qt, names, tuples, mode, keys, q) => {
      if (mode !== 'upsert') return `INSERT INTO ${qt} (${names.map(q).join(', ')}) VALUES ${tuples.join(', ')}`;
      const rest = nonKeys(names, keys);
      return `MERGE INTO ${qt} WITH (HOLDLOCK) AS t USING (VALUES ${tuples.join(', ')}) AS s (${names.map(q).join(', ')}) ON ${keys.map((k) => `t.${q(k)} = s.${q(k)}`).join(' AND ')}`
        + (rest.length ? ` WHEN MATCHED THEN UPDATE SET ${rest.map((c) => `t.${q(c)} = s.${q(c)}`).join(', ')}` : '')
        + ` WHEN NOT MATCHED THEN INSERT (${names.map(q).join(', ')}) VALUES (${names.map((n) => `s.${q(n)}`).join(', ')});`;
    },
  },
};

const TABLE_RE = /^[A-Za-z_][A-Za-z0-9_]{0,62}(\.[A-Za-z_][A-Za-z0-9_]{0,62})?$/;
export const isValidTableName = (t) => TABLE_RE.test(t || '');

/**
 * Load rows into a SQL table. `exec(sql, params)` runs one statement inside the caller's transaction.
 * mode: replace | append | upsert
 */
export async function writeRows(dialectName, exec, { table, rows, columns, mode = 'replace', keys = [] }) {
  const d = DIALECTS[dialectName];
  if (!d) throw badRequest('این نوع اتصال به‌عنوان مقصد پشتیبانی نمی‌شود');
  if (!isValidTableName(table)) throw badRequest('نام جدول مقصد نامعتبر است (فقط حروف لاتین، عدد و _)');
  if (!['replace', 'append', 'upsert'].includes(mode)) throw badRequest('حالت بارگذاری نامعتبر است');
  if (mode === 'upsert' && !keys.length) throw badRequest('برای حالت Upsert باید ستون(های) کلید مشخص شود');
  const cols = columns || inferColumns(rows);
  if (!cols.length) throw badRequest('هیچ ستونی برای بارگذاری وجود ندارد');
  for (const k of keys) if (!cols.find((c) => c.name === k)) throw badRequest(`ستون کلید «${k}» در داده وجود ندارد`);

  const qt = table.split('.').map(d.q).join('.');
  const colType = (c) => (keys.includes(c.name) && d.keyType[c.type]) || d.types[c.type] || d.types.text;
  const unique = keys.length ? `, UNIQUE (${keys.map(d.q).join(', ')})` : '';
  const body = `${cols.map((c) => `${d.q(c.name)} ${colType(c)}`).join(', ')}${unique}`;
  if (mode === 'replace') await exec(`DROP TABLE IF EXISTS ${qt}`);
  await exec(d.createTable ? d.createTable(qt, body, mode !== 'replace', table) : `CREATE TABLE ${mode === 'replace' ? '' : 'IF NOT EXISTS '}${qt} (${body})`);
  if (mode === 'upsert') {
    // The table may pre-date this pipeline (e.g. created by a 'replace' load) without a unique key:
    // ensure one, otherwise PostgreSQL rejects ON CONFLICT and MySQL silently appends duplicates.
    const idxRaw = `ux_${crypto.createHash('sha1').update(`${table}:${keys.join(',')}`).digest('hex').slice(0, 16)}`;
    const idx = d.q(idxRaw);
    const keyCols = keys.map((k) => d.q(k) + (dialectName === 'mysql' && (cols.find((c) => c.name === k)?.type || 'text') === 'text' ? '(191)' : ''));
    try {
      for (const stmt of d.prepareKeys?.(qt, keys, table, d.q) || []) await exec(stmt);
      await exec(d.uniqueIndex ? d.uniqueIndex(idxRaw, qt, keyCols, table)
        : dialectName === 'mysql'
          ? `CREATE UNIQUE INDEX ${idx} ON ${qt} (${keyCols.join(', ')})`
          : `CREATE UNIQUE INDEX IF NOT EXISTS ${idx} ON ${qt} (${keyCols.join(', ')})`);
    } catch (e) {
      const dupName = e?.errno === 1061 || /Duplicate key name/i.test(e?.message || '');
      if (!dupName) throw badRequest(`ساخت کلید یکتا روی جدول مقصد ممکن نشد (احتمالاً داده تکراری دارد): ${e.message}`);
    }
  }

  const names = cols.map((c) => c.name);
  const batch = Math.max(1, Math.min(1000, Math.floor(d.maxParams / names.length)));
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch);
    const params = [];
    const tuples = chunk.map((r) => `(${names.map((n) => {
      let v = r[n];
      if (v instanceof Date) v = v.toISOString();
      else if (typeof v === 'boolean' && dialectName === 'sqlite') v = v ? 1 : 0;
      else if (v !== null && typeof v === 'object') v = JSON.stringify(v);
      params.push(v === undefined ? null : v);
      return d.ph(params.length);
    }).join(', ')})`);
    let sql;
    if (d.insertSql) sql = d.insertSql(qt, names, tuples, mode, keys, d.q);
    else {
      sql = `INSERT INTO ${qt} (${names.map(d.q).join(', ')}) VALUES ${tuples.join(', ')}`;
      if (mode === 'upsert') sql += ' ' + d.upsert(names, keys, d.q);
    }
    await exec(sql, params);
  }
  return { rows: rows.length, columns: cols };
}

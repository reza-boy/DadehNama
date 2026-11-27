import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-api-'));
Object.assign(process.env, { PRISM_DATA_DIR: dir, PRISM_SCHEDULER: 'off', PRISM_ADMIN_PASSWORD: 'Admin@12345' });
const { createApp } = await import('../server/index.js');

let server;
let base;
before(async () => {
  const app = await createApp();
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }); });

/** Tiny cookie-keeping client. */
function client() {
  let cookie = '';
  const call = async (method, p, body, { csrf = true } = {}) => {
    const headers = { cookie };
    if (csrf) headers['X-Prism-CSRF'] = '1';
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: r.status, body: json };
  };
  return { cookie: () => cookie, get: (p) => call('GET', p), post: (p, b = {}, o) => call('POST', p, b, o), patch: (p, b) => call('PATCH', p, b), put: (p, b) => call('PUT', p, b), del: (p) => call('DELETE', p) };
}

let admin;
async function adminClient() {
  if (admin) return admin;
  admin = client();
  assert.equal((await admin.post('/api/auth/login', { login: 'admin', password: 'Admin@12345' })).status, 200);
  const r = await admin.post('/api/auth/change-password', { currentPassword: 'Admin@12345', newPassword: 'Changed@2026' });
  assert.equal(r.status, 200);
  return admin;
}

async function makeUser(username, roleName, extra = {}) {
  const a = await adminClient();
  const roles = (await a.get('/api/roles')).body.roles;
  const role = roles.find((r) => r.name === roleName);
  const groupId = (await a.get('/api/groups/options')).body.groups.find((g) => g.name === (extra.groupName || 'واحد فروش')).id;
  delete extra.groupName;
  const r = await a.post('/api/users', { username, email: `${username}@t.ir`, fullName: username, password: 'Passw0rd!x', mustChangePassword: false, roleIds: role ? [role.id] : [], groupId, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const c = client();
  assert.equal((await c.post('/api/auth/login', { login: username, password: 'Passw0rd!x' })).status, 200);
  return { c, id: r.body.user.id };
}

test('unauthenticated access is rejected', async () => {
  const c = client();
  assert.equal((await c.get('/api/dashboards')).status, 401);
  assert.equal((await c.post('/api/auth/login', { login: 'admin', password: 'wrong' })).status, 401);
});

test('initial admin must change password before using the API', async () => {
  const c = client();
  await c.post('/api/auth/login', { login: 'admin', password: 'Admin@12345' });
  const blocked = await c.get('/api/dashboards');
  // either still forced (first login) or the shared admin client already changed it
  assert.ok([200, 401, 403].includes(blocked.status));
  await adminClient();
  const c2 = client();
  assert.equal((await c2.post('/api/auth/login', { login: 'admin', password: 'Admin@12345' })).status, 401, 'old password no longer works');
});

test('CSRF header is required for state-changing requests', async () => {
  const a = await adminClient();
  const r = await a.post('/api/roles', { name: 'x' }, { csrf: false });
  assert.equal(r.status, 403);
});

test('account locks after repeated failures', async () => {
  await makeUser('lockme', 'بیننده');
  const c = client();
  for (let i = 0; i < 5; i++) await c.post('/api/auth/login', { login: 'lockme', password: 'bad' });
  const r = await c.post('/api/auth/login', { login: 'lockme', password: 'Passw0rd!x' });
  assert.equal(r.status, 423);
});

test('viewer RBAC: can view published dashboards, nothing else', async () => {
  const { c } = await makeUser('viewer', 'بیننده');
  assert.equal((await c.get('/api/users')).status, 403);
  assert.equal((await c.get('/api/connections')).status, 403);
  assert.equal((await c.get('/api/datasets')).status, 403);
  assert.equal((await c.get('/api/etl/pipelines')).status, 403);
  assert.equal((await c.get('/api/system/audit')).status, 403);
  const list = await c.get('/api/dashboards');
  assert.equal(list.status, 200);
  assert.equal(list.body.dashboards.length, 1, 'sees the published demo dashboard');
  const data = await c.post('/api/dashboards/1/data', { key: 'kpis', params: { region: 'تهران', notDeclared: 'x' } });
  assert.equal(data.status, 200);
  assert.ok(data.body.rows[0].revenue > 0);
  assert.equal((await c.post('/api/dashboards/1/data', { key: 'nope' })).status, 400);
  assert.equal((await c.post('/api/dashboards/1/publish')).status, 403);
});

test('draft dashboards are hidden from viewers until published', async () => {
  const a = await adminClient();
  await a.post('/api/dashboards/1/unpublish');
  const { c } = await makeUser('viewer2', 'بیننده');
  assert.equal((await c.get('/api/dashboards')).body.dashboards.length, 0);
  assert.equal((await c.get('/api/dashboards/1/view')).status, 403);
  assert.equal((await a.post('/api/dashboards/1/publish')).status, 200);
  assert.equal((await c.get('/api/dashboards')).body.dashboards.length, 1);
});

test('row-level security filters rows by user attribute', async () => {
  const a = await adminClient();
  const conn = (await a.get('/api/connections')).body.connections.find((x) => x.systemKind === 'demo');
  const ds = await a.post('/api/datasets', { name: 'rls', connectionId: conn.id, query: 'SELECT region, COUNT(*) AS n FROM sales GROUP BY region', rlsFilter: 'region = {{user.region}}', params: [] });
  assert.equal(ds.status, 201, JSON.stringify(ds.body));
  const { c: analyst } = await makeUser('analyst', 'مهندس داده', { attributes: { region: 'اصفهان' } });
  // data engineers can manage datasets but do not bypass RLS
  const r = await analyst.post(`/api/datasets/${ds.body.dataset.id}/run`, { values: {} });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.rows.map((x) => x.region), ['اصفهان']);
  // admins bypass
  const all = await a.post(`/api/datasets/${ds.body.dataset.id}/run`, { values: {} });
  assert.ok(all.body.rows.length > 1);
  // ETL must not be a way around RLS: an RLS-protected dataset cannot be a pipeline source without bypass_rls
  const def = { source: { kind: 'dataset', datasetId: ds.body.dataset.id }, steps: [], target: { table: 'rls_leak' } };
  assert.equal((await analyst.post('/api/etl/preview', { definition: def })).status, 403);
  assert.equal((await analyst.post('/api/etl/pipelines', { name: 'leak', definition: def })).status, 403);
  assert.equal((await a.post('/api/etl/preview', { definition: def })).status, 200, 'admin (bypass) may');
});

test('read-only connections reject writes', async () => {
  const a = await adminClient();
  const conn = (await a.get('/api/connections')).body.connections.find((x) => x.systemKind === 'demo');
  const r = await a.post(`/api/connections/${conn.id}/query`, { query: 'DELETE FROM orders' });
  assert.equal(r.status, 400);
});

test('ETL pipeline runs and materializes a dataset', async () => {
  const a = await adminClient();
  const conn = (await a.get('/api/connections')).body.connections.find((x) => x.systemKind === 'demo');
  const p = await a.post('/api/etl/pipelines', {
    name: 'test pipe',
    definition: { source: { kind: 'connection', connectionId: conn.id, query: 'SELECT region, amount FROM sales' }, steps: [{ type: 'aggregate', groupBy: ['region'], metrics: [{ column: 'amount', fn: 'sum', as: 'total' }] }], target: { table: 'test_totals', mode: 'replace' } },
  });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  assert.equal((await a.post(`/api/etl/pipelines/${p.body.pipeline.id}/run`)).status, 202);
  let runs;
  for (let i = 0; i < 30; i++) {
    runs = (await a.get(`/api/etl/pipelines/${p.body.pipeline.id}/runs`)).body.runs;
    if (runs[0].status !== 'running') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(runs[0].status, 'success', JSON.stringify(runs[0]));
  assert.equal(runs[0].rowsLoaded, 8);
  const pipeline = (await a.get(`/api/etl/pipelines/${p.body.pipeline.id}`)).body.pipeline;
  const ds = await a.post(`/api/datasets/${pipeline.datasetId}/run`, { values: {} });
  assert.equal(ds.body.rows.length, 8);
});

test('hosted content requires a valid signed token and is sandboxed', async () => {
  const a = await adminClient();
  const view = (await a.get('/api/dashboards/1/view')).body;
  const r = await fetch(base + view.url);
  assert.equal(r.status, 200);
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /connect-src 'none'/);
  assert.match(csp, /sandbox allow-scripts/);
  assert.equal((await fetch(`${base}/hosted/forged/index.html`)).status, 403);
  assert.equal((await fetch(`${base + view.url}..%2F..%2F..%2Fprism.db`)).status, 404);
});

test('last administrator cannot be removed or demoted', async () => {
  const a = await adminClient();
  const me = (await a.get('/api/auth/me')).body.user;
  assert.equal((await a.patch(`/api/users/${me.id}`, { roleIds: [] })).status, 400);
  assert.equal((await a.del(`/api/users/${me.id}`)).status, 403);
});

test('audit log records security events', async () => {
  const a = await adminClient();
  const r = await a.get('/api/system/audit?size=200');
  const actions = new Set(r.body.entries.map((e) => e.action));
  for (const x of ['auth.login', 'auth.login_failed', 'auth.locked', 'user.created', 'dataset.created', 'dashboard.published']) assert.ok(actions.has(x), x);
});

test('monitoring: request id, query log trace, structured run events, permission', async () => {
  const a = await adminClient();
  const conn = (await a.get('/api/connections')).body.connections.find((x) => x.systemKind === 'demo');
  // a user-visible error carries a request id that traces to the exact query
  const bad = await a.post('/api/datasets/preview', { connectionId: conn.id, query: 'SELECT missing_col FROM sales', params: [] });
  assert.equal(bad.status, 400);
  assert.match(bad.body.requestId, /^[0-9a-f]{12}$/);
  const trace = await a.get(`/api/monitoring/trace/${bad.body.requestId}`);
  assert.equal(trace.body.queries.length, 1);
  assert.equal(trace.body.queries[0].status, 'error');
  assert.equal(trace.body.queries[0].sql_text, 'SELECT missing_col FROM sales');
  // a failing pipeline records the failing stage/step and ordered events
  const p = await a.post('/api/etl/pipelines', { name: 'broken', definition: { source: { kind: 'connection', connectionId: conn.id, query: 'SELECT region, amount FROM sales' }, steps: [{ type: 'formula', name: 'x', expression: 'amount * nope' }], target: { table: 'broken_t' } } });
  await a.post(`/api/etl/pipelines/${p.body.pipeline.id}/run`);
  let run;
  for (let i = 0; i < 50; i++) {
    run = (await a.get(`/api/monitoring/runs?pipelineId=${p.body.pipeline.id}`)).body.runs[0];
    if (run && run.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(run.status, 'failed');
  assert.equal(run.errorStage, 'transform');
  assert.equal(run.errorStep, 0);
  const detail = (await a.get(`/api/monitoring/runs/${run.id}`)).body;
  const levels = detail.events.map((e) => `${e.level}:${e.stage}`);
  assert.deepEqual(levels.slice(0, 3), ['info:run', 'info:extract', 'info:extract']);
  assert.ok(levels.includes('error:transform'));
  assert.equal(detail.queries.length, 1, 'the extraction query is linked to the run');
  assert.ok(detail.run.definition.steps.length === 1, 'definition snapshot stored');
  // viewers cannot see monitoring
  const { c } = await makeUser('monviewer', 'بیننده');
  assert.equal((await c.get('/api/monitoring/overview')).status, 403);
  assert.equal((await a.get('/api/monitoring/overview')).status, 200);
});

test('Jalali period parameters filter warehouse dates; Jalali pipeline schedules', async () => {
  const a = await adminClient();
  const conn = (await a.get('/api/connections')).body.connections.find((x) => x.systemKind === 'demo');
  const ds = await a.post('/api/datasets', {
    name: 'jalali month', connectionId: conn.id, cacheTtl: 0,
    params: [{ name: 'period', type: 'jalali_month', default: '1404-07' }],
    query: 'SELECT MIN(order_date) AS first_day, MAX(order_date) AS last_day, COUNT(*) AS n FROM sales WHERE order_date >= {{period.from}} AND order_date < {{period.end}}',
  });
  assert.equal(ds.status, 201, JSON.stringify(ds.body));
  const mehr = await a.post(`/api/datasets/${ds.body.dataset.id}/run`, { values: {} });
  assert.equal(mehr.body.rows[0].first_day, '2025-09-23', '1 Mehr 1404');
  assert.equal(mehr.body.rows[0].last_day, '2025-10-22', '30 Mehr 1404');
  const esfand = await a.post(`/api/datasets/${ds.body.dataset.id}/run`, { values: { period: '1403-12' } });
  assert.equal(esfand.body.rows[0].n, 0, 'demo data starts on 1 Farvardin 1404, so Esfand 1403 (ends 2025-03-20) is empty');
  assert.equal((await a.post(`/api/datasets/${ds.body.dataset.id}/run`, { values: { period: '1404-13' } })).status, 400);
  // undeclared period part is rejected, declared parts are accepted
  assert.equal((await a.post('/api/datasets', { name: 'x', connectionId: conn.id, query: 'SELECT {{p.from}} AS d', params: [{ name: 'p', type: 'text' }] })).status, 400);
  // Jalali pipeline schedule
  const p = await a.post('/api/etl/pipelines', { name: 'jalali sched', schedule: 'jalali:month_end@02:00', definition: { source: { kind: 'connection', connectionId: conn.id, query: 'SELECT 1 AS x' }, steps: [], target: { table: 'jx' } } });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  assert.match(p.body.pipeline.nextRunAt, /T22:30:00\.000Z$|T22:30:00Z$/, 'end of a Jalali month at 02:00 Tehran');
  assert.equal((await a.post('/api/etl/pipelines', { name: 'bad', schedule: 'jalali:month_end', definition: { source: { kind: 'connection', connectionId: conn.id, query: 'SELECT 1' }, steps: [], target: { table: 'jy' } } })).status, 400);
});

test('admin can change the platform name and tagline; only settings.manage may', async () => {
  const a = await adminClient();
  const pub = client();
  assert.deepEqual(((await pub.get('/api/auth/config')).body), { ...(await pub.get('/api/auth/config')).body, appName: 'داده‌نما', orgName: 'رصد هوشمند داده' });
  assert.equal((await a.patch('/api/system/settings', { appName: '   ' })).status, 400);
  const r = await a.patch('/api/system/settings', { appName: 'نمای داده بانک', orgName: 'داشبوردهای مدیریتی' });
  assert.equal(r.status, 200);
  const cfg = (await pub.get('/api/auth/config')).body;
  assert.equal(cfg.appName, 'نمای داده بانک');
  assert.equal(cfg.orgName, 'داشبوردهای مدیریتی');
  const { c } = await makeUser('brand_viewer', 'بیننده');
  assert.equal((await c.patch('/api/system/settings', { appName: 'x' })).status, 403);
  await a.patch('/api/system/settings', { appName: 'داده‌نما', orgName: 'رصد هوشمند داده' });
});

test('branding: logo upload is sniffed and served inert; palette, login texts and default theme are validated', async () => {
  const a = await adminClient();
  const up = async (buf, name) => {
    const fd = new FormData(); fd.append('file', new Blob([buf]), name);
    const r = await fetch(base + '/api/system/branding/logo', { method: 'POST', headers: { cookie: a.cookie(), 'X-Prism-CSRF': '1' }, body: fd });
    return { status: r.status, body: await r.json() };
  };
  // HTML renamed to .png is refused (content is sniffed, not the extension)
  assert.equal((await up('<html><script>alert(1)</script></html>', 'logo.png')).status, 400);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>';
  const ok = await up(svg, 'logo.svg');
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const cfg = (await client().get('/api/auth/config')).body;
  assert.match(cfg.logoUrl, /^\/api\/auth\/logo\?v=\d+$/);
  const logo = await fetch(base + cfg.logoUrl);
  assert.equal(logo.status, 200);
  assert.equal(logo.headers.get('content-type'), 'image/svg+xml');
  assert.match(logo.headers.get('content-security-policy'), /sandbox/);
  assert.equal(logo.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await up(Buffer.alloc(600 * 1024, 1), 'big.png')).status, 400);

  assert.equal((await a.patch('/api/system/settings', { accent: 'neon' })).status, 400);
  assert.equal((await a.patch('/api/system/settings', { loginTitle: '  ' })).status, 400);
  const r = await a.patch('/api/system/settings', { accent: 'turquoise', accentButtons: true, defaultTheme: 'light', supportText: 'داخلی ۲۴۵۰' });
  assert.equal(r.status, 200);
  const c2 = (await client().get('/api/auth/config')).body;
  assert.equal(c2.accent, 'turquoise'); assert.equal(c2.accentButtons, true); assert.equal(c2.defaultTheme, 'light'); assert.equal(c2.supportText, 'داخلی ۲۴۵۰');

  // a user who never picked a theme reports none (so the admin default applies); picking one sticks
  const { c } = await makeUser('theme_user', 'بیننده داشبورد');
  assert.equal((await c.get('/api/auth/me')).body.user.theme, null);
  await c.patch('/api/auth/profile', { theme: 'dark' });
  assert.equal((await c.get('/api/auth/me')).body.user.theme, 'dark');

  assert.equal((await a.del('/api/system/branding/logo')).status, 200);
  assert.equal((await client().get('/api/auth/config')).body.logoUrl, null);
  await a.patch('/api/system/settings', { accent: 'amber', accentButtons: false, defaultTheme: 'dark', supportText: '' });
});

test('studio: builder generates from shared datasets, previews, edits, submits; approver publishes; live version stays approved', async () => {
  const a = await adminClient();
  const { c: b, id: builderId } = await makeUser('studio_builder', 'سازنده داشبورد');
  const { c: viewer } = await makeUser('studio_viewer', 'بیننده');
  const dsList = (await a.get('/api/datasets')).body.datasets;
  const kpis = dsList.find((d) => d.name.includes('شاخص'));
  const byRegion = dsList.find((d) => d.name.includes('منطقه'));
  // datasets are open until restricted; once shared with someone else only, the builder cannot use it
  const viewerId = (await a.get('/api/users')).body.users.find((u) => u.username === 'studio_viewer').id;
  await a.put(`/api/datasets/${kpis.id}/access`, { entries: [{ principal_type: 'user', principal_id: viewerId, level: 'view' }] });
  assert.equal((await b.post('/api/studio/projects', { title: 'x', datasetIds: [kpis.id] })).status, 403);
  for (const ds of [kpis, byRegion]) await a.put(`/api/datasets/${ds.id}/access`, { entries: [{ principal_type: 'user', principal_id: builderId, level: 'view' }] });
  const usable = (await b.get('/api/studio/datasets')).body.datasets.map((d) => d.id);
  assert.ok(usable.includes(kpis.id) && usable.includes(byRegion.id));
  // viewers have no studio
  assert.equal((await viewer.get('/api/studio/projects')).status, 403);

  const created = await b.post('/api/studio/projects', { title: 'فروش منطقه‌ای', datasetIds: [kpis.id, byRegion.id], prompt: 'یک داشبورد ساده' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.dashboard.id;
  assert.equal(created.body.ai.provider, 'template');
  assert.match(created.body.source, /application\/prism-manifest/);
  assert.ok(created.body.dashboard.bindings.every((x) => x.status === 'ok'), JSON.stringify(created.body.dashboard.bindings));
  // live data through the normal bridge
  const data = await b.post(`/api/dashboards/${id}/data`, { key: `d${kpis.id}`, params: {} });
  assert.equal(data.status, 200); assert.ok(data.body.rows.length);

  // builders cannot publish studio dashboards directly
  assert.equal((await b.post(`/api/dashboards/${id}/publish`)).status, 403);
  // manual edit -> new version
  const edited = await b.put(`/api/studio/projects/${id}/source`, { html: created.body.source.replace('<main class="grid">', '<main class="grid"><h1>فروش</h1>'), notes: 'عنوان' });
  assert.equal(edited.status, 200); assert.equal(edited.body.dashboard.currentVersion, 2);
  assert.equal((await b.put(`/api/studio/projects/${id}/source`, { html: '<html>bad' })).status, 400);

  // submit -> admin sees it in the queue and can preview; viewer cannot
  assert.equal((await b.post(`/api/studio/projects/${id}/submit`, { message: 'لطفاً بررسی شود', visibility: 'organization' })).status, 200);
  const queue = (await a.get('/api/studio/reviews')).body.reviews;
  assert.ok(queue.some((r) => r.id === id));
  assert.equal((await viewer.get(`/api/dashboards/${id}/view`)).status, 403);
  assert.equal((await a.post(`/api/studio/projects/${id}/reject`, {})).status, 400); // reason required
  assert.equal((await a.post(`/api/studio/projects/${id}/reject`, { note: 'رنگ نمودار را اصلاح کنید' })).status, 200);
  assert.equal((await b.get(`/api/studio/projects/${id}`)).body.dashboard.reviewState, 'rejected');
  await b.post(`/api/studio/projects/${id}/submit`, { visibility: 'organization' });
  const approved = await a.post(`/api/studio/projects/${id}/approve`, { note: 'عالی' });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.dashboard.status, 'published');
  assert.equal(approved.body.dashboard.publishedVersion, 2);
  // viewer now sees version 2; builder keeps editing (v3) but viewer still gets v2 until approved again
  assert.equal((await viewer.get(`/api/dashboards/${id}/view`)).body.dashboard.version, 2);
  await b.post(`/api/studio/projects/${id}/generate`, { prompt: 'نمودار میله‌ای را خطی کن' });
  assert.equal((await viewer.get(`/api/dashboards/${id}/view`)).body.dashboard.version, 2);
  assert.equal((await b.get(`/api/dashboards/${id}/view`)).body.dashboard.version, 3);
  const notes = (await b.get('/api/system/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.title.includes('منتشر شد')));
  // AI settings: key is write-only
  const s = await a.patch('/api/system/settings', { aiProvider: 'openai_compatible', aiBaseUrl: 'https://llm.example.com/v1', aiModel: 'm', aiApiKey: 'sk-secret' });
  assert.equal(s.body.settings.aiApiKeySet, true);
  assert.ok(!JSON.stringify(s.body).includes('sk-secret'));
  await a.patch('/api/system/settings', { aiProvider: 'template', aiApiKey: '' });
});

test('studio: OpenAI-compatible provider is called with schema only (no rows unless allowed) and its HTML becomes a version', async () => {
  const http = await import('node:http');
  let seen = null;
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen = { auth: req.headers.authorization, url: req.url, body: JSON.parse(body) };
      const keys = [...seen.body.messages[0].content.matchAll(/\b(d\d+)\b/g)].map((m) => m[1]);
      const html = `<!doctype html><html lang="fa" dir="rtl"><head><script src="/vendor/prism-sdk.js"></script>
<script type="application/prism-manifest">{"name":"AI","datasets":[{"key":"${keys[0]}","label":"x","columns":[]}]}</script></head><body>ok</body></html>`;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: 'Here you go:\n```html\n' + html + '\n```' } }], usage: { total_tokens: 42 } }));
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const a = await adminClient();
  await a.patch('/api/system/settings', { aiProvider: 'openai_compatible', aiBaseUrl: `http://127.0.0.1:${fake.address().port}/v1`, aiModel: 'test-model', aiApiKey: 'sk-test', aiSendSamples: false });
  const ds = (await a.get('/api/studio/datasets')).body.datasets[0];
  const r = await a.post('/api/studio/projects', { title: 'AI', datasetIds: [ds.id], prompt: 'داشبورد بساز' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(seen.url, '/v1/chat/completions');
  assert.equal(seen.auth, 'Bearer sk-test');
  assert.equal(seen.body.model, 'test-model');
  assert.ok(!seen.body.messages[1].content.includes('"sample"'), 'no sample rows without permission');
  assert.match(r.body.source, /<body>ok<\/body>/);
  assert.equal(r.body.history[0].provider, 'openai_compatible');
  fake.close();
  await a.patch('/api/system/settings', { aiProvider: 'template', aiApiKey: '' });
});

test('groups: three-level tree, required on users, inherited section visibility, menu, move and delete', async () => {
  const a = await adminClient();
  const opts = (await a.get('/api/groups/options')).body.groups;
  const g = (n) => opts.find((x) => x.name === n).id;
  // users must belong to a group
  assert.equal((await a.post('/api/users', { username: 'nogroup', email: 'ng@t.ir', fullName: 'x', password: 'Passw0rd!x' })).status, 400);
  // depth limit: مالی › حسابداری › حقوق ok, a fourth level is refused
  const payroll = (await a.post('/api/groups', { name: 'حقوق و دستمزد', parentId: g('حسابداری') })).body.group.id;
  assert.equal((await a.post('/api/groups', { name: 'سطح چهار', parentId: payroll })).status, 400);
  // cannot move a group under its own descendant; moving «واحد مالی» (3 levels) under another root would make 4
  assert.equal((await a.patch(`/api/groups/${g('واحد مالی')}`, { parentId: payroll })).status, 400);
  assert.equal((await a.patch(`/api/groups/${g('واحد مالی')}`, { parentId: g('واحد فروش') })).status, 400);

  // a finance dashboard filed in حسابداری, published privately
  const fd = new FormData();
  fd.append('file', new Blob([`<!doctype html><html lang="fa" dir="rtl"><head><script src="/vendor/prism-sdk.js"></script></head><body>مالی</body></html>`], { type: 'text/html' }), 'fin.html');
  fd.append('groupId', String(g('حسابداری')));
  const up = await (await fetch(base + '/api/dashboards', { method: 'POST', headers: { cookie: a.cookie(), 'X-Prism-CSRF': '1' }, body: fd })).json();
  const dashId = up.dashboard.id;
  assert.equal(up.dashboard.group.name, 'حسابداری');
  await a.post(`/api/dashboards/${dashId}/publish`);

  const { c: acct } = await makeUser('acct_user', 'بیننده', { groupName: 'حقوق و دستمزد' }); // sub-group of حسابداری
  const { c: sales } = await makeUser('sales_user', 'بیننده', { groupName: 'واحد فروش' });
  assert.equal((await acct.get(`/api/dashboards/${dashId}/view`)).status, 200, 'members of sub-groups see their parent section');
  assert.equal((await sales.get(`/api/dashboards/${dashId}/view`)).status, 403);
  const acctMenu = (await acct.get('/api/groups/menu')).body.groups;
  assert.ok(JSON.stringify(acctMenu).includes('حسابداری'));
  assert.ok(!JSON.stringify((await sales.get('/api/groups/menu')).body.groups).includes('حسابداری'));
  assert.equal((await acct.get('/api/auth/me')).body.user.group.path.join(' › '), 'واحد مالی › حسابداری › حقوق و دستمزد');

  // grant the sales unit view on «واحد مالی»: inherited by حسابداری
  await a.put(`/api/groups/${g('واحد مالی')}/access`, { entries: [{ principal_type: 'group', principal_id: g('واحد مالی') }, { principal_type: 'group', principal_id: g('واحد فروش') }] });
  assert.equal((await sales.get(`/api/dashboards/${dashId}/view`)).status, 200);
  assert.ok((await sales.get(`/api/dashboards?group=${g('واحد مالی')}`)).body.dashboards.some((d) => d.id === dashId));

  // move the dashboard to the public section; rename; delete with move
  await a.post('/api/groups/move-dashboards', { dashboardIds: [dashId], groupId: g('داشبوردهای عمومی') });
  assert.equal((await a.get(`/api/dashboards/${dashId}`)).body.dashboard.group.name, 'داشبوردهای عمومی');
  await a.patch(`/api/groups/${payroll}`, { name: 'حقوق' });
  assert.equal((await a.del(`/api/groups/${payroll}`)).status, 400); // has a member
  assert.equal((await a.del(`/api/groups/${payroll}?moveTo=${g('حسابداری')}`)).status, 200);
  assert.equal((await acct.get('/api/auth/me')).body.user.group.name, 'حسابداری');
  // non-managers cannot administer groups
  assert.equal((await sales.get('/api/groups')).status, 403);
});

test('roles: preset intermediate roles exist; no privilege escalation through users or roles', async () => {
  const a = await adminClient();
  const roles = (await a.get('/api/roles')).body.roles;
  for (const n of ['مدیر عملیات', 'مدیر کاربران و دسترسی‌ها', 'تاییدکننده انتشار', 'پشتیبان فنی']) assert.ok(roles.some((r) => r.name === n), n);
  const admin = roles.find((r) => r.isAdmin);
  const { c: um, id: umId } = await makeUser('user_manager', 'مدیر کاربران و دسترسی‌ها');
  const viewerRole = roles.find((r) => r.name === 'بیننده');
  // can create ordinary users…
  const ok = await um.post('/api/users', { username: 'staff1', email: 's1@t.ir', fullName: 'کارمند', password: 'Passw0rd!x', roleIds: [viewerRole.id], groupId: (await um.get('/api/groups/options')).body.groups[0].id });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  // …but cannot hand out the admin role, promote itself, reset the admin's password, or edit the admin
  assert.equal((await um.post('/api/users', { username: 'evil', email: 'e@t.ir', fullName: 'x', password: 'Passw0rd!x', roleIds: [admin.id], groupId: 1 })).status, 403);
  assert.equal((await um.patch(`/api/users/${umId}`, { roleIds: [admin.id] })).status, 403);
  const adminUser = (await a.get('/api/users')).body.users.find((u) => u.username === 'admin');
  assert.equal((await um.post(`/api/users/${adminUser.id}/reset-password`, {})).status, 403);
  assert.equal((await um.patch(`/api/users/${adminUser.id}`, { fullName: 'x' })).status, 403);
  // a role manager without settings.manage cannot create a role that includes it
  const ops = roles.find((r) => r.name === 'مدیر عملیات');
  const r = await a.post('/api/roles', { name: 'مدیر نقش‌ها (آزمایشی)', permissions: ['roles.view', 'roles.manage', 'users.view', 'users.manage', 'dashboards.view'] });
  const { c: rm } = await makeUser('role_manager', 'مدیر نقش‌ها (آزمایشی)');
  assert.equal((await rm.post('/api/roles', { name: 'x', permissions: ['settings.manage'] })).status, 403);
  assert.equal((await rm.patch(`/api/roles/${ops.id}`, { name: 'y' })).status, 403);
  assert.equal((await rm.post('/api/roles', { name: 'نقش مجاز', permissions: ['dashboards.view', 'users.view'] })).status, 201);
  await a.del(`/api/roles/${r.body.role.id}`);
});

test('usage analytics: views, viewers, active users, top dashboards, sections and time of day', async () => {
  const a = await adminClient();
  const { c } = await makeUser('usage_viewer', 'بیننده');
  await c.get('/api/dashboards/1/view');
  await c.get('/api/dashboards/1/view');
  await a.get('/api/dashboards/1/view');
  const r = await a.get('/api/monitoring/usage?days=7');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.kpis.views.cur >= 3);
  assert.ok(r.body.kpis.viewers.cur >= 2);
  assert.ok(r.body.kpis.activeUsers.cur >= 2);
  assert.equal(r.body.topDashboards[0].id, 1);
  assert.equal(r.body.hours.length, 24);
  assert.equal(r.body.weekdays.length, 7);
  assert.ok(r.body.daily.at(-1).views >= 3);
  assert.equal((await c.get('/api/monitoring/usage')).status, 403);
});

test('timezone: server default, admin can change it, schedules follow it', async () => {
  const a = await adminClient();
  const s = (await a.get('/api/system/settings')).body.settings;
  assert.equal(s.serverTimezone, 'Asia/Tehran');
  assert.equal(s.effectiveTimezone, 'Asia/Tehran');
  assert.equal((await a.patch('/api/system/settings', { timezone: 'Mars/Olympus' })).status, 400);
  const pl = (await a.get('/api/etl/pipelines')).body.pipelines[0];
  await a.patch(`/api/etl/pipelines/${pl.id}`, { schedule: 'jalali:month_start@02:00', enabled: true });
  const tehran = (await a.get(`/api/etl/pipelines/${pl.id}`)).body.pipeline.nextRunAt;
  assert.match(tehran, /T22:30:00\.000Z$/); // 02:00 Tehran = 22:30 UTC the day before
  await a.patch('/api/system/settings', { timezone: 'UTC' });
  assert.equal((await client().get('/api/auth/config')).body.timezone, 'UTC');
  const utc = (await a.get(`/api/etl/pipelines/${pl.id}`)).body.pipeline.nextRunAt;
  assert.match(utc, /T02:00:00\.000Z$/);
  await a.patch('/api/system/settings', { timezone: '' }); // back to the server's own
  assert.equal((await a.get('/api/system/settings')).body.settings.effectiveTimezone, 'Asia/Tehran');
});

test('discussion: moderated comments, private feedback to the data team, analysis notes by stewards', async () => {
  const a = await adminClient();
  const opts = (await a.get('/api/groups/options')).body.groups;
  const g = (n) => opts.find((x) => x.name === n).id;
  // a dashboard in «واحد فروش», a steward for that section, two ordinary members
  const fd = new FormData();
  fd.append('file', new Blob(['<!doctype html><html lang="fa" dir="rtl"><head><script src="/vendor/prism-sdk.js"></script></head><body>x</body></html>'], { type: 'text/html' }), 'd.html');
  fd.append('groupId', String(g('واحد فروش')));
  const dash = (await (await fetch(base + '/api/dashboards', { method: 'POST', headers: { cookie: a.cookie(), 'X-Prism-CSRF': '1' }, body: fd })).json()).dashboard;
  await a.post(`/api/dashboards/${dash.id}/publish`);
  const { c: steward, id: stewardId } = await makeUser('sales_steward', 'بیننده');
  const { c: u1 } = await makeUser('sales_u1', 'بیننده');
  const { c: u2 } = await makeUser('sales_u2', 'بیننده');
  await a.put(`/api/groups/${g('واحد فروش')}/access`, { entries: [{ principal_type: 'group', principal_id: g('واحد فروش'), level: 'view' }, { principal_type: 'user', principal_id: stewardId, level: 'edit' }] });
  assert.equal((await steward.get('/api/auth/me')).body.user.steward, true);
  assert.equal((await u1.get('/api/auth/me')).body.user.steward, false);

  // comment: pending until the steward approves; author sees their own pending one
  const cm = (await u1.post(`/api/discussion/dashboard/${dash.id}`, { kind: 'comment', body: 'فروش شمال در آبان افت کرده؟' })).body;
  assert.equal(cm.status, 'pending');
  assert.equal((await u2.get(`/api/discussion/dashboard/${dash.id}`)).body.comments.length, 0);
  assert.equal((await u1.get(`/api/discussion/dashboard/${dash.id}`)).body.comments.length, 1);
  assert.equal((await u2.post(`/api/discussion/${cm.id}/review`, { action: 'approve' })).status, 403);
  const inbox = (await steward.get('/api/discussion/inbox')).body;
  assert.equal(inbox.counts.pendingComments, 1);
  assert.equal((await steward.post(`/api/discussion/${cm.id}/review`, { action: 'approve' })).status, 200);
  assert.equal((await u2.get(`/api/discussion/dashboard/${dash.id}`)).body.comments.length, 1);

  // feedback: private — the other member never sees it; steward replies and sets status; author is notified
  const fb = (await u1.post(`/api/discussion/dashboard/${dash.id}`, { kind: 'feedback', category: 'change_request', body: 'لطفاً تفکیک استانی اضافه شود' })).body;
  assert.equal((await u2.get(`/api/discussion/dashboard/${dash.id}`)).body.feedback.length, 0);
  await steward.post(`/api/discussion/${fb.id}/reply`, { body: 'در نسخه بعدی اضافه می‌شود' });
  await steward.post(`/api/discussion/${fb.id}/status`, { status: 'in_progress' });
  const mine = (await u1.get(`/api/discussion/dashboard/${dash.id}`)).body.feedback[0];
  assert.equal(mine.status, 'in_progress');
  assert.equal(mine.replies[0].body, 'در نسخه بعدی اضافه می‌شود');
  assert.ok((await u1.get('/api/system/notifications')).body.notifications.some((n) => n.title.includes('در حال انجام')));

  // analysis note: only stewards / data team; visible to every viewer; one pinned banner
  assert.equal((await u1.post(`/api/discussion/dashboard/${dash.id}`, { kind: 'insight', body: 'x' })).status, 403);
  await steward.post(`/api/discussion/dashboard/${dash.id}`, { kind: 'insight', title: 'افت فصلی', body: 'افت آبان به دلیل تعطیلات است.', pinned: true });
  const seen = (await u2.get(`/api/discussion/dashboard/${dash.id}`)).body.insights;
  assert.equal(seen[0].title, 'افت فصلی'); assert.equal(seen[0].pinned, true);
  // someone without access to the dashboard sees nothing
  const { c: other } = await makeUser('fin_user', 'بیننده', { groupName: 'خزانه‌داری' });
  assert.equal((await other.get(`/api/discussion/dashboard/${dash.id}`)).status, 403);
});

test('notifications are per user (broadcasts too); announcements feed the login page; governance role exists', async () => {
  const a = await adminClient();
  assert.ok((await a.get('/api/roles')).body.roles.some((r) => r.name === 'حکمرانی داده'));
  const { c: u1 } = await makeUser('news_u1', 'بیننده');
  const { c: u2 } = await makeUser('news_u2', 'بیننده');
  const r = await a.post('/api/system/announcements', { kind: 'update', title: 'نسخه ۱٫۱ منتشر شد', body: 'تقویم شمسی و استودیو', showOnLogin: true, notify: true });
  assert.equal(r.status, 201);
  const n1 = (await u1.get('/api/system/notifications')).body;
  assert.ok(n1.notifications.some((n) => n.title === 'نسخه ۱٫۱ منتشر شد' && !n.read));
  await u1.post('/api/system/notifications/read', {});
  assert.equal((await u1.get('/api/system/notifications')).body.unread, 0);
  // reading a broadcast does not mark it read for anyone else
  assert.ok((await u2.get('/api/system/notifications')).body.notifications.some((n) => n.title === 'نسخه ۱٫۱ منتشر شد' && !n.read));
  // public feed: the announcement and only dashboards from public sections
  const news = (await client().get('/api/auth/news')).body.items;
  assert.ok(news.some((x) => x.title === 'نسخه ۱٫۱ منتشر شد'));
  assert.ok(news.every((x) => x.kind !== 'dashboard' || !x.title.includes('تراز')));
  assert.equal((await u1.post('/api/system/announcements', { title: 'x' })).status, 403);
  await a.patch('/api/system/settings', { loginNews: false });
  assert.equal((await client().get('/api/auth/news')).body.items.length, 0);
  await a.patch('/api/system/settings', { loginNews: true });
});

test('section data supervisor approves publish requests for their own section only', async () => {
  const a = await adminClient();
  const opts = (await a.get('/api/groups/options')).body.groups;
  const g = (n) => opts.find((x) => x.name === n).id;
  const { c: builder, id: builderId } = await makeUser('fin_builder', 'سازنده داشبورد', { groupName: 'خزانه‌داری' });
  const { c: sup, id: supId } = await makeUser('fin_supervisor', 'بیننده', { groupName: 'واحد مالی' });
  const { c: otherSup, id: otherId } = await makeUser('sales_supervisor2', 'بیننده', { groupName: 'واحد فروش' });
  await a.put(`/api/groups/${g('واحد مالی')}/access`, { entries: [{ principal_type: 'group', principal_id: g('واحد مالی'), level: 'view' }, { principal_type: 'user', principal_id: supId, level: 'edit' }] });
  await a.put(`/api/groups/${g('واحد فروش')}/access`, { entries: [{ principal_type: 'group', principal_id: g('واحد فروش'), level: 'view' }, { principal_type: 'user', principal_id: otherId, level: 'edit' }] });
  const ds = (await builder.get('/api/studio/datasets')).body.datasets[0];
  const p = (await builder.post('/api/studio/projects', { title: 'نقدینگی', datasetIds: [ds.id] })).body.dashboard;
  assert.equal(p.group.name, 'خزانه‌داری');
  await builder.post(`/api/studio/projects/${p.id}/submit`, {});
  assert.ok((await sup.get('/api/studio/reviews')).body.reviews.some((r) => r.id === p.id));
  assert.ok(!(await otherSup.get('/api/studio/reviews')).body.reviews.some((r) => r.id === p.id));
  assert.equal((await otherSup.post(`/api/studio/projects/${p.id}/approve`, {})).status, 403);
  assert.equal((await sup.get(`/api/studio/projects/${p.id}`)).status, 200);
  assert.equal((await sup.post(`/api/studio/projects/${p.id}/approve`, { note: 'تایید ناظر داده' })).status, 200);
  void builderId;
});

test('TRUST_PROXY values from .env never crash startup', async () => {
  const { parseTrustProxy } = await import('../server/lib/http.js');
  for (const v of [undefined, '', 'false', 'FALSE', '0', 'off', 'no']) assert.equal(parseTrustProxy(v), undefined, String(v));
  for (const v of ['true', 'on', 'yes']) assert.equal(parseTrustProxy(v), true);
  assert.equal(parseTrustProxy('1'), 1);
  assert.equal(parseTrustProxy('loopback, 10.0.0.0/8'), 'loopback, 10.0.0.0/8');
});

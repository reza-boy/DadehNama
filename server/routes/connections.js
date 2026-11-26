import { Router } from 'express';
import { reqMeta } from '../lib/monitor.js';
import { checkConnection } from '../lib/health.js';
import { one, all, run } from '../store.js';
import { badRequest, notFound, forbidden } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { encrypt, decrypt } from '../lib/crypto.js';
import { requirePerm, requireAnyPerm, can } from '../auth/session.js';
import { accessLevel, accessEntries, setAccessEntries } from '../auth/access.js';
import {
  describeConnectors, getConnector, normalizeConfig, maskConfig, testConnection, connectionSchema, getConnectionStats,
  runQuery, disposeConnection, loadConnection,
} from '../connectors/index.js';
import { invalidateDatasetCache, getDatasetStats } from '../datasets/service.js';

export const connections = Router();

export function canUseConnection(user, conn) {
  return can(user, 'connections.manage') || !!accessLevel(user, 'connection', conn.id);
}

function serialize(c, withConfig = false) {
  return {
    id: c.id, name: c.name, type: c.type, label: getConnector(c.type).label, description: c.description,
    readOnly: !!c.read_only, isSystem: !!c.is_system, systemKind: c.is_system === 2 ? 'warehouse' : c.is_system === 1 ? 'demo' : null,
    lastTestStatus: c.last_test_status, lastTestAt: c.last_test_at, createdAt: c.created_at, updatedAt: c.updated_at,
    datasetCount: one('SELECT COUNT(*) n FROM datasets WHERE connection_id = ?', c.id).n,
    stats: { ...getConnectionStats(c.id), ...getDatasetStats(c.id) },
    config: withConfig ? maskConfig(c.type, decrypt(c.config_enc)) : undefined,
  };
}

connections.get('/types', requireAnyPerm('connections.view', 'datasets.manage', 'etl.manage'), (_req, res) => res.json({ types: describeConnectors() }));

connections.get('/', requireAnyPerm('connections.view', 'datasets.manage', 'etl.manage'), (req, res) => {
  const list = all('SELECT * FROM connections ORDER BY is_system DESC, name').filter((c) => canUseConnection(req.user, c) || can(req.user, 'connections.view'));
  res.json({ connections: list.map((c) => serialize(c)) });
});

connections.get('/:id', requirePerm('connections.view'), (req, res) => {
  const c = loadConnection(req.params.id);
  res.json({ connection: serialize(c, can(req.user, 'connections.manage') && !c.is_system), access: accessEntries('connection', c.id) });
});

connections.post('/test', requirePerm('connections.manage'), async (req, res) => {
  const { type, config, id } = req.body || {};
  const prev = id ? decrypt(loadConnection(id).config_enc) : {};
  res.json(await testConnection(type, normalizeConfig(type, config, prev)));
});

connections.post('/', requirePerm('connections.manage'), async (req, res) => {
  const { name, type, description, config, readOnly = true, access } = req.body || {};
  if (!String(name || '').trim()) throw badRequest('نام اتصال الزامی است');
  const cfg = normalizeConfig(type, config);
  const r = run('INSERT INTO connections (name, type, description, config_enc, read_only, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    String(name).trim(), type, description || null, encrypt(cfg), readOnly ? 1 : 0, req.user.id);
  const id = Number(r.lastInsertRowid);
  if (access) setAccessEntries('connection', id, access);
  const t = await testConnection(type, cfg);
  run("UPDATE connections SET last_test_status = ?, last_test_at = datetime('now') WHERE id = ?", t.ok ? 'ok' : 'error', id);
  audit(req, 'connection.created', 'connection', id, { name, type });
  res.status(201).json({ connection: serialize(one('SELECT * FROM connections WHERE id = ?', id)), test: t });
});

connections.patch('/:id', requirePerm('connections.manage'), async (req, res) => {
  const c = loadConnection(req.params.id);
  const b = req.body || {};
  let configEnc = c.config_enc;
  if (b.config) {
    if (c.is_system) throw badRequest('تنظیمات اتصال سیستمی قابل تغییر نیست');
    configEnc = encrypt(normalizeConfig(c.type, b.config, decrypt(c.config_enc)));
  }
  if (c.is_system === 2 && b.readOnly === false) throw badRequest('انبار داده سامانه همیشه برای کوئری فقط‌خواندنی است');
  await disposeConnection(c);
  run("UPDATE connections SET name = ?, description = ?, config_enc = ?, read_only = ?, updated_at = datetime('now') WHERE id = ?",
    b.name ? String(b.name).trim() : c.name, b.description !== undefined ? b.description : c.description, configEnc,
    b.readOnly !== undefined ? (b.readOnly ? 1 : 0) : c.read_only, c.id);
  if (b.access) setAccessEntries('connection', c.id, b.access);
  invalidateDatasetCache();
  audit(req, 'connection.updated', 'connection', c.id, { name: b.name || c.name, configChanged: !!b.config });
  res.json({ connection: serialize(one('SELECT * FROM connections WHERE id = ?', c.id)) });
});

connections.delete('/:id', requirePerm('connections.manage'), async (req, res) => {
  const c = loadConnection(req.params.id);
  if (c.is_system) throw badRequest('اتصال‌های سیستمی قابل حذف نیستند');
  const n = one('SELECT COUNT(*) n FROM datasets WHERE connection_id = ?', c.id).n;
  if (n && req.query.force !== '1') throw badRequest(`${n} دیتاست از این اتصال استفاده می‌کنند؛ ابتدا آن‌ها را حذف کنید`);
  await disposeConnection(c);
  run('DELETE FROM connections WHERE id = ?', c.id);
  run("DELETE FROM resource_access WHERE resource_type = 'connection' AND resource_id = ?", c.id);
  audit(req, 'connection.deleted', 'connection', c.id, { name: c.name });
  res.json({ ok: true });
});

connections.post('/:id/test', requirePerm('connections.view'), async (req, res) => {
  const c = loadConnection(req.params.id);
  res.json(await checkConnection(c, 'manual'));
});

connections.get('/:id/schema', requireAnyPerm('connections.view', 'datasets.manage', 'etl.manage'), async (req, res) => {
  const c = loadConnection(req.params.id);
  if (!canUseConnection(req.user, c) && !can(req.user, 'connections.view')) throw forbidden();
  res.json({ schema: await connectionSchema(c) });
});

/** Ad-hoc query console (used by the dataset & pipeline editors). */
connections.post('/:id/query', requireAnyPerm('datasets.manage', 'etl.manage'), async (req, res) => {
  const c = loadConnection(req.params.id);
  if (!canUseConnection(req.user, c)) throw forbidden('به این اتصال دسترسی ندارید');
  const { query, values } = req.body || {};
  const r = await runQuery(c, String(query || ''), values || {}, { maxRows: 1000, meta: reqMeta(req, { source: 'console' }) });
  audit(req, 'connection.query', 'connection', c.id, { query: String(query).slice(0, 500), rows: r.rowCount });
  res.json(r);
});

connections.put('/:id/access', requirePerm('connections.manage'), (req, res) => {
  const c = loadConnection(req.params.id);
  setAccessEntries('connection', c.id, req.body?.entries || []);
  audit(req, 'connection.access_changed', 'connection', c.id, { entries: req.body?.entries });
  res.json({ access: accessEntries('connection', c.id) });
});

export { notFound };

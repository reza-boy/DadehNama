import { Router } from 'express';
import { reqMeta } from '../lib/monitor.js';
import { PERIOD_TYPES, normalizePeriod } from '../etl/jalali.js';
import { one, all, run } from '../store.js';
import { badRequest, forbidden, parseJSON } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm, can } from '../auth/session.js';
import { accessLevel, accessEntries, setAccessEntries } from '../auth/access.js';
import { loadConnection, getConnector } from '../connectors/index.js';
import { extractParamNames } from '../connectors/params.js';
import { loadDataset, executeDataset, invalidateDatasetCache } from '../datasets/service.js';
import { canUseConnection } from './connections.js';

export const datasets = Router();

const PARAM_TYPES = ['text', 'number', 'date', ...PERIOD_TYPES];

export function canUseDataset(user, ds) {
  return can(user, 'datasets.manage') || !!accessLevel(user, 'dataset', ds.id);
}

function serialize(d) {
  const conn = one('SELECT id, name, type FROM connections WHERE id = ?', d.connection_id);
  return {
    id: d.id, name: d.name, description: d.description, connectionId: d.connection_id,
    connection: conn ? { id: conn.id, name: conn.name, type: conn.type, label: getConnector(conn.type).label } : null,
    query: d.query, params: parseJSON(d.params, []), columns: parseJSON(d.columns, []), rlsFilter: d.rls_filter,
    cacheTtl: d.cache_ttl, sourcePipelineId: d.source_pipeline_id, createdAt: d.created_at, updatedAt: d.updated_at,
    usage: one('SELECT COUNT(*) n FROM dashboard_bindings WHERE dataset_id = ?', d.id).n,
  };
}

function cleanParams(params, query, rls) {
  const list = (Array.isArray(params) ? params : []).map((p) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(p?.name || '')) throw badRequest(`نام پارامتر نامعتبر: ${p?.name}`);
    if (p.type && !PARAM_TYPES.includes(p.type)) throw badRequest(`نوع پارامتر نامعتبر: ${p.type}`);
    return { name: p.name, label: p.label || p.name, type: p.type || 'text', multiple: !!p.multiple, required: !!p.required, default: p.default ?? null };
  });
  const declared = new Set(list.map((p) => p.name));
  // Jalali periods add {{p.from}} / {{p.to}} / {{p.end}}.
  for (const p of list) if (PERIOD_TYPES.includes(p.type)) for (const part of ['from', 'to', 'end']) declared.add(`${p.name}.${part}`);
  for (const p of list) {
    if (PERIOD_TYPES.includes(p.type)) {
      if (p.multiple) throw badRequest(`پارامتر دوره شمسی «${p.name}» نمی‌تواند چندمقداری باشد`);
      if (p.default != null && p.default !== '' && !normalizePeriod(p.type, p.default)) throw badRequest(`مقدار پیش‌فرض «${p.name}» معتبر نیست (current، previous یا مقداری مثل 1404-07)`);
    }
  }
  const used = [...extractParamNames(query), ...extractParamNames(rls || '')].filter((n) => !n.startsWith('user.'));
  const missing = used.filter((n) => !declared.has(n));
  if (missing.length) throw badRequest(`پارامترهای استفاده‌شده در کوئری تعریف نشده‌اند: ${[...new Set(missing)].join(', ')}`);
  return list;
}

function validate(b, user) {
  if (!String(b.name || '').trim()) throw badRequest('نام دیتاست الزامی است');
  if (!String(b.query || '').trim()) throw badRequest('کوئری دیتاست الزامی است');
  const conn = loadConnection(b.connectionId);
  if (!canUseConnection(user, conn)) throw forbidden('به این اتصال دسترسی ندارید');
  if (b.rlsFilter && getConnector(conn.type).language !== 'sql') throw badRequest('امنیت سطح سطر فقط برای اتصال‌های SQL قابل تعریف است');
  const ttl = Number(b.cacheTtl ?? 60);
  if (!Number.isFinite(ttl) || ttl < 0 || ttl > 86400) throw badRequest('زمان کش باید بین ۰ تا ۸۶۴۰۰ ثانیه باشد');
  return { conn, params: cleanParams(b.params, b.query, b.rlsFilter), ttl };
}

async function sampleColumns(ds, user) {
  try {
    const r = await executeDataset(ds, {}, user, { useCache: false, meta: { source: 'editor', userId: user?.id, username: user?.username } });
    return r.columns.map((c) => ({ name: c.name, type: c.type }));
  } catch {
    return null;
  }
}

datasets.get('/', requirePerm('datasets.view'), (req, res) => {
  const list = all('SELECT * FROM datasets ORDER BY updated_at DESC').filter((d) => canUseDataset(req.user, d));
  res.json({ datasets: list.map(serialize) });
});

datasets.get('/:id', requirePerm('datasets.view'), (req, res) => {
  const d = one('SELECT * FROM datasets WHERE id = ?', req.params.id);
  if (!d || !canUseDataset(req.user, d)) throw forbidden();
  const usedBy = all('SELECT d.id, d.title FROM dashboards d JOIN dashboard_bindings b ON b.dashboard_id = d.id WHERE b.dataset_id = ?', d.id);
  res.json({ dataset: serialize(d), usedBy, access: accessEntries('dataset', d.id) });
});

/** Run an unsaved dataset definition (editor preview). */
datasets.post('/preview', requirePerm('datasets.manage'), async (req, res) => {
  const b = req.body || {};
  const { params } = validate({ name: 'preview', ...b }, req.user);
  const ds = { id: 0, updated_at: Date.now(), connection_id: Number(b.connectionId), query: b.query, params, rls_filter: b.rlsFilter || null, cache_ttl: 0 };
  res.json(await executeDataset(ds, b.values || {}, req.user, { useCache: false, meta: reqMeta(req, { source: 'editor' }) }));
});

datasets.post('/', requirePerm('datasets.manage'), async (req, res) => {
  const b = req.body || {};
  const { params, ttl } = validate(b, req.user);
  const r = run('INSERT INTO datasets (name, description, connection_id, query, params, rls_filter, cache_ttl, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    String(b.name).trim(), b.description || null, Number(b.connectionId), b.query, JSON.stringify(params), b.rlsFilter?.trim() || null, ttl, req.user.id);
  const id = Number(r.lastInsertRowid);
  const cols = await sampleColumns(loadDataset(id), req.user);
  if (cols) run('UPDATE datasets SET columns = ? WHERE id = ?', JSON.stringify(cols), id);
  if (b.access) setAccessEntries('dataset', id, b.access);
  audit(req, 'dataset.created', 'dataset', id, { name: b.name });
  res.status(201).json({ dataset: serialize(one('SELECT * FROM datasets WHERE id = ?', id)) });
});

datasets.patch('/:id', requirePerm('datasets.manage'), async (req, res) => {
  const d = loadDataset(req.params.id);
  const b = { name: d.name, description: d.description, connectionId: d.connection_id, query: d.query, params: d.params, rlsFilter: d.rls_filter, cacheTtl: d.cache_ttl, ...req.body };
  const { params, ttl } = validate(b, req.user);
  run(`UPDATE datasets SET name = ?, description = ?, connection_id = ?, query = ?, params = ?, rls_filter = ?, cache_ttl = ?, updated_at = datetime('now') WHERE id = ?`,
    String(b.name).trim(), b.description || null, Number(b.connectionId), b.query, JSON.stringify(params), b.rlsFilter?.trim() || null, ttl, d.id);
  const cols = await sampleColumns(loadDataset(d.id), req.user);
  if (cols) run('UPDATE datasets SET columns = ? WHERE id = ?', JSON.stringify(cols), d.id);
  if (req.body.access) setAccessEntries('dataset', d.id, req.body.access);
  invalidateDatasetCache();
  audit(req, 'dataset.updated', 'dataset', d.id, { name: b.name });
  res.json({ dataset: serialize(one('SELECT * FROM datasets WHERE id = ?', d.id)) });
});

datasets.delete('/:id', requirePerm('datasets.manage'), (req, res) => {
  const d = loadDataset(req.params.id);
  const n = one('SELECT COUNT(*) n FROM dashboard_bindings WHERE dataset_id = ?', d.id).n;
  if (n && req.query.force !== '1') throw badRequest(`این دیتاست به ${n} داشبورد متصل است`);
  run('DELETE FROM datasets WHERE id = ?', d.id);
  run("DELETE FROM resource_access WHERE resource_type = 'dataset' AND resource_id = ?", d.id);
  audit(req, 'dataset.deleted', 'dataset', d.id, { name: d.name });
  res.json({ ok: true });
});

datasets.post('/:id/run', requirePerm('datasets.view'), async (req, res) => {
  const d = loadDataset(req.params.id);
  if (!canUseDataset(req.user, d)) throw forbidden();
  res.json(await executeDataset(d, req.body?.values || {}, req.user, { useCache: false, meta: reqMeta(req, { source: 'dataset' }) }));
});

datasets.put('/:id/access', requirePerm('datasets.manage'), (req, res) => {
  const d = loadDataset(req.params.id);
  setAccessEntries('dataset', d.id, req.body?.entries || []);
  audit(req, 'dataset.access_changed', 'dataset', d.id, { entries: req.body?.entries });
  res.json({ access: accessEntries('dataset', d.id) });
});

import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { reqMeta } from '../lib/monitor.js';
import multer from 'multer';
import { config } from '../config.js';
import { one, all, run, tx } from '../store.js';
import { badRequest, forbidden, notFound, parseJSON } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm, can } from '../auth/session.js';
import { groupIndex, ancestry, canViewGroup, groupRef, descendants, announceDashboard, isSteward } from '../lib/groups.js';
import { accessEntries, setAccessEntries } from '../auth/access.js';
import { loadDataset, executeDataset } from '../datasets/service.js';
import { processUpload, writeBundle, versionDir } from '../hosting/upload.js';
import { signHostedUrl } from '../hosting/serve.js';
import { canUseDataset } from './datasets.js';

export const dashboards = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } });

/**
 * Dashboard access:
 *  - dashboards.admin, owner              -> edit
 *  - explicit share (user / role)         -> view | edit  (view-level shares see published dashboards only)
 *  - visibility 'organization' + published -> view (for everyone with dashboards.view)
 */
export function dashboardAccess(user, d) {
  if (!can(user, 'dashboards.view')) return null;
  if (can(user, 'dashboards.admin') || d.owner_id === user.id) return 'edit';
  let level = null;
  const chain = user.groupId ? new Set(ancestry(user.groupId, groupIndex())) : new Set();
  for (const e of accessEntries('dashboard', d.id)) {
    const match = (e.principal_type === 'user' && e.principal_id === user.id) || (e.principal_type === 'role' && user.roleIds.includes(e.principal_id))
      || (e.principal_type === 'group' && chain.has(e.principal_id));
    if (match && (e.level === 'edit' || !level)) level = e.level;
  }
  if (level === 'edit') return 'edit';
  if (d.review_state === 'pending' && (can(user, 'dashboards.approve') || isSteward(user, d.group_id))) return 'review';
  if (d.status !== 'published') return null;
  if (level === 'view' || d.visibility === 'organization') return 'view';
  // filed in a group the user may see (rules inherit down the group tree)
  if (d.group_id && canViewGroup(user, d.group_id)) return 'view';
  return null;
}

export function loadDashboard(id) {
  const d = one('SELECT * FROM dashboards WHERE id = ?', id);
  if (!d) throw notFound('داشبورد یافت نشد');
  return d;
}

function need(user, d, level) {
  const a = dashboardAccess(user, d);
  if (!a || (level === 'edit' && a !== 'edit')) throw forbidden('به این داشبورد دسترسی ندارید');
  return a;
}

export function currentVersion(d, version) {
  const v = one('SELECT * FROM dashboard_versions WHERE dashboard_id = ? AND version = ?', d.id, version ?? d.current_version);
  if (!v) throw notFound('نسخه داشبورد یافت نشد');
  return { ...v, manifest: parseJSON(v.manifest, { datasets: [], filters: [] }), warnings: parseJSON(v.warnings, []), files: parseJSON(v.files, []) };
}

function bindingMap(dashboardId) {
  return Object.fromEntries(all('SELECT dataset_key, dataset_id FROM dashboard_bindings WHERE dashboard_id = ?', dashboardId).map((b) => [b.dataset_key, b.dataset_id]));
}

/** Compare each manifest dataset slot with the bound dataset (columns + params). */
export function checkBindings(d, manifest) {
  const map = bindingMap(d.id);
  return manifest.datasets.map((slot) => {
    const id = map[slot.key];
    if (!id) return { key: slot.key, label: slot.label, status: 'unbound', datasetId: null, missingColumns: [], missingParams: [] };
    const ds = one('SELECT * FROM datasets WHERE id = ?', id);
    if (!ds) return { key: slot.key, label: slot.label, status: 'unbound', datasetId: null, missingColumns: [], missingParams: [] };
    const cols = new Set(parseJSON(ds.columns, []).map((c) => c.name));
    const params = new Set(parseJSON(ds.params, []).map((p) => p.name));
    const missingColumns = cols.size ? slot.columns.map((c) => c.name).filter((c) => !cols.has(c)) : [];
    const missingParams = slot.params.filter((p) => !params.has(p));
    return {
      key: slot.key, label: slot.label, datasetId: id, datasetName: ds.name,
      status: missingColumns.length ? 'mismatch' : missingParams.length ? 'warning' : 'ok',
      missingColumns, missingParams,
    };
  });
}

export function serialize(d, user, { detail = false } = {}) {
  const owner = one('SELECT id, full_name AS fullName, username FROM users WHERE id = ?', d.owner_id);
  const v = d.current_version ? one('SELECT version, has_thumbnail, manifest, created_at FROM dashboard_versions WHERE dashboard_id = ? AND version = ?', d.id, d.current_version) : null;
  const manifest = v ? parseJSON(v.manifest, { datasets: [], filters: [] }) : { datasets: [], filters: [] };
  const access = dashboardAccess(user, d);
  const out = {
    id: d.id, title: d.title, description: d.description, category: d.category, tags: parseJSON(d.tags, []),
    status: d.status, visibility: d.visibility, currentVersion: d.current_version, refreshInterval: d.refresh_interval,
    viewCount: d.view_count, publishedAt: d.published_at, createdAt: d.created_at, updatedAt: d.updated_at,
    owner, access, hasThumbnail: !!v?.has_thumbnail,
    group: groupRef(d.group_id), origin: d.origin, reviewState: d.review_state, reviewNote: d.review_note, publishedVersion: d.published_version, submittedAt: d.submitted_at,
    favorite: !!one('SELECT 1 x FROM favorites WHERE user_id = ? AND dashboard_id = ?', user.id, d.id),
    datasetCount: manifest.datasets.length,
    boundCount: Object.keys(bindingMap(d.id)).filter((k) => manifest.datasets.some((s) => s.key === k)).length,
  };
  if (detail) {
    out.manifest = manifest;
    out.versions = all(`SELECT v.version, v.size, v.notes, v.created_at AS createdAt, v.warnings, u.full_name AS uploadedBy
      FROM dashboard_versions v LEFT JOIN users u ON u.id = v.uploaded_by WHERE v.dashboard_id = ? ORDER BY v.version DESC`, d.id)
      .map((x) => ({ ...x, warnings: parseJSON(x.warnings, []) }));
    out.bindings = v ? checkBindings(d, manifest) : [];
    out.shares = access === 'edit' ? accessEntries('dashboard', d.id) : undefined;
  }
  return out;
}

export function storeVersion(d, bundle, userId, notes) {
  const version = (one('SELECT MAX(version) v FROM dashboard_versions WHERE dashboard_id = ?', d.id).v || 0) + 1;
  const files = writeBundle(d.id, version, bundle);
  run('INSERT INTO dashboard_versions (dashboard_id, version, manifest, entry, files, size, warnings, has_thumbnail, notes, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    d.id, version, JSON.stringify(bundle.manifest), bundle.entry, JSON.stringify(files), bundle.size, JSON.stringify(bundle.warnings), bundle.hasThumbnail ? 1 : 0, notes || null, userId);
  return version;
}

/** After a new version: keep it published only if every dataset slot is still bound. */
export function afterVersionChange(d, version) {
  const v = currentVersion(d, version);
  const unbound = checkBindings(d, v.manifest).filter((b) => b.status === 'unbound' || b.status === 'mismatch');
  // studio dashboards keep serving their approved version, so a work-in-progress version never unpublishes them
  const status = d.status === 'published' && unbound.length && d.origin !== 'studio' ? 'draft' : d.status;
  run("UPDATE dashboards SET current_version = ?, status = ?, refresh_interval = COALESCE(NULLIF(?, 0), refresh_interval), updated_at = datetime('now') WHERE id = ?",
    version, status, v.manifest.refreshInterval || 0, d.id);
  return { unpublished: status !== d.status };
}

function cleanTags(t) {
  const list = Array.isArray(t) ? t : String(t || '').split(',');
  return list.map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
}

// ---------------------------------------------------------------- list / create
dashboards.get('/', requirePerm('dashboards.view'), (req, res) => {
  let list = all('SELECT * FROM dashboards ORDER BY updated_at DESC').filter((d) => dashboardAccess(req.user, d));
  // ?group=<id>: that section and its sub-sections; ?group=none: not filed anywhere
  if (req.query.group === 'none') list = list.filter((d) => !d.group_id);
  else if (req.query.group) {
    const gid = Number(req.query.group);
    const ids = new Set([gid, ...descendants(gid)]);
    list = list.filter((d) => ids.has(d.group_id));
  }
  res.json({ dashboards: list.map((d) => serialize(d, req.user)), categories: [...new Set(list.map((d) => d.category).filter(Boolean))] });
});

dashboards.post('/', requirePerm('dashboards.upload'), upload.single('file'), (req, res) => {
  if (!req.file) throw badRequest('فایل داشبورد ارسال نشده است');
  const bundle = processUpload(req.file.buffer, req.file.originalname);
  const title = String(req.body.title || bundle.manifest.name || path.parse(req.file.originalname).name).trim().slice(0, 200);
  const groupId = req.body.groupId ? Number(req.body.groupId) : req.user.groupId || null;
  if (groupId && !one('SELECT id FROM groups WHERE id = ?', groupId)) throw badRequest('گروه انتخاب‌شده وجود ندارد');
  const id = tx(() => Number(run('INSERT INTO dashboards (title, description, category, tags, owner_id, visibility, group_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    title, req.body.description || bundle.manifest.description || null, req.body.category || null, JSON.stringify(cleanTags(req.body.tags)), req.user.id,
    req.body.visibility === 'organization' ? 'organization' : 'private', groupId).lastInsertRowid));
  const d = loadDashboard(id);
  const version = storeVersion(d, bundle, req.user.id, req.body.notes || 'نسخه اولیه');
  afterVersionChange(d, version);
  audit(req, 'dashboard.created', 'dashboard', id, { title, version, files: Object.keys(bundle.files).length });
  res.status(201).json({ dashboard: serialize(loadDashboard(id), req.user, { detail: true }), warnings: bundle.warnings });
});

// ---------------------------------------------------------------- detail / meta
dashboards.get('/:id', requirePerm('dashboards.view'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'view');
  res.json({ dashboard: serialize(d, req.user, { detail: true }) });
});

dashboards.patch('/:id', requirePerm('dashboards.view'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'edit');
  const b = req.body || {};
  if (b.title !== undefined && !String(b.title).trim()) throw badRequest('عنوان الزامی است');
  if (b.groupId !== undefined) {
    const gid = b.groupId ? Number(b.groupId) : null;
    if (gid && !one('SELECT id FROM groups WHERE id = ?', gid)) throw badRequest('گروه انتخاب‌شده وجود ندارد');
    run("UPDATE dashboards SET group_id = ?, updated_at = datetime('now') WHERE id = ?", gid, d.id);
    audit(req, 'dashboard.moved', 'dashboard', d.id, { from: d.group_id, to: gid });
  }
  run(`UPDATE dashboards SET title = ?, description = ?, category = ?, tags = ?, visibility = ?, refresh_interval = ?, updated_at = datetime('now') WHERE id = ?`,
    b.title !== undefined ? String(b.title).trim().slice(0, 200) : d.title,
    b.description !== undefined ? b.description : d.description,
    b.category !== undefined ? (b.category || null) : d.category,
    b.tags !== undefined ? JSON.stringify(cleanTags(b.tags)) : d.tags,
    b.visibility !== undefined ? (b.visibility === 'organization' ? 'organization' : 'private') : d.visibility,
    b.refreshInterval !== undefined ? Math.max(0, Number(b.refreshInterval) || 0) : d.refresh_interval,
    d.id);
  audit(req, 'dashboard.updated', 'dashboard', d.id, { fields: Object.keys(b) });
  res.json({ dashboard: serialize(loadDashboard(d.id), req.user, { detail: true }) });
});

dashboards.delete('/:id', requirePerm('dashboards.delete'), (req, res) => {
  const d = loadDashboard(req.params.id);
  if (d.owner_id !== req.user.id && !can(req.user, 'dashboards.admin')) throw forbidden('فقط مالک یا مدیر می‌تواند داشبورد را حذف کند');
  run('DELETE FROM dashboards WHERE id = ?', d.id);
  run("DELETE FROM resource_access WHERE resource_type = 'dashboard' AND resource_id = ?", d.id);
  fs.rmSync(path.join(config.dashboardsDir, String(d.id)), { recursive: true, force: true });
  audit(req, 'dashboard.deleted', 'dashboard', d.id, { title: d.title });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- versions
dashboards.post('/:id/versions', requirePerm('dashboards.upload'), upload.single('file'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'edit');
  if (!req.file) throw badRequest('فایل داشبورد ارسال نشده است');
  const bundle = processUpload(req.file.buffer, req.file.originalname);
  const version = storeVersion(d, bundle, req.user.id, req.body.notes);
  const r = afterVersionChange(d, version);
  audit(req, 'dashboard.version_uploaded', 'dashboard', d.id, { version });
  res.status(201).json({ dashboard: serialize(loadDashboard(d.id), req.user, { detail: true }), warnings: bundle.warnings, unpublished: r.unpublished });
});

dashboards.post('/:id/rollback', requirePerm('dashboards.upload'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'edit');
  const version = Number(req.body?.version);
  currentVersion(d, version);
  const r = afterVersionChange(d, version);
  audit(req, 'dashboard.rollback', 'dashboard', d.id, { from: d.current_version, to: version });
  res.json({ dashboard: serialize(loadDashboard(d.id), req.user, { detail: true }), unpublished: r.unpublished });
});

// ---------------------------------------------------------------- binding / publish / shares
dashboards.put('/:id/bindings', requirePerm('dashboards.bind'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'edit');
  const v = currentVersion(d);
  const input = req.body?.bindings || {};
  const keys = new Set(v.manifest.datasets.map((s) => s.key));
  tx(() => {
    for (const [key, datasetId] of Object.entries(input)) {
      if (!keys.has(key)) throw badRequest(`اسلات «${key}» در Manifest تعریف نشده است`);
      if (!datasetId) { run('DELETE FROM dashboard_bindings WHERE dashboard_id = ? AND dataset_key = ?', d.id, key); continue; }
      const ds = loadDataset(datasetId);
      if (!canUseDataset(req.user, ds)) throw forbidden(`به دیتاست «${ds.name}» دسترسی ندارید`);
      run('INSERT INTO dashboard_bindings (dashboard_id, dataset_key, dataset_id) VALUES (?, ?, ?) ON CONFLICT(dashboard_id, dataset_key) DO UPDATE SET dataset_id = excluded.dataset_id', d.id, key, ds.id);
    }
  });
  run("UPDATE dashboards SET updated_at = datetime('now') WHERE id = ?", d.id);
  audit(req, 'dashboard.bound', 'dashboard', d.id, { bindings: input });
  res.json({ bindings: checkBindings(d, v.manifest) });
});

dashboards.post('/:id/publish', requirePerm('dashboards.publish'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'edit');
  if (!d.current_version) throw badRequest('داشبورد هیچ نسخه‌ای ندارد');
  if (d.origin === 'studio' && !can(req.user, 'dashboards.approve')) throw forbidden('داشبوردهای استودیو پس از تایید مدیر منتشر می‌شوند؛ از «ارسال برای انتشار» استفاده کنید');
  const problems = checkBindings(d, currentVersion(d).manifest).filter((b) => b.status === 'unbound' || b.status === 'mismatch');
  if (problems.length) throw badRequest(`قبل از انتشار همه دیتاست‌ها را متصل کنید: ${problems.map((p) => p.label).join('، ')}`);
  run("UPDATE dashboards SET status = 'published', published_version = current_version, review_state = NULL, published_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", d.id);
  audit(req, 'dashboard.published', 'dashboard', d.id, { version: d.current_version });
  if (d.status !== 'published') announceDashboard(loadDashboard(d.id));
  res.json({ dashboard: serialize(loadDashboard(d.id), req.user, { detail: true }) });
});

dashboards.post('/:id/unpublish', requirePerm('dashboards.publish'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'edit');
  run("UPDATE dashboards SET status = 'draft', updated_at = datetime('now') WHERE id = ?", d.id);
  audit(req, 'dashboard.unpublished', 'dashboard', d.id);
  res.json({ dashboard: serialize(loadDashboard(d.id), req.user, { detail: true }) });
});

dashboards.put('/:id/shares', requirePerm('dashboards.view'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'edit');
  setAccessEntries('dashboard', d.id, req.body?.entries || []);
  audit(req, 'dashboard.shared', 'dashboard', d.id, { entries: req.body?.entries });
  res.json({ shares: accessEntries('dashboard', d.id) });
});

dashboards.post('/:id/favorite', requirePerm('dashboards.view'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'view');
  const exists = one('SELECT 1 x FROM favorites WHERE user_id = ? AND dashboard_id = ?', req.user.id, d.id);
  if (exists) run('DELETE FROM favorites WHERE user_id = ? AND dashboard_id = ?', req.user.id, d.id);
  else run('INSERT INTO favorites (user_id, dashboard_id) VALUES (?, ?)', req.user.id, d.id);
  res.json({ favorite: !exists });
});

dashboards.get('/:id/thumbnail', requirePerm('dashboards.view'), (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'view');
  const file = path.join(versionDir(d.id, d.current_version), 'thumbnail.png');
  if (!fs.existsSync(file)) throw notFound();
  res.set('Cache-Control', 'private, max-age=600').sendFile(file);
});

// ---------------------------------------------------------------- viewer + data bridge
dashboards.get('/:id/view', requirePerm('dashboards.view'), (req, res) => {
  const d = loadDashboard(req.params.id);
  const access = need(req.user, d, 'view');
  // Studio dashboards: viewers always get the approved version; editors and reviewers can preview newer ones.
  const canPreview = access === 'edit' || access === 'review';
  const live = d.origin === 'studio' && d.published_version ? d.published_version : d.current_version;
  const version = req.query.version && canPreview ? Number(req.query.version) : canPreview ? d.current_version : live;
  const v = currentVersion(d, version);
  if (!req.query.version) {
    run('UPDATE dashboards SET view_count = view_count + 1 WHERE id = ?', d.id);
    audit(req, 'dashboard.viewed', 'dashboard', d.id, { version });
  }
  res.json({
    url: signHostedUrl(d.id, version, req.user.id),
    dashboard: { id: d.id, title: d.title, version, status: d.status, refreshInterval: d.refresh_interval, access },
    manifest: v.manifest,
  });
});

/** The only data path for uploaded dashboards (called by the viewer on behalf of the SDK). */
dashboards.post('/:id/data', requirePerm('dashboards.view'), async (req, res) => {
  const d = loadDashboard(req.params.id);
  need(req.user, d, 'view');
  const key = String(req.body?.key || '');
  const map = bindingMap(d.id);
  if (!map[key]) throw badRequest(`دیتاست «${key}» برای این داشبورد متصل نشده است`);
  const ds = loadDataset(map[key]);
  // Only forward values for parameters the dataset declares.
  const input = req.body?.params || {};
  const params = Object.fromEntries(ds.params.filter((p) => p.name in input).map((p) => [p.name, input[p.name]]));
  const r = await executeDataset(ds, params, req.user, { meta: reqMeta(req, { source: 'dashboard', dashboardId: d.id, datasetKey: key }) });
  res.json({ columns: r.columns, rows: r.rows, rowCount: r.rowCount, truncated: r.truncated, cached: r.cached, durationMs: r.durationMs });
});

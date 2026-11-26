import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { one, all, run, tx } from '../store.js';
import { badRequest, forbidden, parseJSON } from '../lib/http.js';
import { audit, notify } from '../lib/audit.js';
import { requirePerm, requireAnyPerm, can } from '../auth/session.js';
import { reqMeta } from '../lib/monitor.js';
import { loadDataset, executeDataset } from '../datasets/service.js';
import { canUseDataset } from './datasets.js';
import { processUpload, versionDir } from '../hosting/upload.js';
import { loadDashboard, currentVersion, serialize, storeVersion, afterVersionChange, dashboardAccess, checkBindings } from './dashboards.js';
import { generateDashboard, aiStatus } from '../ai/index.js';
import { announceDashboard, isSteward, stewardGroups, groupIndex, descendants } from '../lib/groups.js';

/**
 * Dashboard studio: a user picks datasets they may use, the AI (or the built-in template)
 * writes the dashboard, the user previews it on live data, edits it, and sends it for
 * publishing. Someone with dashboards.approve reviews and publishes it.
 */
export const studio = Router();
studio.use(requirePerm('dashboards.view')); // building needs studio.use; reviewing needs approve rights or section supervision
const builder = requirePerm('studio.use');

const keyOf = (datasetId) => `d${datasetId}`;
const MAX_DATASETS = 12;
const MAX_HTML = 1024 * 1024;

function studioMeta(d) { return parseJSON(d.studio, { datasetIds: [] }); }

function loadOwnStudio(user, id) {
  const d = loadDashboard(id);
  if (d.origin !== 'studio') throw badRequest('این داشبورد در استودیو ساخته نشده است');
  if (dashboardAccess(user, d) !== 'edit') throw forbidden('به این داشبورد دسترسی ویرایش ندارید');
  return d;
}

/** Columns, row count and a few rows of each dataset, run as the user (so RLS applies). */
async function profileDatasets(ids, req) {
  const out = [];
  for (const id of ids) {
    const ds = loadDataset(id);
    if (!canUseDataset(req.user, ds)) throw forbidden(`به دیتاست «${ds.name}» دسترسی ندارید`);
    let columns = ds.columns || [];
    let sample = [];
    let rowCount = null;
    try {
      const r = await executeDataset(ds, {}, req.user, { meta: reqMeta(req, { source: 'studio' }) });
      columns = r.columns?.length ? r.columns : columns;
      sample = r.rows.slice(0, 5);
      rowCount = r.rowCount;
    } catch { /* required params without defaults etc.: fall back to stored columns */ }
    out.push({ id: ds.id, key: keyOf(ds.id), name: ds.name, description: ds.description, params: ds.params, columns, sample, rowCount });
  }
  return out;
}

function sourceOf(d, version = d.current_version) {
  if (!version) return '';
  const v = currentVersion(d, version);
  const file = path.join(versionDir(d.id, version), v.entry || 'index.html');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

/** Save HTML as a new version and bind every selected dataset whose key the manifest uses. */
function saveVersion(req, d, html, notes) {
  if (Buffer.byteLength(html) > MAX_HTML) throw badRequest('حجم فایل داشبورد بیش از ۱ مگابایت است');
  const bundle = processUpload(Buffer.from(html, 'utf8'), 'index.html');
  if (!bundle.manifest.datasets.length) throw badRequest('Manifest داشبورد پیدا نشد یا هیچ دیتاستی تعریف نکرده است (<script type="application/prism-manifest">)');
  const allowed = new Set(studioMeta(d).datasetIds.map(keyOf));
  const unknown = bundle.manifest.datasets.map((x) => x.key).filter((k) => !allowed.has(k));
  if (unknown.length) throw badRequest(`کلید دیتاست ناشناخته در Manifest: ${unknown.join('، ')} — کلیدهای مجاز: ${[...allowed].join('، ')}`);
  const version = storeVersion(d, bundle, req.user.id, String(notes || '').slice(0, 300) || null);
  const keys = new Set(bundle.manifest.datasets.map((s) => s.key));
  tx(() => {
    for (const id of studioMeta(d).datasetIds) {
      if (keys.has(keyOf(id))) run('INSERT INTO dashboard_bindings (dashboard_id, dataset_key, dataset_id) VALUES (?, ?, ?) ON CONFLICT(dashboard_id, dataset_key) DO UPDATE SET dataset_id = excluded.dataset_id', d.id, keyOf(id), id);
    }
  });
  afterVersionChange(loadDashboard(d.id), version);
  // a new version needs a fresh review
  run("UPDATE dashboards SET review_state = CASE WHEN review_state = 'pending' THEN NULL ELSE review_state END, updated_at = datetime('now') WHERE id = ?", d.id);
  return { version, warnings: bundle.warnings };
}

function logStep(d, user, kind, { prompt = null, provider = null, note = null, version = null } = {}) {
  run('INSERT INTO studio_prompts (dashboard_id, user_id, kind, prompt, provider, note, version) VALUES (?, ?, ?, ?, ?, ?, ?)', d.id, user.id, kind, prompt, provider, note, version);
}

function detail(d, user) {
  d = loadDashboard(d.id);
  const meta = studioMeta(d);
  const v = d.current_version ? currentVersion(d) : null;
  return {
    dashboard: serialize(d, user, { detail: true }),
    source: sourceOf(d),
    warnings: v?.warnings || [],
    datasetIds: meta.datasetIds,
    datasets: meta.datasetIds.map((id) => one('SELECT id, name, description FROM datasets WHERE id = ?', id)).filter(Boolean).map((x) => ({ ...x, key: keyOf(x.id) })),
    history: all(`SELECT p.id, p.kind, p.prompt, p.provider, p.note, p.version, p.created_at AS createdAt, u.full_name AS user
      FROM studio_prompts p LEFT JOIN users u ON u.id = p.user_id WHERE p.dashboard_id = ? ORDER BY p.id DESC LIMIT 100`, d.id),
    ai: aiStatus(),
  };
}

function cleanIds(list) {
  const ids = [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw badRequest('حداقل یک دیتاست انتخاب کنید');
  if (ids.length > MAX_DATASETS) throw badRequest(`حداکثر ${MAX_DATASETS} دیتاست قابل انتخاب است`);
  return ids;
}

/** Global approvers, or the data supervisor (ناظر داده) of the dashboard's section. */
export function canApprove(user, d) {
  return can(user, 'dashboards.approve') || isSteward(user, d.group_id);
}

function approvers() {
  return all(`SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
    WHERE u.status = 'active' AND r.permissions LIKE '%"dashboards.approve"%'`).map((r) => r.id);
}

// ---------------------------------------------------------------- overview
studio.get('/status', (req, res) => {
  const index = groupIndex();
  const mine = new Set(stewardGroups(req.user, index).flatMap((g) => [g, ...descendants(g, index)]));
  const pendingRows = all("SELECT group_id FROM dashboards WHERE review_state = 'pending'").filter((d) => can(req.user, 'dashboards.approve') || mine.has(d.group_id));
  res.json({ ai: aiStatus(), canApprove: can(req.user, 'dashboards.approve') || mine.size > 0, pending: pendingRows.length });
});

studio.get('/datasets', builder, (req, res) => {
  const list = all('SELECT d.id, d.name, d.description, d.columns, c.name AS connection FROM datasets d LEFT JOIN connections c ON c.id = d.connection_id ORDER BY d.name')
    .filter((d) => canUseDataset(req.user, d))
    .map((d) => ({ id: d.id, name: d.name, description: d.description, connection: d.connection, columns: parseJSON(d.columns, []).map((c) => c.name) }));
  res.json({ datasets: list });
});

studio.get('/projects', builder, (req, res) => {
  const rows = all("SELECT * FROM dashboards WHERE origin = 'studio' AND owner_id = ? ORDER BY updated_at DESC", req.user.id);
  res.json({ projects: rows.map((d) => serialize(d, req.user)) });
});

// ---------------------------------------------------------------- build
studio.post('/projects', builder, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 200);
  if (!title) throw badRequest('عنوان داشبورد را وارد کنید');
  const ids = cleanIds(req.body?.datasetIds);
  const prompt = String(req.body?.prompt || '').trim().slice(0, 4000);
  const datasets = await profileDatasets(ids, req);
  const gen = await generateDashboard({ title, prompt, datasets, currentHtml: null });
  const id = Number(run("INSERT INTO dashboards (title, description, owner_id, visibility, origin, studio, group_id) VALUES (?, ?, ?, 'private', 'studio', ?, ?)",
    title, String(req.body?.description || '').slice(0, 2000) || null, req.user.id, JSON.stringify({ datasetIds: ids }), req.user.groupId || null).lastInsertRowid);
  const d = loadDashboard(id);
  const { version } = saveVersion(req, d, gen.html, prompt || 'ساخت اولیه');
  logStep(d, req.user, 'generate', { prompt, provider: gen.provider, note: gen.note, version });
  audit(req, 'studio.created', 'dashboard', id, { title, datasets: ids, provider: gen.provider });
  res.status(201).json({ ...detail(d, req.user), note: gen.note });
});

studio.get('/projects/:id', (req, res) => {
  const d = loadDashboard(req.params.id);
  if (d.origin !== 'studio') throw badRequest('این داشبورد در استودیو ساخته نشده است');
  const a = dashboardAccess(req.user, d);
  if (a !== 'edit' && a !== 'review') throw forbidden('به این داشبورد دسترسی ندارید');
  res.json(detail(d, req.user));
});

studio.post('/projects/:id/generate', builder, async (req, res) => {
  const d = loadOwnStudio(req.user, req.params.id);
  const prompt = String(req.body?.prompt || '').trim().slice(0, 4000);
  if (!prompt) throw badRequest('بنویسید چه تغییری می‌خواهید');
  const datasets = await profileDatasets(studioMeta(d).datasetIds, req);
  const gen = await generateDashboard({ title: d.title, prompt, datasets, currentHtml: req.body?.fresh ? null : sourceOf(d) });
  const { version, warnings } = saveVersion(req, d, gen.html, prompt);
  logStep(d, req.user, 'generate', { prompt, provider: gen.provider, note: gen.note, version });
  audit(req, 'studio.generated', 'dashboard', d.id, { version, provider: gen.provider });
  res.json({ ...detail(d, req.user), note: gen.note, newWarnings: warnings });
});

studio.put('/projects/:id/source', builder, (req, res) => {
  const d = loadOwnStudio(req.user, req.params.id);
  const html = String(req.body?.html || '');
  if (!html.trim()) throw badRequest('کد داشبورد خالی است');
  const { version } = saveVersion(req, d, html, req.body?.notes || 'ویرایش دستی کد');
  logStep(d, req.user, 'edit', { note: req.body?.notes || 'ویرایش دستی کد', version });
  audit(req, 'studio.edited', 'dashboard', d.id, { version });
  res.json(detail(d, req.user));
});

studio.put('/projects/:id/datasets', builder, async (req, res) => {
  const d = loadOwnStudio(req.user, req.params.id);
  const ids = cleanIds(req.body?.datasetIds);
  await profileDatasets(ids, req); // access check
  run("UPDATE dashboards SET studio = ?, updated_at = datetime('now') WHERE id = ?", JSON.stringify({ ...studioMeta(d), datasetIds: ids }), d.id);
  logStep(d, req.user, 'datasets', { note: `دیتاست‌ها: ${ids.map((i) => one('SELECT name FROM datasets WHERE id = ?', i)?.name).join('، ')}` });
  res.json(detail(d, req.user));
});

studio.post('/projects/:id/restore', builder, (req, res) => {
  const d = loadOwnStudio(req.user, req.params.id);
  const html = sourceOf(d, Number(req.body?.version));
  if (!html) throw badRequest('نسخه یافت نشد');
  const { version } = saveVersion(req, d, html, `بازگشت به نسخه ${req.body.version}`);
  logStep(d, req.user, 'restore', { note: `بازگشت به نسخه ${req.body.version}`, version });
  res.json(detail(d, req.user));
});

// ---------------------------------------------------------------- review workflow
studio.post('/projects/:id/submit', builder, (req, res) => {
  const d = loadOwnStudio(req.user, req.params.id);
  if (!d.current_version) throw badRequest('داشبورد هنوز نسخه‌ای ندارد');
  if (d.origin === 'studio' && d.published_version === d.current_version && d.status === 'published') throw badRequest('این نسخه قبلاً منتشر شده است؛ پس از تغییر دوباره ارسال کنید');
  const problems = checkBindings(d, currentVersion(d).manifest).filter((b) => b.status === 'unbound' || b.status === 'mismatch');
  if (problems.length) throw badRequest(`داده این بخش‌ها وصل نیست: ${problems.map((p) => p.label).join('، ')}`);
  const message = String(req.body?.message || '').trim().slice(0, 1000) || null;
  const visibility = req.body?.visibility === 'organization' ? 'organization' : 'private';
  const groupId = req.body?.groupId ? Number(req.body.groupId) : d.group_id;
  if (groupId && !one('SELECT id FROM groups WHERE id = ?', groupId)) throw badRequest('گروه انتخاب‌شده وجود ندارد');
  run("UPDATE dashboards SET review_state = 'pending', review_note = NULL, submitted_at = datetime('now'), submitted_by = ?, visibility = ?, group_id = ?, updated_at = datetime('now') WHERE id = ?", req.user.id, visibility, groupId || null, d.id);
  logStep(d, req.user, 'submit', { note: message, version: d.current_version });
  const sectionSupervisors = all("SELECT id FROM users WHERE status = 'active'").map((u) => u.id).filter((uid) => {
    const ctx = { id: uid, roleIds: all('SELECT role_id FROM user_roles WHERE user_id = ?', uid).map((r) => r.role_id), groupId: one('SELECT group_id FROM users WHERE id = ?', uid).group_id };
    return isSteward(ctx, d.group_id);
  });
  for (const uid of new Set([...approvers(), ...sectionSupervisors])) if (uid !== req.user.id) notify(uid, 'info', `درخواست انتشار: «${d.title}»`, `${req.user.fullName} داشبورد را برای انتشار فرستاده است.${message ? ` توضیح: ${message}` : ''}`, `/studio/${d.id}`);
  audit(req, 'studio.submitted', 'dashboard', d.id, { version: d.current_version, visibility });
  res.json(detail(d, req.user));
});

studio.post('/projects/:id/withdraw', builder, (req, res) => {
  const d = loadOwnStudio(req.user, req.params.id);
  run("UPDATE dashboards SET review_state = NULL, updated_at = datetime('now') WHERE id = ? AND review_state = 'pending'", d.id);
  logStep(d, req.user, 'withdraw', { version: d.current_version });
  res.json(detail(d, req.user));
});

studio.get('/reviews', (req, res) => {
  let rows = all("SELECT * FROM dashboards WHERE review_state = 'pending' ORDER BY submitted_at");
  if (!can(req.user, 'dashboards.approve')) {
    const index = groupIndex();
    const mine = new Set(stewardGroups(req.user, index).flatMap((g) => [g, ...descendants(g, index)]));
    rows = rows.filter((d) => mine.has(d.group_id));
  }
  res.json({ reviews: rows.map((d) => ({ ...serialize(d, req.user), submittedBy: one('SELECT full_name AS fullName, username FROM users WHERE id = ?', d.submitted_by) })) });
});

function loadPending(id) {
  const d = loadDashboard(id);
  if (d.review_state !== 'pending') throw badRequest('این داشبورد در انتظار تایید نیست');
  return d;
}

studio.post('/projects/:id/approve', (req, res) => {
  const d = loadPending(req.params.id);
  if (!canApprove(req.user, d)) throw forbidden('تایید انتشار با ناظر داده همین بخش یا تاییدکننده انتشار است');
  const problems = checkBindings(d, currentVersion(d).manifest).filter((b) => b.status === 'unbound' || b.status === 'mismatch');
  if (problems.length) throw badRequest(`داده این بخش‌ها وصل نیست: ${problems.map((p) => p.label).join('، ')}`);
  const note = String(req.body?.note || '').trim().slice(0, 1000) || null;
  if (req.body?.groupId !== undefined) {
    const gid = req.body.groupId ? Number(req.body.groupId) : null;
    if (gid && !one('SELECT id FROM groups WHERE id = ?', gid)) throw badRequest('گروه انتخاب‌شده وجود ندارد');
    run('UPDATE dashboards SET group_id = ? WHERE id = ?', gid, d.id);
  }
  run(`UPDATE dashboards SET status = 'published', published_version = current_version, review_state = NULL, review_note = ?,
       reviewed_at = datetime('now'), reviewed_by = ?, published_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`, note, req.user.id, d.id);
  logStep(d, req.user, 'approve', { note, version: d.current_version });
  notify(d.owner_id, 'success', `داشبورد «${d.title}» منتشر شد`, note ? `نظر بررسی‌کننده: ${note}` : 'درخواست انتشار شما تایید شد.', `/d/${d.id}`);
  audit(req, 'studio.approved', 'dashboard', d.id, { version: d.current_version });
  if (d.status !== 'published') announceDashboard(loadDashboard(d.id));
  res.json(detail(d, req.user));
});

studio.post('/projects/:id/reject', (req, res) => {
  const d = loadPending(req.params.id);
  if (!canApprove(req.user, d)) throw forbidden('تایید انتشار با ناظر داده همین بخش یا تاییدکننده انتشار است');
  const note = String(req.body?.note || '').trim().slice(0, 1000);
  if (!note) throw badRequest('دلیل رد درخواست را بنویسید تا سازنده بتواند اصلاح کند');
  run("UPDATE dashboards SET review_state = 'rejected', review_note = ?, reviewed_at = datetime('now'), reviewed_by = ?, updated_at = datetime('now') WHERE id = ?", note, req.user.id, d.id);
  logStep(d, req.user, 'reject', { note, version: d.current_version });
  notify(d.owner_id, 'warning', `درخواست انتشار «${d.title}» نیاز به اصلاح دارد`, note, `/studio/${d.id}`);
  audit(req, 'studio.rejected', 'dashboard', d.id, { version: d.current_version });
  res.json(detail(d, req.user));
});

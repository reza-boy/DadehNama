import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { one, all, run } from '../store.js';
import { badRequest, notFound, forbidden, parseJSON } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm, requireAnyPerm } from '../auth/session.js';
import { loadConnection, runQuery } from '../connectors/index.js';
import { STEP_TYPES } from '../etl/steps.js';
import { FUNCTION_NAMES } from '../etl/expr.js';
import { readFileRows } from '../etl/extract.js';
import { inferColumns } from '../connectors/sqlwriter.js';
import { loadPipeline, validateDefinition, previewPipeline, startRun, schedulePipeline, unschedulePipeline, isValidSchedule, nextRunAt } from '../etl/runner.js';
import { canUseConnection } from './connections.js';
import { canUseDataset } from './datasets.js';
import { loadDataset } from '../datasets/service.js';
import { can } from '../auth/session.js';

export const etl = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024, files: 1 } });

function serialize(p, withDef = true) {
  const last = one('SELECT id, status, started_at, finished_at, rows_loaded, error FROM pipeline_runs WHERE pipeline_id = ? ORDER BY id DESC LIMIT 1', p.id);
  return {
    id: p.id, name: p.name, description: p.description, schedule: p.schedule, enabled: !!p.enabled,
    dependsOn: parseJSON(p.depends_on, []), retries: p.retries, state: parseJSON(p.state, {}),
    lastStatus: p.last_status, lastRunAt: p.last_run_at, createdAt: p.created_at, updatedAt: p.updated_at,
    definition: withDef ? parseJSON(p.definition, {}) : undefined,
    lastRun: last || null,
    datasetId: one('SELECT id FROM datasets WHERE source_pipeline_id = ?', p.id)?.id ?? null,
    nextRunAt: p.enabled ? nextRunAt(p.id) : null,
  };
}

/**
 * Check that every connection and dataset referenced in a definition is usable by this user.
 * Pipelines run unattended with full access, so a dataset protected by row-level security may only
 * be used as a source by someone who may bypass RLS — otherwise ETL would copy protected rows
 * into an unprotected warehouse table.
 */
function assertSources(def, user) {
  const ids = [];
  const datasetIds = [];
  const visit = (src) => {
    if (src?.kind === 'connection') ids.push(src.connectionId);
    if (src?.kind === 'dataset') datasetIds.push(src.datasetId);
  };
  visit(def.source);
  for (const s of def.steps || []) visit(s.source);
  if (def.target?.connectionId) ids.push(def.target.connectionId);
  for (const id of ids) if (!canUseConnection(user, loadConnection(id))) throw forbidden('به یکی از اتصال‌های استفاده‌شده دسترسی ندارید');
  for (const id of datasetIds) {
    const ds = loadDataset(id);
    if (!canUseDataset(user, ds) || !canUseConnection(user, loadConnection(ds.connection_id))) throw forbidden(`به دیتاست «${ds.name}» یا اتصال آن دسترسی ندارید`);
    if (ds.rls_filter?.trim() && !can(user, 'datasets.bypass_rls')) {
      throw forbidden(`دیتاست «${ds.name}» امنیت سطح سطر دارد و فقط کاربران دارای مجوز «عبور از امنیت سطح سطر» می‌توانند آن را منبع پایپ‌لاین کنند`);
    }
  }
}

function validate(b, user, selfId = null) {
  if (!String(b.name || '').trim()) throw badRequest('نام پایپ‌لاین الزامی است');
  const def = validateDefinition(b.definition);
  assertSources(def, user);
  if (b.schedule && !isValidSchedule(b.schedule)) throw badRequest('زمان‌بندی نامعتبر است (عبارت cron یا قاعده شمسی مثل jalali:month_end@02:00)');
  const deps = (b.dependsOn || []).map(Number).filter((x) => x && x !== selfId);
  for (const d of deps) loadPipeline(d);
  return { def, deps };
}

etl.get('/meta', requirePerm('etl.view'), (_req, res) => res.json({ stepTypes: STEP_TYPES, functions: FUNCTION_NAMES }));

etl.get('/pipelines', requirePerm('etl.view'), (_req, res) => {
  res.json({ pipelines: all('SELECT * FROM pipelines ORDER BY name').map((p) => serialize(p, false)) });
});

etl.get('/pipelines/:id', requirePerm('etl.view'), (req, res) => {
  const p = one('SELECT * FROM pipelines WHERE id = ?', req.params.id);
  if (!p) throw notFound('پایپ‌لاین یافت نشد');
  res.json({ pipeline: serialize(p) });
});

etl.post('/pipelines', requirePerm('etl.manage'), (req, res) => {
  const b = req.body || {};
  const { def, deps } = validate(b, req.user);
  const r = run('INSERT INTO pipelines (name, description, definition, schedule, enabled, depends_on, retries, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    String(b.name).trim(), b.description || null, JSON.stringify(def), b.schedule || null, b.enabled === false ? 0 : 1, JSON.stringify(deps), Math.min(5, Math.max(0, Number(b.retries) || 0)), req.user.id);
  const p = one('SELECT * FROM pipelines WHERE id = ?', r.lastInsertRowid);
  schedulePipeline(p);
  audit(req, 'pipeline.created', 'pipeline', p.id, { name: p.name });
  res.status(201).json({ pipeline: serialize(p) });
});

etl.patch('/pipelines/:id', requirePerm('etl.manage'), (req, res) => {
  const cur = loadPipeline(req.params.id);
  const b = { name: cur.name, description: cur.description, definition: cur.definition, schedule: cur.schedule, enabled: !!cur.enabled, dependsOn: cur.depends_on, retries: cur.retries, ...req.body };
  const { def, deps } = validate(b, req.user, cur.id);
  const resetState = req.body.resetState === true;
  run(`UPDATE pipelines SET name = ?, description = ?, definition = ?, schedule = ?, enabled = ?, depends_on = ?, retries = ?, state = ?, updated_at = datetime('now') WHERE id = ?`,
    String(b.name).trim(), b.description || null, JSON.stringify(def), b.schedule || null, b.enabled ? 1 : 0, JSON.stringify(deps),
    Math.min(5, Math.max(0, Number(b.retries) || 0)), resetState ? '{}' : JSON.stringify(cur.state), cur.id);
  const p = one('SELECT * FROM pipelines WHERE id = ?', cur.id);
  schedulePipeline(p);
  audit(req, 'pipeline.updated', 'pipeline', p.id, { name: p.name });
  res.json({ pipeline: serialize(p) });
});

etl.delete('/pipelines/:id', requirePerm('etl.manage'), (req, res) => {
  const p = loadPipeline(req.params.id);
  unschedulePipeline(p.id);
  run('DELETE FROM pipelines WHERE id = ?', p.id);
  run('UPDATE datasets SET source_pipeline_id = NULL WHERE source_pipeline_id = ?', p.id);
  audit(req, 'pipeline.deleted', 'pipeline', p.id, { name: p.name });
  res.json({ ok: true });
});

etl.post('/pipelines/:id/run', requirePerm('etl.run'), (req, res) => {
  const p = loadPipeline(req.params.id);
  const { runId } = startRun(p.id, { trigger: 'manual', userId: req.user.id });
  audit(req, 'pipeline.run', 'pipeline', p.id, { runId });
  res.status(202).json({ runId });
});

etl.get('/pipelines/:id/runs', requirePerm('etl.view'), (req, res) => {
  res.json({ runs: all(`SELECT r.id, r.status, r.trigger, r.attempt, r.rows_extracted AS rowsExtracted, r.rows_loaded AS rowsLoaded, r.error,
      r.started_at AS startedAt, r.finished_at AS finishedAt, u.full_name AS triggeredBy
    FROM pipeline_runs r LEFT JOIN users u ON u.id = r.triggered_by WHERE r.pipeline_id = ? ORDER BY r.id DESC LIMIT 100`, req.params.id) });
});

etl.get('/runs/:runId', requirePerm('etl.view'), (req, res) => {
  const r = one('SELECT * FROM pipeline_runs WHERE id = ?', req.params.runId);
  if (!r) throw notFound('اجرا یافت نشد');
  res.json({ run: { ...r, step_stats: parseJSON(r.step_stats, []) } });
});

etl.post('/preview', requirePerm('etl.manage'), async (req, res) => {
  const def = req.body?.definition;
  if (!def?.source?.kind) throw badRequest('منبع مشخص نشده است');
  assertSources({ ...def, target: null }, req.user);
  res.json(await previewPipeline(def, { limit: Math.min(5000, Number(req.body.limit) || 2000) }));
});

// ---------------------------------------------------------------- files (CSV / Excel / JSON sources)
const KINDS = { '.csv': 'csv', '.txt': 'csv', '.tsv': 'csv', '.xlsx': 'xlsx', '.json': 'json' };

etl.get('/files', requireAnyPerm('etl.view', 'etl.manage'), (_req, res) => {
  res.json({ files: all('SELECT f.id, f.name, f.kind, f.size, f.created_at AS createdAt, u.full_name AS uploadedBy FROM files f LEFT JOIN users u ON u.id = f.uploaded_by ORDER BY f.id DESC') });
});

etl.post('/files', requirePerm('etl.manage'), upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('فایلی ارسال نشده است');
  const kind = KINDS[path.extname(req.file.originalname).toLowerCase()];
  if (!kind) throw badRequest('فقط فایل‌های CSV، Excel (xlsx) و JSON پشتیبانی می‌شوند');
  const stored = `${crypto.randomUUID()}${path.extname(req.file.originalname).toLowerCase()}`;
  fs.writeFileSync(path.join(config.filesDir, stored), req.file.buffer);
  const id = Number(run('INSERT INTO files (name, stored_name, kind, size, uploaded_by) VALUES (?, ?, ?, ?, ?)', req.file.originalname, stored, kind, req.file.size, req.user.id).lastInsertRowid);
  let rows;
  try {
    rows = await readFileRows(id);
  } catch (e) {
    run('DELETE FROM files WHERE id = ?', id);
    fs.rmSync(path.join(config.filesDir, stored), { force: true });
    throw badRequest(`فایل قابل خواندن نیست: ${e.message}`);
  }
  audit(req, 'file.uploaded', 'file', id, { name: req.file.originalname, rows: rows.length });
  res.status(201).json({ file: { id, name: req.file.originalname, kind, size: req.file.size }, rows: rows.length, columns: inferColumns(rows), sample: rows.slice(0, 20) });
});

etl.delete('/files/:id', requirePerm('etl.manage'), (req, res) => {
  const f = one('SELECT * FROM files WHERE id = ?', req.params.id);
  if (!f) throw notFound('فایل یافت نشد');
  run('DELETE FROM files WHERE id = ?', f.id);
  fs.rmSync(path.join(config.filesDir, f.stored_name), { force: true });
  audit(req, 'file.deleted', 'file', f.id, { name: f.name });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- warehouse
etl.get('/warehouse/tables', requireAnyPerm('etl.view', 'datasets.manage'), async (_req, res) => {
  const wh = one('SELECT * FROM connections WHERE is_system = 2');
  const tables = (await runQuery(wh, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name", {})).rows;
  const out = [];
  for (const t of tables) {
    const count = (await runQuery(wh, `SELECT COUNT(*) AS n FROM "${t.name.replace(/"/g, '""')}"`, {})).rows[0].n;
    out.push({ name: t.name, rows: count });
  }
  res.json({ connectionId: wh.id, tables: out });
});

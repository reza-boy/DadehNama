import cron from 'node-cron';
import { one, all, run } from '../store.js';
import { badRequest, notFound, parseJSON } from '../lib/http.js';
import { notify } from '../lib/audit.js';
import { loadConnection, writeToConnection } from '../connectors/index.js';
import { inferColumns } from '../connectors/sqlwriter.js';
import { invalidateDatasetCache } from '../datasets/service.js';
import { extract } from './extract.js';
import { applySteps } from './steps.js';

const running = new Set();
const tasks = new Map();

/** A synthetic identity used when pipelines read datasets: full access, no RLS. */
const SYSTEM_USER = { id: 0, username: 'system', permissions: new Set(['datasets.bypass_rls']), roleIds: [], attributes: {} };

export function loadPipeline(id) {
  const p = one('SELECT * FROM pipelines WHERE id = ?', id);
  if (!p) throw notFound('پایپ‌لاین یافت نشد');
  return { ...p, definition: parseJSON(p.definition, {}), depends_on: parseJSON(p.depends_on, []), state: parseJSON(p.state, {}) };
}

export function validateDefinition(def) {
  if (!def?.source?.kind) throw badRequest('منبع پایپ‌لاین مشخص نشده است');
  if (!def.target?.table) throw badRequest('جدول مقصد مشخص نشده است');
  if (!Array.isArray(def.steps)) def.steps = [];
  return def;
}

const helpers = (state) => ({ extract: (src) => extract(src, { state, systemUser: SYSTEM_USER }) });

/** Run extract + transforms on a sample, returning the shape after each step (for the builder UI). */
export async function previewPipeline(def, { limit = 2000 } = {}) {
  const started = Date.now();
  const rows = await extract(def.source, { limit, systemUser: SYSTEM_USER });
  const stages = [{ label: 'source', rowsOut: rows.length, columns: inferColumns(rows), sample: rows.slice(0, 50) }];
  await applySteps(rows, def.steps, { extract: (src) => extract(src, { limit, systemUser: SYSTEM_USER }) }, (s) =>
    stages.push({ label: s.type, index: s.index, rowsIn: s.rowsIn, rowsOut: s.rowsOut, ms: s.ms, columns: inferColumns(s.rows), sample: s.rows.slice(0, 50) }));
  return { stages, durationMs: Date.now() - started, sampled: rows.length >= limit };
}

function targetConnection(def) {
  if (def.target.connectionId) return loadConnection(def.target.connectionId);
  return one('SELECT * FROM connections WHERE is_system = 2');
}

/** Create / refresh the materialized dataset that exposes a warehouse table to dashboards. */
function syncMaterializedDataset(p, conn, def, columns) {
  if (def.target.createDataset === false) return;
  const query = `SELECT * FROM "${def.target.table}"`;
  const existing = one('SELECT id FROM datasets WHERE source_pipeline_id = ?', p.id);
  const cols = JSON.stringify(columns.map((c) => ({ name: c.name, type: c.type })));
  if (existing) {
    run("UPDATE datasets SET connection_id = ?, query = ?, columns = ?, updated_at = datetime('now') WHERE id = ?", conn.id, query, cols, existing.id);
  } else {
    run('INSERT INTO datasets (name, description, connection_id, query, columns, cache_ttl, source_pipeline_id, created_by) VALUES (?, ?, ?, ?, ?, 300, ?, ?)',
      def.target.datasetName || p.name, `خروجی پایپ‌لاین «${p.name}»`, conn.id, query, cols, p.id, p.created_by);
  }
  invalidateDatasetCache();
}

async function execute(p, runId) {
  const log = [];
  const say = (m) => log.push(`[${new Date().toISOString()}] ${m}`);
  const stats = [];
  const def = validateDefinition(p.definition);
  say(`استخراج از منبع ${def.source.kind}`);
  const rows = await extract(def.source, { state: p.state, systemUser: SYSTEM_USER });
  say(`${rows.length} سطر استخراج شد`);
  run('UPDATE pipeline_runs SET rows_extracted = ? WHERE id = ?', rows.length, runId);
  const out = await applySteps(rows, def.steps, helpers(p.state), (s) => {
    stats.push({ index: s.index, type: s.type, rowsIn: s.rowsIn, rowsOut: s.rowsOut, ms: s.ms });
    say(`گام ${s.index + 1} (${s.type}): ${s.rowsIn} ← ${s.rowsOut} سطر در ${s.ms}ms`);
  });
  const conn = targetConnection(def);
  const columns = inferColumns(out);
  if (!out.length && def.target.mode !== 'replace') {
    say('داده جدیدی برای بارگذاری وجود ندارد');
  } else {
    say(`بارگذاری ${out.length} سطر در ${conn.name} → ${def.target.table} (${def.target.mode || 'replace'})`);
    await writeToConnection(conn, { table: def.target.table, rows: out, columns: out.length ? columns : [{ name: 'empty', type: 'text' }], mode: def.target.mode || 'replace', keys: def.target.keys || [] });
  }
  syncMaterializedDataset(p, conn, def, columns);

  // Incremental watermark: remember the max value of the watermark column.
  const wm = def.source.incremental?.column;
  if (wm && rows.length) {
    const max = rows.reduce((m, r) => (r[wm] != null && (m == null || r[wm] > m) ? r[wm] : m), p.state.watermark ?? null);
    run('UPDATE pipelines SET state = ? WHERE id = ?', JSON.stringify({ ...p.state, watermark: max }), p.id);
    say(`نشانگر افزایشی به ${max} به‌روز شد`);
  }
  return { rowsLoaded: out.length, stats, log };
}

/** Start a pipeline run. Returns the run id; execution continues in the background. */
export function startRun(pipelineId, { trigger = 'manual', userId = null, attempt = 1 } = {}) {
  const p = loadPipeline(pipelineId);
  if (running.has(p.id)) throw badRequest('این پایپ‌لاین در حال اجراست');
  running.add(p.id);
  const runId = Number(run('INSERT INTO pipeline_runs (pipeline_id, status, trigger, attempt, triggered_by) VALUES (?, ?, ?, ?, ?)', p.id, 'running', trigger, attempt, userId).lastInsertRowid);
  run("UPDATE pipelines SET last_status = 'running', last_run_at = datetime('now') WHERE id = ?", p.id);

  const done = (async () => {
    try {
      const r = await execute(p, runId);
      run("UPDATE pipeline_runs SET status = 'success', rows_loaded = ?, step_stats = ?, log = ?, finished_at = datetime('now') WHERE id = ?",
        r.rowsLoaded, JSON.stringify(r.stats), r.log.join('\n'), runId);
      run("UPDATE pipelines SET last_status = 'success' WHERE id = ?", p.id);
      running.delete(p.id);
      // Chain: run pipelines that depend on this one.
      for (const dep of all("SELECT id, depends_on FROM pipelines WHERE enabled = 1")) {
        if (parseJSON(dep.depends_on, []).includes(p.id)) {
          try { startRun(dep.id, { trigger: 'dependency' }); } catch { /* already running */ }
        }
      }
    } catch (e) {
      running.delete(p.id);
      const retry = attempt <= (p.retries || 0);
      run("UPDATE pipeline_runs SET status = 'failed', error = ?, finished_at = datetime('now') WHERE id = ?", String(e.message).slice(0, 4000), runId);
      run('UPDATE pipelines SET last_status = ? WHERE id = ?', retry ? 'retrying' : 'failed', p.id);
      if (retry) {
        setTimeout(() => { try { startRun(p.id, { trigger: 'retry', attempt: attempt + 1 }); } catch {} }, 15000 * attempt).unref();
      } else {
        notify(p.created_by, 'error', `اجرای پایپ‌لاین «${p.name}» ناموفق بود`, String(e.message).slice(0, 500), `/etl/${p.id}`);
      }
    }
  })();
  return { runId, done };
}

export function schedulePipeline(p) {
  tasks.get(p.id)?.stop();
  tasks.delete(p.id);
  if (!p.enabled || !p.schedule) return;
  if (!cron.validate(p.schedule)) return;
  const task = cron.schedule(p.schedule, () => {
    try { startRun(p.id, { trigger: 'schedule' }); } catch { /* already running */ }
  }, { timezone: process.env.TZ || 'Asia/Tehran' });
  tasks.set(p.id, task);
}

export function unschedulePipeline(id) {
  tasks.get(id)?.stop();
  tasks.delete(id);
}

export function startScheduler() {
  // Runs interrupted by a restart are marked failed.
  run("UPDATE pipeline_runs SET status = 'failed', error = 'سرور هنگام اجرا متوقف شد', finished_at = datetime('now') WHERE status = 'running'");
  for (const p of all('SELECT * FROM pipelines WHERE enabled = 1 AND schedule IS NOT NULL')) schedulePipeline(p);
}

export const isValidCron = (expr) => cron.validate(expr);

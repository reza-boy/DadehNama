import cron from 'node-cron';
import { config } from '../config.js';
import { one, all, run } from '../store.js';
import { badRequest, notFound, parseJSON } from '../lib/http.js';
import { notify } from '../lib/audit.js';
import { loadConnection, writeToConnection } from '../connectors/index.js';
import { inferColumns } from '../connectors/sqlwriter.js';
import { invalidateDatasetCache } from '../datasets/service.js';
import { extract, ETL_MAX_ROWS } from './extract.js';
import { currentTimezone, onTimezoneChange } from '../lib/timezone.js';
import { isJalaliSchedule, parseJalaliSchedule, matchesJalaliRule, nextJalaliRun, tehranTodayJalali } from './jalali.js';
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
  const rows = await extract(def.source, { limit, systemUser: SYSTEM_USER, meta: { source: 'etl-preview' } });
  const stages = [{ label: 'source', rowsOut: rows.length, columns: inferColumns(rows), sample: rows.slice(0, 50) }];
  await applySteps(rows, def.steps, { extract: (src) => extract(src, { limit, systemUser: SYSTEM_USER, meta: { source: 'etl-preview' } }) }, (s) => {
    if (s.phase === 'done') stages.push({ label: s.type, index: s.index, rowsIn: s.rowsIn, rowsOut: s.rowsOut, ms: s.ms, columns: inferColumns(s.rows), sample: s.rows.slice(0, 50) });
  });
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

/** Structured, live run log: every event is written immediately so a running pipeline can be tailed. */
function eventWriter(runId, pipelineId) {
  const lines = [];
  const ev = (level, stage, message, data = null, step = null) => {
    const ts = new Date().toISOString();
    try {
      run('INSERT INTO run_events (run_id, pipeline_id, ts, level, stage, step, message, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        runId, pipelineId, ts, level, stage, step, message, data == null ? null : JSON.stringify(data).slice(0, 50000));
    } catch (e) {
      console.error('[prism] run event write failed', e.message);
    }
    lines.push(`${ts} ${level.toUpperCase().padEnd(5)} [${stage}${step != null ? ` #${step + 1}` : ''}] ${message}`);
  };
  return { ev, lines };
}

function describeSource(src) {
  switch (src?.kind) {
    case 'connection': {
      const c = one('SELECT name, type FROM connections WHERE id = ?', src.connectionId);
      return { kind: 'connection', connection: c?.name ?? `#${src.connectionId} (حذف‌شده)`, type: c?.type, query: src.query, incremental: src.incremental?.column || null };
    }
    case 'file': {
      const f = one('SELECT name, kind, size FROM files WHERE id = ?', src.fileId);
      return { kind: 'file', file: f?.name ?? `#${src.fileId} (حذف‌شده)`, format: f?.kind, size: f?.size, sheet: src.sheet || null, autoType: src.autoType !== false };
    }
    case 'table': return { kind: 'table', table: src.table };
    case 'dataset': {
      const d = one('SELECT name FROM datasets WHERE id = ?', src.datasetId);
      return { kind: 'dataset', dataset: d?.name ?? `#${src.datasetId} (حذف‌شده)` };
    }
    default: return src;
  }
}

/** Step config without bulky nested parts, for the log. */
function describeStep(step) {
  const { type, disabled, ...cfg } = step;
  if (cfg.source) cfg.source = describeSource(cfg.source);
  return cfg;
}

const colNames = (rows) => (rows.length ? Object.keys(rows[0]) : []);

async function execute(p, runId, ev, where) {
  const stats = [];
  const def = validateDefinition(p.definition);
  const meta = { source: 'etl', pipelineId: p.id, runId };

  where.stage = 'extract';
  const srcInfo = describeSource(def.source);
  ev('info', 'extract', 'شروع استخراج از منبع', { ...srcInfo, watermark: def.source.incremental ? (p.state.watermark ?? null) : undefined });
  let t0 = Date.now();
  const rows = await extract(def.source, { state: p.state, systemUser: SYSTEM_USER, meta });
  const srcCols = colNames(rows);
  ev('info', 'extract', `${rows.length} سطر استخراج شد`, { rows: rows.length, ms: Date.now() - t0, columns: srcCols });
  if (!rows.length) ev('warn', 'extract', 'منبع هیچ سطری برنگرداند؛ کوئری/فیلتر منبع یا نشانگر افزایشی را بررسی کنید');
  if (rows.length >= ETL_MAX_ROWS) ev('warn', 'extract', `به سقف ${ETL_MAX_ROWS} سطر رسید؛ ممکن است داده ناقص باشد`);
  run('UPDATE pipeline_runs SET rows_extracted = ? WHERE id = ?', rows.length, runId);

  where.stage = 'transform';
  let prevCols = srcCols;
  const active = def.steps.filter((x) => !x.disabled).length;
  if (def.steps.length) ev('info', 'transform', `${active} گام تبدیل فعال${def.steps.length > active ? ` (${def.steps.length - active} گام غیرفعال)` : ''}`);
  const out = await applySteps(rows, def.steps, { extract: (src) => extract(src, { state: p.state, systemUser: SYSTEM_USER, meta }) }, (st) => {
    if (st.phase === 'start') {
      where.step = st.index;
      ev('debug', 'transform', `شروع گام ${st.type}`, { config: describeStep(def.steps[st.index]), rowsIn: st.rowsIn }, st.index);
      return;
    }
    const cols = colNames(st.rows);
    const added = cols.filter((c) => !prevCols.includes(c));
    const removed = prevCols.filter((c) => !cols.includes(c));
    prevCols = cols.length ? cols : prevCols;
    stats.push({ index: st.index, type: st.type, rowsIn: st.rowsIn, rowsOut: st.rowsOut, ms: st.ms });
    ev('info', 'transform', `گام ${st.type}: ${st.rowsIn} ← ${st.rowsOut} سطر`, { rowsIn: st.rowsIn, rowsOut: st.rowsOut, ms: st.ms, addedColumns: added, removedColumns: removed }, st.index);
    if (st.rowsIn > 0 && st.rowsOut === 0) ev('warn', 'transform', `گام ${st.type} همه سطرها را حذف کرد؛ شرط‌ها و نام ستون‌ها را بررسی کنید`, { config: describeStep(def.steps[st.index]) }, st.index);
  });
  where.step = null;

  where.stage = 'load';
  const conn = targetConnection(def);
  const columns = inferColumns(out);
  const emptyCols = columns.filter((c) => out.length && out.every((r) => r[c.name] == null || r[c.name] === '')).map((c) => c.name);
  if (emptyCols.length) ev('warn', 'load', `ستون‌های کاملاً خالی: ${emptyCols.join('، ')}`, { columns: emptyCols });
  if (!out.length && def.target.mode !== 'replace') {
    ev('info', 'load', 'داده جدیدی برای بارگذاری وجود ندارد');
  } else {
    const target = { connection: conn.name, type: conn.type, table: def.target.table, mode: def.target.mode || 'replace', keys: def.target.keys || [] };
    ev('info', 'load', `بارگذاری ${out.length} سطر در ${conn.name} ← ${def.target.table}`, { ...target, columns: columns.map((c) => `${c.name}:${c.type}`) });
    t0 = Date.now();
    await writeToConnection(conn, { table: def.target.table, rows: out, columns: out.length ? columns : [{ name: 'empty', type: 'text' }], mode: def.target.mode || 'replace', keys: def.target.keys || [] });
    ev('info', 'load', `بارگذاری کامل شد`, { rows: out.length, ms: Date.now() - t0 });
  }
  where.stage = 'finalize';
  syncMaterializedDataset(p, conn, def, columns);
  if (def.target.createDataset !== false) ev('debug', 'finalize', 'دیتاست خروجی به‌روز شد', { table: def.target.table });

  // Incremental watermark: remember the max value of the watermark column.
  const wm = def.source.incremental?.column;
  if (wm && rows.length) {
    if (!(wm in rows[0])) ev('warn', 'finalize', `ستون نشانگر «${wm}» در داده منبع نیست؛ نشانگر به‌روز نشد`);
    else {
      const max = rows.reduce((m, r) => (r[wm] != null && (m == null || r[wm] > m) ? r[wm] : m), p.state.watermark ?? null);
      run('UPDATE pipelines SET state = ? WHERE id = ?', JSON.stringify({ ...p.state, watermark: max }), p.id);
      ev('info', 'finalize', `نشانگر افزایشی به‌روز شد`, { column: wm, from: p.state.watermark ?? null, to: max });
    }
  }
  return { rowsLoaded: out.length, stats };
}

/** Start a pipeline run. Returns the run id; execution continues in the background. */
export function startRun(pipelineId, { trigger = 'manual', userId = null, attempt = 1 } = {}) {
  const p = loadPipeline(pipelineId);
  if (running.has(p.id)) throw badRequest('این پایپ‌لاین در حال اجراست');
  running.add(p.id);
  const runId = Number(run('INSERT INTO pipeline_runs (pipeline_id, status, trigger, attempt, triggered_by, definition) VALUES (?, ?, ?, ?, ?, ?)',
    p.id, 'running', trigger, attempt, userId, JSON.stringify(p.definition)).lastInsertRowid);
  run("UPDATE pipelines SET last_status = 'running', last_run_at = datetime('now') WHERE id = ?", p.id);
  const { ev, lines } = eventWriter(runId, p.id);
  const by = userId ? one('SELECT username FROM users WHERE id = ?', userId)?.username : null;
  ev('info', 'run', `اجرای پایپ‌لاین «${p.name}» شروع شد`, { trigger, attempt, maxAttempts: (p.retries || 0) + 1, user: by, schedule: p.schedule, node: process.version });
  const startedAt = Date.now();
  const where = { stage: 'run', step: null };

  const done = (async () => {
    try {
      const r = await execute(p, runId, ev, where);
      const ms = Date.now() - startedAt;
      ev('info', 'run', `اجرا با موفقیت در ${ms}ms تمام شد`, { rowsLoaded: r.rowsLoaded, ms });
      run("UPDATE pipeline_runs SET status = 'success', rows_loaded = ?, step_stats = ?, log = ?, duration_ms = ?, finished_at = datetime('now') WHERE id = ?",
        r.rowsLoaded, JSON.stringify(r.stats), lines.join('\n'), ms, runId);
      run("UPDATE pipelines SET last_status = 'success' WHERE id = ?", p.id);
      running.delete(p.id);
      // Chain: run pipelines that depend on this one.
      for (const dep of all('SELECT id, name, depends_on FROM pipelines WHERE enabled = 1')) {
        if (parseJSON(dep.depends_on, []).includes(p.id)) {
          try {
            const next = startRun(dep.id, { trigger: 'dependency' });
            ev('info', 'run', `پایپ‌لاین وابسته «${dep.name}» اجرا شد`, { pipelineId: dep.id, runId: next.runId });
          } catch (e) {
            ev('warn', 'run', `پایپ‌لاین وابسته «${dep.name}» اجرا نشد: ${e.message}`);
          }
        }
      }
    } catch (e) {
      running.delete(p.id);
      const ms = Date.now() - startedAt;
      const step = e.stepIndex ?? where.step;
      const stage = where.stage;
      const retry = attempt <= (p.retries || 0);
      ev('error', stage, String(e.message), {
        stage, step: step != null ? step + 1 : null, stepType: e.stepType ?? (step != null ? p.definition.steps?.[step]?.type : null),
        status: e.status, details: e.details,
        stack: (e.stack || '').split('\n').slice(0, 12).join('\n'),
        hint: stage === 'extract' || stage === 'load' ? 'کوئری دقیق ارسال‌شده به پایگاه داده در «لاگ کوئری‌ها» با شناسه همین اجرا ثبت شده است' : undefined,
      }, step);
      if (retry) ev('warn', 'run', `تلاش مجدد ${attempt + 1} از ${(p.retries || 0) + 1} تا ${15 * attempt} ثانیه دیگر`);
      run("UPDATE pipeline_runs SET status = 'failed', error = ?, error_stage = ?, error_step = ?, log = ?, duration_ms = ?, finished_at = datetime('now') WHERE id = ?",
        String(e.message).slice(0, 4000), stage, step, lines.join('\n'), ms, runId);
      run('UPDATE pipelines SET last_status = ? WHERE id = ?', retry ? 'retrying' : 'failed', p.id);
      if (retry) {
        setTimeout(() => { try { startRun(p.id, { trigger: 'retry', attempt: attempt + 1 }); } catch {} }, 15000 * attempt).unref();
      } else {
        notify(p.created_by, 'error', `اجرای پایپ‌لاین «${p.name}» ناموفق بود`, `مرحله ${stage}${step != null ? `، گام ${step + 1}` : ''}: ${String(e.message).slice(0, 400)}`, `/admin/monitoring/runs/${runId}`);
      }
    }
  })();
  return { runId, done };
}

export function schedulePipeline(p) {
  tasks.get(p.id)?.stop();
  tasks.delete(p.id);
  // Respect PRISM_SCHEDULER=off (e.g. tests, or a secondary instance that must not run jobs).
  if (!config.enableScheduler || !p.enabled || !p.schedule) return;
  const jalali = parseJalaliSchedule(p.schedule);
  if (jalali) {
    // Jalali rules (e.g. last day of every Jalali month) cannot be expressed in cron:
    // fire daily at HH:MM Tehran time and run only on matching Jalali days.
    const task = cron.schedule(`${jalali.minute} ${jalali.hour} * * *`, () => {
      if (!matchesJalaliRule(jalali, tehranTodayJalali())) return;
      try { startRun(p.id, { trigger: 'schedule' }); } catch { /* already running */ }
    }, { timezone: currentTimezone() });
    tasks.set(p.id, { stop: () => task.stop(), getNextRun: () => nextJalaliRun(p.schedule) });
    return;
  }
  if (!cron.validate(p.schedule)) return;
  const task = cron.schedule(p.schedule, () => {
    try { startRun(p.id, { trigger: 'schedule' }); } catch { /* already running */ }
  }, { timezone: currentTimezone() });
  tasks.set(p.id, task);
}

export function unschedulePipeline(id) {
  tasks.get(id)?.stop();
  tasks.delete(id);
}

// A new platform timezone moves every schedule: re-register them all.
onTimezoneChange(() => { for (const p of all('SELECT * FROM pipelines WHERE enabled = 1 AND schedule IS NOT NULL')) schedulePipeline(p); });

export function startScheduler() {
  // Runs interrupted by a restart are marked failed.
  run("UPDATE pipeline_runs SET status = 'failed', error = 'سرور هنگام اجرا متوقف شد', finished_at = datetime('now') WHERE status = 'running'");
  for (const p of all('SELECT * FROM pipelines WHERE enabled = 1 AND schedule IS NOT NULL')) schedulePipeline(p);
}

/** Next scheduled run time (ISO) for a pipeline, if it is scheduled in this process. */
export function nextRunAt(id) {
  try {
    let d = tasks.get(id)?.getNextRun();
    if (!d) {
      // Not scheduled in this process (e.g. scheduler off): Jalali rules can still be computed.
      const sched = one('SELECT schedule, enabled FROM pipelines WHERE id = ?', id);
      if (sched?.enabled && isJalaliSchedule(sched.schedule)) d = nextJalaliRun(sched.schedule);
    }
    return d ? new Date(d).toISOString() : null;
  } catch {
    return null;
  }
}

/** Valid pipeline schedule: a 5-field cron expression or a Jalali rule `jalali:<rule>@HH:MM`. */
export const isValidSchedule = (expr) => (isJalaliSchedule(expr) ? !!parseJalaliSchedule(expr) : cron.validate(expr));

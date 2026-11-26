import { Router } from 'express';
import { one, all, getSettings } from '../store.js';
import { badRequest, notFound, forbidden, parseJSON } from '../lib/http.js';
import { requirePerm } from '../auth/session.js';
import { logError, reqMeta } from '../lib/monitor.js';
import { checkConnection } from '../lib/health.js';
import { getConnectionStats, getConnector, loadConnection } from '../connectors/index.js';
import { getDatasetStats } from '../datasets/service.js';
import { nextRunAt } from '../etl/runner.js';
import { dashboardAccess } from './dashboards.js';

export const monitoring = Router();
const MON = requirePerm('monitoring.view');

const since = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
const sinceSql = (hours) => since(hours).replace('T', ' ').slice(0, 19); // for datetime('now') columns
const page = (q) => {
  const p = Math.max(1, Number(q.page) || 1);
  const size = Math.min(200, Math.max(10, Number(q.size) || 50));
  return { p, size, offset: (p - 1) * size };
};

/** Percentile over query_log durations matching a WHERE clause. */
function percentile(where, params, pct) {
  const n = one(`SELECT COUNT(*) n FROM query_log WHERE duration_ms IS NOT NULL AND status IN ('ok','error') AND ${where}`, ...params).n;
  if (!n) return null;
  return one(`SELECT duration_ms d FROM query_log WHERE duration_ms IS NOT NULL AND status IN ('ok','error') AND ${where} ORDER BY duration_ms LIMIT 1 OFFSET ?`, ...params, Math.min(n - 1, Math.floor(n * pct))).d;
}

function queryWindowStats(where, params) {
  const r = one(`SELECT COUNT(*) total,
      SUM(status = 'ok') ok, SUM(status = 'error') errors, SUM(status = 'cached') cached, SUM(status = 'coalesced') coalesced,
      AVG(CASE WHEN status IN ('ok','error') THEN duration_ms END) avg_ms, MAX(duration_ms) max_ms
    FROM query_log WHERE ${where}`, ...params);
  const db = (r.ok || 0) + (r.errors || 0);
  return {
    requests: r.total || 0, dbQueries: db, errors: r.errors || 0, cached: r.cached || 0, coalesced: r.coalesced || 0,
    avgMs: r.avg_ms == null ? null : Math.round(r.avg_ms), maxMs: r.max_ms, p95Ms: percentile(where, params, 0.95),
    offloadRate: r.total ? Math.round((((r.cached || 0) + (r.coalesced || 0)) / r.total) * 100) : null,
  };
}

// ------------------------------------------------------------------ overview
monitoring.get('/overview', MON, (req, res) => {
  const hours = Math.min(720, Math.max(1, Number(req.query.hours) || 24));
  const s = getSettings();
  const runs = one(`SELECT COUNT(*) total, SUM(status='success') success, SUM(status='failed') failed, SUM(status='running') running, AVG(duration_ms) avg_ms
    FROM pipeline_runs WHERE started_at >= ?`, sinceSql(hours));
  const pipelines = all('SELECT id, name, schedule, enabled, last_status, last_run_at FROM pipelines ORDER BY name').map((p) => ({ ...p, nextRunAt: p.enabled ? nextRunAt(p.id) : null }));
  res.json({
    windowHours: hours,
    settings: { slowQueryMs: s.slowQueryMs, healthCheckMinutes: s.healthCheckMinutes, logRetentionDays: s.logRetentionDays },
    pipelines: {
      total: pipelines.length, enabled: pipelines.filter((p) => p.enabled).length,
      failing: pipelines.filter((p) => p.last_status === 'failed').map((p) => ({ id: p.id, name: p.name, lastRunAt: p.last_run_at })),
      running: pipelines.filter((p) => p.last_status === 'running').length,
      upcoming: pipelines.filter((p) => p.nextRunAt).sort((a, b) => (a.nextRunAt < b.nextRunAt ? -1 : 1)).slice(0, 6).map((p) => ({ id: p.id, name: p.name, nextRunAt: p.nextRunAt })),
    },
    runs: { total: runs.total || 0, success: runs.success || 0, failed: runs.failed || 0, running: runs.running || 0, avgMs: runs.avg_ms == null ? null : Math.round(runs.avg_ms) },
    runsByDay: all(`SELECT date(started_at) day, SUM(status='success') success, SUM(status='failed') failed FROM pipeline_runs WHERE started_at >= date('now','-13 days') GROUP BY day ORDER BY day`),
    queries: queryWindowStats('ts >= ?', [since(hours)]),
    queriesByHour: all(`SELECT substr(ts, 1, 13) hour, COUNT(*) n, SUM(status='error') errors, AVG(CASE WHEN status IN ('ok','error') THEN duration_ms END) avg_ms
      FROM query_log WHERE ts >= ? GROUP BY hour ORDER BY hour`, since(24)),
    slowQueries: all(`SELECT q.id, q.ts, q.duration_ms, q.rows, q.source, q.status, c.name connection, d.title dashboard, q.dataset_key, substr(q.sql_text, 1, 200) sql
      FROM query_log q LEFT JOIN connections c ON c.id = q.connection_id LEFT JOIN dashboards d ON d.id = q.dashboard_id
      WHERE q.ts >= ? AND q.duration_ms >= ? ORDER BY q.duration_ms DESC LIMIT 8`, since(hours), s.slowQueryMs),
    connections: all('SELECT id, name, type, last_test_status, last_test_at FROM connections ORDER BY is_system DESC, name').map((c) => ({
      ...c, label: getConnector(c.type).label,
      health: one('SELECT ok, latency_ms, ts, error FROM health_checks WHERE connection_id = ? ORDER BY id DESC LIMIT 1', c.id) || null,
      errors: one("SELECT COUNT(*) n FROM query_log WHERE connection_id = ? AND status = 'error' AND ts >= ?", c.id, since(hours)).n,
    })),
    errors: {
      server: one("SELECT COUNT(*) n FROM error_log WHERE kind = 'server' AND ts >= ?", since(hours)).n,
      dashboard: one("SELECT COUNT(*) n FROM error_log WHERE kind = 'dashboard' AND ts >= ?", since(hours)).n,
      recent: all(`SELECT e.id, e.ts, e.kind, e.message, e.request_id, e.path, d.title dashboard FROM error_log e LEFT JOIN dashboards d ON d.id = e.dashboard_id
        ORDER BY e.id DESC LIMIT 6`),
    },
    failedLogins: one("SELECT COUNT(*) n FROM audit_log WHERE action = 'auth.login_failed' AND created_at >= ?", sinceSql(hours)).n,
  });
});

// ------------------------------------------------------------------ pipeline runs
monitoring.get('/runs', MON, (req, res) => {
  const { p, size, offset } = page(req.query);
  let where = 'WHERE 1=1';
  const args = [];
  if (req.query.status) { where += ' AND r.status = ?'; args.push(req.query.status); }
  if (req.query.pipelineId) { where += ' AND r.pipeline_id = ?'; args.push(Number(req.query.pipelineId)); }
  if (req.query.trigger) { where += ' AND r.trigger = ?'; args.push(req.query.trigger); }
  if (req.query.from) { where += ' AND r.started_at >= ?'; args.push(req.query.from); }
  if (req.query.to) { where += ' AND r.started_at <= ?'; args.push(`${req.query.to} 23:59:59`); }
  if (req.query.q) { where += ' AND (r.error LIKE ? OR p.name LIKE ?)'; args.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  const total = one(`SELECT COUNT(*) n FROM pipeline_runs r JOIN pipelines p ON p.id = r.pipeline_id ${where}`, ...args).n;
  const rows = all(`SELECT r.id, r.pipeline_id pipelineId, p.name pipeline, r.status, r.trigger, r.attempt, r.rows_extracted rowsExtracted, r.rows_loaded rowsLoaded,
      r.error, r.error_stage errorStage, r.error_step errorStep, r.duration_ms durationMs, r.started_at startedAt, r.finished_at finishedAt, u.full_name triggeredBy,
      (SELECT COUNT(*) FROM run_events e WHERE e.run_id = r.id AND e.level = 'warn') warnings
    FROM pipeline_runs r JOIN pipelines p ON p.id = r.pipeline_id LEFT JOIN users u ON u.id = r.triggered_by ${where}
    ORDER BY r.id DESC LIMIT ? OFFSET ?`, ...args, size, offset);
  res.json({ total, page: p, size, runs: rows, pipelines: all('SELECT id, name FROM pipelines ORDER BY name') });
});

function loadRun(id) {
  const r = one(`SELECT r.*, p.name pipeline, u.full_name triggered_by_name FROM pipeline_runs r JOIN pipelines p ON p.id = r.pipeline_id
    LEFT JOIN users u ON u.id = r.triggered_by WHERE r.id = ?`, id);
  if (!r) throw notFound('اجرا یافت نشد');
  return r;
}
const eventRow = (e) => ({ id: e.id, ts: e.ts, level: e.level, stage: e.stage, step: e.step, message: e.message, data: parseJSON(e.data, null) });

monitoring.get('/runs/:id', MON, (req, res) => {
  const r = loadRun(req.params.id);
  res.json({
    run: {
      id: r.id, pipelineId: r.pipeline_id, pipeline: r.pipeline, status: r.status, trigger: r.trigger, attempt: r.attempt,
      rowsExtracted: r.rows_extracted, rowsLoaded: r.rows_loaded, error: r.error, errorStage: r.error_stage, errorStep: r.error_step,
      durationMs: r.duration_ms, startedAt: r.started_at, finishedAt: r.finished_at, triggeredBy: r.triggered_by_name,
      stepStats: parseJSON(r.step_stats, []), definition: parseJSON(r.definition, null),
    },
    events: all('SELECT * FROM run_events WHERE run_id = ? ORDER BY id', r.id).map(eventRow),
    queries: all(`SELECT q.id, q.ts, q.status, q.duration_ms durationMs, q.rows, q.error, q.sql_text sql, q.params, c.name connection
      FROM query_log q LEFT JOIN connections c ON c.id = q.connection_id WHERE q.run_id = ? ORDER BY q.id`, r.id).map((q) => ({ ...q, params: parseJSON(q.params, null) })),
    previous: all("SELECT id, status, started_at startedAt, duration_ms durationMs FROM pipeline_runs WHERE pipeline_id = ? AND id < ? ORDER BY id DESC LIMIT 5", r.pipeline_id, r.id),
  });
});

/** Live tail: events after a given id, plus current status. */
monitoring.get('/runs/:id/events', MON, (req, res) => {
  const r = loadRun(req.params.id);
  res.json({ status: r.status, durationMs: r.duration_ms, events: all('SELECT * FROM run_events WHERE run_id = ? AND id > ? ORDER BY id', r.id, Number(req.query.after) || 0).map(eventRow) });
});

monitoring.get('/runs/:id/download', MON, (req, res) => {
  const r = loadRun(req.params.id);
  const events = all('SELECT * FROM run_events WHERE run_id = ? ORDER BY id', r.id).map(eventRow);
  const queries = all('SELECT ts, status, duration_ms, rows, error, sql_text, params FROM query_log WHERE run_id = ? ORDER BY id', r.id);
  if (req.query.format === 'json') {
    return res.attachment(`pipeline-run-${r.id}.json`).json({ run: { ...r, definition: parseJSON(r.definition, null), step_stats: parseJSON(r.step_stats, []) }, events, queries });
  }
  const lines = [
    `Pipeline: ${r.pipeline} (#${r.pipeline_id})  Run: #${r.id}  Status: ${r.status}  Trigger: ${r.trigger}  Attempt: ${r.attempt}`,
    `Started: ${r.started_at}Z  Finished: ${r.finished_at || '-'}Z  Duration: ${r.duration_ms ?? '-'}ms  Rows: ${r.rows_extracted ?? '-'} -> ${r.rows_loaded ?? '-'}`,
    r.error ? `ERROR (${r.error_stage}${r.error_step != null ? ` step ${r.error_step + 1}` : ''}): ${r.error}` : '',
    '', '--- events ---',
    ...events.map((e) => `${e.ts} ${e.level.toUpperCase().padEnd(5)} [${e.stage}${e.step != null ? ` #${e.step + 1}` : ''}] ${e.message}${e.data ? `\n    ${JSON.stringify(e.data)}` : ''}`),
    '', '--- database queries ---',
    ...queries.map((q) => `${q.ts} ${q.status} ${q.duration_ms}ms rows=${q.rows ?? '-'}${q.error ? ` error=${q.error}` : ''}\n    ${(q.sql_text || '').replace(/\s+/g, ' ')}${q.params ? `\n    params=${q.params}` : ''}`),
    '', '--- definition ---', JSON.stringify(parseJSON(r.definition, null), null, 2),
  ];
  res.attachment(`pipeline-run-${r.id}.log`).type('text/plain; charset=utf-8').send(lines.filter((l) => l !== null).join('\n'));
});

// ------------------------------------------------------------------ query log
monitoring.get('/queries', MON, (req, res) => {
  const { p, size, offset } = page(req.query);
  let where = 'WHERE 1=1';
  const args = [];
  for (const [k, col] of [['status', 'q.status'], ['source', 'q.source'], ['requestId', 'q.request_id']]) if (req.query[k]) { where += ` AND ${col} = ?`; args.push(req.query[k]); }
  for (const [k, col] of [['connectionId', 'q.connection_id'], ['dashboardId', 'q.dashboard_id'], ['datasetId', 'q.dataset_id'], ['runId', 'q.run_id'], ['userId', 'q.user_id']]) if (req.query[k]) { where += ` AND ${col} = ?`; args.push(Number(req.query[k])); }
  if (req.query.minMs) { where += ' AND q.duration_ms >= ?'; args.push(Number(req.query.minMs)); }
  if (req.query.from) { where += ' AND q.ts >= ?'; args.push(req.query.from); }
  if (req.query.to) { where += ' AND q.ts <= ?'; args.push(`${req.query.to}T23:59:59Z`); }
  if (req.query.q) { where += ' AND (q.sql_text LIKE ? OR q.error LIKE ? OR q.username LIKE ?)'; args.push(...Array(3).fill(`%${req.query.q}%`)); }
  const total = one(`SELECT COUNT(*) n FROM query_log q ${where}`, ...args).n;
  const rows = all(`SELECT q.*, c.name connection, d.title dashboard, ds.name dataset, pl.name pipeline
    FROM query_log q LEFT JOIN connections c ON c.id = q.connection_id LEFT JOIN dashboards d ON d.id = q.dashboard_id
    LEFT JOIN datasets ds ON ds.id = q.dataset_id LEFT JOIN pipelines pl ON pl.id = q.pipeline_id
    ${where} ORDER BY q.id DESC LIMIT ? OFFSET ?`, ...args, size, offset).map((q) => ({ ...q, params: parseJSON(q.params, null) }));
  res.json({ total, page: p, size, queries: rows, connections: all('SELECT id, name FROM connections ORDER BY name'), dashboards: all('SELECT id, title FROM dashboards ORDER BY title') });
});

// ------------------------------------------------------------------ errors + trace
monitoring.get('/errors', MON, (req, res) => {
  const { p, size, offset } = page(req.query);
  let where = 'WHERE 1=1';
  const args = [];
  if (req.query.kind) { where += ' AND e.kind = ?'; args.push(req.query.kind); }
  if (req.query.dashboardId) { where += ' AND e.dashboard_id = ?'; args.push(Number(req.query.dashboardId)); }
  if (req.query.q) { where += ' AND (e.message LIKE ? OR e.request_id = ? OR e.path LIKE ? OR e.username LIKE ?)'; args.push(`%${req.query.q}%`, req.query.q, `%${req.query.q}%`, `%${req.query.q}%`); }
  const total = one(`SELECT COUNT(*) n FROM error_log e ${where}`, ...args).n;
  const rows = all(`SELECT e.*, d.title dashboard FROM error_log e LEFT JOIN dashboards d ON d.id = e.dashboard_id ${where} ORDER BY e.id DESC LIMIT ? OFFSET ?`, ...args, size, offset)
    .map((e) => ({ ...e, details: parseJSON(e.details, null) }));
  res.json({ total, page: p, size, errors: rows });
});

/** Everything recorded for one request id (the code shown to users next to an error). */
monitoring.get('/trace/:requestId', MON, (req, res) => {
  const id = String(req.params.requestId).trim();
  if (!/^[A-Za-z0-9-]{6,64}$/.test(id)) throw badRequest('کد پیگیری نامعتبر است');
  const errors = all('SELECT e.*, d.title dashboard FROM error_log e LEFT JOIN dashboards d ON d.id = e.dashboard_id WHERE e.request_id = ? ORDER BY e.id', id).map((e) => ({ ...e, details: parseJSON(e.details, null) }));
  const queries = all(`SELECT q.*, c.name connection, d.title dashboard FROM query_log q LEFT JOIN connections c ON c.id = q.connection_id
    LEFT JOIN dashboards d ON d.id = q.dashboard_id WHERE q.request_id = ? ORDER BY q.id`, id).map((q) => ({ ...q, params: parseJSON(q.params, null) }));
  res.json({ requestId: id, errors, queries, found: errors.length + queries.length > 0 });
});

// ------------------------------------------------------------------ databases
monitoring.get('/connections', MON, (req, res) => {
  const hours = Math.min(720, Math.max(1, Number(req.query.hours) || 24));
  const list = all('SELECT * FROM connections ORDER BY is_system DESC, name').map((c) => {
    const history = all('SELECT ok, latency_ms latencyMs, ts, error FROM health_checks WHERE connection_id = ? ORDER BY id DESC LIMIT 48', c.id).reverse();
    const checks = one('SELECT COUNT(*) n, SUM(ok) ok FROM health_checks WHERE connection_id = ? AND ts >= ?', c.id, since(hours));
    return {
      id: c.id, name: c.name, type: c.type, label: getConnector(c.type).label, readOnly: !!c.read_only, isSystem: !!c.is_system,
      live: { ...getConnectionStats(c.id), ...getDatasetStats(c.id) },
      window: queryWindowStats('connection_id = ? AND ts >= ?', [c.id, since(hours)]),
      uptime: checks.n ? Math.round(((checks.ok || 0) / checks.n) * 1000) / 10 : null,
      health: history[history.length - 1] || null, history,
      lastError: one("SELECT ts, error, source FROM query_log WHERE connection_id = ? AND status = 'error' ORDER BY id DESC LIMIT 1", c.id) || null,
      datasets: one('SELECT COUNT(*) n FROM datasets WHERE connection_id = ?', c.id).n,
    };
  });
  res.json({ windowHours: hours, connections: list });
});

monitoring.get('/connections/:id', MON, (req, res) => {
  const c = loadConnection(req.params.id);
  const hours = Math.min(720, Math.max(1, Number(req.query.hours) || 24));
  const s = getSettings();
  res.json({
    connection: { id: c.id, name: c.name, type: c.type, label: getConnector(c.type).label },
    window: queryWindowStats('connection_id = ? AND ts >= ?', [c.id, since(hours)]),
    byHour: all(`SELECT substr(ts, 1, 13) hour, COUNT(*) n, SUM(status='error') errors, AVG(CASE WHEN status IN ('ok','error') THEN duration_ms END) avg_ms
      FROM query_log WHERE connection_id = ? AND ts >= ? GROUP BY hour ORDER BY hour`, c.id, since(Math.max(hours, 24))),
    bySource: all("SELECT source, COUNT(*) n, AVG(CASE WHEN status IN ('ok','error') THEN duration_ms END) avg_ms, SUM(status='error') errors FROM query_log WHERE connection_id = ? AND ts >= ? GROUP BY source ORDER BY n DESC", c.id, since(hours)),
    topDatasets: all(`SELECT q.dataset_id id, d.name, COUNT(*) n, SUM(q.status IN ('ok','error')) db, AVG(CASE WHEN q.status IN ('ok','error') THEN q.duration_ms END) avg_ms, SUM(q.status='error') errors
      FROM query_log q LEFT JOIN datasets d ON d.id = q.dataset_id WHERE q.connection_id = ? AND q.ts >= ? AND q.dataset_id IS NOT NULL GROUP BY q.dataset_id ORDER BY db DESC LIMIT 10`, c.id, since(hours)),
    slow: all(`SELECT id, ts, duration_ms, rows, source, substr(sql_text, 1, 300) sql FROM query_log WHERE connection_id = ? AND ts >= ? AND duration_ms >= ? ORDER BY duration_ms DESC LIMIT 10`, c.id, since(hours), s.slowQueryMs),
    errors: all("SELECT id, ts, source, error, substr(sql_text, 1, 300) sql, request_id FROM query_log WHERE connection_id = ? AND status = 'error' ORDER BY id DESC LIMIT 15", c.id),
    health: all('SELECT ok, latency_ms latencyMs, ts, error, version, trigger FROM health_checks WHERE connection_id = ? ORDER BY id DESC LIMIT 100', c.id),
  });
});

monitoring.post('/connections/:id/check', MON, async (req, res) => {
  const c = loadConnection(req.params.id);
  res.json(await checkConnection(c, 'manual'));
});

// ------------------------------------------------------------------ dashboards
function dashboardRows(hours) {
  return all('SELECT id, title, status, view_count FROM dashboards ORDER BY title').map((d) => {
    const w = queryWindowStats('dashboard_id = ? AND ts >= ?', [d.id, since(hours)]);
    return {
      id: d.id, title: d.title, status: d.status, totalViews: d.view_count,
      views: one("SELECT COUNT(*) n FROM audit_log WHERE action = 'dashboard.viewed' AND target_id = ? AND created_at >= ?", String(d.id), sinceSql(hours)).n,
      viewers: one("SELECT COUNT(DISTINCT user_id) n FROM audit_log WHERE action = 'dashboard.viewed' AND target_id = ? AND created_at >= ?", String(d.id), sinceSql(hours)).n,
      lastViewedAt: one("SELECT MAX(created_at) t FROM audit_log WHERE action = 'dashboard.viewed' AND target_id = ?", String(d.id)).t,
      dataRequests: w.requests, dbQueries: w.dbQueries, queryErrors: w.errors, avgMs: w.avgMs, p95Ms: w.p95Ms, offloadRate: w.offloadRate,
      clientErrors: one("SELECT COUNT(*) n FROM error_log WHERE kind = 'dashboard' AND dashboard_id = ? AND ts >= ?", d.id, since(hours)).n,
    };
  });
}

monitoring.get('/dashboards', MON, (req, res) => {
  const hours = Math.min(720, Math.max(1, Number(req.query.hours) || 24 * 7));
  res.json({ windowHours: hours, dashboards: dashboardRows(hours) });
});

monitoring.get('/dashboards/:id', MON, (req, res) => {
  const d = one('SELECT * FROM dashboards WHERE id = ?', req.params.id);
  if (!d) throw notFound('داشبورد یافت نشد');
  const hours = Math.min(720, Math.max(1, Number(req.query.hours) || 24 * 7));
  res.json({
    dashboard: { id: d.id, title: d.title, status: d.status, currentVersion: d.current_version, totalViews: d.view_count },
    slots: all(`SELECT q.dataset_key key, ds.name dataset, c.name connection, COUNT(*) requests, SUM(q.status IN ('ok','error')) dbQueries, SUM(q.status='error') errors,
        SUM(q.status IN ('cached','coalesced')) offloaded, AVG(CASE WHEN q.status IN ('ok','error') THEN q.duration_ms END) avg_ms, MAX(q.duration_ms) max_ms
      FROM query_log q LEFT JOIN datasets ds ON ds.id = q.dataset_id LEFT JOIN connections c ON c.id = q.connection_id
      WHERE q.dashboard_id = ? AND q.ts >= ? GROUP BY q.dataset_key ORDER BY requests DESC`, d.id, since(hours)),
    viewsByDay: all("SELECT date(created_at) day, COUNT(*) n, COUNT(DISTINCT user_id) users FROM audit_log WHERE action = 'dashboard.viewed' AND target_id = ? AND created_at >= date('now', '-13 days') GROUP BY day ORDER BY day", String(d.id)),
    viewers: all(`SELECT a.username, COUNT(*) n, MAX(a.created_at) last FROM audit_log a WHERE a.action = 'dashboard.viewed' AND a.target_id = ? AND a.created_at >= ?
      GROUP BY a.user_id ORDER BY n DESC LIMIT 20`, String(d.id), sinceSql(hours)),
    queryErrors: all("SELECT id, ts, dataset_key, error, username, request_id FROM query_log WHERE dashboard_id = ? AND status = 'error' ORDER BY id DESC LIMIT 20", d.id),
    clientErrors: all("SELECT id, ts, message, username, details, stack FROM error_log WHERE kind = 'dashboard' AND dashboard_id = ? ORDER BY id DESC LIMIT 20", d.id)
      .map((e) => ({ ...e, details: parseJSON(e.details, null) })),
  });
});

// ------------------------------------------------------------------ JavaScript errors reported by dashboards (via the SDK)
const clientRate = new Map();
export const clientErrors = Router();
clientErrors.post('/', (req, res) => {
  const d = one('SELECT * FROM dashboards WHERE id = ?', Number(req.body?.dashboardId));
  if (!d) throw notFound('داشبورد یافت نشد');
  if (!dashboardAccess(req.user, d)) throw forbidden();
  const now = Date.now();
  const list = (clientRate.get(req.user.id) || []).filter((t) => now - t < 60000);
  if (list.length >= 30) return res.status(202).json({ accepted: false });
  list.push(now);
  clientRate.set(req.user.id, list);
  const b = req.body || {};
  logError({
    ...reqMeta(req), kind: 'dashboard', dashboardId: d.id, ip: req.ip,
    message: String(b.message || 'JavaScript error').slice(0, 1000), stack: b.stack ? String(b.stack).slice(0, 6000) : null,
    details: { version: b.version ?? d.current_version, source: b.source ? String(b.source).slice(0, 300) : null, line: b.line ?? null, column: b.column ?? null, type: b.type || 'error', userAgent: req.get('user-agent')?.slice(0, 200) },
  });
  res.status(202).json({ accepted: true });
});

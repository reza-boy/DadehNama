import crypto from 'node:crypto';
import { run, getSettings } from '../store.js';

/**
 * Monitoring & troubleshooting log writers.
 *  - query_log:  every query sent to a database (and every cache hit / coalesced request)
 *  - error_log:  server errors (5xx + database errors) and JavaScript errors from dashboards
 * Each API request carries a request id (X-Request-Id) that ties a user-visible error to these rows.
 */

const MAX_SQL = 8000;
const json = (v) => (v === undefined ? null : JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? Number(x) : x)).slice(0, 4000));

export const newRequestId = () => crypto.randomBytes(6).toString('hex');

/** Express middleware: assign / propagate a request id. */
export function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[A-Za-z0-9-]{6,64}$/.test(incoming) ? incoming : newRequestId();
  res.set('X-Request-Id', req.id);
  next();
}

/** Common metadata for log rows created while serving a request. */
export const reqMeta = (req, extra = {}) => ({ requestId: req.id, userId: req.user?.id ?? null, username: req.user?.username ?? null, ...extra });

export function logQuery(e) {
  try {
    run(`INSERT INTO query_log (request_id, connection_id, dataset_id, dashboard_id, dataset_key, pipeline_id, run_id, user_id, username,
           source, status, duration_ms, rows, truncated, error, sql_text, params)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      e.requestId ?? null, e.connectionId ?? null, e.datasetId ?? null, e.dashboardId ?? null, e.datasetKey ?? null,
      e.pipelineId ?? null, e.runId ?? null, e.userId ?? null, e.username ?? null,
      e.source || 'other', e.status, e.durationMs ?? null, e.rows ?? null, e.truncated ? 1 : 0,
      e.error ? String(e.error).slice(0, 2000) : null,
      e.sql ? String(e.sql).slice(0, MAX_SQL) : null,
      e.params && Object.keys(e.params).length ? json(e.params) : null);
  } catch (err) {
    console.error('[prism] query log write failed', err.message);
  }
}

export function logError(e) {
  try {
    run(`INSERT INTO error_log (kind, request_id, method, path, status, user_id, username, ip, dashboard_id, message, stack, details)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      e.kind || 'server', e.requestId ?? null, e.method ?? null, e.path ?? null, e.status ?? null, e.userId ?? null, e.username ?? null,
      e.ip ?? null, e.dashboardId ?? null, String(e.message || 'unknown error').slice(0, 2000),
      e.stack ? String(e.stack).slice(0, 8000) : null, e.details ? json(e.details) : null);
  } catch (err) {
    console.error('[prism] error log write failed', err.message);
  }
}

/** Delete log rows older than the retention window (settings.logRetentionDays). */
export function pruneLogs() {
  const days = Math.max(1, Number(getSettings().logRetentionDays) || 30);
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  run('DELETE FROM query_log WHERE ts < ?', cutoff);
  run('DELETE FROM error_log WHERE ts < ?', cutoff);
  run('DELETE FROM health_checks WHERE ts < ?', cutoff);
  run("DELETE FROM pipeline_runs WHERE started_at < datetime('now', ?)", `-${days} days`);
  run("DELETE FROM audit_log WHERE created_at < datetime('now', ?)", `-${Math.max(days, 365)} days`);
}

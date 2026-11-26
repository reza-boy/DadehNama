import crypto from 'node:crypto';
import { config } from '../config.js';
import { one } from '../store.js';
import { decrypt } from '../lib/crypto.js';
import { badRequest, notFound, HttpError } from '../lib/http.js';
import { assertReadOnlySql } from './readonly.js';
import { postgres, redshift, cockroach, timescale } from './postgres.js';
import { mysqlConnector, mariadb } from './mysql.js';
import { mssqlConnector } from './mssql.js';
import { oracleConnector } from './oracle.js';
import { sqliteConnector } from './sqlite.js';
import { mongoConnector } from './mongodb.js';
import { clickhouseConnector } from './clickhouse.js';
import { restConnector } from './rest.js';
import { SSH_FIELDS, throughTunnel, closeTunnel, takeTunnelError } from './tunnel.js';
import { logQuery } from '../lib/monitor.js';

const LIMIT_FIELDS = [
  { name: 'queryTimeout', type: 'number', default: Math.round(config.queryTimeoutMs / 1000), group: 'limits' },
  { name: 'maxRows', type: 'number', default: config.queryMaxRows, group: 'limits' },
];

/** In-memory load statistics per connection (since server start). */
const connStats = new Map();
export function getConnectionStats(id) {
  const s = connStats.get(Number(id));
  if (!s) return { queries: 0, errors: 0, avgMs: null, active: 0, lastQueryAt: null, lastError: null };
  return { queries: s.queries, errors: s.errors, avgMs: s.queries ? Math.round(s.totalMs / s.queries) : null, active: s.active, lastQueryAt: s.lastQueryAt, lastError: s.lastError };
}
function track(id) {
  if (typeof id !== 'number') return null;
  const s = connStats.get(id) || { queries: 0, errors: 0, totalMs: 0, active: 0, lastQueryAt: null, lastError: null };
  connStats.set(id, s);
  s.active += 1;
  const started = Date.now();
  return (err) => {
    s.active -= 1;
    s.queries += 1;
    s.totalMs += Date.now() - started;
    s.lastQueryAt = new Date().toISOString();
    if (err) { s.errors += 1; s.lastError = String(err.message || err).slice(0, 300); }
  };
}

/** Driver registry. To add a database: implement the connector interface and register it here. */
export const CONNECTORS = Object.fromEntries(
  [postgres, mysqlConnector, mssqlConnector, oracleConnector, mariadb, sqliteConnector, mongoConnector, clickhouseConnector, redshift, cockroach, timescale, restConnector]
    // Every host/port based driver can reach a remote server directly or through an SSH tunnel.
    .map((c) => (c.fields.some((f) => f.name === 'host') ? { ...c, fields: [...c.fields, ...SSH_FIELDS] } : c))
    // Per-connection limits: a data warehouse usually needs longer timeouts than an OLTP database.
    .map((c) => ({ ...c, fields: [...c.fields, ...LIMIT_FIELDS] }))
    .map((c) => [c.type, c]),
);

export function getConnector(type) {
  const c = CONNECTORS[type];
  if (!c) throw badRequest(`نوع اتصال «${type}» پشتیبانی نمی‌شود`);
  return c;
}

export function describeConnectors() {
  return Object.values(CONNECTORS).map((c) => ({
    type: c.type, label: c.label, family: c.family, language: c.language, writable: !!c.write,
    fields: c.fields.map(({ secret, ...f }) => ({ ...f, secret: !!secret })), placeholder: c.placeholder || null,
  }));
}

/** Split a submitted config into public fields and validate required ones. */
export function normalizeConfig(type, input, previous = {}) {
  const c = getConnector(type);
  const out = {};
  for (const f of c.fields) {
    let v = input?.[f.name];
    if (f.secret && (v === undefined || v === '' || v === '••••••')) v = previous[f.name]; // keep stored secret
    if (v === undefined || v === '') v = f.default ?? undefined;
    if (f.type === 'number' && v !== undefined) v = Number(v);
    if (f.name === 'queryTimeout' && v !== undefined && !(v >= 1 && v <= 3600)) throw badRequest('زمان مجاز کوئری باید بین ۱ تا ۳۶۰۰ ثانیه باشد');
    if (f.name === 'maxRows' && v !== undefined && !(v >= 1 && v <= 1000000)) throw badRequest('حداکثر سطر باید بین ۱ تا ۱٬۰۰۰٬۰۰۰ باشد');
    if (f.type === 'boolean') v = v === true || v === 'true';
    if (f.required && (v === undefined || v === '')) throw badRequest(`فیلد «${f.name}» الزامی است`);
    if (v !== undefined) out[f.name] = v;
  }
  return out;
}

export function maskConfig(type, cfg) {
  const c = CONNECTORS[type];
  const out = {};
  for (const f of c?.fields || []) if (cfg[f.name] !== undefined) out[f.name] = f.secret ? '••••••' : cfg[f.name];
  return out;
}

function contextFor(conn, overrides = {}) {
  return {
    key: `${conn.id ?? 'tmp'}:${conn.updated_at ?? crypto.randomUUID()}:${conn.read_only ? 'ro' : 'rw'}`,
    readOnly: !!conn.read_only,
    timeoutMs: config.queryTimeoutMs,
    maxRows: config.queryMaxRows,
    ...overrides,
  };
}

export function loadConnection(id) {
  const conn = one('SELECT * FROM connections WHERE id = ?', id);
  if (!conn) throw notFound('اتصال یافت نشد');
  return conn;
}

function wrapError(e, key) {
  const tunnelMsg = key && takeTunnelError(key);
  if (tunnelMsg) return new HttpError(400, tunnelMsg);
  if (e instanceof HttpError) return e;
  const msg = e?.message || String(e);
  return new HttpError(400, `خطای پایگاه داده: ${msg}`.slice(0, 1000));
}

/** Execute a query against a stored connection with all guards applied. */
export async function runQuery(conn, text, values = {}, overrides = {}) {
  const c = getConnector(conn.type);
  const ctx = contextFor(conn, overrides);
  if (ctx.readOnly && c.language === 'sql') assertReadOnlySql(text);
  const started = Date.now();
  const done = track(conn.id);
  try {
    const stored = decrypt(conn.config_enc);
    // Connection-level limits apply unless the caller set its own (ETL extraction, editor preview).
    if (!('timeoutMs' in overrides) && stored.queryTimeout) ctx.timeoutMs = stored.queryTimeout * 1000;
    if (!('maxRows' in overrides) && stored.maxRows) ctx.maxRows = stored.maxRows;
    const cfg = await throughTunnel(stored, ctx.key);
    const r = await c.query(cfg, text, values, ctx);
    const truncated = r.rows.length > ctx.maxRows;
    const rows = truncated ? r.rows.slice(0, ctx.maxRows) : r.rows;
    const columns = r.columns?.length ? r.columns : Object.keys(rows[0] || {}).map((name) => ({ name, type: 'text' }));
    done?.();
    const durationMs = Date.now() - started;
    if (typeof conn.id === 'number') logQuery({ ...overrides.meta, connectionId: conn.id, status: 'ok', durationMs, rows: rows.length, truncated, sql: text, params: values });
    return { columns, rows, rowCount: rows.length, truncated, durationMs };
  } catch (e) {
    const err = wrapError(e, ctx.key);
    done?.(err);
    if (typeof conn.id === 'number') logQuery({ ...overrides.meta, connectionId: conn.id, status: 'error', durationMs: Date.now() - started, error: err.message, sql: text, params: values });
    throw err;
  }
}

export async function testConnection(type, cfg) {
  const c = getConnector(type);
  const ctx = contextFor({ id: 'test', read_only: 1 }, { key: `test:${crypto.randomUUID()}` });
  const started = Date.now();
  try {
    const info = await c.test(await throughTunnel(cfg, ctx.key), ctx);
    return { ok: true, ...info, durationMs: Date.now() - started };
  } catch (e) {
    return { ok: false, error: wrapError(e, ctx.key).message, durationMs: Date.now() - started };
  } finally {
    await c.dispose?.(ctx.key);
    await closeTunnel(ctx.key);
  }
}

export async function connectionSchema(conn) {
  const c = getConnector(conn.type);
  try {
    const ctx = contextFor(conn);
    return await c.schema(await throughTunnel(decrypt(conn.config_enc), ctx.key), ctx);
  } catch (e) {
    throw wrapError(e);
  }
}

export async function writeToConnection(conn, spec) {
  const c = getConnector(conn.type);
  if (!c.write) throw badRequest(`نوشتن در اتصال ${c.label} پشتیبانی نمی‌شود`);
  if (conn.read_only && conn.is_system !== 2) throw badRequest('اتصال مقصد فقط‌خواندنی است؛ ابتدا حالت نوشتن را برای آن فعال کنید');
  try {
    const ctx = contextFor(conn);
    return await c.write(await throughTunnel(decrypt(conn.config_enc), ctx.key), ctx, spec);
  } catch (e) {
    throw wrapError(e);
  }
}

export async function disposeConnection(conn) {
  const c = CONNECTORS[conn.type];
  for (const mode of ['ro', 'rw']) {
    const key = `${conn.id}:${conn.updated_at}:${mode}`;
    await c?.dispose?.(key);
    await closeTunnel(key);
  }
}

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

/** Driver registry. To add a database: implement the connector interface and register it here. */
export const CONNECTORS = Object.fromEntries(
  [postgres, mysqlConnector, mssqlConnector, oracleConnector, mariadb, sqliteConnector, mongoConnector, clickhouseConnector, redshift, cockroach, timescale, restConnector]
    // Every host/port based driver can reach a remote server directly or through an SSH tunnel.
    .map((c) => (c.fields.some((f) => f.name === 'host') ? { ...c, fields: [...c.fields, ...SSH_FIELDS] } : c))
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
  try {
    const cfg = await throughTunnel(decrypt(conn.config_enc), ctx.key);
    const r = await c.query(cfg, text, values, ctx);
    const truncated = r.rows.length > ctx.maxRows;
    const rows = truncated ? r.rows.slice(0, ctx.maxRows) : r.rows;
    const columns = r.columns?.length ? r.columns : Object.keys(rows[0] || {}).map((name) => ({ name, type: 'text' }));
    return { columns, rows, rowCount: rows.length, truncated, durationMs: Date.now() - started };
  } catch (e) {
    throw wrapError(e, ctx.key);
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

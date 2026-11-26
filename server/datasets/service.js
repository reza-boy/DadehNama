import { one } from '../store.js';
import { badRequest, notFound, parseJSON } from '../lib/http.js';
import { getConnector, loadConnection, runQuery } from '../connectors/index.js';
import { extractParamNames } from '../connectors/params.js';
import { logQuery } from '../lib/monitor.js';
import { PERIOD_TYPES, normalizePeriod, periodRange, periodLabel } from '../etl/jalali.js';

const PERIOD_PARTS = ['from', 'to', 'end'];

const cache = new Map();
const CACHE_MAX = 500;

export function loadDataset(id) {
  const ds = one('SELECT * FROM datasets WHERE id = ?', id);
  if (!ds) throw notFound('دیتاست یافت نشد');
  return { ...ds, params: parseJSON(ds.params, []), columns: parseJSON(ds.columns, []) };
}

function coerce(def, raw) {
  const empty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
  if (empty(raw)) {
    if (!empty(def.default)) raw = def.default;
    else if (def.required) throw badRequest(`پارامتر «${def.label || def.name}» الزامی است`);
    else return null;
  }
  const one = (v) => {
    if (v !== null && typeof v === 'object') throw badRequest(`مقدار پارامتر «${def.name}» نامعتبر است`);
    if (def.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) throw badRequest(`پارامتر «${def.name}» باید عدد باشد`);
      return n;
    }
    if (def.type === 'date' && !/^\d{4}-\d{2}-\d{2}/.test(String(v))) throw badRequest(`پارامتر «${def.name}» باید تاریخ (YYYY-MM-DD) باشد`);
    if (PERIOD_TYPES.includes(def.type)) {
      const p = normalizePeriod(def.type, v);
      if (!p) throw badRequest(`پارامتر «${def.label || def.name}» باید ${periodLabel(def.type)} یا current/previous باشد`);
      return p;
    }
    return String(v).slice(0, 1000);
  };
  if (PERIOD_TYPES.includes(def.type)) return one(Array.isArray(raw) ? raw[0] : raw);
  if (Array.isArray(raw)) {
    if (!def.multiple) throw badRequest(`پارامتر «${def.name}» چندمقداری نیست`);
    return raw.slice(0, 500).map(one);
  }
  return def.multiple ? [one(raw)] : one(raw);
}

/** Build the final value map: declared params (coerced) + user.* attributes for RLS. */
export function resolveParams(ds, input = {}, user) {
  const values = {};
  for (const def of ds.params) {
    values[def.name] = coerce(def, input[def.name]);
    // Jalali periods also expose Gregorian bounds: {{p.from}} first day, {{p.to}} last day, {{p.end}} day after.
    if (PERIOD_TYPES.includes(def.type)) {
      const r = values[def.name] ? periodRange(def.type, values[def.name]) : null;
      for (const part of PERIOD_PARTS) values[`${def.name}.${part}`] = r ? r[part] : null;
    }
  }
  const referenced = [...extractParamNames(ds.query), ...extractParamNames(ds.rls_filter || '')];
  for (const name of referenced) {
    if (name.startsWith('user.')) {
      const attr = name.slice(5);
      const v = attr === 'id' ? user?.id : attr === 'username' ? user?.username : attr === 'department' ? user?.department : user?.attributes?.[attr];
      values[name] = v ?? null;
    } else if (!(name in values)) {
      throw badRequest(`پارامتر «${name}» در کوئری استفاده شده ولی تعریف نشده است`);
    }
  }
  return values;
}

/** Wrap the query with the row-level-security predicate (SQL connections only). */
function applyRls(ds, conn, user, values) {
  if (!ds.rls_filter?.trim() || user?.permissions?.has('datasets.bypass_rls')) return ds.query;
  const c = getConnector(conn.type);
  if (c.language !== 'sql') throw badRequest('امنیت سطح سطر فقط برای اتصال‌های SQL پشتیبانی می‌شود');
  for (const name of extractParamNames(ds.rls_filter)) {
    if (name.startsWith('user.') && values[name] == null) {
      throw badRequest('ویژگی کاربری لازم برای امنیت سطح سطر تعریف نشده است؛ با مدیر سیستم تماس بگیرید');
    }
  }
  return `SELECT * FROM (${ds.query.replace(/;\s*$/, '')}) prism_rls WHERE ${ds.rls_filter}`;
}

/** Identical queries already running against the warehouse: later callers wait for the same result. */
const inflight = new Map();
const datasetStats = new Map();
const bump = (connId, field) => {
  const s = datasetStats.get(connId) || { cacheHits: 0, coalesced: 0 };
  s[field] += 1;
  datasetStats.set(connId, s);
};
export const getDatasetStats = (connId) => datasetStats.get(connId) || { cacheHits: 0, coalesced: 0 };

/**
 * Execute a dataset for a user, with param validation, RLS, TTL caching and request coalescing.
 * Coalescing protects the source warehouse: when many viewers open the same dashboard at once,
 * only one query per distinct (dataset, SQL after RLS, parameter values) reaches the database.
 */
export async function executeDataset(ds, input, user, { useCache = true, meta = {} } = {}) {
  const conn = loadConnection(ds.connection_id);
  const values = resolveParams(ds, input, user);
  const text = applyRls(ds, conn, user, values);
  const key = JSON.stringify([ds.id, ds.updated_at, conn.updated_at, text, values]);
  const logMeta = { ...meta, datasetId: ds.id || null, userId: meta.userId ?? user?.id ?? null, username: meta.username ?? user?.username ?? null };
  if (useCache) {
    const hit = ds.cache_ttl > 0 ? cache.get(key) : null;
    if (hit && hit.expires > Date.now()) {
      bump(conn.id, 'cacheHits');
      logQuery({ ...logMeta, connectionId: conn.id, status: 'cached', durationMs: 0, rows: hit.result.rowCount, params: values });
      return { ...hit.result, cached: true };
    }
    if (inflight.has(key)) {
      bump(conn.id, 'coalesced');
      const shared = await inflight.get(key);
      logQuery({ ...logMeta, connectionId: conn.id, status: 'coalesced', durationMs: shared.durationMs, rows: shared.rowCount, params: values });
      return { ...shared, cached: false, coalesced: true };
    }
  }
  const paramTypes = Object.fromEntries(ds.params.map((p) => [p.name, PERIOD_TYPES.includes(p.type) ? 'text' : p.type || 'text']));
  for (const p of ds.params) if (PERIOD_TYPES.includes(p.type)) for (const part of PERIOD_PARTS) paramTypes[`${p.name}.${part}`] = 'date';
  for (const name of Object.keys(values)) if (name.startsWith('user.')) paramTypes[name] = 'text';
  const pending = runQuery(conn, text, values, { paramTypes, meta: logMeta });
  if (useCache) inflight.set(key, pending);
  try {
    const result = await pending;
    if (ds.cache_ttl > 0) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(key, { result, expires: Date.now() + ds.cache_ttl * 1000 });
    }
    return { ...result, cached: false };
  } finally {
    if (inflight.get(key) === pending) inflight.delete(key);
  }
}

export function invalidateDatasetCache() {
  cache.clear();
}

import { one } from '../store.js';
import { badRequest, notFound, parseJSON } from '../lib/http.js';
import { getConnector, loadConnection, runQuery } from '../connectors/index.js';
import { extractParamNames } from '../connectors/params.js';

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
    return String(v).slice(0, 1000);
  };
  if (Array.isArray(raw)) {
    if (!def.multiple) throw badRequest(`پارامتر «${def.name}» چندمقداری نیست`);
    return raw.slice(0, 500).map(one);
  }
  return def.multiple ? [one(raw)] : one(raw);
}

/** Build the final value map: declared params (coerced) + user.* attributes for RLS. */
export function resolveParams(ds, input = {}, user) {
  const values = {};
  for (const def of ds.params) values[def.name] = coerce(def, input[def.name]);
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

/** Execute a dataset for a user, with param validation, RLS and TTL caching. */
export async function executeDataset(ds, input, user, { useCache = true } = {}) {
  const conn = loadConnection(ds.connection_id);
  const values = resolveParams(ds, input, user);
  const text = applyRls(ds, conn, user, values);
  const key = JSON.stringify([ds.id, ds.updated_at, conn.updated_at, text, values]);
  const hit = useCache && ds.cache_ttl > 0 ? cache.get(key) : null;
  if (hit && hit.expires > Date.now()) return { ...hit.result, cached: true };
  const paramTypes = Object.fromEntries(ds.params.map((p) => [p.name, p.type || 'text']));
  for (const name of Object.keys(values)) if (name.startsWith('user.')) paramTypes[name] = 'text';
  const result = await runQuery(conn, text, values, { paramTypes });
  if (ds.cache_ttl > 0) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, { result, expires: Date.now() + ds.cache_ttl * 1000 });
  }
  return { ...result, cached: false };
}

export function invalidateDatasetCache() {
  cache.clear();
}

import { badRequest } from '../lib/http.js';

export const PARAM_RE = /\{\{\s*([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)?)\s*\}\}/g;
const EXACT_RE = /^\{\{\s*([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)?)\s*\}\}$/;

export function extractParamNames(text) {
  return [...new Set([...String(text).matchAll(PARAM_RE)].map((m) => m[1]))];
}

function lookup(values, name) {
  if (!(name in values)) throw badRequest(`مقدار پارامتر «${name}» مشخص نشده است`);
  return values[name];
}

export function sqlLiteral(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw badRequest('عدد نامعتبر');
    return String(v);
  }
  if (typeof v === 'boolean') return v ? '1' : '0';
  return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

/**
 * Turn {{name}} placeholders into the driver's native bind syntax so user-supplied values
 * never become part of the SQL text. Arrays expand into a list (for IN (...)).
 *  - dollar:   $1, $2 ...  (PostgreSQL)      -> params: array
 *  - question: ?           (MySQL, SQLite)    -> params: array
 *  - at:       @p0 ...     (SQL Server)       -> params: object
 *  - colon:    :p0 ...     (Oracle)           -> params: object
 *  - inline:   escaped literal (ClickHouse)
 */
const PG_CAST = { text: '::text', number: '::numeric', date: '::date' };

export function bindSql(text, values, style, types = {}) {
  const positional = [];
  const named = {};
  let n = 0;
  let current = null;
  const one = (v) => {
    switch (style) {
      // PostgreSQL cannot infer the type of e.g. `$1 IS NULL`, so declared parameter types become casts.
      case 'dollar': positional.push(v); return `$${positional.length}${PG_CAST[types[current]] || (v === null ? '::text' : '')}`;
      case 'question': positional.push(v); return '?';
      case 'at': { const k = `p${n++}`; named[k] = v; return `@${k}`; }
      case 'colon': { const k = `p${n++}`; named[k] = v; return `:${k}`; }
      default: return sqlLiteral(v);
    }
  };
  const out = String(text).replace(PARAM_RE, (_, name) => {
    const v = lookup(values, name);
    current = name;
    if (Array.isArray(v)) return v.length ? v.map(one).join(', ') : one(null);
    return one(v);
  });
  return { text: out, params: style === 'at' || style === 'colon' ? named : positional };
}

/** Substitute params inside a parsed JSON query document (MongoDB / REST). */
export function bindJson(doc, values) {
  const walk = (node) => {
    if (typeof node === 'string') {
      const exact = node.match(EXACT_RE);
      if (exact) return lookup(values, exact[1]);
      return node.replace(PARAM_RE, (_, name) => String(lookup(values, name) ?? ''));
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v)]));
    return node;
  };
  return walk(doc);
}

export function parseJsonQuery(text) {
  if (typeof text === 'object' && text) return text;
  try {
    return JSON.parse(text);
  } catch (e) {
    throw badRequest(`کوئری JSON نامعتبر است: ${e.message}`);
  }
}

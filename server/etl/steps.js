import { DatabaseSync } from 'node:sqlite';
import { compile } from './expr.js';
import { toJalali, toGregorian, normalizeDigits } from './jalali.js';
import { inferColumns, writeRows } from '../connectors/sqlwriter.js';
import { assertReadOnlySql } from '../connectors/readonly.js';
import { badRequest } from '../lib/http.js';

const isEmpty = (v) => v === null || v === undefined || v === '';
const cmp = (a, b) => {
  if (isEmpty(a) && isEmpty(b)) return 0;
  if (isEmpty(a)) return 1;
  if (isEmpty(b)) return -1;
  const na = Number(a); const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return String(a).localeCompare(String(b), 'fa');
};

function condition(c) {
  const v = c.value;
  const num = (x) => Number(x);
  switch (c.op) {
    case '=': return (r) => String(r[c.column] ?? '') === String(v ?? '');
    case '!=': return (r) => String(r[c.column] ?? '') !== String(v ?? '');
    case '>': return (r) => !isEmpty(r[c.column]) && cmp(r[c.column], v) > 0;
    case '>=': return (r) => !isEmpty(r[c.column]) && cmp(r[c.column], v) >= 0;
    case '<': return (r) => !isEmpty(r[c.column]) && cmp(r[c.column], v) < 0;
    case '<=': return (r) => !isEmpty(r[c.column]) && cmp(r[c.column], v) <= 0;
    case 'between': return (r) => !isEmpty(r[c.column]) && cmp(r[c.column], v?.[0]) >= 0 && cmp(r[c.column], v?.[1]) <= 0;
    case 'contains': return (r) => String(r[c.column] ?? '').includes(String(v));
    case 'not_contains': return (r) => !String(r[c.column] ?? '').includes(String(v));
    case 'starts_with': return (r) => String(r[c.column] ?? '').startsWith(String(v));
    case 'ends_with': return (r) => String(r[c.column] ?? '').endsWith(String(v));
    case 'in': { const set = new Set((Array.isArray(v) ? v : String(v).split(',')).map((x) => String(x).trim())); return (r) => set.has(String(r[c.column] ?? '')); }
    case 'not_in': { const set = new Set((Array.isArray(v) ? v : String(v).split(',')).map((x) => String(x).trim())); return (r) => !set.has(String(r[c.column] ?? '')); }
    case 'is_null': return (r) => isEmpty(r[c.column]);
    case 'not_null': return (r) => !isEmpty(r[c.column]);
    default: throw badRequest(`عملگر فیلتر نامعتبر: ${c.op}`);
  }
  void num;
}

function castValue(v, type) {
  if (isEmpty(v)) return null;
  switch (type) {
    case 'number': { const n = Number(normalizeDigits(v).replace(/,/g, '')); return Number.isNaN(n) ? null : n; }
    case 'integer': { const n = parseInt(normalizeDigits(v).replace(/,/g, ''), 10); return Number.isNaN(n) ? null : n; }
    case 'text': return String(v);
    case 'boolean': return ['1', 'true', 'yes', 'بله', 'y'].includes(String(v).toLowerCase().trim());
    case 'date': { const d = new Date(normalizeDigits(v)); return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10); }
    case 'datetime': { const d = new Date(normalizeDigits(v)); return Number.isNaN(d.getTime()) ? null : d.toISOString(); }
    default: throw badRequest(`نوع داده نامعتبر: ${type}`);
  }
}

const AGG = {
  sum: (vals) => vals.reduce((s, v) => s + (Number(v) || 0), 0),
  avg: (vals) => { const n = vals.filter((v) => !isEmpty(v)); return n.length ? n.reduce((s, v) => s + Number(v), 0) / n.length : null; },
  count: (vals) => vals.length,
  count_non_null: (vals) => vals.filter((v) => !isEmpty(v)).length,
  count_distinct: (vals) => new Set(vals.filter((v) => !isEmpty(v)).map(String)).size,
  min: (vals) => vals.filter((v) => !isEmpty(v)).reduce((m, v) => (m === null || cmp(v, m) < 0 ? v : m), null),
  max: (vals) => vals.filter((v) => !isEmpty(v)).reduce((m, v) => (m === null || cmp(v, m) > 0 ? v : m), null),
  first: (vals) => vals[0] ?? null,
  last: (vals) => vals[vals.length - 1] ?? null,
};

function groupRows(rows, keys) {
  const groups = new Map();
  for (const r of rows) {
    const k = JSON.stringify(keys.map((c) => r[c] ?? null));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return groups;
}

const CLEANERS = {
  trim: (s) => s.trim().replace(/\s+/g, ' '),
  lower: (s) => s.toLowerCase(),
  upper: (s) => s.toUpperCase(),
  digits_latin: (s) => normalizeDigits(s),
  persian_chars: (s) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/‌+/g, '‌'),
  remove_commas: (s) => s.replace(/[,٬]/g, ''),
};

/** Each step: (rows, config, helpers) => rows. helpers.extract(source) loads a secondary source. */
export const STEPS = {
  select: (rows, s) => {
    const cols = (s.columns || []).map((c) => (typeof c === 'string' ? { name: c } : c));
    if (!cols.length) throw badRequest('هیچ ستونی انتخاب نشده است');
    return rows.map((r) => Object.fromEntries(cols.map((c) => [c.as || c.name, r[c.name] ?? null])));
  },
  rename: (rows, s) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [s.map?.[k] || k, v]))),
  drop: (rows, s) => { const d = new Set(s.columns || []); return rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !d.has(k)))); },
  filter: (rows, s) => {
    if (s.expression) { const f = compile(s.expression); return rows.filter((r) => !!f(r)); }
    const conds = (s.conditions || []).map(condition);
    if (!conds.length) return rows;
    return s.logic === 'or' ? rows.filter((r) => conds.some((c) => c(r))) : rows.filter((r) => conds.every((c) => c(r)));
  },
  cast: (rows, s) => rows.map((r) => { const o = { ...r }; for (const c of s.columns || []) o[c.name] = castValue(r[c.name], c.type); return o; }),
  formula: (rows, s) => {
    if (!s.name) throw badRequest('نام ستون محاسباتی الزامی است');
    const f = compile(s.expression);
    return rows.map((r) => ({ ...r, [s.name]: f(r) }));
  },
  aggregate: (rows, s) => {
    const keys = s.groupBy || [];
    const metrics = s.metrics || [];
    if (!metrics.length) throw badRequest('حداقل یک معیار تجمیع لازم است');
    const out = [];
    for (const group of groupRows(rows, keys).values()) {
      const o = Object.fromEntries(keys.map((k) => [k, group[0][k] ?? null]));
      for (const m of metrics) {
        if (!AGG[m.fn]) throw badRequest(`تابع تجمیع نامعتبر: ${m.fn}`);
        o[m.as || `${m.fn}_${m.column || 'rows'}`] = AGG[m.fn](group.map((r) => (m.column ? r[m.column] : 1)));
      }
      out.push(o);
    }
    return out;
  },
  join: async (rows, s, h) => {
    const right = await h.extract(s.source);
    const on = s.on || [];
    if (!on.length) throw badRequest('شرط اتصال (Join) مشخص نشده است');
    const index = groupRows(right, on.map((p) => p.right));
    const prefix = s.prefix || '';
    const rightCols = right.length ? Object.keys(right[0]) : [];
    const out = [];
    for (const l of rows) {
      const matches = index.get(JSON.stringify(on.map((p) => l[p.left] ?? null))) || [];
      if (matches.length) for (const m of matches) {
        const o = { ...l };
        for (const c of rightCols) if (!on.some((p) => p.right === c && !prefix)) o[(c in l && !prefix) ? `${c}_2` : prefix + c] = m[c];
        out.push(o);
      } else if (s.how === 'left') {
        const o = { ...l };
        for (const c of rightCols) if (!on.some((p) => p.right === c && !prefix)) o[(c in l && !prefix) ? `${c}_2` : prefix + c] = null;
        out.push(o);
      }
    }
    return out;
  },
  union: async (rows, s, h) => [...rows, ...(await h.extract(s.source))],
  dedupe: (rows, s) => {
    const seen = new Set();
    return rows.filter((r) => {
      const k = JSON.stringify(s.columns?.length ? s.columns.map((c) => r[c]) : Object.values(r));
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  },
  sort: (rows, s) => {
    const by = s.by || [];
    return [...rows].sort((a, b) => { for (const o of by) { const d = cmp(a[o.column], b[o.column]); if (d) return o.dir === 'desc' ? -d : d; } return 0; });
  },
  limit: (rows, s) => rows.slice(Number(s.offset) || 0, (Number(s.offset) || 0) + (Number(s.count) || rows.length)),
  fill_null: (rows, s) => {
    const cols = s.columns || [];
    if (s.mode === 'previous') {
      const last = {};
      return rows.map((r) => { const o = { ...r }; for (const c of cols) { if (isEmpty(o[c])) o[c] = last[c] ?? null; else last[c] = o[c]; } return o; });
    }
    return rows.map((r) => { const o = { ...r }; for (const c of cols) if (isEmpty(o[c])) o[c] = s.value ?? null; return o; });
  },
  clean: (rows, s) => {
    const ops = (s.ops || []).map((o) => { if (!CLEANERS[o]) throw badRequest(`عملیات پاکسازی نامعتبر: ${o}`); return CLEANERS[o]; });
    return rows.map((r) => { const o = { ...r }; for (const c of s.columns || []) if (typeof o[c] === 'string') o[c] = ops.reduce((v, f) => f(v), o[c]); return o; });
  },
  jalali: (rows, s) => {
    const fn = s.direction === 'to_gregorian' ? toGregorian : toJalali;
    const target = s.target || s.column;
    return rows.map((r) => ({ ...r, [target]: fn(r[s.column]) }));
  },
  pivot: (rows, s) => {
    const index = s.index || [];
    if (!s.column || !s.value) throw badRequest('ستون محور و مقدار برای Pivot الزامی است');
    const agg = AGG[s.fn || 'sum'];
    const pivotValues = [...new Set(rows.map((r) => String(r[s.column] ?? '')))].slice(0, 200);
    const out = [];
    for (const group of groupRows(rows, index).values()) {
      const o = Object.fromEntries(index.map((k) => [k, group[0][k] ?? null]));
      for (const pv of pivotValues) o[pv] = agg(group.filter((r) => String(r[s.column] ?? '') === pv).map((r) => r[s.value]));
      out.push(o);
    }
    return out;
  },
  sql: async (rows, s) => {
    assertReadOnlySql(s.query);
    const mem = new DatabaseSync(':memory:');
    try {
      if (rows.length) await writeRows('sqlite', (q, p = []) => mem.prepare(q).run(...p), { table: 'input', rows, columns: inferColumns(rows), mode: 'replace' });
      else mem.exec('CREATE TABLE input (_empty TEXT)');
      return mem.prepare(s.query).all().map((r) => ({ ...r }));
    } finally {
      mem.close();
    }
  },
};

export const STEP_TYPES = Object.keys(STEPS);

export async function applySteps(rows, steps, helpers, onStep) {
  let current = rows;
  for (const [i, step] of (steps || []).entries()) {
    if (step.disabled) continue;
    const fn = STEPS[step.type];
    if (!fn) throw badRequest(`نوع گام ناشناخته: ${step.type}`);
    const started = Date.now();
    const before = current.length;
    onStep?.({ phase: 'start', index: i, type: step.type, rowsIn: before, rows: current });
    try {
      current = await fn(current, step, helpers);
    } catch (e) {
      e.message = `گام ${i + 1} (${step.type}): ${e.message}`;
      e.stepIndex = i;
      e.stepType = step.type;
      throw e;
    }
    onStep?.({ phase: 'done', index: i, type: step.type, rowsIn: before, rowsOut: current.length, ms: Date.now() - started, rows: current });
  }
  return current;
}

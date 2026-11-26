/**
 * Safe expression language for ETL formula / filter steps (no eval).
 *   price * qty            [نام ستون] + 1          if(amount > 100, 'بزرگ', 'کوچک')
 *   concat(first, ' ', last)   round(x, 2)   year(order_date)   to_jalali(order_date)
 * Operators: + - * / %  &(concat)  = != <> < <= > >=  and or not
 */
import { toJalali } from './jalali.js';
import { badRequest } from '../lib/http.js';

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1]))) {
      const m = src.slice(i).match(/^\d*\.?\d+(e[+-]?\d+)?/i);
      tokens.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue;
    }
    if (ch === "'" || ch === '"') {
      let j = i + 1; let s = '';
      while (j < src.length && src[j] !== ch) { if (src[j] === '\\' && j + 1 < src.length) j++; s += src[j++]; }
      if (j >= src.length) throw badRequest('رشته بسته نشده در فرمول');
      tokens.push({ t: 'str', v: s }); i = j + 1; continue;
    }
    if (ch === '[') {
      const j = src.indexOf(']', i);
      if (j < 0) throw badRequest('براکت بسته نشده در فرمول');
      tokens.push({ t: 'id', v: src.slice(i + 1, j) }); i = j + 1; continue;
    }
    const op = src.slice(i).match(/^(<=|>=|!=|<>|==|[-+*/%&=<>(),])/);
    if (op) { tokens.push({ t: 'op', v: op[0] }); i += op[0].length; continue; }
    const id = src.slice(i).match(/^[\p{L}_][\p{L}\p{N}_.]*/u);
    if (id) {
      const w = id[0].toLowerCase();
      if (['and', 'or', 'not'].includes(w)) tokens.push({ t: 'op', v: w });
      else if (['true', 'false', 'null'].includes(w)) tokens.push({ t: 'lit', v: w === 'null' ? null : w === 'true' });
      else tokens.push({ t: 'id', v: id[0] });
      i += id[0].length; continue;
    }
    throw badRequest(`کاراکتر نامعتبر در فرمول: «${ch}»`);
  }
  return tokens;
}

const PREC = { or: 1, and: 2, '=': 3, '==': 3, '!=': 3, '<>': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '&': 5, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };

function parse(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const expect = (v) => { const t = next(); if (!t || t.v !== v) throw badRequest(`در فرمول «${v}» انتظار می‌رفت`); };
  function primary() {
    const t = next();
    if (!t) throw badRequest('فرمول ناقص است');
    if (t.t === 'num' || t.t === 'str' || t.t === 'lit') return { k: 'lit', v: t.v };
    if (t.t === 'op' && t.v === '(') { const e = expr(0); expect(')'); return e; }
    if (t.t === 'op' && t.v === '-') return { k: 'neg', a: expr(7) };
    if (t.t === 'op' && t.v === 'not') return { k: 'not', a: expr(3) };
    if (t.t === 'id') {
      if (peek()?.v === '(') {
        next(); const args = [];
        if (peek()?.v !== ')') { do { args.push(expr(0)); } while (peek()?.v === ',' && next()); }
        expect(')');
        const fn = t.v.toLowerCase();
        if (!FUNCS[fn]) throw badRequest(`تابع ناشناخته در فرمول: ${t.v}`);
        return { k: 'call', fn, args };
      }
      return { k: 'col', name: t.v };
    }
    throw badRequest(`عبارت نامعتبر در فرمول: «${t.v}»`);
  }
  function expr(minPrec) {
    let left = primary();
    while (peek()?.t === 'op' && PREC[peek().v] > minPrec) {
      const op = next().v;
      left = { k: 'bin', op, a: left, b: expr(PREC[op]) };
    }
    return left;
  }
  const ast = expr(0);
  if (pos < tokens.length) throw badRequest(`بخش اضافه در فرمول: «${tokens[pos].v}»`);
  return ast;
}

const toNum = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const toDate = (v) => { if (v == null || v === '') return null; const d = v instanceof Date ? v : new Date(v); return Number.isNaN(d.getTime()) ? null : d; };

const FUNCS = {
  if: (c, a, b) => (c ? a : b),
  coalesce: (...a) => a.find((x) => x !== null && x !== undefined && x !== '') ?? null,
  round: (x, n = 0) => (toNum(x) == null ? null : Math.round(toNum(x) * 10 ** n) / 10 ** n),
  floor: (x) => (toNum(x) == null ? null : Math.floor(toNum(x))),
  ceil: (x) => (toNum(x) == null ? null : Math.ceil(toNum(x))),
  abs: (x) => (toNum(x) == null ? null : Math.abs(toNum(x))),
  number: (x) => toNum(x),
  text: (x) => (x == null ? '' : String(x)),
  upper: (s) => (s == null ? null : String(s).toUpperCase()),
  lower: (s) => (s == null ? null : String(s).toLowerCase()),
  trim: (s) => (s == null ? null : String(s).trim()),
  len: (s) => (s == null ? 0 : String(s).length),
  concat: (...a) => a.map((x) => (x == null ? '' : String(x))).join(''),
  substr: (s, start, n) => (s == null ? null : String(s).substr(Math.max(0, Number(start) - 1), n == null ? undefined : Number(n))),
  replace: (s, a, b) => (s == null ? null : String(s).split(String(a)).join(String(b ?? ''))),
  contains: (s, sub) => s != null && String(s).includes(String(sub)),
  year: (d) => toDate(d)?.getFullYear() ?? null,
  month: (d) => (toDate(d) ? toDate(d).getMonth() + 1 : null),
  day: (d) => toDate(d)?.getDate() ?? null,
  date: (d) => toDate(d)?.toISOString().slice(0, 10) ?? null,
  now: () => new Date().toISOString(),
  datediff: (a, b) => { const x = toDate(a); const y = toDate(b); return x && y ? Math.round((x - y) / 86400000) : null; },
  to_jalali: (d) => toJalali(d),
  jalali_year: (d) => (toJalali(d) ? Number(toJalali(d).slice(0, 4)) : null),
  jalali_month: (d) => (toJalali(d) ? Number(toJalali(d).slice(5, 7)) : null),
};

function evaluate(n, row) {
  switch (n.k) {
    case 'lit': return n.v;
    case 'col': {
      if (!(n.name in row)) throw badRequest(`ستون «${n.name}» در فرمول وجود ندارد`);
      return row[n.name];
    }
    case 'neg': return -toNum(evaluate(n.a, row));
    case 'not': return !evaluate(n.a, row);
    case 'call': return FUNCS[n.fn](...n.args.map((a) => evaluate(a, row)));
    case 'bin': {
      if (n.op === 'and') return !!(evaluate(n.a, row) && evaluate(n.b, row));
      if (n.op === 'or') return !!(evaluate(n.a, row) || evaluate(n.b, row));
      const a = evaluate(n.a, row);
      const b = evaluate(n.b, row);
      switch (n.op) {
        case '&': return `${a ?? ''}${b ?? ''}`;
        case '+': return typeof a === 'string' && Number.isNaN(Number(a)) ? `${a}${b ?? ''}` : (a == null || b == null ? null : Number(a) + Number(b));
        case '-': return a == null || b == null ? null : Number(a) - Number(b);
        case '*': return a == null || b == null ? null : Number(a) * Number(b);
        case '/': return a == null || b == null || Number(b) === 0 ? null : Number(a) / Number(b);
        case '%': return a == null || b == null || Number(b) === 0 ? null : Number(a) % Number(b);
        case '=': case '==': return a == b; // eslint-disable-line eqeqeq
        case '!=': case '<>': return a != b; // eslint-disable-line eqeqeq
        case '<': return a < b;
        case '<=': return a <= b;
        case '>': return a > b;
        case '>=': return a >= b;
      }
    }
  }
  return null;
}

export function compile(source) {
  const ast = parse(tokenize(String(source || '')));
  return (row) => evaluate(ast, row);
}

export const FUNCTION_NAMES = Object.keys(FUNCS);

import { badRequest } from '../lib/http.js';

const ALLOWED_START = /^(select|with|show|describe|desc|explain|values|table)\b/i;
const FORBIDDEN = /\b(insert|update|delete|merge|upsert|drop|alter|create|truncate|grant|revoke|exec|execute|call|copy|attach|detach|vacuum|reindex|lock|rename|into|load|handler|set|use|commit|rollback|begin|shutdown|kill|optimize|system)\b/i;

/** Remove comments, string literals and quoted identifiers so keyword checks don't misfire. */
export function stripSql(sql) {
  return String(sql)
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    .replace(/`(?:[^`]|``)*`/g, '``')
    .replace(/\[[^\]]*\]/g, '[]');
}

export function assertReadOnlySql(sql) {
  const s = stripSql(sql).trim().replace(/;\s*$/, '');
  if (!s) throw badRequest('کوئری خالی است');
  if (s.includes(';')) throw badRequest('اجرای چند دستور در یک کوئری مجاز نیست');
  if (!ALLOWED_START.test(s)) throw badRequest('در حالت فقط‌خواندنی تنها دستورات SELECT / WITH مجاز هستند');
  const m = s.match(FORBIDDEN);
  if (m) throw badRequest(`کلمه کلیدی «${m[1].toUpperCase()}» در حالت فقط‌خواندنی مجاز نیست`);
}

const MONGO_FORBIDDEN = ['$where', '$function', '$accumulator', '$out', '$merge'];

export function assertSafeMongo(doc) {
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (n && typeof n === 'object') {
      for (const [k, v] of Object.entries(n)) {
        if (MONGO_FORBIDDEN.includes(k)) throw badRequest(`عملگر ${k} مجاز نیست`);
        walk(v);
      }
    }
  };
  walk(doc);
}

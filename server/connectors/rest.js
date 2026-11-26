import { bindJson, parseJsonQuery } from './params.js';
import { inferColumns } from './sqlwriter.js';
import { flatten } from './mongodb.js';
import { HttpError, badRequest, parseJSON } from '../lib/http.js';

export function getPath(obj, p) {
  if (!p) return obj;
  return String(p).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** Normalise a JSON payload to a list of flat rows. */
export function toRows(data) {
  const list = Array.isArray(data) ? data : data == null ? [] : [data];
  return list.map((x) => (x && typeof x === 'object' ? flatten(x) : { value: x }));
}

async function request(cfg, q, ctx) {
  const base = new URL(String(cfg.baseUrl).replace(/\/*$/, '/'));
  const rel = String(q.path || '').replace(/^\/+/, '');
  if (/^[a-z][a-z0-9+.-]*:/i.test(rel) || rel.startsWith('//')) throw badRequest('مسیر باید نسبی باشد (آدرس کامل مجاز نیست)');
  const url = new URL(rel, base);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) throw badRequest('مسیر خارج از آدرس پایه است');
  for (const [k, v] of Object.entries(q.query || {})) url.searchParams.set(k, String(v));

  const headers = { Accept: 'application/json', ...parseJSON(cfg.headers, {}) };
  if (cfg.authType === 'bearer' && cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
  if (cfg.authType === 'basic') headers.Authorization = `Basic ${Buffer.from(`${cfg.username || ''}:${cfg.password || ''}`).toString('base64')}`;
  if (cfg.authType === 'header' && cfg.headerName) headers[cfg.headerName] = cfg.token;
  const method = String(q.method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(method)) throw badRequest('فقط متدهای GET و POST مجاز هستند');
  const init = { method, headers, signal: AbortSignal.timeout(ctx.timeoutMs), redirect: 'error' };
  if (q.body !== undefined && method === 'POST') {
    init.body = JSON.stringify(q.body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw new HttpError(400, `API پاسخ ${res.status} داد: ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'پاسخ API از نوع JSON نیست'); }
}

export const restConnector = {
  type: 'rest',
  label: 'REST / JSON API',
  family: 'api',
  language: 'json',
  writable: false,
  fields: [
    { name: 'baseUrl', type: 'text', required: true, default: 'https://api.example.com/v1/' },
    { name: 'authType', type: 'select', options: ['none', 'bearer', 'basic', 'header'], default: 'none' },
    { name: 'token', type: 'password', secret: true },
    { name: 'headerName', type: 'text' },
    { name: 'username', type: 'text' },
    { name: 'password', type: 'password', secret: true },
    { name: 'headers', type: 'textarea', default: '{}' },
  ],
  placeholder: '{\n  "path": "sales",\n  "method": "GET",\n  "query": { "year": "{{year}}" },\n  "rowsPath": "data.items"\n}',
  async query(cfg, text, values, ctx) {
    let q = String(text).trim().startsWith('{') ? parseJsonQuery(text) : { path: String(text).trim() };
    q = bindJson(q, values);
    const rows = toRows(getPath(await request(cfg, q, ctx), q.rowsPath));
    return { columns: inferColumns(rows), rows };
  },
  async test(cfg, ctx) {
    await request(cfg, { path: '' }, ctx).catch((e) => {
      if (!(e instanceof HttpError)) throw e;
    });
    return { version: new URL(cfg.baseUrl).host };
  },
  async schema() {
    return [];
  },
};

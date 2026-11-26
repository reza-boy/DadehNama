import { bindSql } from './params.js';
import { groupSchema } from './postgres.js';
import { HttpError } from '../lib/http.js';

async function chQuery(cfg, sql, ctx) {
  const base = String(cfg.url || 'http://localhost:8123').replace(/\/+$/, '');
  const qs = new URLSearchParams({ default_format: 'JSON', max_execution_time: String(Math.ceil(ctx.timeoutMs / 1000)) });
  if (cfg.database) qs.set('database', cfg.database);
  if (ctx.readOnly) qs.set('readonly', '2');
  const res = await fetch(`${base}/?${qs}`, {
    method: 'POST',
    body: sql,
    headers: { 'X-ClickHouse-User': cfg.user || 'default', 'X-ClickHouse-Key': cfg.password || '' },
    signal: AbortSignal.timeout(ctx.timeoutMs + 5000),
  });
  const body = await res.text();
  if (!res.ok) throw new HttpError(400, `ClickHouse: ${body.slice(0, 500)}`);
  return body ? JSON.parse(body) : { meta: [], data: [] };
}

export const clickhouseConnector = {
  type: 'clickhouse',
  label: 'ClickHouse',
  family: 'sql',
  language: 'sql',
  bindStyle: 'inline',
  writable: false,
  fields: [
    { name: 'url', type: 'text', required: true, default: 'http://localhost:8123' },
    { name: 'database', type: 'text', default: 'default' },
    { name: 'user', type: 'text', default: 'default' },
    { name: 'password', type: 'password', secret: true },
  ],
  async query(cfg, sql, values, ctx) {
    const { text } = bindSql(sql.replace(/;\s*$/, ''), values, 'inline');
    const r = await chQuery(cfg, `${text} FORMAT JSON`, ctx);
    return { columns: (r.meta || []).map((m) => ({ name: m.name, type: m.type })), rows: r.data || [] };
  },
  async test(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT version() AS version', {}, ctx);
    return { version: `ClickHouse ${r.rows[0]?.version}` };
  },
  async schema(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT table AS t, name AS c, type AS d FROM system.columns WHERE database = currentDatabase() ORDER BY table, position', {}, ctx);
    return groupSchema(r.rows.map((x) => ({ table: x.t, column: x.c, type: x.d })));
  },
};

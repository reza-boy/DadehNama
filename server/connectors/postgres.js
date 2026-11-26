import pg from 'pg';
import { bindSql } from './params.js';
import { writeRows } from './sqlwriter.js';

// Return numerics as JS numbers (dashboards need numbers, not strings).
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

const TYPE_NAMES = Object.fromEntries(Object.entries(pg.types.builtins).map(([k, v]) => [v, k.toLowerCase()]));
const pools = new Map();

function clientConfig(cfg) {
  return {
    host: cfg.host,
    port: Number(cfg.port) || 5432,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    ssl: cfg.ssl ? { rejectUnauthorized: cfg.sslVerify !== false } : false,
    connectionTimeoutMillis: 10000,
  };
}

function getPool(cfg, ctx) {
  let p = pools.get(ctx.key);
  if (!p) {
    p = new pg.Pool({
      ...clientConfig(cfg),
      max: 5,
      idleTimeoutMillis: 30000,
      statement_timeout: ctx.timeoutMs,
      options: ctx.readOnly ? '-c default_transaction_read_only=on' : undefined,
    });
    p.on('error', () => {});
    pools.set(ctx.key, p);
  }
  return p;
}

const fields = [
  { name: 'host', type: 'text', required: true, default: 'localhost' },
  { name: 'port', type: 'number', default: 5432 },
  { name: 'database', type: 'text', required: true },
  { name: 'user', type: 'text', required: true },
  { name: 'password', type: 'password', secret: true },
  { name: 'ssl', type: 'boolean', default: false },
];

const base = {
  family: 'sql',
  language: 'sql',
  bindStyle: 'dollar',
  writable: true,
  fields,
  async query(cfg, sql, values, ctx) {
    const { text, params } = bindSql(sql, values, 'dollar', ctx.paramTypes);
    const res = await getPool(cfg, ctx).query({ text, values: params });
    const result = Array.isArray(res) ? res[res.length - 1] : res;
    return {
      columns: (result.fields || []).map((f) => ({ name: f.name, type: TYPE_NAMES[f.dataTypeID] || 'text' })),
      rows: result.rows || [],
    };
  },
  async test(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT version() AS version', {}, ctx);
    return { version: r.rows[0]?.version };
  },
  async schema(cfg, ctx) {
    const r = await this.query(cfg, `SELECT c.table_schema, c.table_name, c.column_name, c.data_type, t.table_type
      FROM information_schema.columns c JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema', 'crdb_internal', 'pg_extension')
      ORDER BY c.table_schema, c.table_name, c.ordinal_position`, {}, ctx);
    return groupSchema(r.rows.map((x) => ({ schema: x.table_schema, table: x.table_name, column: x.column_name, type: x.data_type, view: /VIEW/.test(x.table_type) })));
  },
  async write(cfg, _ctx, spec) {
    const client = new pg.Client(clientConfig(cfg));
    await client.connect();
    try {
      await client.query('BEGIN');
      const r = await writeRows('postgres', (sql, params) => client.query(sql, params), spec);
      await client.query('COMMIT');
      return r;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      await client.end();
    }
  },
  async dispose(key) {
    const p = pools.get(key);
    pools.delete(key);
    await p?.end().catch(() => {});
  },
};

export function groupSchema(rows) {
  const map = new Map();
  for (const r of rows) {
    const id = r.schema ? `${r.schema}.${r.table}` : r.table;
    if (!map.has(id)) map.set(id, { schema: r.schema || null, name: r.table, kind: r.view ? 'view' : 'table', columns: [] });
    map.get(id).columns.push({ name: r.column, type: r.type });
  }
  return [...map.values()];
}

export const postgres = { ...base, type: 'postgres', label: 'PostgreSQL' };
export const redshift = { ...base, type: 'redshift', label: 'Amazon Redshift', fields: fields.map((f) => (f.name === 'port' ? { ...f, default: 5439 } : f.name === 'ssl' ? { ...f, default: true } : f)) };
export const cockroach = { ...base, type: 'cockroachdb', label: 'CockroachDB', fields: fields.map((f) => (f.name === 'port' ? { ...f, default: 26257 } : f)) };
export const timescale = { ...base, type: 'timescaledb', label: 'TimescaleDB' };

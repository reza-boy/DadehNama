import sql from 'mssql';
import { bindSql } from './params.js';
import { groupSchema } from './postgres.js';
import { writeRows } from './sqlwriter.js';

const pools = new Map();

async function getPool(cfg, ctx) {
  let p = pools.get(ctx.key);
  if (!p) {
    p = new sql.ConnectionPool({
      server: cfg.host,
      port: Number(cfg.port) || 1433,
      database: cfg.database,
      user: cfg.user,
      password: cfg.password,
      domain: cfg.domain || undefined,
      requestTimeout: ctx.timeoutMs,
      connectionTimeout: 10000,
      pool: { max: 5, idleTimeoutMillis: 30000 },
      options: { encrypt: !!cfg.encrypt, trustServerCertificate: cfg.trustServerCertificate !== false },
    }).connect();
    pools.set(ctx.key, p);
    p.catch(() => pools.delete(ctx.key));
  }
  return p;
}

export const mssqlConnector = {
  type: 'mssql',
  label: 'Microsoft SQL Server',
  family: 'sql',
  language: 'sql',
  bindStyle: 'at',
  writable: true,
  fields: [
    { name: 'host', type: 'text', required: true, default: 'localhost' },
    { name: 'port', type: 'number', default: 1433 },
    { name: 'database', type: 'text', required: true },
    { name: 'user', type: 'text', required: true },
    { name: 'password', type: 'password', secret: true },
    { name: 'domain', type: 'text' },
    { name: 'encrypt', type: 'boolean', default: false },
    { name: 'trustServerCertificate', type: 'boolean', default: true },
  ],
  async query(cfg, text, values, ctx) {
    const bound = bindSql(text, values, 'at');
    const pool = await getPool(cfg, ctx);
    const req = pool.request();
    for (const [k, v] of Object.entries(bound.params)) req.input(k, v);
    const res = await req.query(bound.text);
    const rs = res.recordset || [];
    const cols = rs.columns ? Object.values(rs.columns).map((c) => ({ name: c.name, type: c.type?.declaration || 'text' })) : [];
    return { columns: cols, rows: [...rs] };
  },
  async test(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT @@VERSION AS version', {}, ctx);
    return { version: r.rows[0]?.version };
  },
  async schema(cfg, ctx) {
    const r = await this.query(cfg, `SELECT c.TABLE_SCHEMA s, c.TABLE_NAME t, c.COLUMN_NAME c, c.DATA_TYPE d, tb.TABLE_TYPE k
      FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.TABLES tb
        ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME
      ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION`, {}, ctx);
    return groupSchema(r.rows.map((x) => ({ schema: x.s, table: x.t, column: x.c, type: x.d, view: /VIEW/.test(x.k) })));
  },
  /** ETL load target: runs the whole load in one transaction on a separate (non read-only) pool. */
  async write(cfg, ctx, spec) {
    const pool = await getPool(cfg, { ...ctx, key: `${ctx.key}:writer`, timeoutMs: 10 * 60 * 1000 });
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const r = await writeRows('mssql', (text, params = []) => {
        const req = new sql.Request(tx);
        params.forEach((v, i) => req.input(`p${i + 1}`, v));
        return req.query(text);
      }, spec);
      await tx.commit();
      return r;
    } catch (e) {
      await tx.rollback().catch(() => {});
      throw e;
    } finally {
      pools.delete(`${ctx.key}:writer`);
      await pool.close().catch(() => {});
    }
  },
  async dispose(key) {
    const p = pools.get(key);
    pools.delete(key);
    if (p) (await p.catch(() => null))?.close();
  },
};

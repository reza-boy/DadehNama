import oracledb from 'oracledb';
import { bindSql } from './params.js';
import { groupSchema } from './postgres.js';

const pools = new Map();

async function getPool(cfg, ctx) {
  let p = pools.get(ctx.key);
  if (!p) {
    p = oracledb.createPool({
      user: cfg.user,
      password: cfg.password,
      connectString: cfg.connectString || `${cfg.host}:${cfg.port || 1521}/${cfg.service}`,
      poolMin: 0,
      poolMax: 4,
    });
    pools.set(ctx.key, p);
    p.catch(() => pools.delete(ctx.key));
  }
  return p;
}

export const oracleConnector = {
  type: 'oracle',
  label: 'Oracle Database',
  family: 'sql',
  language: 'sql',
  bindStyle: 'colon',
  writable: false,
  fields: [
    { name: 'host', type: 'text', required: true, default: 'localhost' },
    { name: 'port', type: 'number', default: 1521 },
    { name: 'service', type: 'text', required: true, default: 'ORCLPDB1' },
    { name: 'user', type: 'text', required: true },
    { name: 'password', type: 'password', secret: true },
    { name: 'connectString', type: 'text' },
  ],
  async query(cfg, text, values, ctx) {
    const bound = bindSql(text.replace(/;\s*$/, ''), values, 'colon');
    const pool = await getPool(cfg, ctx);
    const conn = await pool.getConnection();
    try {
      conn.callTimeout = ctx.timeoutMs;
      const res = await conn.execute(bound.text, bound.params, { outFormat: oracledb.OUT_FORMAT_OBJECT, maxRows: ctx.maxRows + 1 });
      return { columns: (res.metaData || []).map((m) => ({ name: m.name, type: m.dbTypeName || 'text' })), rows: res.rows || [] };
    } finally {
      await conn.close();
    }
  },
  async test(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT banner AS version FROM v$version WHERE ROWNUM = 1', {}, ctx);
    return { version: r.rows[0]?.VERSION };
  },
  async schema(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT table_name t, column_name c, data_type d FROM user_tab_columns ORDER BY table_name, column_id', {}, ctx);
    return groupSchema(r.rows.map((x) => ({ table: x.T, column: x.C, type: x.D })));
  },
  async dispose(key) {
    const p = pools.get(key);
    pools.delete(key);
    if (p) (await p.catch(() => null))?.close(0);
  },
};

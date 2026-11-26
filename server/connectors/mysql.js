import mysql from 'mysql2/promise';
import { bindSql } from './params.js';
import { writeRows } from './sqlwriter.js';
import { groupSchema } from './postgres.js';

const pools = new Map();

function connConfig(cfg) {
  return {
    host: cfg.host,
    port: Number(cfg.port) || 3306,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ssl: cfg.ssl ? { rejectUnauthorized: cfg.sslVerify !== false } : undefined,
    decimalNumbers: true,
    supportBigNumbers: true,
    dateStrings: true,
    connectTimeout: 10000,
    charset: 'utf8mb4',
  };
}

function getPool(cfg, ctx) {
  let p = pools.get(ctx.key);
  if (!p) {
    p = mysql.createPool({ ...connConfig(cfg), connectionLimit: 5, waitForConnections: true });
    if (ctx.readOnly) {
      p.pool.on('connection', (c) => c.query('SET SESSION TRANSACTION READ ONLY'));
    }
    pools.set(ctx.key, p);
  }
  return p;
}

const fields = [
  { name: 'host', type: 'text', required: true, default: 'localhost' },
  { name: 'port', type: 'number', default: 3306 },
  { name: 'database', type: 'text', required: true },
  { name: 'user', type: 'text', required: true },
  { name: 'password', type: 'password', secret: true },
  { name: 'ssl', type: 'boolean', default: false },
];

const base = {
  family: 'sql',
  language: 'sql',
  bindStyle: 'question',
  writable: true,
  fields,
  async query(cfg, sql, values, ctx) {
    const { text, params } = bindSql(sql, values, 'question');
    const [rows, flds] = await getPool(cfg, ctx).query({ sql: text, timeout: ctx.timeoutMs }, params);
    const list = Array.isArray(rows) ? rows : [];
    return { columns: (flds || []).map((f) => ({ name: f.name, type: String(f.type) })), rows: list };
  },
  async test(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT VERSION() AS version', {}, ctx);
    return { version: r.rows[0]?.version };
  },
  async schema(cfg, ctx) {
    const r = await this.query(cfg, `SELECT c.TABLE_NAME AS t, c.COLUMN_NAME AS c, c.DATA_TYPE AS d, tb.TABLE_TYPE AS k
      FROM information_schema.COLUMNS c JOIN information_schema.TABLES tb
        ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = DATABASE() ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`, {}, ctx);
    return groupSchema(r.rows.map((x) => ({ table: x.t, column: x.c, type: x.d, view: /VIEW/.test(x.k) })));
  },
  async write(cfg, _ctx, spec) {
    const conn = await mysql.createConnection(connConfig(cfg));
    try {
      await conn.beginTransaction();
      const r = await writeRows('mysql', (sql, params) => conn.query(sql, params), spec);
      await conn.commit();
      return r;
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      await conn.end();
    }
  },
  async dispose(key) {
    const p = pools.get(key);
    pools.delete(key);
    await p?.end().catch(() => {});
  },
};

export const mysqlConnector = { ...base, type: 'mysql', label: 'MySQL' };
export const mariadb = { ...base, type: 'mariadb', label: 'MariaDB' };

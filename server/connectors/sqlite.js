import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { bindSql } from './params.js';
import { writeRows, inferType } from './sqlwriter.js';
import { groupSchema } from './postgres.js';
import { badRequest } from '../lib/http.js';

const SPECIAL = { '@warehouse': () => config.warehouseDb, '@demo': () => config.demoDb };
const allowedRoots = () => [path.join(config.dataDir, 'sqlite'), ...(process.env.PRISM_SQLITE_ROOTS || '').split(':').filter(Boolean)].map((p) => path.resolve(p));

/** Resolve the file path, refusing anything outside the allowed roots (protects platform metadata). */
export function resolveSqlitePath(p) {
  if (SPECIAL[p]) return SPECIAL[p]();
  const abs = path.resolve(String(p || ''));
  if (abs === path.resolve(config.metaDb) || !allowedRoots().some((r) => abs.startsWith(r + path.sep))) {
    throw badRequest(`فایل SQLite باید داخل یکی از مسیرهای مجاز باشد: ${allowedRoots().join(' , ')}`);
  }
  return abs;
}

function open(cfg, readOnly) {
  const file = resolveSqlitePath(cfg.path);
  if (readOnly && !fs.existsSync(file)) throw badRequest('فایل دیتابیس وجود ندارد');
  const db = new DatabaseSync(file, { readOnly });
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

export const sqliteConnector = {
  type: 'sqlite',
  label: 'SQLite',
  family: 'sql',
  language: 'sql',
  bindStyle: 'question',
  writable: true,
  fields: [{ name: 'path', type: 'text', required: true }],
  async query(cfg, sql, values, ctx) {
    const { text, params } = bindSql(sql, values, 'question');
    const db = open(cfg, ctx.readOnly);
    try {
      const stmt = db.prepare(text);
      const rows = [];
      for (const row of stmt.iterate(...params)) {
        rows.push({ ...row });
        if (rows.length > ctx.maxRows) break;
      }
      let columns;
      try { columns = stmt.columns().map((c) => ({ name: c.name, type: c.type ? c.type.toLowerCase() : inferType(rows.slice(0, 500).map((r) => r[c.name])) })); } catch { columns = null; }
      return { columns: columns || Object.keys(rows[0] || {}).map((name) => ({ name, type: 'text' })), rows };
    } finally {
      db.close();
    }
  },
  async test(cfg, ctx) {
    const r = await this.query(cfg, 'SELECT sqlite_version() AS version', {}, ctx);
    return { version: `SQLite ${r.rows[0]?.version}` };
  },
  async schema(cfg, ctx) {
    const r = await this.query(cfg, `SELECT m.name AS t, m.type AS k, p.name AS c, p.type AS d
      FROM sqlite_master m JOIN pragma_table_info(m.name) p
      WHERE m.type IN ('table','view') AND m.name NOT LIKE 'sqlite_%' ORDER BY m.name, p.cid`, {}, ctx);
    return groupSchema(r.rows.map((x) => ({ table: x.t, column: x.c, type: x.d || 'any', view: x.k === 'view' })));
  },
  async write(cfg, _ctx, spec) {
    const db = open(cfg, false);
    try {
      db.exec('BEGIN');
      const r = await writeRows('sqlite', (sql, params = []) => db.prepare(sql).run(...params), spec);
      db.exec('COMMIT');
      return r;
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch {}
      throw e;
    } finally {
      db.close();
    }
  },
};

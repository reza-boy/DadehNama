import { MongoClient, ObjectId } from 'mongodb';
import { bindJson, parseJsonQuery } from './params.js';
import { assertSafeMongo } from './readonly.js';
import { inferColumns } from './sqlwriter.js';
import { badRequest } from '../lib/http.js';

const clients = new Map();

async function getDb(cfg, ctx) {
  let c = clients.get(ctx.key);
  if (!c) {
    c = new MongoClient(cfg.uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 5 }).connect();
    clients.set(ctx.key, c);
    c.catch(() => clients.delete(ctx.key));
  }
  return (await c).db(cfg.database || undefined);
}

function plain(v) {
  if (v instanceof ObjectId) return v.toHexString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') {
    if (v._bsontype === 'Decimal128' || v._bsontype === 'Long') return Number(v.toString());
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  }
  return v;
}

/** Flatten nested documents into dotted keys so rows are tabular. */
export function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

export const mongoConnector = {
  type: 'mongodb',
  label: 'MongoDB',
  family: 'document',
  language: 'json',
  writable: false,
  fields: [
    { name: 'uri', type: 'password', required: true, secret: true, default: 'mongodb://localhost:27017' },
    { name: 'database', type: 'text', required: true },
  ],
  placeholder: '{\n  "collection": "orders",\n  "pipeline": [\n    { "$match": { "year": "{{year}}" } },\n    { "$group": { "_id": "$region", "total": { "$sum": "$amount" } } }\n  ]\n}',
  async query(cfg, text, values, ctx) {
    const q = bindJson(parseJsonQuery(text), values);
    if (!q.collection) throw badRequest('فیلد collection در کوئری الزامی است');
    assertSafeMongo(q);
    const coll = (await getDb(cfg, ctx)).collection(q.collection);
    const limit = Math.min(Number(q.limit) || ctx.maxRows + 1, ctx.maxRows + 1);
    const cursor = q.pipeline
      ? coll.aggregate([...q.pipeline, { $limit: limit }], { maxTimeMS: ctx.timeoutMs })
      : coll.find(q.filter || {}, { projection: q.projection, sort: q.sort, limit, maxTimeMS: ctx.timeoutMs });
    const rows = (await cursor.toArray()).map((d) => flatten(plain(d)));
    return { columns: inferColumns(rows), rows };
  },
  async test(cfg, ctx) {
    const db = await getDb(cfg, ctx);
    const info = await db.admin().serverInfo().catch(() => ({}));
    await db.command({ ping: 1 });
    return { version: `MongoDB ${info.version || ''}`.trim() };
  },
  async schema(cfg, ctx) {
    const db = await getDb(cfg, ctx);
    const colls = await db.listCollections({}, { nameOnly: true }).toArray();
    const out = [];
    for (const c of colls.slice(0, 200)) {
      const sample = await db.collection(c.name).findOne({});
      out.push({ schema: null, name: c.name, kind: 'collection', columns: sample ? inferColumns([flatten(plain(sample))]) : [] });
    }
    return out;
  },
  async dispose(key) {
    const c = clients.get(key);
    clients.delete(key);
    if (c) (await c.catch(() => null))?.close();
  },
};

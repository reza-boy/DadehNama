import fs from 'node:fs';
import path from 'node:path';
import { parse as parseCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { config } from '../config.js';
import { one } from '../store.js';
import { badRequest, notFound } from '../lib/http.js';
import { loadConnection, runQuery } from '../connectors/index.js';
import { isValidTableName } from '../connectors/sqlwriter.js';
import { loadDataset, executeDataset } from '../datasets/service.js';

export const ETL_MAX_ROWS = Number(process.env.PRISM_ETL_MAX_ROWS || 2_000_000);

function autoValue(v) {
  if (v === '' || v === undefined) return null;
  if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) && !/^0\d/.test(v.trim())) return Number(v);
  return v;
}

export async function readFileRows(fileId, opts = {}) {
  // autoType=false keeps every value as text (protects long IDs, leading zeros, decimals formatting).
  const val = opts.autoType === false ? (v) => (v === '' || v === undefined ? null : v == null ? null : String(v)) : autoValue;
  const f = one('SELECT * FROM files WHERE id = ?', fileId);
  if (!f) throw notFound('فایل منبع یافت نشد');
  const file = path.join(config.filesDir, f.stored_name);
  if (f.kind === 'csv') {
    let text = fs.readFileSync(file, opts.encoding || 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const records = parseCsv(text, {
      columns: opts.header === false ? false : (h) => h.map((x, i) => String(x).trim() || `col_${i + 1}`),
      delimiter: opts.delimiter || [',', ';', '\t', '|'],
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    });
    return records.map((r) => Array.isArray(r) ? Object.fromEntries(r.map((v, i) => [`col_${i + 1}`, val(v)])) : Object.fromEntries(Object.entries(r).map(([k, v]) => [k, val(v)])));
  }
  if (f.kind === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    const ws = opts.sheet ? wb.getWorksheet(opts.sheet) : wb.worksheets[0];
    if (!ws) throw badRequest('شیت مورد نظر در فایل اکسل پیدا نشد');
    const rows = [];
    let headers = null;
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = row.values.slice(1).map((v) => {
        if (v && typeof v === 'object') {
          if (v instanceof Date) return v.toISOString();
          if ('result' in v) return v.result;
          if ('text' in v) return v.text;
          if (v.richText) return v.richText.map((t) => t.text).join('');
        }
        return v ?? null;
      });
      if (!headers) { headers = vals.map((h, i) => String(h ?? '').trim() || `col_${i + 1}`); return; }
      rows.push(Object.fromEntries(headers.map((h, i) => [h, val(vals[i] ?? null)])));
    });
    return rows;
  }
  if (f.kind === 'json') {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : [data];
  }
  throw badRequest('نوع فایل پشتیبانی نمی‌شود');
}

/**
 * Extract rows from a source spec:
 *   { kind: 'connection', connectionId, query }   { kind: 'table', table }   (warehouse)
 *   { kind: 'file', fileId, sheet?, delimiter? }  { kind: 'dataset', datasetId, params? }
 */
export async function extract(source, { state = {}, limit, systemUser, meta } = {}) {
  if (!source?.kind) throw badRequest('منبع داده مشخص نشده است');
  const maxRows = Math.min(limit || ETL_MAX_ROWS, ETL_MAX_ROWS);
  switch (source.kind) {
    case 'connection': {
      const conn = loadConnection(source.connectionId);
      const values = { watermark: state.watermark ?? source.initialWatermark ?? '1900-01-01' };
      const r = await runQuery({ ...conn, read_only: 1 }, source.query, values, { maxRows, timeoutMs: 10 * 60 * 1000, meta });
      return r.rows;
    }
    case 'table': {
      if (!isValidTableName(source.table)) throw badRequest('نام جدول نامعتبر است');
      const wh = one('SELECT * FROM connections WHERE is_system = 2');
      const r = await runQuery(wh, `SELECT * FROM "${source.table}"`, {}, { maxRows, meta });
      return r.rows;
    }
    case 'file':
      return (await readFileRows(source.fileId, source)).slice(0, maxRows);
    case 'dataset': {
      const ds = loadDataset(source.datasetId);
      return (await executeDataset(ds, source.params || {}, systemUser, { useCache: false, meta })).rows;
    }
    default:
      throw badRequest(`نوع منبع ناشناخته: ${source.kind}`);
  }
}

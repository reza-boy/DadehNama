import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { config } from '../config.js';
import { badRequest } from '../lib/http.js';

export const ALLOWED_EXT = new Set(['.html', '.htm', '.css', '.js', '.mjs', '.json', '.map', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.avif', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.csv', '.txt', '.md', '.mp4', '.webm']);
const MAX_UNCOMPRESSED = 150 * 1024 * 1024;
const MAX_FILES = 2000;
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
export const FILTER_TYPES = ['select', 'multiselect', 'text', 'number', 'date', 'daterange', 'jalali_year', 'jalali_quarter', 'jalali_month'];

function safePath(p) {
  const norm = path.posix.normalize(String(p).replace(/\\/g, '/')).replace(/^\/+/, '');
  if (!norm || norm.startsWith('..') || norm.includes('/../') || path.posix.isAbsolute(norm)) return null;
  return norm;
}

function readZip(buffer) {
  let entries;
  try {
    entries = unzipSync(new Uint8Array(buffer), {
      filter: (f) => {
        if (f.originalSize > MAX_UNCOMPRESSED) throw badRequest('حجم فایل‌های داخل ZIP بیش از حد مجاز است');
        return !f.name.endsWith('/');
      },
    });
  } catch (e) {
    if (e.status) throw e;
    throw badRequest('فایل ZIP معتبر نیست');
  }
  const files = {};
  let total = 0;
  for (const [name, data] of Object.entries(entries)) {
    if (/(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|\.git)(\/|$)/.test(name)) continue;
    const p = safePath(name);
    if (!p) throw badRequest(`مسیر نامعتبر در ZIP: ${name}`);
    total += data.length;
    if (total > MAX_UNCOMPRESSED) throw badRequest('حجم کل فایل‌ها بیش از حد مجاز است');
    files[p] = Buffer.from(data);
  }
  // Strip a single wrapping folder (common when zipping a directory).
  const names = Object.keys(files);
  const tops = new Set(names.map((n) => n.split('/')[0]));
  if (tops.size === 1 && names.every((n) => n.includes('/')) && !files['index.html']) {
    const prefix = `${[...tops][0]}/`;
    return Object.fromEntries(Object.entries(files).map(([k, v]) => [k.slice(prefix.length), v]));
  }
  return files;
}

/** Extract the manifest from prism.manifest.json or an inline <script type="application/prism-manifest">. */
export function extractManifest(files, entry) {
  if (files['prism.manifest.json']) {
    try { return { manifest: JSON.parse(files['prism.manifest.json'].toString('utf8')), source: 'file' }; } catch (e) { throw badRequest(`prism.manifest.json معتبر نیست: ${e.message}`); }
  }
  const html = files[entry].toString('utf8');
  const m = html.match(/<script[^>]*type=["']application\/prism-manifest["'][^>]*>([\s\S]*?)<\/script>/i);
  if (m) {
    try { return { manifest: JSON.parse(m[1]), source: 'inline' }; } catch (e) { throw badRequest(`Manifest داخل HTML معتبر نیست: ${e.message}`); }
  }
  return { manifest: null, source: null };
}

export function validateManifest(raw) {
  const errors = [];
  const m = raw && typeof raw === 'object' ? raw : {};
  const out = {
    name: typeof m.name === 'string' ? m.name.slice(0, 200) : null,
    description: typeof m.description === 'string' ? m.description.slice(0, 2000) : null,
    version: m.version ? String(m.version).slice(0, 40) : null,
    author: m.author ? String(m.author).slice(0, 200) : null,
    datasets: [],
    filters: [],
    refreshInterval: Number.isFinite(Number(m.refreshInterval)) ? Math.max(0, Number(m.refreshInterval)) : 0,
  };
  const seen = new Set();
  for (const [i, d] of (Array.isArray(m.datasets) ? m.datasets : []).entries()) {
    if (!d || !KEY_RE.test(d.key || '')) { errors.push(`datasets[${i}].key نامعتبر است (فقط حروف لاتین، عدد و _)`); continue; }
    if (seen.has(d.key)) { errors.push(`کلید دیتاست تکراری: ${d.key}`); continue; }
    seen.add(d.key);
    out.datasets.push({
      key: d.key,
      label: d.label ? String(d.label) : d.key,
      description: d.description ? String(d.description) : null,
      columns: (Array.isArray(d.columns) ? d.columns : []).map((c) => (typeof c === 'string' ? { name: c } : { name: String(c?.name || ''), type: c?.type || null })).filter((c) => c.name),
      params: (Array.isArray(d.params) ? d.params : []).map(String),
      sample: Array.isArray(d.sample) ? d.sample.slice(0, 200) : [],
    });
  }
  const fseen = new Set();
  for (const [i, f] of (Array.isArray(m.filters) ? m.filters : []).entries()) {
    if (!f || !KEY_RE.test(f.key || '')) { errors.push(`filters[${i}].key نامعتبر است`); continue; }
    if (fseen.has(f.key)) { errors.push(`کلید فیلتر تکراری: ${f.key}`); continue; }
    fseen.add(f.key);
    if (!FILTER_TYPES.includes(f.type)) { errors.push(`نوع فیلتر «${f.key}» باید یکی از ${FILTER_TYPES.join(', ')} باشد`); continue; }
    out.filters.push({
      key: f.key,
      type: f.type,
      label: f.label ? String(f.label) : f.key,
      default: f.default ?? null,
      options: Array.isArray(f.options) ? f.options.slice(0, 1000).map((o) => (typeof o === 'object' ? { value: o.value, label: String(o.label ?? o.value) } : { value: o, label: String(o) })) : null,
      optionsFrom: f.optionsFrom && KEY_RE.test(f.optionsFrom.dataset || '') ? { dataset: f.optionsFrom.dataset, value: String(f.optionsFrom.value || 'value'), label: String(f.optionsFrom.label || f.optionsFrom.value || 'value') } : null,
    });
  }
  for (const f of out.filters) if (f.optionsFrom && !seen.has(f.optionsFrom.dataset)) errors.push(`فیلتر «${f.key}» به دیتاست تعریف‌نشده «${f.optionsFrom.dataset}» اشاره می‌کند`);
  return { manifest: out, errors };
}

/** Static checks that warn the uploader about things the sandbox will block. */
export function lint(files, entry) {
  const warnings = [];
  const add = (code, message, file) => { if (!warnings.find((w) => w.code === code)) warnings.push({ code, message, file }); };
  for (const [name, buf] of Object.entries(files)) {
    const ext = path.extname(name).toLowerCase();
    if (!['.html', '.htm', '.js', '.mjs', '.css'].includes(ext)) continue;
    const src = buf.toString('utf8');
    if (/<script[^>]+src=["']https?:\/\//i.test(src) || /<link[^>]+href=["']https?:\/\//i.test(src) || /@import\s+(url\()?["']?https?:/i.test(src)) {
      add('external_resource', 'فایل‌ها از اینترنت (CDN) بارگذاری می‌شوند و در پلتفرم مسدود هستند. از /vendor/ یا فایل‌های داخل بسته استفاده کنید.', name);
    }
    // Only direct calls with a literal URL: bundled libraries (d3, three.js, …) reference fetch generically.
    if (/\bfetch\s*\(\s*['"`]|new\s+XMLHttpRequest\s*\(|new\s+WebSocket\s*\(|new\s+EventSource\s*\(/.test(src) && !name.includes('prism-sdk')) {
      add('network_call', 'درخواست شبکه مستقیم (fetch/XHR/WebSocket) مسدود است؛ داده را فقط با Prism.data() دریافت کنید.', name);
    }
    if (/\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/.test(src)) {
      add('storage', 'localStorage / cookie در محیط ایزوله در دسترس نیست و خطا می‌دهد؛ آن را داخل try/catch بگذارید.', name);
    }
    if (/<form[\s>]/i.test(src)) add('form', 'ارسال فرم در داشبورد مسدود است.', name);
  }
  const html = files[entry].toString('utf8');
  if (!/prism-sdk(\.min)?\.js/.test(html)) add('no_sdk', 'فایل /vendor/prism-sdk.js در صفحه اصلی بارگذاری نشده است.', entry);
  if (!/dir=["']rtl["']/i.test(html)) add('no_rtl', 'برای داشبورد فارسی، <html lang="fa" dir="rtl"> را تنظیم کنید.', entry);
  return warnings;
}

/** Parse an uploaded .html or .zip into a validated bundle (not yet written to disk). */
export function processUpload(buffer, originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  let files;
  if (ext === '.zip') files = readZip(buffer);
  else if (ext === '.html' || ext === '.htm') files = { 'index.html': buffer };
  else throw badRequest('فقط فایل .html یا .zip قابل آپلود است');

  const names = Object.keys(files);
  if (!names.length) throw badRequest('بسته خالی است');
  if (names.length > MAX_FILES) throw badRequest(`تعداد فایل‌ها بیش از ${MAX_FILES} است`);
  const rejected = names.filter((n) => !ALLOWED_EXT.has(path.extname(n).toLowerCase()));
  if (rejected.length) throw badRequest(`نوع فایل مجاز نیست: ${rejected.slice(0, 5).join(', ')}`);
  const entry = files['index.html'] ? 'index.html' : files['index.htm'] ? 'index.htm' : null;
  if (!entry) throw badRequest('فایل index.html در ریشه بسته پیدا نشد');

  const { manifest: raw, source } = extractManifest(files, entry);
  const { manifest, errors } = validateManifest(raw || {});
  if (errors.length) throw badRequest('Manifest خطا دارد', errors);
  const warnings = lint(files, entry);
  if (!source) warnings.unshift({ code: 'no_manifest', message: 'Manifest پیدا نشد؛ داشبورد به هیچ دیتاستی متصل نخواهد شد.' });

  return {
    files,
    entry,
    manifest,
    warnings,
    hasThumbnail: !!files['thumbnail.png'],
    size: Object.values(files).reduce((s, b) => s + b.length, 0),
  };
}

export function versionDir(dashboardId, version) {
  return path.join(config.dashboardsDir, String(dashboardId), `v${version}`);
}

export function writeBundle(dashboardId, version, bundle) {
  const dir = versionDir(dashboardId, version);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, buf] of Object.entries(bundle.files)) {
    const target = path.join(dir, name);
    if (!target.startsWith(dir + path.sep)) throw badRequest('مسیر نامعتبر');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buf);
  }
  return Object.entries(bundle.files).map(([p, b]) => ({ path: p, size: b.length }));
}

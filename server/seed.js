import fs from 'node:fs';
import path from 'node:path';
import { ensureDefaultGroups } from './lib/groups.js';
import { DatabaseSync } from 'node:sqlite';
import { zipSync } from 'fflate';
import { config } from './config.js';
import { one, all, run, tx } from './store.js';
import { encrypt } from './lib/crypto.js';
import { hashPassword } from './auth/session.js';
import { DEFAULT_ROLES } from './auth/permissions.js';
import { processUpload, writeBundle } from './hosting/upload.js';

/** Deterministic PRNG so the demo data is identical on every install. */
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

const REGIONS = ['تهران', 'اصفهان', 'خراسان رضوی', 'فارس', 'آذربایجان شرقی', 'خوزستان', 'مازندران', 'گیلان'];
const CHANNELS = ['فروشگاه آنلاین', 'فروشگاه حضوری', 'فروش سازمانی'];
const PRODUCTS = [
  ['گوشی هوشمند', 'لوازم دیجیتال', 18500000], ['لپ‌تاپ', 'لوازم دیجیتال', 42000000], ['هدفون بی‌سیم', 'لوازم دیجیتال', 3200000],
  ['ساعت هوشمند', 'لوازم دیجیتال', 6400000], ['یخچال', 'لوازم خانگی', 38000000], ['ماشین لباسشویی', 'لوازم خانگی', 29500000],
  ['جاروبرقی', 'لوازم خانگی', 7800000], ['سرخ‌کن', 'لوازم خانگی', 4100000], ['کاپشن زمستانی', 'پوشاک', 3600000],
  ['کفش ورزشی', 'پوشاک', 2900000], ['پیراهن', 'پوشاک', 950000], ['کتاب داستان', 'کتاب و لوازم‌التحریر', 280000],
  ['دفتر و لوازم‌التحریر', 'کتاب و لوازم‌التحریر', 190000], ['کتاب آموزشی', 'کتاب و لوازم‌التحریر', 420000],
];
const FIRST = ['علی', 'مریم', 'رضا', 'زهرا', 'حسین', 'فاطمه', 'محمد', 'سارا', 'امیر', 'نرگس', 'مهدی', 'الهام', 'پویا', 'نیلوفر', 'کاوه', 'شیرین'];
const LAST = ['احمدی', 'محمدی', 'حسینی', 'رضایی', 'کریمی', 'موسوی', 'جعفری', 'صادقی', 'رحیمی', 'قاسمی', 'نوری', 'کاظمی', 'یزدانی', 'فرهادی'];

export function buildDemoDatabase(file = config.demoDb) {
  if (fs.existsSync(file)) return;
  const db = new DatabaseSync(file);
  const rand = rng(1403);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  db.exec(`
    CREATE TABLE regions (id INTEGER PRIMARY KEY, name TEXT NOT NULL, target REAL NOT NULL);
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, region_id INTEGER NOT NULL REFERENCES regions(id), segment TEXT NOT NULL, joined_at TEXT NOT NULL);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, order_date TEXT NOT NULL, customer_id INTEGER NOT NULL REFERENCES customers(id), channel TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE order_items (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, unit_price INTEGER NOT NULL, discount REAL NOT NULL);
  `);
  db.exec('BEGIN');
  REGIONS.forEach((r, i) => db.prepare('INSERT INTO regions VALUES (?, ?, ?)').run(i + 1, r, Math.round(4e10 + rand() * 6e10)));
  PRODUCTS.forEach((p, i) => db.prepare('INSERT INTO products VALUES (?, ?, ?, ?)').run(i + 1, ...p));
  const custStmt = db.prepare('INSERT INTO customers VALUES (?, ?, ?, ?, ?)');
  for (let i = 1; i <= 600; i++) {
    const region = rand() < 0.3 ? 1 : 1 + Math.floor(rand() * REGIONS.length);
    custStmt.run(i, `${pick(FIRST)} ${pick(LAST)}`, region, rand() < 0.15 ? 'سازمانی' : rand() < 0.5 ? 'وفادار' : 'عادی', `2024-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-15`);
  }
  const orderStmt = db.prepare('INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)');
  const itemStmt = db.prepare('INSERT INTO order_items (order_id, product_id, qty, unit_price, discount) VALUES (?, ?, ?, ?, ?)');
  const start = new Date('2025-03-21T00:00:00Z').getTime(); // ۱ فروردین ۱۴۰۴
  const days = 610;
  let oid = 0;
  for (let d = 0; d < days; d++) {
    const date = new Date(start + d * 86400000);
    const season = 1 + 0.35 * Math.sin((d / 365) * 2 * Math.PI - 1.2) + d / days * 0.4; // seasonality + growth
    const n = Math.round((6 + rand() * 6) * season);
    for (let k = 0; k < n; k++) {
      oid++;
      const iso = date.toISOString().slice(0, 10);
      const status = rand() < 0.06 ? 'لغو شده' : rand() < 0.08 ? 'در حال ارسال' : 'تحویل شده';
      orderStmt.run(oid, iso, 1 + Math.floor(rand() * 600), pick(CHANNELS), status, `${iso} ${String(8 + Math.floor(rand() * 12)).padStart(2, '0')}:00:00`);
      const items = 1 + Math.floor(rand() * 3);
      for (let j = 0; j < items; j++) {
        const pid = 1 + Math.floor(Math.pow(rand(), 1.4) * PRODUCTS.length);
        itemStmt.run(oid, pid, 1 + Math.floor(rand() * 3), PRODUCTS[pid - 1][2], rand() < 0.25 ? 0.1 : 0);
      }
    }
  }
  db.exec('COMMIT');
  db.exec(`CREATE VIEW sales AS
    SELECT o.id AS order_id, o.order_date, o.channel, o.status, c.id AS customer_id, c.name AS customer, c.segment,
           r.name AS region, p.name AS product, p.category, i.qty, i.unit_price,
           ROUND(i.qty * i.unit_price * (1 - i.discount)) AS amount
    FROM orders o JOIN customers c ON c.id = o.customer_id JOIN regions r ON r.id = c.region_id
    JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id
    WHERE o.status != 'لغو شده'`);
  db.close();
}

const FILTER = "({{region}} IS NULL OR region = {{region}}) AND ({{year}} IS NULL OR strftime('%Y', order_date) = {{year}})";
const P_REGION = { name: 'region', label: 'منطقه', type: 'text', default: null };
const P_YEAR = { name: 'year', label: 'سال میلادی', type: 'text', default: null };

const DEMO_DATASETS = [
  { key: 'kpis', name: 'شاخص‌های کلیدی فروش', params: [P_REGION, P_YEAR], query: `SELECT SUM(amount) AS revenue, COUNT(DISTINCT order_id) AS orders,
      COUNT(DISTINCT customer_id) AS customers, ROUND(SUM(amount) * 1.0 / COUNT(DISTINCT order_id)) AS avg_order
    FROM sales WHERE ${FILTER}` },
  { key: 'monthly', name: 'روند فروش ماهانه', params: [P_REGION, P_YEAR], query: `SELECT substr(order_date, 1, 7) || '-15' AS month, SUM(amount) AS revenue, COUNT(DISTINCT order_id) AS orders
    FROM sales WHERE ${FILTER} GROUP BY 1 ORDER BY 1` },
  { key: 'by_region', name: 'فروش به تفکیک منطقه', params: [P_REGION, P_YEAR], query: `SELECT region, SUM(amount) AS revenue, COUNT(DISTINCT order_id) AS orders
    FROM sales WHERE ${FILTER} GROUP BY region ORDER BY revenue DESC` },
  { key: 'by_category', name: 'فروش به تفکیک دسته کالا', params: [P_REGION, P_YEAR], query: `SELECT category, SUM(amount) AS revenue FROM sales WHERE ${FILTER} GROUP BY category ORDER BY revenue DESC` },
  { key: 'by_channel', name: 'فروش به تفکیک کانال', params: [P_REGION, P_YEAR], query: `SELECT channel, SUM(amount) AS revenue FROM sales WHERE ${FILTER} GROUP BY channel ORDER BY revenue DESC` },
  { key: 'top_products', name: 'پرفروش‌ترین کالاها', params: [P_REGION, P_YEAR], query: `SELECT product, category, SUM(qty) AS qty, SUM(amount) AS revenue
    FROM sales WHERE ${FILTER} GROUP BY product, category ORDER BY revenue DESC LIMIT 10` },
  { key: 'regions', name: 'فهرست مناطق', params: [], query: 'SELECT name AS value, name AS label FROM regions ORDER BY name' },
];

export async function seed() {
  // Roles
  for (const r of DEFAULT_ROLES) {
    if (!one('SELECT id FROM roles WHERE name = ?', r.name)) {
      run('INSERT INTO roles (name, description, permissions, is_system) VALUES (?, ?, ?, ?)', r.name, r.description, JSON.stringify(r.permissions), r.key === 'admin' ? 2 : 1);
    }
  }
  const adminRole = one('SELECT id FROM roles WHERE is_system = 2');
  if (adminRole) run('UPDATE roles SET permissions = ? WHERE id = ?', JSON.stringify(DEFAULT_ROLES[0].permissions), adminRole.id);

  // Initial administrator
  let admin = one('SELECT * FROM users ORDER BY id LIMIT 1');
  if (!admin) {
    const id = Number(run('INSERT INTO users (username, email, full_name, password_hash, must_change_password, department) VALUES (?, ?, ?, ?, ?, ?)',
      'admin', config.adminEmail, 'مدیر سامانه', await hashPassword(config.adminPassword), process.env.PRISM_ADMIN_FORCE_CHANGE === 'false' ? 0 : 1, 'فناوری اطلاعات').lastInsertRowid);
    run('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', id, adminRole.id);
    admin = one('SELECT * FROM users WHERE id = ?', id);
    console.log(`[prism] Created administrator "admin" (${config.adminEmail}). Change the password on first login.`);
  }

  // System connections: internal warehouse (ETL target) + demo sales database
  if (!fs.existsSync(config.warehouseDb)) new DatabaseSync(config.warehouseDb).close();
  // Older installs called it «انبار داده داخلی»; renamed so it is not confused with the organisation's data warehouse.
  run("UPDATE connections SET name = 'انبار داده سامانه' WHERE is_system = 2 AND name IN ('انبار داده داخلی', 'پایگاه داده پلتفرم', 'انبار داده پلتفرم')");
  if (!one('SELECT id FROM connections WHERE is_system = 2')) {
    run('INSERT INTO connections (name, type, description, config_enc, read_only, is_system, last_test_status) VALUES (?, ?, ?, ?, 1, 2, ?)',
      'انبار داده سامانه', 'sqlite', 'مقصد پیش‌فرض پایپ‌لاین‌های ETL؛ جدول‌های بارگذاری‌شده از اینجا به دیتاست تبدیل می‌شوند.', encrypt({ path: '@warehouse' }), 'ok');
  }
  if (process.env.PRISM_DEMO !== 'off' && !one('SELECT id FROM connections WHERE is_system = 1')) {
    buildDemoDatabase();
    const connId = Number(run('INSERT INTO connections (name, type, description, config_enc, read_only, is_system, last_test_status, created_by) VALUES (?, ?, ?, ?, 1, 1, ?, ?)',
      'پایگاه داده نمونه فروش', 'sqlite', 'داده‌های نمونه فروش یک فروشگاه زنجیره‌ای برای آشنایی با سامانه', encrypt({ path: '@demo' }), 'ok', admin.id).lastInsertRowid);
    const ids = {};
    for (const d of DEMO_DATASETS) {
      ids[d.key] = Number(run('INSERT INTO datasets (name, connection_id, query, params, cache_ttl, created_by) VALUES (?, ?, ?, ?, 300, ?)',
        d.name, connId, d.query, JSON.stringify(d.params), admin.id).lastInsertRowid);
    }
    await refreshDatasetColumns(Object.values(ids));
    seedSampleDashboard(admin, ids);
    seedSamplePipeline(admin, connId);
  }
  // Organisational groups: created once; existing users and org-wide dashboards are placed in them
  ensureDefaultGroups();
}

async function refreshDatasetColumns(ids) {
  const { loadDataset, executeDataset } = await import('./datasets/service.js');
  const sys = { id: 0, permissions: new Set(['datasets.bypass_rls']), roleIds: [], attributes: {} };
  for (const id of ids) {
    try {
      const r = await executeDataset(loadDataset(id), {}, sys, { useCache: false });
      run('UPDATE datasets SET columns = ? WHERE id = ?', JSON.stringify(r.columns.map((c) => ({ name: c.name, type: c.type }))), id);
    } catch (e) {
      console.warn('[prism] demo dataset failed', id, e.message);
    }
  }
}

export function sampleDashboardZip() {
  const dir = path.join(config.root, 'sdk', 'examples', 'sales-dashboard');
  const files = {};
  const walk = (d, prefix = '') => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (f.isDirectory()) walk(path.join(d, f.name), `${prefix}${f.name}/`);
      else files[`${prefix}${f.name}`] = new Uint8Array(fs.readFileSync(path.join(d, f.name)));
    }
  };
  walk(dir);
  return Buffer.from(zipSync(files));
}

function seedSampleDashboard(admin, ids) {
  const bundle = processUpload(sampleDashboardZip(), 'sales-dashboard.zip');
  tx(() => {
    const id = Number(run("INSERT INTO dashboards (title, description, category, tags, owner_id, status, visibility, published_at, refresh_interval) VALUES (?, ?, ?, ?, ?, 'published', 'organization', datetime('now'), ?)",
      bundle.manifest.name, bundle.manifest.description, 'فروش', JSON.stringify(['نمونه', 'فروش']), admin.id, bundle.manifest.refreshInterval || 0).lastInsertRowid);
    const files = writeBundle(id, 1, bundle);
    run('INSERT INTO dashboard_versions (dashboard_id, version, manifest, entry, files, size, warnings, has_thumbnail, notes, uploaded_by) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, JSON.stringify(bundle.manifest), bundle.entry, JSON.stringify(files), bundle.size, JSON.stringify(bundle.warnings), bundle.hasThumbnail ? 1 : 0, 'نسخه نمونه', admin.id);
    run('UPDATE dashboards SET current_version = 1 WHERE id = ?', id);
    for (const slot of bundle.manifest.datasets) if (ids[slot.key]) run('INSERT INTO dashboard_bindings (dashboard_id, dataset_key, dataset_id) VALUES (?, ?, ?)', id, slot.key, ids[slot.key]);
  });
}

function seedSamplePipeline(admin, connId) {
  const definition = {
    source: {
      kind: 'connection', connectionId: connId,
      query: "SELECT order_id, order_date, region, category, channel, amount, qty FROM sales WHERE order_date > {{watermark}}",
      incremental: null,
    },
    steps: [
      { type: 'clean', columns: ['region', 'category'], ops: ['trim', 'persian_chars'] },
      { type: 'formula', name: 'month', expression: "substr(order_date, 1, 7)" },
      { type: 'aggregate', groupBy: ['month', 'region', 'category'], metrics: [
        { column: 'amount', fn: 'sum', as: 'revenue' }, { column: 'order_id', fn: 'count_distinct', as: 'orders' }, { column: 'qty', fn: 'sum', as: 'units' },
      ] },
      { type: 'formula', name: 'avg_order', expression: 'round(revenue / orders, 0)' },
      { type: 'formula', name: 'month_start', expression: "concat(month, '-01')" },
      { type: 'jalali', column: 'month_start', direction: 'to_jalali', target: 'jalali_month' },
      { type: 'sort', by: [{ column: 'month', dir: 'asc' }, { column: 'revenue', dir: 'desc' }] },
    ],
    target: { table: 'sales_monthly_summary', mode: 'replace', keys: [], datasetName: 'خلاصه ماهانه فروش (انبار داده سامانه)' },
  };
  run('INSERT INTO pipelines (name, description, definition, schedule, enabled, created_by) VALUES (?, ?, ?, ?, 1, ?)',
    'خلاصه ماهانه فروش', 'هر شب ساعت ۲ داده فروش را پاکسازی، به تفکیک ماه/منطقه/دسته تجمیع و در انبار داده سامانه بارگذاری می‌کند.', JSON.stringify(definition), '0 2 * * *', admin.id);
}

export function ensureSeeded() {
  return all('SELECT id FROM roles').length === 0 || !one('SELECT id FROM connections WHERE is_system = 2');
}

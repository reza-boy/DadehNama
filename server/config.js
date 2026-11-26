import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.resolve(process.env.PRISM_DATA_DIR || path.join(root, 'storage'));
fs.mkdirSync(dataDir, { recursive: true });

function persistentSecret(name, envName) {
  if (process.env[envName]) return process.env[envName];
  const file = path.join(dataDir, `.${name}`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const value = crypto.randomBytes(48).toString('base64url');
  fs.writeFileSync(file, value, { mode: 0o600 });
  return value;
}

export const config = {
  root,
  dataDir,
  port: Number(process.env.PORT || 8080),
  host: process.env.HOST || '0.0.0.0',
  isProd: process.env.NODE_ENV === 'production',
  secureCookies: process.env.PRISM_SECURE_COOKIES === 'true',
  jwtSecret: persistentSecret('jwt-secret', 'PRISM_JWT_SECRET'),
  encryptionKey: persistentSecret('encryption-key', 'PRISM_ENCRYPTION_KEY'),
  adminEmail: process.env.PRISM_ADMIN_EMAIL || 'admin@prism.local',
  adminPassword: process.env.PRISM_ADMIN_PASSWORD || 'Admin@12345',
  metaDb: path.join(dataDir, 'prism.db'),
  warehouseDb: path.join(dataDir, 'warehouse.db'),
  demoDb: path.join(dataDir, 'demo-sales.db'),
  dashboardsDir: path.join(dataDir, 'dashboards'),
  filesDir: path.join(dataDir, 'files'),
  maxUploadBytes: Number(process.env.PRISM_MAX_UPLOAD_MB || 25) * 1024 * 1024,
  queryMaxRows: Number(process.env.PRISM_QUERY_MAX_ROWS || 50000),
  queryTimeoutMs: Number(process.env.PRISM_QUERY_TIMEOUT_MS || 30000),
  enableScheduler: process.env.PRISM_SCHEDULER !== 'off',
};
fs.mkdirSync(config.dashboardsDir, { recursive: true });
fs.mkdirSync(config.filesDir, { recursive: true });

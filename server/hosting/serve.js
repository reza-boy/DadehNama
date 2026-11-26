import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { versionDir } from './upload.js';

// Hosted-content tokens use a key derived from (but distinct from) the session secret.
const HOST_SECRET = crypto.createHmac('sha256', config.jwtSecret).update('prism-hosted-content').digest('hex');

export function signHostedUrl(dashboardId, version, userId) {
  const token = jwt.sign({ d: dashboardId, v: version, u: userId }, HOST_SECRET, { expiresIn: '8h' });
  return `/hosted/${token}/`;
}

/**
 * Isolation policy for uploaded dashboards. `sandbox` (without allow-same-origin) gives the
 * document an opaque origin even when opened directly, so it can never read the platform's
 * cookies or call its API; `connect-src 'none'` blocks fetch/XHR/WebSocket entirely.
 * The only data channel is postMessage to the platform viewer.
 */
export const HOSTED_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'none'",
  "worker-src blob:",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  'sandbox allow-scripts allow-modals allow-downloads',
].join('; ');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.map': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.csv': 'text/csv; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

export function hostedHandler(req, res) {
  let claims;
  try {
    claims = jwt.verify(req.params.token, HOST_SECRET);
  } catch {
    return res.status(403).type('text/plain').send('لینک داشبورد منقضی شده است؛ صفحه را دوباره بارگذاری کنید.');
  }
  const dir = versionDir(claims.d, claims.v);
  const rel = (req.params.path ? [].concat(req.params.path).join('/') : '') || 'index.html';
  const file = path.resolve(dir, rel);
  if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return res.status(404).type('text/plain').send('Not found');
  }
  res.set({
    'Content-Security-Policy': HOSTED_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'private, max-age=300',
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
  });
  fs.createReadStream(file).pipe(res);
}

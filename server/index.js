import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { migrate } from './store.js';
import { seed, sampleDashboardZip } from './seed.js';
import { HttpError, parseTrustProxy } from './lib/http.js';
import { requestId, logError, pruneLogs } from './lib/monitor.js';
import { authenticate } from './auth/session.js';
import { hostedHandler } from './hosting/serve.js';
import { startScheduler } from './etl/runner.js';
import { publicAuth, auth } from './routes/auth.js';
import { studio } from './routes/studio.js';
import { setTimezone } from './lib/timezone.js';
import { getSettings } from './store.js';
import { groups } from './routes/groups.js';
import { discussion } from './routes/discussion.js';
import { aiPackZip } from './kit/aipack.js';
import { users } from './routes/users.js';
import { roles } from './routes/roles.js';
import { connections } from './routes/connections.js';
import { datasets } from './routes/datasets.js';
import { dashboards } from './routes/dashboards.js';
import { etl } from './routes/etl.js';
import { system } from './routes/system.js';
import { monitoring, clientErrors } from './routes/monitoring.js';
import { startHealthChecks } from './lib/health.js';

const nm = (...p) => path.join(config.root, 'node_modules', ...p);

export async function createApp() {
  migrate();
  await seed();
  setTimezone(getSettings().timezone);

  const app = express();
  app.disable('x-powered-by');
  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy);
  app.use(compression());

  app.get('/healthz', (_req, res) => res.json({ ok: true }));

  // ------------------------------------------------------------------ assets for uploaded dashboards
  // Sandboxed dashboards have an opaque ("null") origin, so their requests are cross-origin:
  // these routes must allow cross-origin reads (they hold no user data).
  const crossOrigin = (_req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin', 'X-Content-Type-Options': 'nosniff' });
    next();
  };
  const vendor = express.Router();
  vendor.use(crossOrigin);
  vendor.get('/prism-sdk.js', (_req, res) => res.type('text/javascript').set('Cache-Control', 'no-cache').sendFile(path.join(config.root, 'sdk', 'prism-sdk.js')));
  vendor.get('/echarts.min.js', (_req, res) => res.set('Cache-Control', 'public, max-age=604800').sendFile(nm('echarts', 'dist', 'echarts.min.js')));
  let fontCss;
  vendor.get('/fonts/vazirmatn.css', (_req, res) => {
    fontCss ??= ['300', '400', '500', '600', '700'].map((w) => fs.readFileSync(nm('@fontsource', 'vazirmatn', `${w}.css`), 'utf8')).join('\n')
      .replace(/url\(\.\/files\//g, 'url(/vendor/fonts/vazirmatn/files/');
    res.type('text/css').set('Cache-Control', 'public, max-age=604800').send(fontCss);
  });
  vendor.use('/fonts/vazirmatn/files', express.static(nm('@fontsource', 'vazirmatn', 'files'), { maxAge: '30d', immutable: true }));
  app.use('/vendor', vendor);

  app.get('/hosted/:token{/*path}', crossOrigin, hostedHandler);

  // ------------------------------------------------------------------ platform (panel + API)
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: config.secureCookies,
  }));

  const api = express.Router();
  api.use(requestId);
  api.use(express.json({ limit: '5mb' }));
  api.use(cookieParser());
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use('/auth', publicAuth);
  api.use('/auth', auth);
  api.use(authenticate);
  api.use('/users', users);
  api.use('/roles', roles);
  api.use('/connections', connections);
  api.use('/datasets', datasets);
  api.use('/dashboards', dashboards);
  api.use('/studio', studio);
  api.use('/groups', groups);
  api.use('/discussion', discussion);
  api.use('/etl', etl);
  api.use('/system', system);
  api.use('/monitoring/client-errors', clientErrors);
  api.use('/monitoring', monitoring);

  // Builder kit: documentation, SDK and a sample dashboard package
  api.get('/kit/docs/:name', (req, res) => {
    const file = path.join(config.root, 'docs', 'builder', `${path.basename(req.params.name)}.md`);
    if (!fs.existsSync(file)) throw new HttpError(404, 'سند یافت نشد');
    res.type('text/markdown; charset=utf-8').send(fs.readFileSync(file, 'utf8'));
  });
  api.get('/kit/sample.zip', (_req, res) => res.attachment('prism-sample-dashboard.zip').type('application/zip').send(sampleDashboardZip()));
  api.get('/kit/ai-pack.zip', (_req, res) => res.attachment('dashboard-ai-pack.zip').type('application/zip').send(aiPackZip()));
  api.get('/kit/prism-sdk.js', (_req, res) => res.attachment('prism-sdk.js').sendFile(path.join(config.root, 'sdk', 'prism-sdk.js')));
  api.use((_req, _res, next) => next(new HttpError(404, 'مسیر API یافت نشد')));
  app.use('/api', api);

  // Panel (React build)
  const dist = path.join(config.root, 'web', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, p) => { if (p.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable'); } }));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get('/', (_req, res) => res.type('text/plain').send('Prism API is running. Build the panel with `npm run build`.'));
  }

  // Errors
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err?.type === 'entity.parse.failed') err = new HttpError(400, 'بدنه درخواست JSON معتبر نیست');
    if (err?.code === 'LIMIT_FILE_SIZE') err = new HttpError(413, 'حجم فایل بیش از حد مجاز است');
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) {
      console.error(`[prism] ${req.id || '-'} ${req.method} ${req.originalUrl}`, err);
      logError({ kind: 'server', requestId: req.id, method: req.method, path: req.originalUrl.slice(0, 500), status, userId: req.user?.id, username: req.user?.username, ip: req.ip, message: err?.message || String(err), stack: err?.stack });
    }
    res.status(status).json({ error: status >= 500 ? 'خطای داخلی سرور' : err.message, details: err.details, requestId: req.id });
  });
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await createApp();
  if (config.enableScheduler) startScheduler();
  if (process.env.PRISM_HEALTH_CHECKS !== 'off') startHealthChecks();
  // Log retention: prune once at start and then daily.
  try { pruneLogs(); } catch (e) { console.error('[prism] log prune failed', e.message); }
  setInterval(() => { try { pruneLogs(); } catch (e) { console.error('[prism] log prune failed', e.message); } }, 24 * 3600 * 1000).unref();
  app.listen(config.port, config.host, () => console.log(`[prism] listening on http://${config.host}:${config.port}`));
}

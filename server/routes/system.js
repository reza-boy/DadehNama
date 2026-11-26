import { Router } from 'express';
import { one, all, run, getSettings, setSettings } from '../store.js';
import { badRequest, notFound, parseJSON } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm, requireAnyPerm, can } from '../auth/session.js';
import { dashboardAccess } from './dashboards.js';
import multer from 'multer';
import { ACCENTS, LOGO_MAX_BYTES, sniffLogo, saveLogo, removeLogo } from '../lib/branding.js';
import { AI_PROVIDERS, aiStatus } from '../ai/index.js';
import { encrypt } from '../lib/crypto.js';
import { isValidTimezone, setTimezone, serverTimezone, currentTimezone } from '../lib/timezone.js';
import { groupIndex, pathNames } from '../lib/groups.js';

export const system = Router();

system.get('/audit', requirePerm('audit.view'), (req, res) => {
  const { q, action, userId, from, to } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const size = Math.min(200, Math.max(10, Number(req.query.size) || 50));
  let where = 'WHERE 1=1';
  const p = [];
  if (q) { where += ' AND (username LIKE ? OR action LIKE ? OR details LIKE ? OR target_id = ?)'; p.push(`%${q}%`, `%${q}%`, `%${q}%`, q); }
  if (action) { where += ' AND action LIKE ?'; p.push(`${action}%`); }
  if (userId) { where += ' AND user_id = ?'; p.push(Number(userId)); }
  if (from) { where += ' AND created_at >= ?'; p.push(from); }
  if (to) { where += ' AND created_at <= ?'; p.push(`${to} 23:59:59`); }
  const total = one(`SELECT COUNT(*) n FROM audit_log ${where}`, ...p).n;
  const rows = all(`SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...p, size, (page - 1) * size)
    .map((r) => ({ ...r, details: parseJSON(r.details, null) }));
  res.json({ total, page, size, entries: rows, actions: all('SELECT DISTINCT action FROM audit_log ORDER BY action').map((r) => r.action) });
});

/** Settings for the admin UI; secrets are reduced to «is set». */
export function settingsView() {
  const { aiApiKey, ...s } = getSettings();
  return { ...s, aiApiKeySet: !!aiApiKey, aiStatus: aiStatus(), serverTimezone: serverTimezone(), effectiveTimezone: currentTimezone() };
}

system.get('/settings', requirePerm('settings.manage'), (_req, res) => res.json({ settings: settingsView() }));

system.patch('/settings', requirePerm('settings.manage'), (req, res) => {
  const b = req.body || {};
  const patch = {};
  if (b.appName !== undefined) { if (!String(b.appName).trim()) throw badRequest('نام سامانه الزامی است'); patch.appName = String(b.appName).trim().slice(0, 60); }
  if (b.orgName !== undefined) { if (!String(b.orgName).trim()) throw badRequest('زیرعنوان سامانه الزامی است'); patch.orgName = String(b.orgName).trim().slice(0, 120); }
  const num = (k, min, max) => {
    if (b[k] === undefined) return;
    const n = Number(b[k]);
    if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`مقدار ${k} باید بین ${min} و ${max} باشد`);
    patch[k] = n;
  };
  num('sessionHours', 1, 720);
  num('passwordMinLength', 6, 64);
  num('lockoutThreshold', 3, 20);
  num('lockoutMinutes', 1, 1440);
  const text = (k, max, { required = false, label } = {}) => {
    if (b[k] === undefined) return;
    const v = String(b[k] ?? '').trim();
    if (required && !v) throw badRequest(`${label} الزامی است`);
    patch[k] = v.slice(0, max);
  };
  text('loginTitle', 80, { required: true, label: 'عنوان صفحه ورود' });
  text('loginText', 300);
  text('supportText', 160);
  text('loginPortalLabel', 60);
  text('loginHeadline', 80);
  text('loginSubheadline', 160);
  text('loginPulseLabel', 40);
  text('loginFooter', 80);

  if (b.accent !== undefined) { if (!ACCENTS.includes(b.accent)) throw badRequest('رنگ انتخاب‌شده معتبر نیست'); patch.accent = b.accent; }
  if (b.accentButtons !== undefined) patch.accentButtons = !!b.accentButtons;
  if (b.loginNews !== undefined) patch.loginNews = !!b.loginNews;
  if (b.loginNewDashboards !== undefined) patch.loginNewDashboards = !!b.loginNewDashboards;
  if (b.defaultTheme !== undefined) patch.defaultTheme = b.defaultTheme === 'light' ? 'light' : 'dark';
  if (b.timezone !== undefined) {
    const tz = String(b.timezone || '').trim();
    if (tz && !isValidTimezone(tz)) throw badRequest('منطقه زمانی معتبر نیست (نمونه: Asia/Tehran)');
    patch.timezone = tz;
  }
  if (b.aiProvider !== undefined) { if (!AI_PROVIDERS.includes(b.aiProvider)) throw badRequest('سرویس هوش مصنوعی نامعتبر است'); patch.aiProvider = b.aiProvider; }
  if (b.aiBaseUrl !== undefined) {
    const u = String(b.aiBaseUrl || '').trim();
    if (u && !/^https?:\/\/[^\s]+$/i.test(u)) throw badRequest('آدرس سرویس هوش مصنوعی باید با http:// یا https:// شروع شود');
    patch.aiBaseUrl = u.slice(0, 300);
  }
  text('aiModel', 120);
  text('aiInstructions', 2000);
  if (b.aiSendSamples !== undefined) patch.aiSendSamples = !!b.aiSendSamples;
  num('aiTimeoutSec', 10, 600);
  // The key is write-only: stored encrypted, never returned. Empty string clears it; omitted keeps it.
  if (b.aiApiKey !== undefined) patch.aiApiKey = b.aiApiKey ? encrypt({ apiKey: String(b.aiApiKey).trim() }) : null;
  if (b.defaultLocale !== undefined) patch.defaultLocale = b.defaultLocale === 'en' ? 'en' : 'fa';
  setSettings(patch);
  if (patch.timezone !== undefined) setTimezone(patch.timezone);
  audit(req, 'settings.updated', 'settings', null, { ...patch, aiApiKey: patch.aiApiKey === undefined ? undefined : patch.aiApiKey ? '(تنظیم شد)' : '(حذف شد)' });
  res.json({ settings: settingsView() });
});

const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LOGO_MAX_BYTES, files: 1 } });

system.post('/branding/logo', requirePerm('settings.manage'), (req, res, next) => {
  logoUpload.single('file')(req, res, (err) => (err?.code === 'LIMIT_FILE_SIZE' ? next(badRequest('حجم لوگو باید کمتر از ۵۱۲ کیلوبایت باشد')) : next(err)));
}, (req, res) => {
  if (!req.file) throw badRequest('فایل لوگو ارسال نشده است');
  const ext = sniffLogo(req.file.buffer);
  if (!ext) throw badRequest('قالب لوگو پشتیبانی نمی‌شود؛ PNG، JPG، WebP یا SVG بارگذاری کنید');
  const logo = saveLogo(req.file.buffer, ext);
  setSettings({ logo });
  audit(req, 'settings.logo_updated', 'settings', null, { type: ext, bytes: req.file.size });
  res.json({ settings: settingsView() });
});

system.delete('/branding/logo', requirePerm('settings.manage'), (req, res) => {
  removeLogo();
  setSettings({ logo: null });
  audit(req, 'settings.logo_removed', 'settings', null);
  res.json({ settings: settingsView() });
});

const NOTE_SQL = `SELECT n.*, CASE WHEN n.user_id IS NULL THEN (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.user_id = ?) ELSE (n.read_at IS NOT NULL) END AS is_read
  FROM notifications n WHERE (n.user_id = ? OR n.user_id IS NULL) AND n.created_at >= (SELECT created_at FROM users WHERE id = ?)`;

/** Personal notifications plus broadcasts (e.g. announcements); read state is per user. */
system.get('/notifications', (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 30));
  const list = all(`${NOTE_SQL} ORDER BY n.id DESC LIMIT ?`, req.user.id, req.user.id, req.user.id, limit).map((n) => ({ ...n, read: !!n.is_read }));
  const unread = all(NOTE_SQL, req.user.id, req.user.id, req.user.id).filter((n) => !n.is_read).length;
  res.json({ notifications: list, unread });
});

/** Mark some (ids) or all notifications read for this user. */
system.post('/notifications/read', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : null;
  const rows = all(NOTE_SQL, req.user.id, req.user.id, req.user.id).filter((n) => !n.is_read && (!ids || ids.includes(n.id)));
  for (const n of rows) {
    if (n.user_id) run("UPDATE notifications SET read_at = datetime('now') WHERE id = ?", n.id);
    else run('INSERT OR IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)', n.id, req.user.id);
  }
  res.json({ ok: true, marked: rows.length });
});

// ---------------------------------------------------------------- announcements (news on the login page)
const KINDS = ['news', 'update', 'maintenance'];
const serializeAnn = (a) => ({ id: a.id, kind: a.kind, title: a.title, body: a.body, showOnLogin: !!a.show_on_login, publishedAt: a.published_at, author: a.author || null });

system.get('/announcements', requirePerm('news.manage'), (_req, res) => {
  res.json({ announcements: all('SELECT a.*, u.full_name author FROM announcements a LEFT JOIN users u ON u.id = a.created_by ORDER BY a.published_at DESC').map(serializeAnn) });
});

function cleanAnn(b) {
  const title = String(b.title || '').trim().slice(0, 160);
  if (!title) throw badRequest('عنوان خبر را بنویسید');
  return { title, body: String(b.body || '').trim().slice(0, 2000) || null, kind: KINDS.includes(b.kind) ? b.kind : 'news', show: b.showOnLogin === false ? 0 : 1 };
}

system.post('/announcements', requirePerm('news.manage'), (req, res) => {
  const a = cleanAnn(req.body || {});
  const id = Number(run('INSERT INTO announcements (kind, title, body, show_on_login, created_by) VALUES (?, ?, ?, ?, ?)', a.kind, a.title, a.body, a.show, req.user.id).lastInsertRowid);
  // optionally tell everyone in the notification center
  if (req.body?.notify) run('INSERT INTO notifications (user_id, level, title, body, link) VALUES (NULL, ?, ?, ?, ?)', a.kind === 'maintenance' ? 'warning' : 'info', a.title, a.body, '/notifications');
  audit(req, 'announcement.created', 'announcement', id, { title: a.title, notify: !!req.body?.notify });
  res.status(201).json({ id });
});

system.patch('/announcements/:id', requirePerm('news.manage'), (req, res) => {
  const cur = one('SELECT * FROM announcements WHERE id = ?', req.params.id);
  if (!cur) throw notFound('خبر یافت نشد');
  const a = cleanAnn({ title: cur.title, body: cur.body, kind: cur.kind, showOnLogin: !!cur.show_on_login, ...req.body });
  run("UPDATE announcements SET kind = ?, title = ?, body = ?, show_on_login = ?, updated_at = datetime('now') WHERE id = ?", a.kind, a.title, a.body, a.show, cur.id);
  res.json({ ok: true });
});

system.delete('/announcements/:id', requirePerm('news.manage'), (req, res) => {
  run('DELETE FROM announcements WHERE id = ?', req.params.id);
  audit(req, 'announcement.deleted', 'announcement', Number(req.params.id));
  res.json({ ok: true });
});

/** Minimal user/role directory for share & access dialogs. */
system.get('/principals', requireAnyPerm('dashboards.upload', 'dashboards.publish', 'datasets.manage', 'connections.manage', 'users.view', 'groups.manage'), (_req, res) => {
  const index = groupIndex();
  res.json({
    groups: [...index.values()].map((g) => ({ id: g.id, name: g.name, path: pathNames(g.id, index) })).sort((a, b) => a.path.join('/').localeCompare(b.path.join('/'), 'fa')),
    users: all("SELECT id, username, full_name AS fullName, department FROM users WHERE status = 'active' ORDER BY full_name"),
    roles: all('SELECT id, name FROM roles ORDER BY id'),
  });
});

/** Admin landing page: one number per area, only for areas the viewer may manage. */
system.get('/admin-summary', (req, res) => {
  const c = (perm) => can(req.user, perm);
  const out = {};
  if (c('feedback.manage')) out.feedback = {
    pendingComments: one("SELECT COUNT(*) n FROM dashboard_comments WHERE kind = 'comment' AND status = 'pending'").n,
    openFeedback: one("SELECT COUNT(*) n FROM dashboard_comments WHERE kind = 'feedback' AND status IN ('open', 'in_progress')").n,
  };
  if (c('dashboards.approve')) out.pendingReviews = one("SELECT COUNT(*) n FROM dashboards WHERE review_state = 'pending'").n;
  if (c('users.view')) out.users = { total: one('SELECT COUNT(*) n FROM users').n, active: one("SELECT COUNT(*) n FROM users WHERE status = 'active'").n, withoutGroup: one('SELECT COUNT(*) n FROM users WHERE group_id IS NULL').n };
  if (c('groups.manage')) out.groups = { total: one('SELECT COUNT(*) n FROM groups').n, unfiledDashboards: one('SELECT COUNT(*) n FROM dashboards WHERE group_id IS NULL').n };
  if (c('roles.view')) out.roles = one('SELECT COUNT(*) n FROM roles').n;
  if (c('connections.view')) out.connections = { total: one('SELECT COUNT(*) n FROM connections').n, failing: one("SELECT COUNT(*) n FROM connections WHERE last_test_status = 'failed'").n };
  if (c('datasets.view')) out.datasets = one('SELECT COUNT(*) n FROM datasets').n;
  if (c('etl.view')) out.pipelines = { total: one('SELECT COUNT(*) n FROM pipelines').n, failed24h: one("SELECT COUNT(*) n FROM pipeline_runs WHERE status = 'failed' AND started_at >= datetime('now', '-1 day')").n };
  if (c('monitoring.view')) out.errors24h = one("SELECT COUNT(*) n FROM error_log WHERE ts >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')").n;
  out.dashboards = { published: one("SELECT COUNT(*) n FROM dashboards WHERE status = 'published'").n, drafts: one("SELECT COUNT(*) n FROM dashboards WHERE status != 'published'").n };
  res.json(out);
});

system.get('/overview', (req, res) => {
  const u = req.user;
  const dashboards = all('SELECT * FROM dashboards').filter((d) => dashboardAccess(u, d));
  const out = {
    dashboards: { total: dashboards.length, published: dashboards.filter((d) => d.status === 'published').length, drafts: dashboards.filter((d) => d.status === 'draft').length },
    recentDashboards: dashboards.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 6).map((d) => ({ id: d.id, title: d.title, status: d.status, updatedAt: d.updated_at, viewCount: d.view_count })),
    popular: dashboards.filter((d) => d.status === 'published').sort((a, b) => b.view_count - a.view_count).slice(0, 5).map((d) => ({ id: d.id, title: d.title, viewCount: d.view_count })),
  };
  if (can(u, 'connections.view') || can(u, 'datasets.view')) {
    out.connections = one('SELECT COUNT(*) n FROM connections').n;
    out.datasets = one('SELECT COUNT(*) n FROM datasets').n;
  }
  if (can(u, 'etl.view')) {
    out.pipelines = { total: one('SELECT COUNT(*) n FROM pipelines').n, failed: one("SELECT COUNT(*) n FROM pipelines WHERE last_status = 'failed'").n };
    out.recentRuns = all('SELECT r.id, r.status, r.started_at AS startedAt, r.rows_loaded AS rowsLoaded, p.name, p.id AS pipelineId FROM pipeline_runs r JOIN pipelines p ON p.id = r.pipeline_id ORDER BY r.id DESC LIMIT 6');
    out.runsByDay = all("SELECT date(started_at) AS day, SUM(status = 'success') AS success, SUM(status = 'failed') AS failed FROM pipeline_runs WHERE started_at >= date('now', '-13 days') GROUP BY day ORDER BY day");
  }
  if (can(u, 'users.view')) {
    out.users = { total: one('SELECT COUNT(*) n FROM users').n, active: one("SELECT COUNT(*) n FROM users WHERE status = 'active'").n };
  }
  if (can(u, 'audit.view')) {
    out.activityByDay = all("SELECT date(created_at) AS day, COUNT(*) AS n FROM audit_log WHERE created_at >= date('now', '-13 days') GROUP BY day ORDER BY day");
    out.recentLogins = all("SELECT username, created_at AS at FROM audit_log WHERE action = 'auth.login' ORDER BY id DESC LIMIT 5");
  }
  res.json(out);
});

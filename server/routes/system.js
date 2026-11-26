import { Router } from 'express';
import { one, all, run, getSettings, setSettings } from '../store.js';
import { badRequest, parseJSON } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm, requireAnyPerm, can } from '../auth/session.js';
import { dashboardAccess } from './dashboards.js';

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

system.get('/settings', requirePerm('settings.manage'), (_req, res) => res.json({ settings: getSettings() }));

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
  if (b.defaultLocale !== undefined) patch.defaultLocale = b.defaultLocale === 'en' ? 'en' : 'fa';
  setSettings(patch);
  audit(req, 'settings.updated', 'settings', null, patch);
  res.json({ settings: getSettings() });
});

system.get('/notifications', (req, res) => {
  const list = all('SELECT * FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY id DESC LIMIT 50', req.user.id);
  res.json({ notifications: list, unread: list.filter((n) => !n.read_at).length });
});

system.post('/notifications/read', (req, res) => {
  run("UPDATE notifications SET read_at = datetime('now') WHERE (user_id = ? OR user_id IS NULL) AND read_at IS NULL", req.user.id);
  res.json({ ok: true });
});

/** Minimal user/role directory for share & access dialogs. */
system.get('/principals', requireAnyPerm('dashboards.upload', 'dashboards.publish', 'datasets.manage', 'connections.manage', 'users.view'), (_req, res) => {
  res.json({
    users: all("SELECT id, username, full_name AS fullName, department FROM users WHERE status = 'active' ORDER BY full_name"),
    roles: all('SELECT id, name FROM roles ORDER BY id'),
  });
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

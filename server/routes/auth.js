import { Router } from 'express';
import { publicBranding, logoFile } from '../lib/branding.js';
import { groupRef, stewardGroups, groupIndex, ancestry } from '../lib/groups.js';
import { currentTimezone } from '../lib/timezone.js';
import { one, all, run, getSettings } from '../store.js';
import { HttpError, badRequest } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { authenticate, issueSession, clearSession, verifyPassword, hashPassword, validatePassword, loadUserContext, cleanSalutation } from '../auth/session.js';
import { PERMISSION_GROUPS } from '../auth/permissions.js';

export const publicAuth = Router();
export const auth = Router();

// Sliding-window limiter on FAILED sign-ins per IP (guessing attempts). Successful sign-ins are not
// counted, so many colleagues behind one office NAT / proxy can sign in at the same time.
const failures = new Map();
const WINDOW = 10 * 60 * 1000;
const MAX_FAILURES = 50;
function recent(ip) { const now = Date.now(); const list = (failures.get(ip) || []).filter((t) => now - t < WINDOW); failures.set(ip, list); return list; }
function assertNotThrottled(ip) {
  if (recent(ip).length >= MAX_FAILURES) throw new HttpError(429, 'تعداد تلاش‌های ناموفق ورود از این نشانی بیش از حد است؛ چند دقیقه دیگر تلاش کنید');
}
const recordFailure = (ip) => recent(ip).push(Date.now());

export function serializeMe(ctx) {
  return {
    id: ctx.id, username: ctx.username, email: ctx.email, fullName: ctx.fullName, salutation: ctx.salutation, lastName: ctx.lastName, department: ctx.department,
    mustChangePassword: ctx.mustChangePassword, locale: ctx.locale, theme: ctx.theme,
    roles: ctx.roles, permissions: [...ctx.permissions], group: groupRef(ctx.groupId),
    steward: stewardGroups(ctx).length > 0,
  };
}

publicAuth.post('/login', async (req, res) => {
  assertNotThrottled(req.ip);
  const { login, password } = req.body || {};
  if (!login || !password) throw badRequest('نام کاربری و رمز عبور را وارد کنید');
  const s = getSettings();
  const user = one('SELECT * FROM users WHERE username = ? OR email = ?', String(login).trim(), String(login).trim());
  const fail = (reason) => {
    recordFailure(req.ip);
    audit(req, 'auth.login_failed', 'user', user?.id ?? null, { username: String(login).slice(0, 100), reason });
    throw new HttpError(401, 'نام کاربری یا رمز عبور اشتباه است');
  };
  if (!user) { await verifyPassword(password, '$2a$11$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv'); fail('unknown_user'); }
  if (user.status !== 'active') {
    audit(req, 'auth.login_failed', 'user', user.id, { username: user.username, reason: 'disabled' });
    throw new HttpError(403, 'حساب کاربری شما غیرفعال است');
  }
  if (user.locked_until && new Date(user.locked_until + 'Z') > new Date()) {
    audit(req, 'auth.login_failed', 'user', user.id, { username: user.username, reason: 'locked' });
    throw new HttpError(423, 'حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شده است');
  }
  if (!(await verifyPassword(password, user.password_hash))) {
    const n = user.failed_attempts + 1;
    if (n >= s.lockoutThreshold) {
      run(`UPDATE users SET failed_attempts = 0, locked_until = datetime('now', '+${Number(s.lockoutMinutes)} minutes') WHERE id = ?`, user.id);
      audit(req, 'auth.locked', 'user', user.id, { username: user.username });
    } else {
      run('UPDATE users SET failed_attempts = ? WHERE id = ?', n, user.id);
    }
    fail('bad_password');
  }
  run("UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?", user.id);
  issueSession(res, user, { remember: req.body?.remember !== false });
  const ctx = loadUserContext(user.id);
  req.user = ctx;
  audit(req, 'auth.login', 'user', user.id);
  res.json({ user: serializeMe(ctx) });
});

publicAuth.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

publicAuth.get('/config', (_req, res) => {
  const s = getSettings();
  res.json({ ...publicBranding(s), timezone: currentTimezone(), defaultLocale: s.defaultLocale, passwordMinLength: s.passwordMinLength });
});

/**
 * News beside the login form (public): announcements marked for the login page and,
 * if enabled, dashboards newly published in public sections. Nothing private is listed.
 */
publicAuth.get('/news', (_req, res) => {
  const s = getSettings();
  if (s.loginNews === false) return res.json({ items: [] });
  const items = all('SELECT id, kind, title, body, published_at AS at FROM announcements WHERE show_on_login = 1 ORDER BY published_at DESC LIMIT 8');
  if (s.loginNewDashboards !== false) {
    const index = groupIndex();
    for (const d of all("SELECT id, title, description, group_id, published_at FROM dashboards WHERE status = 'published' AND published_at >= datetime('now', '-60 days') ORDER BY published_at DESC LIMIT 30")) {
      if (!d.group_id || !ancestry(d.group_id, index).some((g) => index.get(g)?.is_public)) continue;
      items.push({ id: `d${d.id}`, kind: 'dashboard', title: d.title, body: d.description, at: d.published_at });
    }
  }
  items.sort((a, b) => (a.at < b.at ? 1 : -1));
  res.json({ items: items.slice(0, 8) });
});

/** Organisation logo (public: shown on the login page). Served inert: SVG cannot run scripts here. */
publicAuth.get('/logo', (_req, res) => {
  const f = logoFile();
  if (!f) return res.status(404).end();
  res.set({
    'Content-Type': f.type,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  res.sendFile(f.file);
});

auth.use(authenticate);

auth.get('/me', (req, res) => res.json({ user: serializeMe(req.user), permissionGroups: PERMISSION_GROUPS }));

auth.post('/change-password', async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const user = one('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!(await verifyPassword(String(currentPassword || ''), user.password_hash))) throw badRequest('رمز عبور فعلی اشتباه است');
  validatePassword(newPassword);
  if (await verifyPassword(newPassword, user.password_hash)) throw badRequest('رمز جدید باید با رمز فعلی متفاوت باشد');
  run("UPDATE users SET password_hash = ?, must_change_password = 0, token_version = token_version + 1, password_changed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
    await hashPassword(newPassword), user.id);
  const fresh = one('SELECT * FROM users WHERE id = ?', user.id);
  issueSession(res, fresh); // other sessions are invalidated by the token_version bump
  audit(req, 'auth.password_changed', 'user', user.id);
  res.json({ user: serializeMe(loadUserContext(user.id)) });
});

/** Profile extras: last sign-ins and what the user can open. */
auth.get('/profile', (req, res) => {
  const u = one('SELECT last_login_at, password_changed_at, created_at FROM users WHERE id = ?', req.user.id);
  // failed attempts are logged before anyone is signed in, so match them by target too
  const logins = all("SELECT created_at AS at, ip, action FROM audit_log WHERE action IN ('auth.login', 'auth.login_failed') AND (user_id = ? OR (target_type = 'user' AND CAST(target_id AS INTEGER) = ?)) ORDER BY id DESC LIMIT 8", req.user.id, req.user.id);
  res.json({ lastLoginAt: u.last_login_at, passwordChangedAt: u.password_changed_at, createdAt: u.created_at, logins });
});

/** Sign out every other device: bump the token version and re-issue this session. */
auth.post('/logout-others', (req, res) => {
  run('UPDATE users SET token_version = token_version + 1 WHERE id = ?', req.user.id);
  issueSession(res, one('SELECT * FROM users WHERE id = ?', req.user.id));
  audit(req, 'auth.logout_others', 'user', req.user.id);
  res.json({ ok: true });
});

auth.patch('/profile', (req, res) => {
  const { fullName, locale, theme, department, salutation, lastName } = req.body || {};
  if (fullName !== undefined && !String(fullName).trim()) throw badRequest('نام نمی‌تواند خالی باشد');
  if (salutation !== undefined) run('UPDATE users SET salutation = ? WHERE id = ?', cleanSalutation(salutation), req.user.id);
  if (lastName !== undefined) run('UPDATE users SET last_name = ? WHERE id = ?', String(lastName || '').trim().slice(0, 80), req.user.id);
  if (department !== undefined) run("UPDATE users SET department = ?, updated_at = datetime('now') WHERE id = ?", String(department || '').trim().slice(0, 120) || null, req.user.id);
  run(`UPDATE users SET full_name = COALESCE(?, full_name), locale = COALESCE(?, locale), theme = COALESCE(?, theme), theme_chosen = CASE WHEN ? IS NULL THEN theme_chosen ELSE 1 END, updated_at = datetime('now') WHERE id = ?`,
    fullName ? String(fullName).trim().slice(0, 120) : null,
    ['fa', 'en'].includes(locale) ? locale : null,
    ['light', 'dark'].includes(theme) ? theme : null,
    ['light', 'dark'].includes(theme) ? theme : null,
    req.user.id);
  res.json({ user: serializeMe(loadUserContext(req.user.id)) });
});

import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { one, all, getSettings } from '../store.js';
import { HttpError, forbidden } from '../lib/http.js';

export const COOKIE = 'prism_session';
export const CSRF_HEADER = 'x-prism-csrf';

export const hashPassword = (pw) => bcrypt.hash(pw, 11);
export const verifyPassword = (pw, hash) => bcrypt.compare(pw, hash);

export function validatePassword(pw) {
  const { passwordMinLength } = getSettings();
  const problems = [];
  if (typeof pw !== 'string' || pw.length < passwordMinLength) problems.push(`حداقل ${passwordMinLength} کاراکتر`);
  if (!/[A-Za-z]/.test(pw || '')) problems.push('حداقل یک حرف لاتین');
  if (!/\d/.test(pw || '')) problems.push('حداقل یک عدد');
  if (problems.length) throw new HttpError(400, `رمز عبور ضعیف است: ${problems.join('، ')}`);
}

/** remember=false → browser-session cookie (gone when the browser closes); the token still expires after sessionHours. */
export function issueSession(res, user, { remember = true } = {}) {
  const { sessionHours } = getSettings();
  const token = jwt.sign({ sub: user.id, tv: user.token_version }, config.jwtSecret, { expiresIn: `${sessionHours}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.secureCookies,
    ...(remember ? { maxAge: sessionHours * 3600 * 1000 } : {}),
    path: '/',
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

export function loadUserContext(userId) {
  const user = one('SELECT * FROM users WHERE id = ?', userId);
  if (!user) return null;
  const roles = all('SELECT r.id, r.name, r.permissions FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?', userId);
  const permissions = new Set(roles.flatMap((r) => JSON.parse(r.permissions)));
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.full_name,
    salutation: user.salutation || '',
    lastName: user.last_name || '',
    department: user.department,
    attributes: JSON.parse(user.attributes || '{}'),
    status: user.status,
    mustChangePassword: !!user.must_change_password,
    locale: user.locale,
    theme: user.theme_chosen ? user.theme : null,
    tokenVersion: user.token_version,
    roles: roles.map((r) => ({ id: r.id, name: r.name })),
    roleIds: roles.map((r) => r.id),
    groupId: user.group_id || null,
    permissions,
  };
}

/** Authenticate every /api request (except public auth endpoints). */
export function authenticate(req, res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next(new HttpError(401, 'لطفاً وارد شوید'));
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    clearSession(res);
    return next(new HttpError(401, 'نشست شما منقضی شده است'));
  }
  const ctx = loadUserContext(payload.sub);
  if (!ctx || ctx.status !== 'active' || ctx.tokenVersion !== payload.tv) {
    clearSession(res);
    return next(new HttpError(401, 'نشست شما معتبر نیست'));
  }
  // CSRF: state-changing requests must carry the custom header (a cross-site form cannot set it).
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get(CSRF_HEADER) !== '1') {
    return next(new HttpError(403, 'درخواست نامعتبر (CSRF)'));
  }
  // Users forced to change their password can only reach a few endpoints.
  if (ctx.mustChangePassword && !req.originalUrl.startsWith('/api/auth/')) {
    return next(new HttpError(403, 'ابتدا باید رمز عبور خود را تغییر دهید'));
  }
  req.user = ctx;
  next();
}

export const can = (user, perm) => user?.permissions.has(perm);

export const requirePerm = (...perms) => (req, _res, next) =>
  perms.every((p) => req.user.permissions.has(p)) ? next() : next(forbidden());

export const requireAnyPerm = (...perms) => (req, _res, next) =>
  perms.some((p) => req.user.permissions.has(p)) ? next() : next(forbidden());

/** Formal address: 'mr' (آقای), 'ms' (خانم) or '' (none). */
export const cleanSalutation = (v) => (['mr', 'ms'].includes(v) ? v : '');

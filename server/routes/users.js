import { Router } from 'express';
import { one, all, run, tx } from '../store.js';
import { badRequest, notFound, forbidden, parseJSON } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { randomToken } from '../lib/crypto.js';
import { requirePerm, hashPassword, validatePassword, cleanSalutation } from '../auth/session.js';
import { groupRef, groupIndex, descendants } from '../lib/groups.js';

export const users = Router();

const USERNAME_RE = /^[A-Za-z0-9._-]{3,40}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function serialize(u) {
  const roles = all('SELECT r.id, r.name FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ? ORDER BY r.name', u.id);
  return {
    id: u.id, username: u.username, email: u.email, fullName: u.full_name, salutation: u.salutation || '', lastName: u.last_name || '', department: u.department,
    attributes: parseJSON(u.attributes, {}), status: u.status, mustChangePassword: !!u.must_change_password,
    locked: !!(u.locked_until && new Date(u.locked_until + 'Z') > new Date()),
    lastLoginAt: u.last_login_at, createdAt: u.created_at, roles, group: groupRef(u.group_id),
  };
}

function cleanAttributes(a) {
  if (a == null) return {};
  if (typeof a !== 'object' || Array.isArray(a)) throw badRequest('ویژگی‌های کاربر باید به صورت کلید/مقدار باشد');
  const out = {};
  for (const [k, v] of Object.entries(a)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(k)) throw badRequest(`کلید ویژگی نامعتبر: ${k}`);
    out[k] = v === null ? null : String(v).slice(0, 500);
  }
  return out;
}

/**
 * No privilege escalation: a user may only grant roles whose permissions they hold themselves,
 * and may not edit someone who holds permissions they do not have (e.g. a user-manager vs. an admin).
 */
function permsOfRoles(roleIds) {
  const ids = [...new Set((roleIds || []).map(Number))];
  if (!ids.length) return new Set();
  return new Set(all(`SELECT permissions FROM roles WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).flatMap((r) => parseJSON(r.permissions, [])));
}
function assertWithin(actor, perms, message) {
  const extra = [...perms].filter((p) => !actor.permissions.has(p));
  if (extra.length) throw forbidden(message);
}
function assertGrantable(actor, roleIds) {
  assertWithin(actor, permsOfRoles(roleIds), 'نمی‌توانید نقشی با دسترسی بیشتر از دسترسی خودتان به کاربر بدهید');
}
function assertManageable(actor, userId) {
  if (userId === actor.id) return;
  const current = all('SELECT role_id FROM user_roles WHERE user_id = ?', userId).map((r) => r.role_id);
  assertWithin(actor, permsOfRoles(current), 'این کاربر دسترسی‌هایی بیشتر از شما دارد و فقط مدیری هم‌سطح او می‌تواند تغییرش دهد');
}

/** Every user belongs to exactly one organisational group. */
function cleanGroup(raw, { required }) {
  if (raw === undefined && !required) return undefined;
  const id = Number(raw);
  if (!id) throw badRequest('گروه سازمانی کاربر را انتخاب کنید');
  if (!one('SELECT id FROM groups WHERE id = ?', id)) throw badRequest('گروه سازمانی انتخاب‌شده وجود ندارد');
  return id;
}

function setRoles(userId, roleIds) {
  run('DELETE FROM user_roles WHERE user_id = ?', userId);
  for (const rid of [...new Set((roleIds || []).map(Number))]) {
    if (!one('SELECT id FROM roles WHERE id = ?', rid)) throw badRequest('نقش انتخاب‌شده وجود ندارد');
    run('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', userId, rid);
  }
}

/** Prevent removing the last active administrator. */
function assertAdminRemains(excludeUserId, nextRoleIds, nextStatus) {
  const adminRoles = all('SELECT id, permissions FROM roles').filter((r) => parseJSON(r.permissions, []).includes('users.manage') && parseJSON(r.permissions, []).includes('roles.manage')).map((r) => r.id);
  const others = adminRoles.length ? one(`SELECT COUNT(DISTINCT u.id) n FROM users u JOIN user_roles ur ON ur.user_id = u.id WHERE u.status = 'active' AND u.id != ? AND ur.role_id IN (${adminRoles.map(() => '?').join(',')})`, excludeUserId, ...adminRoles).n : 0;
  const selfStays = nextStatus === 'active' && (nextRoleIds || []).some((r) => adminRoles.includes(Number(r)));
  if (!others && !selfStays) throw badRequest('حداقل یک مدیر فعال باید در سامانه باقی بماند');
}

users.get('/', requirePerm('users.view'), (req, res) => {
  const { q, status, roleId, groupId } = req.query;
  let sql = 'SELECT DISTINCT u.* FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id WHERE 1=1';
  const p = [];
  if (q) { sql += ' AND (u.username LIKE ? OR u.email LIKE ? OR u.full_name LIKE ? OR u.department LIKE ?)'; p.push(...Array(4).fill(`%${q}%`)); }
  if (status) { sql += ' AND u.status = ?'; p.push(status); }
  if (roleId) { sql += ' AND ur.role_id = ?'; p.push(Number(roleId)); }
  if (groupId) { const ids = [Number(groupId), ...descendants(Number(groupId), groupIndex())]; sql += ` AND u.group_id IN (${ids.map(() => '?').join(',')})`; p.push(...ids); }
  sql += ' ORDER BY u.created_at DESC';
  res.json({ users: all(sql, ...p).map(serialize) });
});

users.get('/:id', requirePerm('users.view'), (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) throw notFound('کاربر یافت نشد');
  res.json({ user: serialize(u) });
});

users.post('/', requirePerm('users.manage'), async (req, res) => {
  const b = req.body || {};
  const username = String(b.username || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  if (!USERNAME_RE.test(username)) throw badRequest('نام کاربری باید ۳ تا ۴۰ کاراکتر لاتین، عدد یا . _ - باشد');
  if (!EMAIL_RE.test(email)) throw badRequest('ایمیل معتبر نیست');
  if (!String(b.fullName || '').trim()) throw badRequest('نام و نام خانوادگی الزامی است');
  if (one('SELECT id FROM users WHERE username = ? OR email = ?', username, email)) throw badRequest('این نام کاربری یا ایمیل قبلاً ثبت شده است');
  const groupId = cleanGroup(b.groupId, { required: true });
  assertGrantable(req.user, b.roleIds);
  const generated = !b.password;
  const password = b.password || `Pr${randomToken(9)}9`;
  if (!generated) validatePassword(password);
  const hash = await hashPassword(password);
  const id = tx(() => {
    const r = run('INSERT INTO users (username, email, full_name, salutation, last_name, department, attributes, password_hash, must_change_password, group_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      username, email, String(b.fullName).trim(), cleanSalutation(b.salutation), String(b.lastName || '').trim().slice(0, 80), b.department ? String(b.department).trim() : null, JSON.stringify(cleanAttributes(b.attributes)), hash, b.mustChangePassword === false ? 0 : 1, groupId);
    setRoles(r.lastInsertRowid, b.roleIds);
    return Number(r.lastInsertRowid);
  });
  audit(req, 'user.created', 'user', id, { username, roles: b.roleIds });
  res.status(201).json({ user: serialize(one('SELECT * FROM users WHERE id = ?', id)), temporaryPassword: generated ? password : undefined });
});

users.patch('/:id', requirePerm('users.manage'), (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) throw notFound('کاربر یافت نشد');
  const b = req.body || {};
  const email = b.email !== undefined ? String(b.email).trim().toLowerCase() : u.email;
  if (!EMAIL_RE.test(email)) throw badRequest('ایمیل معتبر نیست');
  if (email !== u.email && one('SELECT id FROM users WHERE email = ? AND id != ?', email, u.id)) throw badRequest('این ایمیل قبلاً ثبت شده است');
  const status = b.status !== undefined ? b.status : u.status;
  if (!['active', 'disabled'].includes(status)) throw badRequest('وضعیت نامعتبر است');
  if (u.id === req.user.id && status !== 'active') throw badRequest('نمی‌توانید حساب خودتان را غیرفعال کنید');
  const roleIds = b.roleIds !== undefined ? b.roleIds : all('SELECT role_id FROM user_roles WHERE user_id = ?', u.id).map((r) => r.role_id);
  assertManageable(req.user, u.id);
  if (b.roleIds !== undefined) assertGrantable(req.user, b.roleIds);
  assertAdminRemains(u.id, roleIds, status);
  const groupId = cleanGroup(b.groupId, { required: false });
  tx(() => {
    if (groupId !== undefined && groupId !== u.group_id) run('UPDATE users SET group_id = ? WHERE id = ?', groupId, u.id);
    if (b.salutation !== undefined) run('UPDATE users SET salutation = ? WHERE id = ?', cleanSalutation(b.salutation), u.id);
    if (b.lastName !== undefined) run('UPDATE users SET last_name = ? WHERE id = ?', String(b.lastName || '').trim().slice(0, 80), u.id);
    run(`UPDATE users SET email = ?, full_name = ?, department = ?, attributes = ?, status = ?,
           token_version = token_version + ?, updated_at = datetime('now') WHERE id = ?`,
      email,
      b.fullName !== undefined ? String(b.fullName).trim() || u.full_name : u.full_name,
      b.department !== undefined ? (String(b.department || '').trim() || null) : u.department,
      b.attributes !== undefined ? JSON.stringify(cleanAttributes(b.attributes)) : u.attributes,
      status,
      status !== u.status ? 1 : 0,
      u.id);
    if (b.roleIds !== undefined) setRoles(u.id, b.roleIds);
  });
  audit(req, status !== u.status ? (status === 'active' ? 'user.enabled' : 'user.disabled') : 'user.updated', 'user', u.id, { username: u.username, roleIds: b.roleIds });
  res.json({ user: serialize(one('SELECT * FROM users WHERE id = ?', u.id)) });
});

users.post('/:id/reset-password', requirePerm('users.manage'), async (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) throw notFound('کاربر یافت نشد');
  assertManageable(req.user, u.id);
  const password = req.body?.password || `Pr${randomToken(9)}9`;
  if (req.body?.password) validatePassword(password);
  run("UPDATE users SET password_hash = ?, must_change_password = 1, failed_attempts = 0, locked_until = NULL, token_version = token_version + 1, updated_at = datetime('now') WHERE id = ?",
    await hashPassword(password), u.id);
  audit(req, 'user.password_reset', 'user', u.id, { username: u.username });
  res.json({ temporaryPassword: req.body?.password ? undefined : password });
});

users.post('/:id/unlock', requirePerm('users.manage'), (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) throw notFound('کاربر یافت نشد');
  run('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', u.id);
  audit(req, 'user.unlocked', 'user', u.id, { username: u.username });
  res.json({ user: serialize(one('SELECT * FROM users WHERE id = ?', u.id)) });
});

users.delete('/:id', requirePerm('users.manage'), (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) throw notFound('کاربر یافت نشد');
  if (u.id === req.user.id) throw forbidden('نمی‌توانید حساب خودتان را حذف کنید');
  assertAdminRemains(u.id, [], 'disabled');
  run('DELETE FROM users WHERE id = ?', u.id);
  run("DELETE FROM resource_access WHERE principal_type = 'user' AND principal_id = ?", u.id);
  audit(req, 'user.deleted', 'user', u.id, { username: u.username });
  res.json({ ok: true });
});

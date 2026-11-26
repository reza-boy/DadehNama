import { Router } from 'express';
import { one, all, run } from '../store.js';
import { badRequest, notFound, forbidden, parseJSON } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm } from '../auth/session.js';
import { ALL_PERMISSIONS, PERMISSION_GROUPS } from '../auth/permissions.js';

export const roles = Router();

function serialize(r) {
  return {
    id: r.id, name: r.name, description: r.description, isSystem: !!r.is_system, isAdmin: r.is_system === 2, createdAt: r.created_at,
    permissions: parseJSON(r.permissions, []),
    userCount: one('SELECT COUNT(*) n FROM user_roles WHERE role_id = ?', r.id).n,
  };
}

function cleanPerms(list) {
  if (!Array.isArray(list)) throw badRequest('لیست مجوزها نامعتبر است');
  const bad = list.filter((p) => !ALL_PERMISSIONS.includes(p));
  if (bad.length) throw badRequest(`مجوز ناشناخته: ${bad.join(', ')}`);
  return [...new Set(list)];
}

roles.get('/permissions', requirePerm('roles.view'), (_req, res) => res.json({ groups: PERMISSION_GROUPS }));

roles.get('/', requirePerm('roles.view'), (_req, res) => {
  res.json({ roles: all('SELECT * FROM roles ORDER BY is_system DESC, id').map(serialize) });
});

function assertWithinOwn(actor, perms, message = 'نمی‌توانید دسترسی‌ای بدهید که خودتان ندارید') {
  const extra = (perms || []).filter((p) => !actor.permissions.has(p));
  if (extra.length) throw forbidden(`${message} (${extra.join('، ')})`);
}

roles.get('/:id', requirePerm('roles.view'), (req, res) => {
  const r = one('SELECT * FROM roles WHERE id = ?', req.params.id);
  if (!r) throw notFound('نقش یافت نشد');
  const members = all('SELECT u.id, u.username, u.full_name AS fullName, u.status FROM users u JOIN user_roles ur ON ur.user_id = u.id WHERE ur.role_id = ? ORDER BY u.full_name', r.id);
  res.json({ role: serialize(r), members });
});

roles.post('/', requirePerm('roles.manage'), (req, res) => {
  const { name, description, permissions } = req.body || {};
  if (!String(name || '').trim()) throw badRequest('نام نقش الزامی است');
  if (one('SELECT id FROM roles WHERE name = ?', String(name).trim())) throw badRequest('نقشی با این نام وجود دارد');
  assertWithinOwn(req.user, cleanPerms(permissions || []));
  const r = run('INSERT INTO roles (name, description, permissions) VALUES (?, ?, ?)', String(name).trim(), description || null, JSON.stringify(cleanPerms(permissions || [])));
  audit(req, 'role.created', 'role', r.lastInsertRowid, { name, permissions });
  res.status(201).json({ role: serialize(one('SELECT * FROM roles WHERE id = ?', r.lastInsertRowid)) });
});

roles.patch('/:id', requirePerm('roles.manage'), (req, res) => {
  const r = one('SELECT * FROM roles WHERE id = ?', req.params.id);
  if (!r) throw notFound('نقش یافت نشد');
  const b = req.body || {};
  let perms = b.permissions !== undefined ? cleanPerms(b.permissions) : parseJSON(r.permissions, []);
  // The built-in administrator role always keeps every permission (prevents lock-out).
  if (r.is_system === 2) perms = ALL_PERMISSIONS;
  // you can only edit roles you could have created yourself, and only within your own permissions
  assertWithinOwn(req.user, parseJSON(r.permissions, []), 'این نقش دسترسی‌هایی بیشتر از شما دارد و قابل ویرایش توسط شما نیست');
  assertWithinOwn(req.user, perms);
  const name = b.name !== undefined ? String(b.name).trim() : r.name;
  if (!name) throw badRequest('نام نقش الزامی است');
  if (one('SELECT id FROM roles WHERE name = ? AND id != ?', name, r.id)) throw badRequest('نقشی با این نام وجود دارد');
  run('UPDATE roles SET name = ?, description = ?, permissions = ? WHERE id = ?', name, b.description !== undefined ? b.description : r.description, JSON.stringify(perms), r.id);
  audit(req, 'role.updated', 'role', r.id, { name, before: parseJSON(r.permissions, []), after: perms });
  res.json({ role: serialize(one('SELECT * FROM roles WHERE id = ?', r.id)) });
});

roles.delete('/:id', requirePerm('roles.manage'), (req, res) => {
  const r = one('SELECT * FROM roles WHERE id = ?', req.params.id);
  if (!r) throw notFound('نقش یافت نشد');
  if (r.is_system) throw badRequest('نقش‌های پیش‌فرض سیستم قابل حذف نیستند');
  assertWithinOwn(req.user, parseJSON(r.permissions, []), 'این نقش دسترسی‌هایی بیشتر از شما دارد و قابل حذف توسط شما نیست');
  run('DELETE FROM roles WHERE id = ?', r.id);
  run("DELETE FROM resource_access WHERE principal_type = 'role' AND principal_id = ?", r.id);
  audit(req, 'role.deleted', 'role', r.id, { name: r.name });
  res.json({ ok: true });
});

import { Router } from 'express';
import { one, all, run, tx } from '../store.js';
import { badRequest, notFound } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm } from '../auth/session.js';
import { accessEntries, setAccessEntries } from '../auth/access.js';
import { allGroups, groupIndex, ancestry, descendants, assertPlacement, canViewGroup, groupEntriesMap, MAX_DEPTH } from '../lib/groups.js';
import { dashboardAccess } from './dashboards.js';

export const groups = Router();

const loadGroup = (id) => {
  const g = one('SELECT * FROM groups WHERE id = ?', id);
  if (!g) throw notFound('گروه یافت نشد');
  return g;
};

function cleanName(name) {
  const n = String(name || '').trim().slice(0, 120);
  if (!n) throw badRequest('نام گروه الزامی است');
  return n;
}

/**
 * The menu: groups the user may see (with sub-groups), each with the number of dashboards
 * the user can actually open in it. Empty branches are hidden except the user's own group.
 */
groups.get('/menu', requirePerm('dashboards.view'), (req, res) => {
  const index = groupIndex();
  const entries = groupEntriesMap();
  const dashboards = all('SELECT * FROM dashboards').filter((d) => d.group_id && dashboardAccess(req.user, d) && (d.status === 'published' || dashboardAccess(req.user, d) === 'edit'));
  const direct = new Map();
  for (const d of dashboards) direct.set(d.group_id, (direct.get(d.group_id) || 0) + 1);
  const own = new Set(req.user.groupId ? ancestry(req.user.groupId, index) : []);
  const build = (g) => {
    const visible = canViewGroup(req.user, g.id, index, entries);
    const children = g.children.map(build).filter(Boolean);
    const count = (direct.get(g.id) || 0) + children.reduce((n, c) => n + c.count, 0);
    if (!visible && !children.length && !direct.get(g.id)) return null;
    if (!count && !own.has(g.id) && !children.length) return null;
    return { id: g.id, name: g.name, isPublic: !!g.is_public, count, mine: own.has(g.id), children };
  };
  const roots = [...index.values()].filter((g) => !g.parent_id).map(build).filter(Boolean);
  // public sections first, then the user's own branch, then the rest
  roots.sort((a, b) => Number(b.isPublic) - Number(a.isPublic) || Number(b.mine) - Number(a.mine));
  res.json({ groups: roots, unfiled: all('SELECT * FROM dashboards WHERE group_id IS NULL').filter((d) => dashboardAccess(req.user, d)).length });
});

/** Flat list (id, name, path, depth) for pickers: any signed-in user (users' and dashboards' forms). */
groups.get('/options', (req, res) => {
  const index = groupIndex();
  const order = [];
  const walk = (g, depth) => { order.push({ id: g.id, name: g.name, depth, path: ancestry(g.id, index).map((x) => index.get(x).name), isPublic: !!g.is_public }); g.children.forEach((c) => walk(c, depth + 1)); };
  [...index.values()].filter((g) => !g.parent_id).forEach((g) => walk(g, 1));
  res.json({ groups: order, maxDepth: MAX_DEPTH });
});

// ---------------------------------------------------------------- administration
groups.get('/', requirePerm('groups.manage'), (_req, res) => {
  const index = groupIndex();
  const dashCount = new Map(all('SELECT group_id, COUNT(*) n FROM dashboards WHERE group_id IS NOT NULL GROUP BY group_id').map((r) => [r.group_id, r.n]));
  const userCount = new Map(all('SELECT group_id, COUNT(*) n FROM users WHERE group_id IS NOT NULL GROUP BY group_id').map((r) => [r.group_id, r.n]));
  const node = (g, depth) => ({
    id: g.id, name: g.name, description: g.description, isPublic: !!g.is_public, sortOrder: g.sort_order, parentId: g.parent_id, depth,
    dashboards: dashCount.get(g.id) || 0, users: userCount.get(g.id) || 0,
    access: accessEntries('group', g.id),
    children: g.children.map((c) => node(c, depth + 1)),
  });
  res.json({
    groups: [...index.values()].filter((g) => !g.parent_id).map((g) => node(g, 1)),
    unfiled: one('SELECT COUNT(*) n FROM dashboards WHERE group_id IS NULL').n,
    usersWithoutGroup: one('SELECT COUNT(*) n FROM users WHERE group_id IS NULL').n,
    maxDepth: MAX_DEPTH,
  });
});

groups.post('/', requirePerm('groups.manage'), (req, res) => {
  const b = req.body || {};
  const name = cleanName(b.name);
  const parentId = b.parentId ? Number(b.parentId) : null;
  assertPlacement(null, parentId);
  if (one('SELECT id FROM groups WHERE name = ? AND parent_id IS ?', name, parentId)) throw badRequest('گروهی با همین نام در این سطح وجود دارد');
  const order = (one('SELECT MAX(sort_order) m FROM groups WHERE parent_id IS ?', parentId).m ?? -1) + 1;
  const id = tx(() => {
    const gid = Number(run('INSERT INTO groups (name, parent_id, description, is_public, sort_order) VALUES (?, ?, ?, ?, ?)', name, parentId, b.description || null, b.isPublic ? 1 : 0, order).lastInsertRowid);
    // by default a section is visible to its own members (and members of its sub-groups)
    if (!b.isPublic) run("INSERT INTO resource_access (resource_type, resource_id, principal_type, principal_id, level) VALUES ('group', ?, 'group', ?, 'view')", gid, gid);
    return gid;
  });
  audit(req, 'group.created', 'group', id, { name, parentId });
  res.status(201).json({ group: { id, name } });
});

groups.patch('/:id', requirePerm('groups.manage'), (req, res) => {
  const g = loadGroup(req.params.id);
  const b = req.body || {};
  const name = b.name !== undefined ? cleanName(b.name) : g.name;
  const parentId = b.parentId !== undefined ? (b.parentId ? Number(b.parentId) : null) : g.parent_id;
  if (parentId !== g.parent_id) assertPlacement(g.id, parentId);
  if ((name !== g.name || parentId !== g.parent_id) && one('SELECT id FROM groups WHERE name = ? AND parent_id IS ? AND id != ?', name, parentId, g.id)) throw badRequest('گروهی با همین نام در این سطح وجود دارد');
  run(`UPDATE groups SET name = ?, parent_id = ?, description = ?, is_public = ?, sort_order = ?, updated_at = datetime('now') WHERE id = ?`,
    name, parentId, b.description !== undefined ? (b.description || null) : g.description,
    b.isPublic !== undefined ? (b.isPublic ? 1 : 0) : g.is_public, b.sortOrder !== undefined ? Number(b.sortOrder) || 0 : g.sort_order, g.id);
  audit(req, parentId !== g.parent_id ? 'group.moved' : 'group.updated', 'group', g.id, { name, parentId, from: g.parent_id });
  res.json({ ok: true });
});

/** Delete a group. Its dashboards, users and sub-groups must move first (or pass moveTo). */
groups.delete('/:id', requirePerm('groups.manage'), (req, res) => {
  const g = loadGroup(req.params.id);
  const moveTo = req.query.moveTo ? Number(req.query.moveTo) : null;
  const index = groupIndex();
  if (moveTo && (moveTo === g.id || descendants(g.id, index).includes(moveTo) || !index.has(moveTo))) throw badRequest('گروه مقصد معتبر نیست');
  const counts = {
    children: one('SELECT COUNT(*) n FROM groups WHERE parent_id = ?', g.id).n,
    dashboards: one('SELECT COUNT(*) n FROM dashboards WHERE group_id = ?', g.id).n,
    users: one('SELECT COUNT(*) n FROM users WHERE group_id = ?', g.id).n,
  };
  if (counts.children) throw badRequest('ابتدا زیرگروه‌های این گروه را حذف یا جابه‌جا کنید');
  if ((counts.dashboards || counts.users) && !moveTo) throw badRequest(`این گروه ${counts.users} کاربر و ${counts.dashboards} داشبورد دارد؛ گروه مقصد را برای انتقال آن‌ها انتخاب کنید`);
  tx(() => {
    if (moveTo) {
      run('UPDATE dashboards SET group_id = ? WHERE group_id = ?', moveTo, g.id);
      run('UPDATE users SET group_id = ? WHERE group_id = ?', moveTo, g.id);
    }
    run("DELETE FROM resource_access WHERE (resource_type = 'group' AND resource_id = ?) OR (principal_type = 'group' AND principal_id = ?)", g.id, g.id);
    run('DELETE FROM groups WHERE id = ?', g.id);
  });
  audit(req, 'group.deleted', 'group', g.id, { name: g.name, moveTo, ...counts });
  res.json({ ok: true });
});

/** Who may see this section's dashboards (inherited by its sub-groups). */
groups.put('/:id/access', requirePerm('groups.manage'), (req, res) => {
  const g = loadGroup(req.params.id);
  // level 'edit' = data steward of the section (moderates comments, answers feedback); 'view' = may see it
  const entries = (req.body?.entries || []).map((e) => ({ ...e, level: e.level === 'edit' ? 'edit' : 'view' }));
  setAccessEntries('group', g.id, entries);
  audit(req, 'group.access_changed', 'group', g.id, { entries });
  res.json({ access: accessEntries('group', g.id) });
});

/** Move several dashboards into a group at once (groupId null = unfiled). */
groups.post('/move-dashboards', requirePerm('groups.manage'), (req, res) => {
  const ids = [...new Set((req.body?.dashboardIds || []).map(Number).filter(Boolean))];
  const gid = req.body?.groupId ? Number(req.body.groupId) : null;
  if (!ids.length) throw badRequest('داشبوردی انتخاب نشده است');
  if (gid) loadGroup(gid);
  tx(() => { for (const id of ids) run("UPDATE dashboards SET group_id = ?, updated_at = datetime('now') WHERE id = ?", gid, id); });
  audit(req, 'group.dashboards_moved', 'group', gid, { dashboardIds: ids });
  res.json({ ok: true, moved: ids.length });
});

groups.get('/:id/dashboards', requirePerm('groups.manage'), (req, res) => {
  const g = loadGroup(req.params.id);
  res.json({ dashboards: all('SELECT id, title, status FROM dashboards WHERE group_id = ? ORDER BY title', g.id) });
});

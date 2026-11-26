import { one, all, run } from '../store.js';
import { badRequest } from './http.js';
import { can } from '../auth/session.js';

/**
 * Organisational groups: a tree of at most three levels (e.g. «واحد مالی › حسابداری › حقوق و دستمزد»).
 * Every user belongs to one group; dashboards are filed in groups and the menu is built from them.
 *
 * Who may see a group's dashboards (each rule inherits down to its sub-groups):
 *  - the group (or an ancestor) is public                         -> everyone
 *  - an access entry on the group (or an ancestor) names:
 *      a group  -> its members and members of its sub-groups
 *      a role   -> holders of that role
 *      a user   -> that user
 *  - dashboards.admin / groups.manage                               -> everything
 */
export const MAX_DEPTH = 3;

export function allGroups() {
  return all('SELECT * FROM groups ORDER BY sort_order, name');
}

/** id -> group, plus children lists. */
export function groupIndex(list = allGroups()) {
  const byId = new Map(list.map((g) => [g.id, { ...g, children: [] }]));
  for (const g of byId.values()) if (g.parent_id && byId.has(g.parent_id)) byId.get(g.parent_id).children.push(g);
  return byId;
}

/** [root, …, self] ids. */
export function ancestry(id, index = groupIndex()) {
  const out = [];
  let g = index.get(id);
  while (g && out.length < 10) { out.unshift(g.id); g = g.parent_id ? index.get(g.parent_id) : null; }
  return out;
}

export function pathNames(id, index = groupIndex()) {
  return ancestry(id, index).map((x) => index.get(x).name);
}

export function descendants(id, index = groupIndex()) {
  const out = [];
  const walk = (g) => { for (const c of g.children) { out.push(c.id); walk(c); } };
  const g = index.get(id);
  if (g) walk(g);
  return out;
}

/** Height of a subtree (a leaf = 1). */
function height(id, index) {
  const g = index.get(id);
  return g ? 1 + Math.max(0, ...g.children.map((c) => height(c.id, index))) : 0;
}

export function assertPlacement(id, parentId, index = groupIndex()) {
  if (!parentId) return;
  const parent = index.get(Number(parentId));
  if (!parent) throw badRequest('گروه والد وجود ندارد');
  if (id && (Number(parentId) === id || descendants(id, index).includes(Number(parentId)))) throw badRequest('یک گروه را نمی‌توان زیرمجموعه خودش یا زیرگروه‌هایش کرد');
  const parentDepth = ancestry(parent.id, index).length;
  const subtree = id ? height(id, index) : 1;
  if (parentDepth + subtree > MAX_DEPTH) throw badRequest(`گروه‌ها حداکثر ${MAX_DEPTH} سطح دارند؛ این جابه‌جایی سطح‌ها را بیشتر می‌کند`);
}

export function groupRef(id, index) {
  if (!id) return null;
  index ??= groupIndex();
  const g = index.get(id);
  if (!g) return null;
  return { id: g.id, name: g.name, path: pathNames(g.id, index) };
}

/** Ancestry of the user's own group, used to match group-type access entries. */
export function userGroupChain(user, index) {
  return user.groupId ? ancestry(user.groupId, index) : [];
}

const managesAll = (user) => can(user, 'dashboards.admin') || can(user, 'groups.manage');

/** Can the user see the dashboards filed in this group? */
export function canViewGroup(user, groupId, index = groupIndex(), entriesByGroup = null) {
  if (!groupId) return false;
  if (managesAll(user)) return true;
  const chain = ancestry(groupId, index);
  const mine = new Set(userGroupChain(user, index));
  for (const gid of chain) {
    if (index.get(gid)?.is_public) return true;
    const entries = entriesByGroup ? entriesByGroup.get(gid) || [] : all("SELECT principal_type, principal_id FROM resource_access WHERE resource_type = 'group' AND resource_id = ?", gid);
    for (const e of entries) {
      if (e.principal_type === 'user' && e.principal_id === user.id) return true;
      if (e.principal_type === 'role' && user.roleIds.includes(e.principal_id)) return true;
      if (e.principal_type === 'group' && mine.has(e.principal_id)) return true;
    }
  }
  return false;
}

export function groupEntriesMap() {
  const map = new Map();
  for (const e of all("SELECT resource_id, principal_type, principal_id, level FROM resource_access WHERE resource_type = 'group'")) {
    if (!map.has(e.resource_id)) map.set(e.resource_id, []);
    map.get(e.resource_id).push(e);
  }
  return map;
}

/** Default groups for a fresh installation. */
export function ensureDefaultGroups() {
  if (one('SELECT id FROM groups LIMIT 1')) return;
  const add = (name, parent = null, isPublic = 0, description = null, order = 0) => {
    const id = Number(run('INSERT INTO groups (name, parent_id, is_public, description, sort_order) VALUES (?, ?, ?, ?, ?)', name, parent, isPublic, description, order).lastInsertRowid);
    if (!isPublic) run("INSERT INTO resource_access (resource_type, resource_id, principal_type, principal_id, level) VALUES ('group', ?, 'group', ?, 'view')", id, id);
    return id;
  };
  const pub = add('داشبوردهای عمومی', null, 1, 'برای همه کاربران سازمان', 0);
  const it = add('فناوری اطلاعات', null, 0, null, 10);
  const fin = add('واحد مالی', null, 0, null, 20);
  add('حسابداری', fin, 0, null, 0);
  add('خزانه‌داری', fin, 0, null, 1);
  const sales = add('واحد فروش', null, 0, null, 30);
  add('فروش شمال کشور', sales, 0, null, 0);
  add('فروش جنوب کشور', sales, 0, null, 1);
  // existing users without a group join IT (the installer's own unit); org-wide dashboards become public
  run('UPDATE users SET group_id = ? WHERE group_id IS NULL', it);
  run("UPDATE dashboards SET group_id = ? WHERE group_id IS NULL AND visibility = 'organization'", pub);
  return { pub, it, fin, sales };
}

/**
 * Data stewards of a section: access entries with level 'edit' on the group or any ancestor.
 * They moderate comments and answer feedback for dashboards in that section.
 */
export function isSteward(user, groupId, index = groupIndex()) {
  if (!groupId) return false;
  const mine = new Set(userGroupChain(user, index));
  for (const gid of ancestry(groupId, index)) {
    const entries = all("SELECT principal_type, principal_id FROM resource_access WHERE resource_type = 'group' AND resource_id = ? AND level = 'edit'", gid);
    for (const e of entries) {
      if (e.principal_type === 'user' && e.principal_id === user.id) return true;
      if (e.principal_type === 'role' && user.roleIds.includes(e.principal_id)) return true;
      if (e.principal_type === 'group' && mine.has(e.principal_id)) return true;
    }
  }
  return false;
}

/** Ids of groups where the user is a steward (including sub-groups). */
export function stewardGroups(user, index = groupIndex()) {
  return [...index.keys()].filter((id) => isSteward(user, id, index));
}

/**
 * Tell people about a newly published dashboard: everyone for public sections or
 * organisation-wide dashboards (one broadcast), otherwise the members of its section.
 */
export function announceDashboard(d) {
  const title = `داشبورد تازه: «${d.title}»`;
  const index = groupIndex();
  const isPublic = d.visibility === 'organization' || (d.group_id && ancestry(d.group_id, index).some((g) => index.get(g)?.is_public));
  if (isPublic) { run("INSERT INTO notifications (user_id, level, title, body, link) VALUES (NULL, 'info', ?, ?, ?)", title, null, `/d/${d.id}`); return; }
  if (!d.group_id) return;
  const ids = [d.group_id, ...descendants(d.group_id, index)];
  for (const u of all(`SELECT id FROM users WHERE status = 'active' AND group_id IN (${ids.map(() => '?').join(',')})`, ...ids)) {
    if (u.id !== d.owner_id) run("INSERT INTO notifications (user_id, level, title, link) VALUES (?, 'info', ?, ?)", u.id, title, `/d/${d.id}`);
  }
}

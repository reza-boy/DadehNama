import { all, run, db } from '../store.js';
import { groupIndex, ancestry } from '../lib/groups.js';

/**
 * Resource-level access control. A resource with no access entries is open to every user
 * holding the relevant system permission; once entries exist, only listed users/roles
 * (or the owner / an admin) can use it.
 */
export function accessEntries(type, id) {
  return all('SELECT principal_type, principal_id, level FROM resource_access WHERE resource_type = ? AND resource_id = ?', type, id);
}

const RANK = { view: 1, edit: 2 };

export function accessLevel(user, type, id, { openByDefault = true } = {}) {
  const entries = accessEntries(type, id);
  if (!entries.length) return openByDefault ? 'view' : null;
  let best = 0;
  const chain = entries.some((e) => e.principal_type === 'group') && user.groupId ? new Set(ancestry(user.groupId, groupIndex())) : new Set();
  for (const e of entries) {
    const match = (e.principal_type === 'user' && e.principal_id === user.id) || (e.principal_type === 'role' && user.roleIds.includes(e.principal_id))
      || (e.principal_type === 'group' && chain.has(e.principal_id));
    if (match) best = Math.max(best, RANK[e.level] || 1);
  }
  return best === 2 ? 'edit' : best === 1 ? 'view' : null;
}

export function setAccessEntries(type, id, entries) {
  db.exec('BEGIN');
  try {
    run('DELETE FROM resource_access WHERE resource_type = ? AND resource_id = ?', type, id);
    for (const e of entries || []) {
      if (!['user', 'role', 'group'].includes(e.principal_type)) continue;
      run(
        'INSERT OR REPLACE INTO resource_access (resource_type, resource_id, principal_type, principal_id, level) VALUES (?, ?, ?, ?, ?)',
        type, id, e.principal_type, Number(e.principal_id), e.level === 'edit' ? 'edit' : 'view',
      );
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

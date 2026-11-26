import { run } from '../store.js';

export function audit(req, action, targetType = null, targetId = null, details = null) {
  const u = req?.user;
  run(
    'INSERT INTO audit_log (user_id, username, action, target_type, target_id, details, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
    u?.id ?? null,
    u?.username ?? details?.username ?? null,
    action,
    targetType,
    targetId == null ? null : String(targetId),
    details ? JSON.stringify(details) : null,
    req?.ip ?? null,
  );
}

export function notify(userId, level, title, body, link) {
  run('INSERT INTO notifications (user_id, level, title, body, link) VALUES (?, ?, ?, ?, ?)', userId ?? null, level, title, body ?? null, link ?? null);
}

import { Router } from 'express';
import { one, all, run } from '../store.js';
import { badRequest, forbidden, notFound } from '../lib/http.js';
import { audit, notify } from '../lib/audit.js';
import { can, requirePerm } from '../auth/session.js';
import { groupIndex, isSteward, stewardGroups, descendants, ancestry } from '../lib/groups.js';
import { dashboardAccess, loadDashboard } from './dashboards.js';

/**
 * Conversation around a dashboard, in three kinds:
 *  - comment:  public; visible to everyone who sees the dashboard once a data steward approves it
 *  - feedback: private to the data team (suggestion, data issue, change request, question) with a status
 *  - insight:  analysis note by the section's data people, read beside the dashboard (or pinned on it)
 * Data stewards = 'edit' entries on the dashboard's group (inherited); feedback.manage = the data team.
 */
export const discussion = Router();
discussion.use(requirePerm('dashboards.view'));

const CATEGORIES = { suggestion: 'پیشنهاد', data_issue: 'مشکل داده', change_request: 'درخواست تغییر', question: 'پرسش' };
const FEEDBACK_STATUS = ['open', 'discussion', 'in_progress', 'done', 'declined'];
const STATUS_FA = { open: 'دریافت شد', discussion: 'نیاز به گفت‌وگو', in_progress: 'تایید شد، در حال انجام', done: 'انجام شد', declined: 'رد شد' };

export function canModerate(user, d) {
  return can(user, 'feedback.manage') || can(user, 'dashboards.admin') || isSteward(user, d.group_id);
}

function viewable(user, id) {
  const d = loadDashboard(id);
  if (!dashboardAccess(user, d)) throw forbidden('به این داشبورد دسترسی ندارید');
  return d;
}

function cleanBody(b, max = 4000) {
  const s = String(b || '').trim();
  if (!s) throw badRequest('متن را بنویسید');
  return s.slice(0, max);
}

function serialize(r, users) {
  const u = users.get(r.user_id);
  return {
    id: r.id, kind: r.kind, parentId: r.parent_id, category: r.category, categoryLabel: CATEGORIES[r.category] || null,
    title: r.title, body: r.body, status: r.status, pinned: !!r.pinned, reviewNote: r.review_note,
    createdAt: r.created_at, updatedAt: r.updated_at, author: u ? { id: u.id, name: u.full_name } : null,
  };
}

function withAuthors(rows) {
  const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const users = new Map(ids.length ? all(`SELECT id, full_name FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map((u) => [u.id, u]) : []);
  return rows.map((r) => serialize(r, users));
}

/** Stewards of a dashboard's section plus the data team (to notify). */
function teamFor(d) {
  const index = groupIndex();
  const out = new Set();
  for (const u of all("SELECT id FROM users WHERE status = 'active'")) {
    const ctx = { id: u.id, roleIds: all('SELECT role_id FROM user_roles WHERE user_id = ?', u.id).map((r) => r.role_id), groupId: one('SELECT group_id FROM users WHERE id = ?', u.id).group_id };
    const perms = new Set(all('SELECT r.permissions FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?', u.id).flatMap((r) => JSON.parse(r.permissions)));
    if (perms.has('feedback.manage') || isSteward({ ...ctx, permissions: perms }, d.group_id, index)) out.add(u.id);
  }
  return [...out];
}

discussion.get('/dashboard/:id', (req, res) => {
  const d = viewable(req.user, req.params.id);
  const mod = canModerate(req.user, d);
  const rows = all('SELECT * FROM dashboard_comments WHERE dashboard_id = ? ORDER BY id', d.id);
  const items = withAuthors(rows);
  const byId = new Map(items.map((x) => [x.id, x]));
  const mineIds = new Set(rows.filter((r) => r.user_id === req.user.id).map((r) => r.id));
  const visible = (x) => {
    if (x.kind === 'insight') return true;
    if (x.kind === 'comment') return x.status === 'approved' || mod || mineIds.has(x.id);
    if (x.kind === 'feedback') return mod || mineIds.has(x.id);
    if (x.kind === 'reply') { const p = byId.get(x.parentId); return !!p && visible(p); }
    return false;
  };
  const shown = items.filter(visible);
  const replies = (pid) => shown.filter((x) => x.kind === 'reply' && x.parentId === pid);
  const top = (kind) => shown.filter((x) => x.kind === kind).map((x) => ({ ...x, mine: mineIds.has(x.id), replies: replies(x.id) }));
  res.json({
    canModerate: mod,
    insights: top('insight').reverse(),
    comments: top('comment').reverse(),
    feedback: top('feedback').reverse(),
    categories: CATEGORIES,
    pending: mod ? rows.filter((r) => r.kind === 'comment' && r.status === 'pending').length : 0,
  });
});

discussion.post('/dashboard/:id', (req, res) => {
  const d = viewable(req.user, req.params.id);
  const b = req.body || {};
  const mod = canModerate(req.user, d);
  const body = cleanBody(b.body);
  let status;
  let category = null;
  if (b.kind === 'comment') status = mod ? 'approved' : 'pending';
  else if (b.kind === 'feedback') { status = 'open'; category = CATEGORIES[b.category] ? b.category : 'suggestion'; }
  else if (b.kind === 'insight') { if (!mod) throw forbidden('یادداشت تحلیلی را مسئولان داده همین بخش می‌نویسند'); status = 'published'; }
  else throw badRequest('نوع نامعتبر است');
  const id = Number(run('INSERT INTO dashboard_comments (dashboard_id, user_id, kind, category, title, body, status, pinned) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    d.id, req.user.id, b.kind, category, b.kind === 'insight' ? String(b.title || '').trim().slice(0, 160) || null : null, body, status, b.kind === 'insight' && b.pinned ? 1 : 0).lastInsertRowid);
  if ((b.kind === 'comment' && status === 'pending') || b.kind === 'feedback') {
    const title = b.kind === 'feedback' ? `${CATEGORIES[category]} درباره «${d.title}»` : `نظر تازه برای تایید در «${d.title}»`;
    for (const uid of teamFor(d)) if (uid !== req.user.id) notify(uid, 'info', title, `${req.user.fullName}: ${body.slice(0, 200)}`, `/feedback?dashboard=${d.id}`);
  }
  audit(req, `discussion.${b.kind}_created`, 'dashboard', d.id, { id, category });
  res.status(201).json({ id, status });
});

function loadItem(id) {
  const c = one('SELECT * FROM dashboard_comments WHERE id = ?', id);
  if (!c) throw notFound('مورد یافت نشد');
  return c;
}

/** Answer: stewards / data team on anything; the author may follow up on their own feedback. */
discussion.post('/:cid/reply', (req, res) => {
  const c = loadItem(req.params.cid);
  const d = viewable(req.user, c.dashboard_id);
  const mod = canModerate(req.user, d);
  if (!mod && !(c.kind === 'feedback' && c.user_id === req.user.id)) throw forbidden('پاسخ را مسئولان داده همین بخش می‌نویسند');
  const body = cleanBody(req.body?.body, 3000);
  run("INSERT INTO dashboard_comments (dashboard_id, parent_id, user_id, kind, body, status) VALUES (?, ?, ?, 'reply', ?, 'published')", d.id, c.id, req.user.id, body);
  run("UPDATE dashboard_comments SET updated_at = datetime('now') WHERE id = ?", c.id);
  if (mod && c.user_id && c.user_id !== req.user.id) notify(c.user_id, 'info', `پاسخ تیم حکمرانی داده درباره «${d.title}»`, body.slice(0, 200), `/d/${d.id}?discuss=1`);
  if (!mod) for (const uid of teamFor(d)) notify(uid, 'info', `پیگیری تازه درباره «${d.title}»`, body.slice(0, 200), `/feedback?dashboard=${d.id}`);
  res.status(201).json({ ok: true });
});

/** Approve or reject a comment. */
discussion.post('/:cid/review', (req, res) => {
  const c = loadItem(req.params.cid);
  const d = viewable(req.user, c.dashboard_id);
  if (!canModerate(req.user, d)) throw forbidden('تایید نظرها با مسئولان داده همین بخش است');
  if (c.kind !== 'comment') throw badRequest('فقط نظرها تایید می‌شوند');
  const status = req.body?.action === 'approve' ? 'approved' : req.body?.action === 'reject' ? 'rejected' : null;
  if (!status) throw badRequest('عمل نامعتبر است');
  const note = String(req.body?.note || '').trim().slice(0, 500) || null;
  run("UPDATE dashboard_comments SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", status, note, req.user.id, c.id);
  if (c.user_id && c.user_id !== req.user.id) notify(c.user_id, status === 'approved' ? 'success' : 'warning', status === 'approved' ? `نظر شما در «${d.title}» منتشر شد` : `نظر شما در «${d.title}» منتشر نشد`, note, `/d/${d.id}?discuss=1`);
  audit(req, `discussion.comment_${status}`, 'dashboard', d.id, { id: c.id });
  res.json({ ok: true });
});

/** Move feedback through its life cycle. */
discussion.post('/:cid/status', (req, res) => {
  const c = loadItem(req.params.cid);
  const d = viewable(req.user, c.dashboard_id);
  if (!canModerate(req.user, d)) throw forbidden('وضعیت درخواست‌ها را تیم حکمرانی داده تغییر می‌دهد');
  if (c.kind !== 'feedback') throw badRequest('فقط درخواست‌ها وضعیت دارند');
  const status = String(req.body?.status || '');
  if (!FEEDBACK_STATUS.includes(status)) throw badRequest('وضعیت نامعتبر است');
  run("UPDATE dashboard_comments SET status = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", status, req.user.id, c.id);
  if (c.user_id && c.user_id !== req.user.id) notify(c.user_id, status === 'done' ? 'success' : 'info', `درخواست شما درباره «${d.title}»: ${STATUS_FA[status]}`, null, `/d/${d.id}?discuss=1`);
  audit(req, 'discussion.feedback_status', 'dashboard', d.id, { id: c.id, status });
  res.json({ ok: true });
});

/** Edit an analysis note (title, text, pinned). */
discussion.patch('/:cid', (req, res) => {
  const c = loadItem(req.params.cid);
  const d = viewable(req.user, c.dashboard_id);
  if (c.kind !== 'insight' || !canModerate(req.user, d)) throw forbidden('فقط مسئولان داده یادداشت تحلیلی را ویرایش می‌کنند');
  const b = req.body || {};
  if (b.pinned) run('UPDATE dashboard_comments SET pinned = 0 WHERE dashboard_id = ? AND kind = ? AND id != ?', d.id, 'insight', c.id); // one banner at a time
  run("UPDATE dashboard_comments SET title = ?, body = ?, pinned = ?, updated_at = datetime('now') WHERE id = ?",
    b.title !== undefined ? String(b.title || '').trim().slice(0, 160) || null : c.title,
    b.body !== undefined ? cleanBody(b.body) : c.body,
    b.pinned !== undefined ? (b.pinned ? 1 : 0) : c.pinned, c.id);
  res.json({ ok: true });
});

discussion.delete('/:cid', (req, res) => {
  const c = loadItem(req.params.cid);
  const d = viewable(req.user, c.dashboard_id);
  const own = c.user_id === req.user.id && (c.kind !== 'comment' || c.status === 'pending');
  if (!own && !canModerate(req.user, d)) throw forbidden('اجازه حذف این مورد را ندارید');
  run('DELETE FROM dashboard_comments WHERE id = ?', c.id);
  audit(req, 'discussion.deleted', 'dashboard', d.id, { id: c.id, kind: c.kind });
  res.json({ ok: true });
});

/**
 * Inbox for stewards and the data team: comments awaiting approval and feedback,
 * across every dashboard they look after.
 */
discussion.get('/inbox', (req, res) => {
  const all_ = can(req.user, 'feedback.manage') || can(req.user, 'dashboards.admin');
  const index = groupIndex();
  const mine = all_ ? null : new Set(stewardGroups(req.user, index).flatMap((g) => [g, ...descendants(g, index)]));
  if (mine && !mine.size) return res.json({ items: [], counts: { pendingComments: 0, openFeedback: 0 }, scope: 'none' });
  const dashboards = new Map(all('SELECT id, title, group_id FROM dashboards').filter((d) => all_ || mine.has(d.group_id)).map((d) => [d.id, d]));
  const rows = all("SELECT * FROM dashboard_comments WHERE kind IN ('comment', 'feedback') ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'open' THEN 1 WHEN 'discussion' THEN 2 WHEN 'in_progress' THEN 3 ELSE 4 END, id DESC LIMIT 500")
    .filter((r) => dashboards.has(r.dashboard_id) && (!req.query.dashboard || r.dashboard_id === Number(req.query.dashboard)));
  const replies = all("SELECT * FROM dashboard_comments WHERE kind = 'reply' ORDER BY id");
  const items = withAuthors(rows).map((x, i) => {
    const d = dashboards.get(rows[i].dashboard_id);
    return { ...x, dashboard: { id: d.id, title: d.title, group: d.group_id ? ancestry(d.group_id, index).map((g) => index.get(g).name).join(' › ') : null },
      replies: withAuthors(replies.filter((r) => r.parent_id === x.id)) };
  });
  res.json({
    items,
    counts: { pendingComments: items.filter((x) => x.kind === 'comment' && x.status === 'pending').length, openFeedback: items.filter((x) => x.kind === 'feedback' && ['open', 'discussion', 'in_progress'].includes(x.status)).length },
    scope: all_ ? 'all' : 'stewards',
  });
});

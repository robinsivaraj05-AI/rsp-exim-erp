// Shared endpoints the HR pages use: departments, notifications, audit log,
// global search and the signed-in user's profile.
import { ok1, like, nowIso, byId, parallel } from '../core';

// GET /master/departments (Style 1)
async function getDepartments({ db }) {
  const [depts, emps] = await Promise.all([db.all('departments', {}, { orderBy: 'dept_code' }), db.all('employees', { is_active: 1 })]);
  const map = byId(depts);
  const counts = new Map();
  for (const e of emps) counts.set(e.department_id, (counts.get(e.department_id) || 0) + 1);
  return ok1(depts.map((d) => ({ ...d, parent_name: map.get(d.parent_dept_id)?.dept_name ?? null, employee_count: counts.get(d.id) || 0 })));
}

async function getNotifications({ db, user }) {
  const rows = await db.all('notifications', { user_id: user.id }, { orderBy: 'created_at', desc: true });
  return ok1({ notifications: rows.slice(0, 50), unread: rows.filter((n) => !n.is_read).length });
}

async function markNotificationsRead({ db, user }) {
  const unread = await db.all('notifications', { user_id: user.id, is_read: 0 });
  await parallel(unread, (n) => db.update('notifications', n.id, { is_read: 1, read_at: nowIso() }));
  return ok1(null, 'Notifications marked as read');
}

async function getAuditLogs({ db, query }) {
  const { page = 1, limit = 50, module, action, user_id, from_date, to_date, record_id } = query;
  const where = {};
  if (module) where.module = module;
  if (record_id) where.record_id = String(record_id);
  if (action) where.action = action;
  if (user_id) where.user_id = user_id;
  let rows = await db.all('audit_logs', where, { orderBy: 'created_at', desc: true });
  if (from_date) rows = rows.filter((r) => r.created_at >= from_date);
  if (to_date) rows = rows.filter((r) => r.created_at <= `${to_date}T23:59:59.999Z`);
  const users = await db.all('users');
  const umap = new Map(users.map((u) => [u.sp_user_id, u]));
  const p = parseInt(page, 10), l = parseInt(limit, 10);
  const logs = rows.slice((p - 1) * l, p * l).map((r) => {
    const u = umap.get(r.user_id);
    return { ...r, user_name: u ? `${u.first_name || ''} ${u.last_name || ''}`.trim() : null, user_email: u?.email ?? null };
  });
  return ok1({ logs, pagination: { total: rows.length, page: p, limit: l, totalPages: Math.ceil(rows.length / l) } });
}

// Only HR data exists in SharePoint mode, so search covers employees
async function search({ db, query }) {
  const q = String(query.q || '').trim();
  if (q.length < 2) return ok1({ results: [] });
  const [emps, depts] = await Promise.all([db.all('employees'), db.departments()]);
  const results = emps
    .filter((e) => [e.full_name, e.employee_code, e.email].some((v) => like(v, q)))
    .slice(0, 20)
    .map((e) => ({ id: e.id, type: 'employee', title: e.full_name, subtitle: `Employee · ${depts.get(e.department_id)?.dept_name || ''} · ${e.employee_code}`, link: `/hr/employees/${e.id}` }));
  return ok1({ results, query: q });
}

async function getProfile({ user }) {
  return ok1(user);
}

export default { getDepartments, getNotifications, markNotificationsRead, getAuditLogs, search, getProfile };

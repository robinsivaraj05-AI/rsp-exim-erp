// Shared endpoints the pages use: departments, notifications, audit log,
// global search and the signed-in user's profile.
import { ok1, like, nowIso, byId, parallel } from '../core';

// GET /master/departments (Style 1)
async function getDepartments({ db }) {
  // Only HR can read employees; others get the departments without head counts
  const [depts, emps] = await Promise.all([db.all('departments', {}, { orderBy: 'dept_code' }), db.all('employees', { is_active: 1 }).catch(() => [])]);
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

// Search what the person may see: employees, suppliers, products, purchase orders
const may = (user, mod) => user?.permissions?.[mod]?.view === true;

async function search({ db, query, user }) {
  const q = String(query.q || '').trim();
  if (q.length < 2) return ok1({ results: [] });
  const results = [];
  if (may(user, 'SUPPLIER') || may(user, 'PUR_PO')) {
    const suppliers = await db.all('suppliers');
    if (may(user, 'SUPPLIER')) {
      results.push(...suppliers.filter((s) => like(s.company_name, q) || like(s.email, q) || like(s.supplier_code, q)).slice(0, 5)
        .map((s) => ({ id: s.id, type: 'supplier', title: s.company_name, subtitle: `Supplier · ${s.email || ''}`, link: '/suppliers' })));
    }
    if (may(user, 'PUR_PO')) {
      const byId = new Map(suppliers.map((s) => [s.id, s]));
      results.push(...(await db.all('purchase_orders'))
        .filter((po) => like(po.po_number, q) || like(byId.get(po.supplier_id)?.company_name, q)).slice(0, 5)
        .map((po) => ({ id: po.id, type: 'purchase_order', title: po.po_number, subtitle: `Purchase Order · ${byId.get(po.supplier_id)?.company_name || ''} · ${po.status}`, link: '/purchase/orders' })));
    }
  }
  if (may(user, 'SALES_CUST') || may(user, 'SALES_SO')) {
    const customers = await db.all('customers');
    if (may(user, 'SALES_CUST')) {
      results.push(...customers.filter((c) => like(c.company_name, q) || like(c.email, q) || like(c.customer_code, q)).slice(0, 5)
        .map((c) => ({ id: c.id, type: 'customer', title: c.company_name, subtitle: `Customer · ${c.email || ''}`, link: '/sales/customers' })));
    }
    if (may(user, 'SALES_SO')) {
      const byId = new Map(customers.map((c) => [c.id, c]));
      results.push(...(await db.all('sales_orders'))
        .filter((o) => like(o.order_number, q) || like(byId.get(o.customer_id)?.company_name, q)).slice(0, 5)
        .map((o) => ({ id: o.id, type: 'sales_order', title: o.order_number, subtitle: `Sales Order · ${byId.get(o.customer_id)?.company_name || ''} · ${o.status}`, link: '/sales/orders' })));
    }
  }
  if (may(user, 'LOG_IMP')) {
    results.push(...(await db.all('shipments'))
      .filter((x) => like(x.shipment_number, q) || like(x.bl_number, q) || like(x.container_number, q)).slice(0, 5)
      .map((x) => ({ id: x.id, type: 'shipment', title: x.shipment_number, subtitle: `Shipment · ${x.shipment_type} · ${x.status}`, link: '/logistics/shipments' })));
  }
  if (may(user, 'INV_PROD')) {
    const [products, cats] = await Promise.all([db.all('products'), db.all('product_categories')]);
    const catName = new Map(cats.map((c) => [c.id, c.category_name]));
    results.push(...products.filter((p) => like(p.product_name, q) || like(p.product_code, q)).slice(0, 5)
      .map((p) => ({ id: p.id, type: 'product', title: p.product_name, subtitle: `Product · ${p.product_code || ''} · ${catName.get(p.category_id) || ''}`, link: '/inventory/products' })));
  }
  if (may(user, 'HR_EMP')) {
    const [emps, depts] = await Promise.all([db.all('employees'), db.departments()]);
    results.push(...emps
      .filter((e) => [e.full_name, e.employee_code, e.email].some((v) => like(v, q)))
      .slice(0, 20)
      .map((e) => ({ id: e.id, type: 'employee', title: e.full_name, subtitle: `Employee · ${depts.get(e.department_id)?.dept_name || ''} · ${e.employee_code}`, link: `/hr/employees/${e.id}` })));
  }
  return ok1({ results, query: q });
}

async function getProfile({ user }) {
  return ok1(user);
}

export default { getDepartments, getNotifications, markNotificationsRead, getAuditLogs, search, getProfile };

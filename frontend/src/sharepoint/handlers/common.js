// Shared endpoints the pages use: departments, notifications, audit log,
// global search and the signed-in user's profile.
import { ok1, like, nowIso, byId, parallel, num, fail } from '../core';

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
  if (may(user, 'PROD_ORD')) {
    results.push(...(await db.all('production_orders'))
      .filter((x) => like(x.order_number, q) || like(x.project_ref, q)).slice(0, 5)
      .map((x) => ({ id: x.id, type: 'production_order', title: x.order_number, subtitle: `Production order · ${x.status}`, link: '/production/orders' })));
  }
  if (may(user, 'ASSET_REG')) {
    results.push(...(await db.all('fixed_assets'))
      .filter((x) => [x.asset_code, x.asset_name, x.serial_no].some((v) => like(v, q))).slice(0, 5)
      .map((x) => ({ id: x.id, type: 'asset', title: `${x.asset_code} · ${x.asset_name}`, subtitle: `Asset · ${x.asset_category || ''} · ${x.status}`, link: '/assets' })));
  }
  if (may(user, 'EXP_ENTRY')) {
    const all = user.roleCode === 'SUPER_ADMIN' || user.permissions?.EXP_ENTRY?.approve === true;
    results.push(...(await db.all('expense_entries'))
      .filter((x) => (all || x.created_by === user.id) && [x.expense_no, x.description, x.payee_name, x.invoice_no].some((v) => like(v, q))).slice(0, 5)
      .map((x) => ({ id: x.id, type: 'expense', title: `${x.expense_no} · ${x.description}`, subtitle: `Expense · ${x.payee_name || x.employee_name || ''} · AED ${Number(x.total_amount || 0).toFixed(2)} · ${x.status}`, link: '/expenses' })));
  }
  if (may(user, 'SRV_LIFT')) {
    results.push(...(await db.all('lifts'))
      .filter((x) => [x.unit_code, x.building_name, x.serial_number].some((v) => like(v, q))).slice(0, 5)
      .map((x) => ({ id: x.id, type: 'lift', title: `${x.unit_code} · ${x.building_name || ''}`, subtitle: `Lift · ${x.unit_type} · ${x.status}`, link: `/service/lifts?id=${x.id}` })));
  }
  if (may(user, 'SRV_CALL')) {
    results.push(...(await db.all('service_calls'))
      .filter((x) => like(x.call_number, q) || like(x.caller_name, q)).slice(0, 5)
      .map((x) => ({ id: x.id, type: 'service_call', title: x.call_number, subtitle: `Breakdown call · ${x.priority} · ${x.status}`, link: `/service/calls?id=${x.id}` })));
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

// ── Company settings (one row; the Company Settings page and Projects) ──────
const COMPANY_FIELDS = ['company_name', 'company_name_arabic', 'trade_license_no', 'vat_registration_no', 'address_line1', 'address_line2',
  'city', 'state', 'country', 'postal_code', 'phone', 'fax', 'email', 'website', 'default_currency', 'vat_rate', 'vat_enabled',
  'food_rate_per_person_per_day', 'accommodation_monthly_total', 'accommodation_total_headcount'];
const COMPANY_NUMBERS = new Set(['vat_rate', 'food_rate_per_person_per_day', 'accommodation_monthly_total', 'accommodation_total_headcount']);

async function companyRow(db) {
  return (await db.all('company_settings')).sort((a, b) => a.id - b.id)[0] || null;
}

async function getCompanySettings({ db }) {
  return ok1((await companyRow(db)) || {});
}

async function updateCompanySettings({ db, body, user }) {
  const patch = {};
  for (const f of COMPANY_FIELDS) {
    if (body[f] === undefined) continue;
    if (COMPANY_NUMBERS.has(f)) { if (num(body[f]) < 0) fail(400, 'Rates cannot be negative'); patch[f] = num(body[f]); } else if (f === 'vat_enabled') patch[f] = body[f] && body[f] !== '0' ? 1 : 0;
    else patch[f] = body[f] === '' ? null : body[f];
  }
  if (!Object.keys(patch).length) fail(400, 'No fields to update.');
  const row = await companyRow(db);
  if (row) await db.update('company_settings', row.id, { ...patch, updated_at: nowIso() });
  else await db.insert('company_settings', { ...patch, updated_at: nowIso() });
  await db.audit(user, { action: 'UPDATE', module: 'COMPANY_SETTINGS', recordId: row?.id || 1, newValues: patch });
  return ok1(null, 'Company settings updated');
}

// Currencies for the settings page: the dirham and the currencies pegged to
// the US dollar, with their fixed AED rates (the ERP books in AED)
async function getCurrencies() {
  return ok1([
    [1, 'AED', 'UAE Dirham', 'AED', 1, 1], [2, 'USD', 'US Dollar', '$', 3.6725, 0],
    [3, 'SAR', 'Saudi Riyal', 'SAR', 0.9793, 0], [4, 'OMR', 'Omani Rial', 'OMR', 9.5514, 0],
  ].map(([id, currency_code, currency_name, symbol, exchange_rate, is_base_currency]) => ({ id, currency_code, currency_name, symbol, exchange_rate, is_base_currency, is_active: 1 })));
}

export default { getCompanySettings, updateCompanySettings, getCurrencies, getDepartments, getNotifications, markNotificationsRead, getAuditLogs, search, getProfile };

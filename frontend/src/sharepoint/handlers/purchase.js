// Port of backend/src/controllers/purchaseController.js for SharePoint mode.
// Same routes, rules and response shapes; data lives in SharePoint lists.
// As in the server version, supplier invoices and payments do not post
// journal entries or change a bank balance. Tax rates and units of measure
// are not looked up here: their names show as empty and tax is 0.
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today } from '../core';
import { addMovement, childrenOf, groupBy } from './stock';

const nameOf = (names, id) => (id != null && names.get(id)) || null;
const newestFirst = (a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id;
const sumOrNull = (rows, f) => (rows.length ? round2(rows.reduce((s, r) => s + num(f(r)), 0)) : null);
const lineSubtotal = (l) => num(l.quantity) * num(l.unit_price) * (1 - num(l.discount_pct) / 100);

async function supplierPerformance(db, supplierId) {
  const [perf] = await db.all('supplier_performance', { supplier_id: num(supplierId) });
  return perf || db.insert('supplier_performance', { supplier_id: num(supplierId), updated_at: nowIso() });
}

// ── Suppliers ───────────────────────────────────────────────────────────────
const SUPPLIER_FIELDS = ['company_name', 'contact_person', 'email', 'phone', 'mobile', 'website', 'address_line1', 'address_line2', 'city',
  'state_province', 'postal_code', 'country_code', 'tax_id', 'currency_code', 'payment_terms', 'credit_limit', 'bank_name', 'bank_account',
  'iban', 'swift_code', 'supplier_type', 'rating', 'notes'];

async function getSuppliers({ db, query }) {
  const { search = '', type = '', status = 'active', page = 1, limit = 20 } = query;
  const where = {};
  if (status === 'active') where.is_active = 1;
  if (status === 'inactive') where.is_active = 0;
  let rows = await db.all('suppliers', where, { orderBy: 'company_name' });
  if (type) rows = rows.filter((s) => s.supplier_type === type);
  if (search) rows = rows.filter((s) => [s.supplier_code, s.company_name, s.contact_person, s.email].some((v) => like(v, search)));
  const perf = byId(await db.all('supplier_performance'), 'supplier_id');
  return ok(paginate(rows.map((s) => {
    const p = perf.get(s.id) || {};
    return { ...s, country_name: null, total_orders: p.total_orders ?? null, outstanding_balance: p.outstanding_balance ?? null, avg_lead_time_days: p.avg_lead_time_days ?? null };
  }), page, limit));
}

async function getSupplierById({ db, params }) {
  const s = await db.get('suppliers', params.id);
  if (!s) fail(404, 'Supplier not found');
  const [[p = {}], contacts] = await Promise.all([db.all('supplier_performance', { supplier_id: s.id }), db.all('supplier_contacts', { supplier_id: s.id })]);
  const perf = {};
  for (const k of ['total_orders', 'total_order_value', 'on_time_deliveries', 'late_deliveries', 'rejected_items', 'avg_lead_time_days', 'last_order_date', 'last_payment_date', 'outstanding_balance']) perf[k] = p[k] ?? null;
  contacts.sort((a, b) => num(b.is_primary) - num(a.is_primary));
  return ok({ ...s, country_name: null, ...perf, contacts, documents: [] });
}

async function getSuppliersList({ db }) {
  const rows = await db.all('suppliers', { is_active: 1 }, { orderBy: 'company_name' });
  return ok(rows.map(({ id, supplier_code, company_name, currency_code, payment_terms }) => ({ id, supplier_code, company_name, currency_code, payment_terms })));
}

async function createSupplier({ db, body, user }) {
  if (!body.company_name) fail(400, 'Company name is required');
  const supplier_code = await db.docNumber('SUP');
  const row = { supplier_code, currency_code: 'AED', payment_terms: 30, credit_limit: 0, supplier_type: 'trader', rating: 3 };
  for (const f of SUPPLIER_FIELDS) if (body[f] !== undefined && body[f] !== '') row[f] = body[f];
  const s = await db.insert('suppliers', { ...row, is_active: 1, created_by: user.id, created_at: nowIso(), updated_at: nowIso() });
  await db.insert('supplier_performance', { supplier_id: s.id, updated_at: nowIso() });
  for (const c of body.contacts || []) {
    await db.insert('supplier_contacts', {
      supplier_id: s.id, full_name: c.full_name || [c.first_name, c.last_name].filter(Boolean).join(' '), designation: c.designation,
      email: c.email, phone: c.phone, mobile: c.mobile, is_primary: c.is_primary ? 1 : 0, created_at: nowIso(),
    });
  }
  await db.audit(user, { action: 'create', module: 'suppliers', recordId: s.id, newValues: { supplier_code, company_name: row.company_name } });
  return created(ok({ id: s.id, supplier_code }, 'Supplier created successfully'));
}

async function updateSupplier({ db, params, body, user }) {
  if (!(await db.get('suppliers', params.id))) fail(404, 'Supplier not found');
  const patch = { updated_at: nowIso(), is_active: body.is_active !== undefined ? body.is_active : 1 };
  for (const f of SUPPLIER_FIELDS) patch[f] = body[f] === undefined ? null : body[f];
  await db.update('suppliers', params.id, patch);
  await db.audit(user, { action: 'update', module: 'suppliers', recordId: params.id, newValues: body });
  return ok(null, 'Supplier updated successfully');
}

async function toggleSupplierStatus({ db, params }) {
  const s = await db.get('suppliers', params.id);
  if (!s) fail(404, 'Supplier not found');
  const is_active = num(s.is_active) ? 0 : 1;
  await db.update('suppliers', s.id, { is_active });
  return ok({ is_active }, `Supplier ${is_active ? 'activated' : 'deactivated'}`);
}

async function deleteSupplier({ db, params }) {
  const s = await db.get('suppliers', params.id);
  if (!s) fail(404, 'Supplier not found');
  const [pos, invs] = await Promise.all([db.all('purchase_orders', { supplier_id: s.id }), db.all('supplier_invoices', { supplier_id: s.id })]);
  if (pos.length + invs.length > 0) fail(400, 'Cannot delete supplier with existing purchase orders or invoices. Deactivate it instead.');
  await db.removeWhere('supplier_contacts', { supplier_id: s.id });
  await db.removeWhere('supplier_performance', { supplier_id: s.id });
  await db.remove('suppliers', s.id);
  return ok(null, `Supplier "${s.company_name}" deleted`);
}

// ── Purchase requests ───────────────────────────────────────────────────────
async function writePRLines(db, requestId, lines) {
  let total = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    await db.insert('purchase_request_lines', {
      request_id: requestId, line_no: i + 1, item_description: l.item_description, item_code: l.item_code || null,
      quantity: num(l.quantity), unit_id: l.unit_id || null, estimated_price: num(l.estimated_price), notes: l.notes || null,
    });
    total += num(l.quantity) * num(l.estimated_price);
  }
  return round2(total);
}

async function getPurchaseRequests({ db, query }) {
  const { search = '', status = '', page = 1, limit = 20 } = query;
  let rows = await db.all('purchase_requests', status ? { status } : {});
  if (search) rows = rows.filter((r) => like(r.request_number, search) || like(r.purpose, search));
  rows.sort(newestFirst);
  const pageRows = paginate(rows, page, limit);
  const [depts, names, lines] = await Promise.all([
    db.departments(), db.userNames(), childrenOf(db, 'purchase_request_lines', 'request_id', pageRows.data.map((r) => r.id)),
  ]);
  const counts = groupBy(lines, 'request_id');
  pageRows.data = pageRows.data.map((r) => ({
    ...r, dept_name: depts.get(r.department_id)?.dept_name ?? null, requested_by_name: nameOf(names, r.requested_by),
    approved_by_name: nameOf(names, r.approved_by), line_count: (counts.get(r.id) || []).length,
  }));
  return ok(pageRows);
}

async function getPurchaseRequestById({ db, params }) {
  const pr = await db.get('purchase_requests', params.id);
  if (!pr) fail(404, 'Purchase request not found');
  const [names, lines] = await Promise.all([db.userNames(), db.all('purchase_request_lines', { request_id: pr.id }, { orderBy: 'line_no' })]);
  return ok({ ...pr, requested_by_name: nameOf(names, pr.requested_by), lines: lines.map((l) => ({ ...l, line_total: round2(num(l.quantity) * num(l.estimated_price)) })) });
}

async function createPurchaseRequest({ db, body, user }) {
  const { request_date, required_date, department_id, purpose, priority = 'normal', currency_code = 'AED', notes, lines = [] } = body;
  if (!lines.length) fail(400, 'At least one line item is required');
  const request_number = await db.docNumber('PR');
  const pr = await db.insert('purchase_requests', {
    request_number, request_date: request_date || today(), required_date: required_date || null, department_id: department_id || null,
    requested_by: user.id, purpose, priority, currency_code, notes, status: 'draft', created_at: nowIso(), updated_at: nowIso(),
  });
  const total_amount = await writePRLines(db, pr.id, lines);
  await db.update('purchase_requests', pr.id, { total_amount });
  await db.audit(user, { action: 'create', module: 'purchase_requests', recordId: pr.id, newValues: { request_number } });
  return created(ok({ id: pr.id, request_number }, 'Purchase request created'));
}

async function updatePurchaseRequest({ db, params, body }) {
  const pr = await db.get('purchase_requests', params.id);
  if (!pr) fail(404, 'Purchase request not found');
  if (pr.status !== 'draft') fail(400, 'Only draft purchase requests can be edited');
  const { request_date, required_date, purpose, priority = 'normal', currency_code = 'AED', notes, lines = [] } = body;
  if (!lines.length) fail(400, 'At least one line item is required');
  await db.removeWhere('purchase_request_lines', { request_id: pr.id });
  const total_amount = await writePRLines(db, pr.id, lines);
  await db.update('purchase_requests', pr.id, { request_date, required_date: required_date || null, purpose, priority, currency_code, notes, total_amount, updated_at: nowIso() });
  return ok(null, 'Purchase request updated');
}

async function deletePurchaseRequest({ db, params }) {
  const pr = await db.get('purchase_requests', params.id);
  if (!pr) fail(404, 'Purchase request not found');
  if (pr.status !== 'draft') fail(400, 'Only draft purchase requests can be deleted');
  await db.removeWhere('purchase_request_lines', { request_id: pr.id });
  await db.remove('purchase_requests', pr.id);
  return ok(null, `Purchase request ${pr.request_number} deleted`);
}

async function approvePurchaseRequest({ db, params, body, user }) {
  const pr = await db.get('purchase_requests', params.id);
  if (!pr) fail(404, 'Purchase request not found');
  if (!['draft', 'submitted'].includes(pr.status)) fail(400, 'Only draft or submitted requests can be approved');
  const { action, rejection_reason } = body;
  if (!['approve', 'reject'].includes(action)) fail(400, 'Action must be approve or reject');
  const status = action === 'approve' ? 'approved' : 'rejected';
  await db.update('purchase_requests', pr.id, { status, approved_by: user.id, approved_at: nowIso(), rejection_reason: rejection_reason || null, updated_at: nowIso() });
  await db.audit(user, { action: 'update', module: 'purchase_requests', recordId: pr.id, newValues: { status } });
  return ok(null, `Purchase request ${status}`);
}

// ── RFQs ────────────────────────────────────────────────────────────────────
async function writeRFQ(db, rfqId, lines, supplierIds) {
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    await db.insert('rfq_lines', {
      rfq_id: rfqId, line_no: i + 1, item_description: l.item_description, item_code: l.item_code || null, quantity: num(l.quantity),
      estimated_price: l.estimated_price ? num(l.estimated_price) : null, unit_id: l.unit_id || null, notes: l.technical_specs || l.notes || null,
    });
  }
  for (const sid of [...new Set(supplierIds.map(Number))]) await db.insert('rfq_suppliers', { rfq_id: rfqId, supplier_id: sid, status: 'pending' });
}

async function getRFQs({ db, query }) {
  const { search = '', status = '', page = 1, limit = 20 } = query;
  let rows = await db.all('rfqs', status ? { status } : {});
  if (search) rows = rows.filter((r) => like(r.rfq_number, search) || like(r.notes, search));
  rows.sort(newestFirst);
  const pageRows = paginate(rows, page, limit);
  const ids = pageRows.data.map((r) => r.id);
  const [names, lines, invited, suppliers, prs] = await Promise.all([
    db.userNames(), childrenOf(db, 'rfq_lines', 'rfq_id', ids), childrenOf(db, 'rfq_suppliers', 'rfq_id', ids),
    db.all('suppliers').then(byId), childrenOf(db, 'purchase_requests', 'id', pageRows.data.map((r) => r.request_id)).then(byId),
  ]);
  const linesBy = groupBy(lines, 'rfq_id'), invitedBy = groupBy(invited, 'rfq_id');
  pageRows.data = pageRows.data.map((r) => {
    const ls = linesBy.get(r.id) || [], inv = invitedBy.get(r.id) || [];
    const supplierNames = [...new Set(inv.map((x) => suppliers.get(x.supplier_id)?.company_name).filter(Boolean))].sort();
    const budgeted = ls.filter((l) => l.estimated_price != null);
    return {
      ...r, created_by_name: nameOf(names, r.created_by), line_count: ls.length, supplier_count: new Set(inv.map((x) => x.supplier_id)).size,
      total_budget: sumOrNull(budgeted, (l) => num(l.estimated_price) * num(l.quantity)), pr_number: prs.get(r.request_id)?.request_number ?? null,
      supplier_names: supplierNames.length ? supplierNames.join(', ') : null,
    };
  });
  return ok(pageRows);
}

async function getRFQById({ db, params }) {
  const r = await db.get('rfqs', params.id);
  if (!r) fail(404, 'RFQ not found');
  const [names, lines, invited, suppliers] = await Promise.all([
    db.userNames(), db.all('rfq_lines', { rfq_id: r.id }, { orderBy: 'line_no' }), db.all('rfq_suppliers', { rfq_id: r.id }), db.all('suppliers').then(byId),
  ]);
  return ok({
    ...r, created_by_name: nameOf(names, r.created_by),
    lines: lines.map((l) => ({ ...l, unit_name: null })),
    suppliers: invited.map((x) => {
      const s = suppliers.get(x.supplier_id) || {};
      return { ...x, company_name: s.company_name ?? null, email: s.email ?? null, contact_person: s.contact_person ?? null };
    }),
  });
}

async function createRFQ({ db, body, user }) {
  const { rfq_date, valid_until, request_id, currency_code = 'AED', notes, raised_by, lines = [], supplier_ids = [] } = body;
  if (!lines.length) fail(400, 'At least one line item is required');
  const rfq_number = await db.docNumber('RFQ');
  const r = await db.insert('rfqs', {
    rfq_number, rfq_date: rfq_date || today(), valid_until: valid_until || null, request_id: request_id || null, currency_code, notes,
    raised_by: raised_by || null, status: 'draft', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  await writeRFQ(db, r.id, lines, supplier_ids);
  await db.audit(user, { action: 'create', module: 'rfqs', recordId: r.id, newValues: { rfq_number } });
  return created(ok({ id: r.id, rfq_number }, 'RFQ created'));
}

async function updateRFQ({ db, params, body }) {
  const r = await db.get('rfqs', params.id);
  if (!r) fail(404, 'RFQ not found');
  if (r.status !== 'draft') fail(400, 'Only draft RFQs can be edited');
  const { rfq_date, valid_until, currency_code = 'AED', notes, raised_by, lines = [], supplier_ids = [] } = body;
  if (!lines.length) fail(400, 'At least one line item is required');
  await db.update('rfqs', r.id, { rfq_date, valid_until: valid_until || null, currency_code, notes, raised_by: raised_by || null, updated_at: nowIso() });
  await db.removeWhere('rfq_lines', { rfq_id: r.id });
  await db.removeWhere('rfq_suppliers', { rfq_id: r.id });
  await writeRFQ(db, r.id, lines, supplier_ids);
  return ok(null, 'RFQ updated');
}

async function deleteRFQ({ db, params }) {
  const r = await db.get('rfqs', params.id);
  if (!r) fail(404, 'RFQ not found');
  if (r.status !== 'draft') fail(400, 'Only draft RFQs can be deleted. Cancel it first.');
  await db.removeWhere('rfq_lines', { rfq_id: r.id });
  await db.removeWhere('rfq_suppliers', { rfq_id: r.id });
  await db.remove('rfqs', r.id);
  return ok(null, `RFQ ${r.rfq_number} deleted`);
}

async function updateRFQStatus({ db, params, body }) {
  const { status } = body;
  if (!['draft', 'sent', 'closed', 'cancelled'].includes(status)) fail(400, 'Invalid status');
  if (!(await db.get('rfqs', params.id))) fail(404, 'RFQ not found');
  await db.update('rfqs', params.id, { status, ...(status === 'sent' ? { sent_at: nowIso() } : {}), updated_at: nowIso() });
  return ok(null, `RFQ status updated to ${status}`);
}

async function createPRFromRFQ({ db, params, body, user }) {
  const r = await db.get('rfqs', params.id);
  if (!r) fail(404, 'RFQ not found');
  const lines = await db.all('rfq_lines', { rfq_id: r.id }, { orderBy: 'line_no' });
  if (!lines.length) fail(400, 'RFQ has no line items');
  const { department_id, purpose, priority = 'normal', notes } = body;
  const request_number = await db.docNumber('PR');
  const pr = await db.insert('purchase_requests', {
    request_number, request_date: today(), department_id: department_id || null, requested_by: user.id,
    purpose: purpose || `From RFQ ${r.rfq_number}`, priority, currency_code: r.currency_code || 'AED', notes: notes || r.notes || null,
    status: 'draft', total_amount: 0, created_at: nowIso(), updated_at: nowIso(),
  });
  await writePRLines(db, pr.id, lines.map((l) => ({ ...l, estimated_price: 0 })));
  return created(ok({ id: pr.id, request_number }, `Purchase Request ${request_number} created from RFQ ${r.rfq_number}`));
}

// ── Purchase orders ─────────────────────────────────────────────────────────
async function writePOLines(db, poId, lines) {
  let subtotal = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    subtotal += lineSubtotal(l);
    await db.insert('purchase_order_lines', {
      po_id: poId, quotation_line_id: l.quotation_line_id || null, line_no: i + 1, item_description: l.item_description, item_code: l.item_code || null,
      quantity: num(l.quantity), quantity_received: 0, quantity_billed: 0, unit_id: l.unit_id || null, unit_price: num(l.unit_price),
      discount_pct: num(l.discount_pct), tax_rate_id: l.tax_rate_id || null, tax_amount: 0, account_id: l.account_id || null,
      cost_center_id: l.cost_center_id || null, notes: l.notes || null,
    });
  }
  return subtotal;
}

const poTotal = (subtotal, b) => round2(subtotal - num(b.discount_amount) + num(b.shipping_cost) + num(b.other_charges));

async function getPurchaseOrders({ db, query }) {
  const { search = '', status = '', supplier_id = '', page = 1, limit = 20 } = query;
  const where = {};
  if (status) where.status = status;
  if (supplier_id) where.supplier_id = supplier_id;
  const [all, suppliers] = await Promise.all([db.all('purchase_orders', where), db.all('suppliers').then(byId)]);
  let rows = all;
  if (search) rows = rows.filter((po) => like(po.po_number, search) || like(suppliers.get(po.supplier_id)?.company_name, search));
  rows.sort(newestFirst);
  const pageRows = paginate(rows, page, limit);
  const ids = pageRows.data.map((r) => r.id);
  const [names, lines, invoices] = await Promise.all([
    db.userNames(), childrenOf(db, 'purchase_order_lines', 'po_id', ids), childrenOf(db, 'supplier_invoices', 'po_id', ids),
  ]);
  const linesBy = groupBy(lines, 'po_id');
  const invBy = groupBy(invoices.filter((i) => i.status !== 'cancelled').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))), 'po_id');
  pageRows.data = pageRows.data.map((po) => {
    const s = suppliers.get(po.supplier_id) || {}, inv = invBy.get(po.id) || [];
    return {
      ...po, supplier_name: s.company_name ?? null, supplier_currency: s.currency_code ?? null,
      created_by_name: nameOf(names, po.created_by), approved_by_name: nameOf(names, po.approved_by), line_count: (linesBy.get(po.id) || []).length,
      invoiced_amount: sumOrNull(inv, (i) => i.total_amount), amount_paid: sumOrNull(inv, (i) => i.amount_paid),
      balance_due: sumOrNull(inv, (i) => num(i.total_amount) - num(i.amount_paid)),
      invoice_statuses: inv.length ? [...new Set(inv.map((i) => i.status))].join(',') : null,
      invoice_numbers: inv.length ? [...new Set(inv.map((i) => i.invoice_number))].join(', ') : null,
    };
  });
  return ok(pageRows);
}

async function getPurchaseOrderById({ db, params }) {
  const po = await db.get('purchase_orders', params.id);
  if (!po) fail(404, 'Purchase order not found');
  const [s, names, lines] = await Promise.all([
    po.supplier_id ? db.get('suppliers', po.supplier_id) : null, db.userNames(), db.all('purchase_order_lines', { po_id: po.id }, { orderBy: 'line_no' }),
  ]);
  return ok({
    ...po, supplier_name: s?.company_name ?? null, supplier_email: s?.email ?? null, supplier_phone: s?.phone ?? null,
    address_line1: s?.address_line1 ?? null, city: s?.city ?? null, country_code: s?.country_code ?? null, created_by_name: nameOf(names, po.created_by),
    lines: lines.map((l) => ({ ...l, line_subtotal: round2(lineSubtotal(l)), unit_name: null, tax_rate_pct: null, account_name: null })),
  });
}

async function createPurchaseOrder({ db, body, user }) {
  const { po_date, delivery_date, supplier_id, quotation_id, request_id, ship_to_address, currency_code = 'AED', exchange_rate = 1,
    discount_amount = 0, shipping_cost = 0, other_charges = 0, payment_terms = 30, notes, terms_conditions, lines = [] } = body;
  if (!supplier_id) fail(400, 'Supplier is required');
  if (!lines.length) fail(400, 'At least one line item is required');
  const po_number = await db.docNumber('PO');
  const po = await db.insert('purchase_orders', {
    po_number, po_date: po_date || today(), delivery_date: delivery_date || null, supplier_id: num(supplier_id), quotation_id: quotation_id || null,
    request_id: request_id || null, ship_to_address: ship_to_address || null, currency_code, exchange_rate: num(exchange_rate) || 1,
    discount_amount: num(discount_amount), shipping_cost: num(shipping_cost), other_charges: num(other_charges), payment_terms: num(payment_terms),
    notes, terms_conditions, status: 'draft', approval_status: 'pending', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  const subtotal = await writePOLines(db, po.id, lines);
  const total_amount = poTotal(subtotal, body);
  await db.update('purchase_orders', po.id, { subtotal: round2(subtotal), tax_amount: 0, total_amount });
  await db.audit(user, { action: 'create', module: 'purchase_orders', recordId: po.id, newValues: { po_number, supplier_id, total_amount } });
  return created(ok({ id: po.id, po_number, total_amount }, 'Purchase order created'));
}

async function updatePurchaseOrder({ db, params, body }) {
  const po = await db.get('purchase_orders', params.id);
  if (!po) fail(404, 'Purchase order not found');
  if (po.status !== 'draft') fail(400, 'Only draft purchase orders can be edited');
  const { po_date, delivery_date, supplier_id, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, shipping_cost = 0,
    other_charges = 0, payment_terms = 30, notes, terms_conditions, lines = [] } = body;
  if (!supplier_id) fail(400, 'Supplier is required');
  if (!lines.length) fail(400, 'At least one line item is required');
  await db.removeWhere('purchase_order_lines', { po_id: po.id });
  const subtotal = await writePOLines(db, po.id, lines);
  await db.update('purchase_orders', po.id, {
    po_date, delivery_date: delivery_date || null, supplier_id: num(supplier_id), currency_code, exchange_rate: num(exchange_rate) || 1,
    subtotal: round2(subtotal), discount_amount: num(discount_amount), tax_amount: 0, shipping_cost: num(shipping_cost), other_charges: num(other_charges),
    total_amount: poTotal(subtotal, body), payment_terms: num(payment_terms), notes, terms_conditions, updated_at: nowIso(),
  });
  return ok(null, 'Purchase order updated');
}

async function deletePurchaseOrder({ db, params }) {
  const po = await db.get('purchase_orders', params.id);
  if (!po) fail(404, 'Purchase order not found');
  if (po.status !== 'draft') fail(400, 'Only draft purchase orders can be deleted');
  if ((await db.all('goods_receipts', { po_id: po.id })).length) fail(400, 'Cannot delete a PO with goods receipts. Delete the GRNs first.');
  await db.removeWhere('purchase_order_lines', { po_id: po.id });
  await db.remove('purchase_orders', po.id);
  return ok(null, `Purchase order ${po.po_number} deleted`);
}

async function approvePurchaseOrder({ db, params, body, user }) {
  const po = await db.get('purchase_orders', params.id);
  if (!po) fail(404, 'Purchase order not found');
  const { action } = body;
  if (!['approve', 'reject'].includes(action)) fail(400, 'Action must be approve or reject');
  const approval_status = action === 'approve' ? 'approved' : 'rejected';
  await db.update('purchase_orders', po.id, {
    approval_status, status: action === 'approve' ? 'approved' : po.status, approved_by: user.id, approved_at: nowIso(), updated_at: nowIso(),
  });
  await db.audit(user, { action: 'update', module: 'purchase_orders', recordId: po.id, newValues: { approval_status } });
  return ok(null, `Purchase order ${approval_status}`);
}

async function createPOFromPR({ db, params, body, user }) {
  const pr = await db.get('purchase_requests', params.id);
  if (!pr) fail(404, 'Purchase request not found');
  if (pr.status !== 'approved') fail(400, 'Only approved purchase requests can be converted to a Purchase Order');
  const { supplier_id, po_date, delivery_date, currency_code = 'AED', payment_terms = 30, notes, lines = [] } = body;
  if (!supplier_id) fail(400, 'Supplier is required');
  if (!lines.length) fail(400, 'At least one line item is required');
  const po_number = await db.docNumber('PO');
  const po = await db.insert('purchase_orders', {
    po_number, po_date: po_date || today(), delivery_date: delivery_date || null, supplier_id: num(supplier_id), request_id: pr.id,
    currency_code, exchange_rate: 1, payment_terms: num(payment_terms), notes: notes || pr.purpose || null,
    status: 'draft', approval_status: 'pending', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  const subtotal = await writePOLines(db, po.id, lines.map((l) => ({ ...l, discount_pct: 0, unit_id: null, tax_rate_id: null })));
  await db.update('purchase_orders', po.id, { subtotal: round2(subtotal), total_amount: round2(subtotal) });
  await db.update('purchase_requests', pr.id, { status: 'converted', updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'purchase_orders', recordId: po.id, newValues: { po_number, from_pr: pr.request_number } });
  return created(ok({ id: po.id, po_number }, `Purchase Order ${po_number} created from ${pr.request_number}`));
}

async function getPOLines({ db, params }) {
  const lines = await db.all('purchase_order_lines', { po_id: params.poId });
  return ok(lines.filter((l) => num(l.quantity) > num(l.quantity_received))
    .map((l) => ({ ...l, line_subtotal: round2(lineSubtotal(l)), unit_name: null, pending_qty: num(l.quantity) - num(l.quantity_received) })));
}

async function getPOReceiptSummary({ db, params }) {
  const po = await db.get('purchase_orders', params.id);
  if (!po) fail(404, 'Purchase order not found');
  const [s, lines, grns] = await Promise.all([
    po.supplier_id ? db.get('suppliers', po.supplier_id) : null, db.all('purchase_order_lines', { po_id: po.id }, { orderBy: 'line_no' }),
    db.all('goods_receipts', { po_id: po.id }, { orderBy: 'grn_date' }),
  ]);
  const grnLines = groupBy(await childrenOf(db, 'goods_receipt_lines', 'grn_id', grns.map((g) => g.id)), 'po_line_id');
  return ok({
    po: { ...po, supplier_name: s?.company_name ?? null, supplier_id: s?.id ?? null },
    lines: lines.map((l) => {
      const gl = grnLines.get(l.id) || [];
      const rcvd = gl.reduce((x, g) => x + num(g.quantity_received), 0), rej = gl.reduce((x, g) => x + num(g.quantity_rejected), 0);
      return {
        po_line_id: l.id, line_no: l.line_no, item_description: l.item_description, item_code: l.item_code, qty_ordered: l.quantity,
        unit_price: l.unit_price, qty_received: rcvd, qty_rejected: rej, qty_accepted: rcvd - rej, qty_pending: num(l.quantity) - rcvd, notes: l.notes,
      };
    }),
    grns: grns.map(({ id, grn_number, grn_date, status, total_received }) => ({ id, grn_number, grn_date, status, total_received })),
  });
}

// ── Goods receipts ──────────────────────────────────────────────────────────
async function refreshPOReceipt(db, poId) {
  const lines = await db.all('purchase_order_lines', { po_id: poId });
  const tq = lines.reduce((s, l) => s + num(l.quantity), 0), rq = lines.reduce((s, l) => s + num(l.quantity_received), 0);
  return { tq, rq };
}

async function defaultWarehouseId(db) {
  const whs = await db.all('warehouses', { is_active: 1 });
  return whs.sort((a, b) => a.id - b.id)[0]?.id || 1;
}

async function getGRNs({ db, query }) {
  const { search = '', po_id = '', page = 1, limit = 20 } = query;
  const [all, suppliers] = await Promise.all([db.all('goods_receipts', po_id ? { po_id } : {}), db.all('suppliers').then(byId)]);
  let rows = all;
  if (search) rows = rows.filter((g) => like(g.grn_number, search) || like(suppliers.get(g.supplier_id)?.company_name, search));
  rows.sort(newestFirst);
  const pageRows = paginate(rows, page, limit);
  const [names, pos] = await Promise.all([db.userNames(), childrenOf(db, 'purchase_orders', 'id', pageRows.data.map((g) => g.po_id)).then(byId)]);
  pageRows.data = pageRows.data.map((g) => ({
    ...g, supplier_name: suppliers.get(g.supplier_id)?.company_name ?? null, po_number: pos.get(g.po_id)?.po_number ?? null, received_by_name: nameOf(names, g.received_by),
  }));
  return ok(pageRows);
}

async function getGRNById({ db, params }) {
  const g = await db.get('goods_receipts', params.id);
  if (!g) fail(404, 'GRN not found');
  const [po, s, names, lines] = await Promise.all([
    g.po_id ? db.get('purchase_orders', g.po_id) : null, g.supplier_id ? db.get('suppliers', g.supplier_id) : null, db.userNames(),
    db.all('goods_receipt_lines', { grn_id: g.id }, { orderBy: 'line_no' }),
  ]);
  return ok({
    ...g, po_number: po?.po_number ?? null, supplier_name: s?.company_name ?? null, received_by_name: nameOf(names, g.received_by),
    lines: lines.map((l) => ({ ...l, line_total: round2(num(l.quantity_received) * num(l.unit_price)), unit_name: null })),
  });
}

async function createGRN({ db, body, user }) {
  const { grn_date, po_id, warehouse_id, delivery_note, invoice_ref, notes, lines = [] } = body;
  if (!po_id) fail(400, 'Purchase order is required');
  if (!lines.length) fail(400, 'At least one receipt line is required');
  const po = await db.get('purchase_orders', po_id);
  if (!po || po.approval_status !== 'approved') fail(400, 'Only approved purchase orders can have receipts');
  const warehouseId = num(warehouse_id) || await defaultWarehouseId(db);

  const grn_number = await db.docNumber('GRN');
  const grn = await db.insert('goods_receipts', {
    grn_number, grn_date: grn_date || today(), po_id: po.id, supplier_id: po.supplier_id, received_by: user.id, warehouse_id: warehouseId,
    delivery_note: delivery_note || null, invoice_ref: invoice_ref || null, notes: notes || null, status: 'draft', created_at: nowIso(), updated_at: nowIso(),
  });
  const products = await db.all('products', { is_active: 1 });
  const byCode = new Map(products.map((p) => [p.product_code, p]));
  let totalReceived = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const qtyReceived = num(l.quantity_received), qtyRejected = num(l.quantity_rejected);
    totalReceived += qtyReceived * num(l.unit_price);
    const productId = (l.item_code && byCode.get(l.item_code)?.id) || null;
    await db.insert('goods_receipt_lines', {
      grn_id: grn.id, product_id: productId, po_line_id: num(l.po_line_id) || null, line_no: i + 1, item_description: l.item_description,
      item_code: l.item_code || null, quantity_ordered: num(l.quantity_ordered), quantity_received: qtyReceived, quantity_rejected: qtyRejected,
      unit_id: l.unit_id || null, unit_price: num(l.unit_price), batch_number: l.batch_number || null, expiry_date: l.expiry_date || null,
      condition_notes: l.condition_notes || null,
    });
    if (l.po_line_id) {
      const pol = await db.get('purchase_order_lines', l.po_line_id);
      if (pol) await db.update('purchase_order_lines', pol.id, { quantity_received: num(pol.quantity_received) + qtyReceived });
    }
    const qtyAccepted = qtyReceived - qtyRejected;
    if (productId && qtyAccepted > 0) {
      await addMovement(db, user, {
        movement_type: 'receipt', product_id: productId, to_warehouse_id: warehouseId, quantity: qtyAccepted, unit_cost: num(l.unit_price),
        batch_number: l.batch_number, expiry_date: l.expiry_date, reference_type: 'GRN', reference_id: grn.id, reference_number: grn_number,
        notes: `GRN receipt: ${l.item_description}`,
      });
    }
  }
  await db.update('goods_receipts', grn.id, { total_received: round2(totalReceived), status: 'confirmed' });
  const { tq, rq } = await refreshPOReceipt(db, po.id);
  await db.update('purchase_orders', po.id, {
    amount_received: round2(num(po.amount_received) + totalReceived), status: tq <= rq ? 'received' : 'partial', updated_at: nowIso(),
  });
  await db.audit(user, { action: 'create', module: 'goods_receipts', recordId: grn.id, newValues: { grn_number, po_id } });
  return created(ok({ id: grn.id, grn_number }, 'Goods receipt note created'));
}

// Quality check after receipt: rejected quantities and linking products
async function updateGRNItems({ db, params, body, user }) {
  const grn = await db.get('goods_receipts', params.id);
  if (!grn) fail(404, 'GRN not found');
  const warehouseId = grn.warehouse_id || await defaultWarehouseId(db);
  for (const l of body.lines || []) {
    const current = await db.get('goods_receipt_lines', l.id);
    if (!current || current.grn_id !== grn.id) continue;
    const newRejected = num(l.quantity_rejected), prevRejected = num(current.quantity_rejected);
    const incoming = l.product_id ? num(l.product_id) : null, prev = current.product_id;
    await db.update('goods_receipt_lines', current.id, { quantity_rejected: newRejected, condition_notes: l.condition_notes || null, product_id: incoming || prev || null });
    const productId = incoming || prev;
    if (!productId) continue;
    if (!prev && incoming) {
      // Product linked for the first time: book the whole accepted quantity
      const accepted = num(current.quantity_received) - newRejected;
      if (accepted > 0) {
        await addMovement(db, user, {
          movement_type: 'receipt', product_id: productId, to_warehouse_id: warehouseId, quantity: accepted, unit_cost: num(current.unit_price),
          reference_type: 'GRN', reference_id: grn.id, reference_number: grn.grn_number, notes: `Stock receipt: ${current.item_description}`,
        });
      }
      continue;
    }
    // More rejected: goods go back out (the server booked an 'adjustment' here,
    // which never reduced stock). Fewer rejected: goods come back in.
    const delta = newRejected - prevRejected;
    if (delta !== 0) {
      await addMovement(db, user, {
        movement_type: delta > 0 ? 'return_out' : 'return_in', product_id: productId,
        to_warehouse_id: delta < 0 ? warehouseId : null, from_warehouse_id: delta > 0 ? warehouseId : null,
        quantity: Math.abs(delta), unit_cost: num(current.unit_price), reference_type: 'GRN_QC', reference_id: grn.id, reference_number: grn.grn_number,
        notes: `QC ${delta > 0 ? 'rejection' : 'reversal'}: ${current.item_description}`,
      });
    }
  }
  const lines = await db.all('goods_receipt_lines', { grn_id: grn.id });
  await db.update('goods_receipts', grn.id, { total_received: round2(lines.reduce((s, x) => s + (num(x.quantity_received) - num(x.quantity_rejected)) * num(x.unit_price), 0)), updated_at: nowIso() });
  return ok(null, 'QC status updated and stock adjusted');
}

async function deleteGRN({ db, params, user }) {
  const grn = await db.get('goods_receipts', params.id);
  if (!grn) fail(404, 'GRN not found');
  if ((await db.all('supplier_invoices', { grn_id: grn.id })).length) fail(400, 'Cannot delete a GRN that has invoices linked to it');
  const lines = await db.all('goods_receipt_lines', { grn_id: grn.id });
  for (const l of lines) {
    if (l.po_line_id) {
      const pol = await db.get('purchase_order_lines', l.po_line_id);
      if (pol) await db.update('purchase_order_lines', pol.id, { quantity_received: Math.max(0, num(pol.quantity_received) - num(l.quantity_received)) });
    }
    // Take the accepted goods back out of stock as well
    const accepted = num(l.quantity_received) - num(l.quantity_rejected);
    if (l.product_id && accepted > 0 && grn.warehouse_id) {
      await addMovement(db, user, {
        movement_type: 'return_out', product_id: l.product_id, from_warehouse_id: grn.warehouse_id, quantity: accepted, unit_cost: num(l.unit_price),
        reference_type: 'GRN_DEL', reference_id: grn.id, reference_number: grn.grn_number, notes: `GRN deleted: ${l.item_description}`,
      });
    }
  }
  const reversed = lines.reduce((s, l) => s + num(l.quantity_received) * num(l.unit_price), 0);
  const po = await db.get('purchase_orders', grn.po_id);
  if (po) {
    const { tq, rq } = await refreshPOReceipt(db, po.id);
    await db.update('purchase_orders', po.id, {
      amount_received: Math.max(0, round2(num(po.amount_received) - reversed)), status: rq <= 0 ? 'approved' : rq < tq ? 'partial' : 'received', updated_at: nowIso(),
    });
  }
  for (const l of lines) await db.remove('goods_receipt_lines', l.id);
  await db.remove('goods_receipts', grn.id);
  return ok(null, `GRN ${grn.grn_number} deleted and PO quantities reversed`);
}

// ── Supplier invoices (AP) ──────────────────────────────────────────────────
const withBalance = (i) => ({ ...i, balance_due: round2(num(i.total_amount) - num(i.amount_paid)) });

async function getSupplierInvoices({ db, query }) {
  const { search = '', status = '', supplier_id = '', page = 1, limit = 20 } = query;
  const where = {};
  if (status) where.status = status;
  if (supplier_id) where.supplier_id = supplier_id;
  const [all, suppliers] = await Promise.all([db.all('supplier_invoices', where), db.all('suppliers').then(byId)]);
  let rows = all;
  if (search) rows = rows.filter((i) => like(i.invoice_number, search) || like(i.supplier_inv_no, search) || like(suppliers.get(i.supplier_id)?.company_name, search));
  rows.sort((a, b) => String(b.invoice_date).localeCompare(String(a.invoice_date)) || b.id - a.id);
  const pageRows = paginate(rows, page, limit);
  const pos = byId(await childrenOf(db, 'purchase_orders', 'id', pageRows.data.map((i) => i.po_id)));
  pageRows.data = pageRows.data.map((i) => ({ ...withBalance(i), supplier_name: suppliers.get(i.supplier_id)?.company_name ?? null, po_number: pos.get(i.po_id)?.po_number ?? null }));
  return ok(pageRows);
}

async function createSupplierInvoice({ db, body, user }) {
  const { supplier_inv_no, invoice_date, due_date, supplier_id, po_id, grn_id, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, notes, lines = [] } = body;
  if (!supplier_id || !supplier_inv_no || !invoice_date || !due_date) fail(400, 'Supplier, invoice number, date, and due date are required');
  if (!lines.length) fail(400, 'At least one line item is required');
  const invoice_number = await db.docNumber('API');
  const inv = await db.insert('supplier_invoices', {
    invoice_number, supplier_inv_no, invoice_date, due_date, supplier_id: num(supplier_id), po_id: po_id || null, grn_id: grn_id || null,
    currency_code, exchange_rate: num(exchange_rate) || 1, discount_amount: num(discount_amount), notes: notes || null,
    status: 'draft', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  let subtotal = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    subtotal += lineSubtotal(l);
    await db.insert('supplier_invoice_lines', {
      invoice_id: inv.id, po_line_id: l.po_line_id || null, line_no: i + 1, item_description: l.item_description, item_code: l.item_code || null,
      quantity: num(l.quantity), unit_id: l.unit_id || null, unit_price: num(l.unit_price), discount_pct: num(l.discount_pct),
      tax_rate_id: l.tax_rate_id || null, tax_amount: 0, account_id: l.account_id || null, cost_center_id: l.cost_center_id || null,
    });
  }
  const total_amount = round2(subtotal - num(discount_amount));
  await db.update('supplier_invoices', inv.id, { subtotal: round2(subtotal), tax_amount: 0, total_amount, status: 'posted' });
  if (po_id) {
    const po = await db.get('purchase_orders', po_id);
    if (po) await db.update('purchase_orders', po.id, { amount_billed: round2(num(po.amount_billed) + total_amount) });
  }
  const perf = await supplierPerformance(db, supplier_id);
  await db.update('supplier_performance', perf.id, { outstanding_balance: round2(num(perf.outstanding_balance) + total_amount), updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'supplier_invoices', recordId: inv.id, newValues: { invoice_number, supplier_id, total_amount } });
  return created(ok({ id: inv.id, invoice_number, total_amount }, 'Supplier invoice created'));
}

// ── Supplier payments ───────────────────────────────────────────────────────
async function getSupplierPayments({ db, query }) {
  const { supplier_id = '', page = 1, limit = 20 } = query;
  const rows = await db.all('supplier_payments', supplier_id ? { supplier_id } : {});
  rows.sort((a, b) => String(b.payment_date).localeCompare(String(a.payment_date)) || b.id - a.id);
  const pageRows = paginate(rows, page, limit);
  const [suppliers, allocs] = await Promise.all([db.all('suppliers').then(byId), childrenOf(db, 'supplier_payment_allocations', 'payment_id', pageRows.data.map((p) => p.id))]);
  const invoices = byId(await childrenOf(db, 'supplier_invoices', 'id', allocs.map((a) => a.invoice_id)));
  const allocBy = groupBy(allocs, 'payment_id');
  pageRows.data = pageRows.data.map((p) => {
    const a = (allocBy.get(p.id) || []).filter((x) => invoices.has(x.invoice_id))
      .sort((x, y) => String(invoices.get(x.invoice_id).invoice_number).localeCompare(String(invoices.get(y.invoice_id).invoice_number)));
    return {
      ...p, supplier_name: suppliers.get(p.supplier_id)?.company_name ?? null, bank_account_name: null,
      linked_invoices: a.length ? [...new Set(a.map((x) => invoices.get(x.invoice_id).invoice_number))].join(', ') : null,
      linked_amounts: a.length ? [...new Set(a.map((x) => num(x.allocated_amount).toFixed(2)))].join(', ') : null,
    };
  });
  return ok(pageRows);
}

async function createSupplierPayment({ db, body, user }) {
  const { payment_date, supplier_id, bank_account_id, currency_code = 'AED', exchange_rate = 1, amount, payment_method = 'bank_transfer',
    reference_no, cheque_no, notes, allocations = [] } = body;
  if (!supplier_id || !amount || !payment_date) fail(400, 'Supplier, amount and payment date are required');
  const payment_number = await db.docNumber('SPY');
  const pay = await db.insert('supplier_payments', {
    payment_number, payment_date, supplier_id: num(supplier_id), bank_account_id: bank_account_id || null, currency_code,
    exchange_rate: num(exchange_rate) || 1, amount: num(amount), payment_method, reference_no: reference_no || null, cheque_no: cheque_no || null,
    notes, status: 'posted', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  let allocated = 0;
  for (const a of allocations) {
    const amt = num(a.amount);
    if (!a.invoice_id || amt <= 0) continue;
    await db.insert('supplier_payment_allocations', { payment_id: pay.id, invoice_id: num(a.invoice_id), allocated_amount: amt, created_at: nowIso() });
    const inv = await db.get('supplier_invoices', a.invoice_id);
    if (inv) {
      const paid = round2(num(inv.amount_paid) + amt);
      const status = num(inv.total_amount) - paid <= 0.01 ? 'paid' : paid > 0 ? 'partial' : inv.status;
      await db.update('supplier_invoices', inv.id, { amount_paid: paid, status, updated_at: nowIso() });
    }
    allocated += amt;
  }
  const perf = await supplierPerformance(db, supplier_id);
  await db.update('supplier_performance', perf.id, { outstanding_balance: round2(num(perf.outstanding_balance) - allocated), last_payment_date: payment_date, updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'supplier_payments', recordId: pay.id, newValues: { payment_number, supplier_id, amount } });
  return created(ok({ id: pay.id, payment_number }, 'Supplier payment recorded'));
}

// ── Dashboard ───────────────────────────────────────────────────────────────
async function getPurchaseDashboard({ db }) {
  const [pos, invoices, suppliers, perf] = await Promise.all([db.all('purchase_orders'), db.all('supplier_invoices'), db.all('suppliers'), db.all('supplier_performance')]);
  const month = today().slice(0, 7);
  const count = (f) => pos.filter(f).length;
  const supplierById = byId(suppliers);
  const liveInv = invoices.filter((i) => i.status !== 'cancelled').map(withBalance);
  return ok({
    po_stats: {
      total_orders: pos.length, draft_orders: count((p) => p.status === 'draft'), approved_orders: count((p) => p.status === 'approved'),
      partial_orders: count((p) => p.status === 'partial'),
      pending_approval: count((p) => p.approval_status === 'pending' && !['cancelled', 'closed'].includes(p.status)),
      total_po_value: sumOrNull(pos, (p) => p.total_amount),
      this_month_value: pos.length ? round2(pos.filter((p) => String(p.po_date).startsWith(month)).reduce((s, p) => s + num(p.total_amount), 0)) : null,
    },
    ap_stats: {
      total_invoices: liveInv.length, total_billed: sumOrNull(liveInv, (i) => i.total_amount), total_outstanding: sumOrNull(liveInv, (i) => i.balance_due),
      overdue_amount: liveInv.length ? round2(liveInv.filter((i) => i.status === 'overdue' || (i.due_date < today() && !['paid', 'cancelled'].includes(i.status)))
        .reduce((s, i) => s + i.balance_due, 0)) : null,
    },
    active_suppliers: suppliers.filter((s) => num(s.is_active) === 1).length,
    recent_pos: [...pos].sort(newestFirst).slice(0, 5).map((p) => ({
      po_number: p.po_number, po_date: p.po_date, total_amount: p.total_amount, status: p.status, currency_code: p.currency_code,
      supplier_name: supplierById.get(p.supplier_id)?.company_name ?? null,
    })),
    top_suppliers: perf.filter((p) => supplierById.has(p.supplier_id)).sort((a, b) => num(b.total_order_value) - num(a.total_order_value)).slice(0, 5)
      .map((p) => ({ company_name: supplierById.get(p.supplier_id).company_name, total_orders: p.total_orders, total_order_value: p.total_order_value, outstanding_balance: p.outstanding_balance, avg_lead_time_days: p.avg_lead_time_days })),
  });
}

export default {
  getSuppliers, getSuppliersList, getSupplierById, createSupplier, updateSupplier, toggleSupplierStatus, deleteSupplier,
  getPurchaseRequests, getPurchaseRequestById, createPurchaseRequest, updatePurchaseRequest, deletePurchaseRequest, approvePurchaseRequest,
  getRFQs, getRFQById, createRFQ, updateRFQ, deleteRFQ, updateRFQStatus, createPRFromRFQ,
  getPurchaseOrders, getPurchaseOrderById, createPurchaseOrder, updatePurchaseOrder, deletePurchaseOrder, approvePurchaseOrder, createPOFromPR,
  getPOLines, getPOReceiptSummary,
  getGRNs, getGRNById, createGRN, updateGRNItems, deleteGRN,
  getSupplierInvoices, createSupplierInvoice, getSupplierPayments, createSupplierPayment,
  getPurchaseDashboard,
};

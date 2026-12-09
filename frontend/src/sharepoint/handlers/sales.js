// Port of backend/src/controllers/salesController.js for SharePoint mode.
// Same routes, rules and response shapes; data lives in SharePoint lists.
// Changes from the server version (it had gaps here):
//   • the tax % on order and quotation lines counts in the totals (the screen
//     showed it, the server dropped it); a tax_rate_id still works too
//   • an invoice for a sales order with no amount takes the order's amount
//     not yet invoiced; the due date follows the customer's payment terms
//   • a receipt with no allocations pays the customer's oldest open invoices
//     first, so invoices become partial / paid and balances go down
//   • receipts also update the sales order's amount paid
//   • an open invoice past its due date shows as overdue
//   • editing a customer or a lead keeps fields the form did not send
// Like the server version, invoices and receipts do not post journal entries.
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today, addDays } from '../core';
import { childrenOf } from './stock';

const newestFirst = (a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id;
const fullName = (u) => (u ? `${u.first_name || ''} ${u.last_name || ''}`.trim() : null);
const sumOrNull = (rows, f) => (rows.length ? round2(rows.reduce((s, r) => s + num(f(r)), 0)) : null);
const balanceDue = (inv) => round2(num(inv.total_amount) - num(inv.amount_paid));
const OPEN = ['posted', 'partial', 'overdue'];

async function usersById(db) {
  return byId(await db.all('users'), 'sp_user_id');
}
async function customersById(db) {
  return byId(await db.all('customers'));
}
async function productsById(db) {
  return byId(await db.all('products').catch(() => []));
}

// Stored status, or overdue once an open invoice is past its due date
export const invoiceStatus = (inv, now = today()) =>
  (['posted', 'partial'].includes(inv.status) && inv.due_date && inv.due_date < now && balanceDue(inv) > 0.01 ? 'overdue' : inv.status);

// ── Customers ───────────────────────────────────────────────────────────────
const CUSTOMER_FIELDS = ['company_name', 'contact_person', 'email', 'phone', 'mobile', 'website', 'address_line1', 'address_line2', 'city',
  'state_province', 'postal_code', 'country_code', 'tax_id', 'currency_code', 'payment_terms', 'credit_limit', 'customer_type', 'rating',
  'bank_name', 'bank_account', 'iban', 'notes'];

async function getCustomers({ db, query }) {
  const { search = '', type = '', status = 'active', page = 1, limit = 20 } = query;
  const where = {};
  if (status === 'active') where.is_active = 1;
  if (status === 'inactive') where.is_active = 0;
  let rows = await db.all('customers', where, { orderBy: 'company_name' });
  if (search) rows = rows.filter((c) => [c.customer_code, c.company_name, c.email].some((v) => like(v, search)));
  if (type) rows = rows.filter((c) => c.customer_type === type);
  const { data, pagination } = paginate(rows, page, limit);
  const ids = data.map((c) => c.id);
  const [orders, invoices] = await Promise.all([childrenOf(db, 'sales_orders', 'customer_id', ids), childrenOf(db, 'sales_invoices', 'customer_id', ids)]);
  return ok({
    data: data.map((c) => ({
      ...c, country_name: null,
      total_ordered: sumOrNull(orders.filter((o) => o.customer_id === c.id && o.status !== 'cancelled'), (o) => o.total_amount),
      outstanding_balance: sumOrNull(invoices.filter((i) => i.customer_id === c.id && !['cancelled', 'paid'].includes(i.status)), balanceDue),
    })),
    pagination,
  });
}

async function getCustomersList({ db }) {
  const rows = await db.all('customers', { is_active: 1 }, { orderBy: 'company_name' });
  return ok(rows.map(({ id, customer_code, company_name, currency_code, payment_terms }) => ({ id, customer_code, company_name, currency_code, payment_terms })));
}

async function createCustomer({ db, body, user }) {
  if (!body.company_name) fail(400, 'Company name is required');
  const customer_code = await db.docNumber('CUST');
  const row = { customer_code, currency_code: 'AED', payment_terms: 30, credit_limit: 0, customer_type: 'retail', rating: 3 };
  for (const f of CUSTOMER_FIELDS) if (body[f] !== undefined && body[f] !== '') row[f] = body[f];
  const c = await db.insert('customers', { ...row, is_active: 1, created_by: user.id, created_at: nowIso(), updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'SALES_CUST', recordId: c.id, newValues: { customer_code, company_name: body.company_name } });
  return created(ok({ id: c.id, customer_code }, 'Customer created'));
}

async function updateCustomer({ db, params, body }) {
  const c = await db.get('customers', params.id);
  if (!c) fail(404, 'Customer not found');
  if (body.company_name === '') fail(400, 'Company name is required');
  const patch = { updated_at: nowIso() };
  for (const f of CUSTOMER_FIELDS) if (body[f] !== undefined) patch[f] = body[f] === '' ? null : body[f];
  patch.is_active = body.is_active !== undefined ? (num(body.is_active) ? 1 : 0) : 1;
  await db.update('customers', c.id, patch);
  return ok(null, 'Customer updated');
}

// ── CRM leads ───────────────────────────────────────────────────────────────
async function getLeads({ db, query }) {
  const { search = '', status = '', page = 1, limit = 20 } = query;
  let rows = await db.all('crm_leads', status ? { status } : undefined);
  if (search) rows = rows.filter((l) => [l.lead_number, l.company_name, l.contact_name].some((v) => like(v, search)));
  rows.sort(newestFirst);
  const users = await usersById(db);
  const { data, pagination } = paginate(rows, page, limit);
  return ok({ data: data.map((l) => ({ ...l, assigned_to_name: fullName(users.get(l.assigned_to)) })), pagination });
}

async function createLead({ db, body, user }) {
  const { company_name, contact_name, email, phone, country_code, source = 'other', industry, estimated_value, currency_code = 'AED', assigned_to, expected_close, probability = 50, notes } = body;
  if (!contact_name) fail(400, 'Contact name is required');
  const lead_number = await db.docNumber('LEAD');
  const row = await db.insert('crm_leads', {
    lead_number, company_name: company_name || null, contact_name, email: email || null, phone: phone || null, country_code: country_code || null,
    source, industry: industry || null, estimated_value: estimated_value ? num(estimated_value) : null, currency_code,
    assigned_to: assigned_to ? num(assigned_to) : null, expected_close: expected_close || null, probability: num(probability), notes: notes || null,
    status: 'new', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  return created(ok({ id: row.id, lead_number }, 'Lead created'));
}

const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost', 'unqualified'];
async function updateLeadStatus({ db, params, body }) {
  const lead = await db.get('crm_leads', params.id);
  if (!lead) fail(404, 'Lead not found');
  const { status, lost_reason, probability } = body;
  if (!LEAD_STATUSES.includes(status)) fail(400, 'Invalid status');
  await db.update('crm_leads', lead.id, {
    status, lost_reason: lost_reason || null, probability: probability !== undefined && probability !== '' ? num(probability) : lead.probability, updated_at: nowIso(),
  });
  return ok(null, 'Lead updated');
}

// ── Document lines (quotations, orders, invoices) ───────────────────────────
// Tax per line: the rate behind tax_rate_id, else the tax % typed on the line
async function priceLines(db, lines) {
  const rateIds = lines.some((l) => l.tax_rate_id);
  const rates = rateIds ? byId(await db.all('tax_rates').catch(() => [])) : new Map();
  let subtotal = 0, tax = 0;
  const priced = lines.map((l, i) => {
    const qty = num(l.quantity), price = num(l.unit_price), disc = num(l.discount_pct);
    const sub = qty * price * (1 - disc / 100);
    const rate = l.tax_rate_id && rates.has(num(l.tax_rate_id)) ? num(rates.get(num(l.tax_rate_id)).rate) : num(l.tax_pct);
    const lineTax = round2(sub * rate / 100);
    subtotal += sub; tax += lineTax;
    return {
      line_no: i + 1, product_id: l.product_id ? num(l.product_id) : null, description: l.description || '', quantity: qty,
      unit_id: l.unit_id ? num(l.unit_id) : null, unit_price: price, discount_pct: disc, tax_rate_id: l.tax_rate_id ? num(l.tax_rate_id) : null,
      tax_pct: rate, tax_amount: lineTax, line_subtotal: round2(sub),
    };
  });
  return { lines: priced, subtotal: round2(subtotal), tax: round2(tax) };
}

// Description from the product when the line has none
async function describeLines(db, lines) {
  if (lines.every((l) => l.description)) return lines;
  const products = await productsById(db);
  return lines.map((l) => (l.description ? l : { ...l, description: products.get(num(l.product_id))?.product_name || '' }));
}

async function linesWithProducts(db, rows) {
  const products = await productsById(db);
  return rows.sort((a, b) => a.line_no - b.line_no).map((l) => ({
    ...l, product_name: products.get(l.product_id)?.product_name ?? null, product_code: products.get(l.product_id)?.product_code ?? null,
    line_total: round2(num(l.line_subtotal) + num(l.tax_amount)),
  }));
}

// ── Quotations ──────────────────────────────────────────────────────────────
async function listWithCustomer(db, table, numberCol, query, extraFilter) {
  const { search = '', status = '', customer_id = '', page = 1, limit = 20 } = query;
  const where = {};
  if (customer_id) where.customer_id = num(customer_id);
  let rows = await db.all(table, Object.keys(where).length ? where : undefined);
  const customers = await customersById(db);
  if (search) rows = rows.filter((r) => like(r[numberCol], search) || like(customers.get(r.customer_id)?.company_name, search));
  if (extraFilter) rows = rows.filter(extraFilter);
  else if (status) rows = rows.filter((r) => r.status === status);
  return { rows, customers, page, limit };
}

async function getQuotations({ db, query }) {
  const { rows, customers, page, limit } = await listWithCustomer(db, 'sales_quotations', 'quotation_number', query);
  const users = await usersById(db);
  const { data, pagination } = paginate(rows.sort(newestFirst), page, limit);
  return ok({ data: data.map((q) => ({ ...q, customer_name: customers.get(q.customer_id)?.company_name ?? null, created_by_name: fullName(users.get(q.created_by)) })), pagination });
}

async function createQuotation({ db, body, user }) {
  const { quotation_date, valid_until, customer_id, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, shipping_cost = 0, payment_terms = 30, delivery_terms, notes, terms_conditions, lines = [] } = body;
  if (!customer_id) fail(400, 'Customer is required');
  if (!lines.length) fail(400, 'At least one line item is required');
  const priced = await priceLines(db, await describeLines(db, lines));
  const total = round2(priced.subtotal - num(discount_amount) + priced.tax + num(shipping_cost));
  const quotation_number = await db.docNumber('SQ');
  const q = await db.insert('sales_quotations', {
    quotation_number, quotation_date: quotation_date || today(), valid_until: valid_until || null, customer_id: num(customer_id), currency_code,
    exchange_rate: num(exchange_rate) || 1, subtotal: priced.subtotal, discount_amount: num(discount_amount), tax_amount: priced.tax,
    shipping_cost: num(shipping_cost), total_amount: total, payment_terms: num(payment_terms), delivery_terms: delivery_terms || null,
    status: 'draft', notes: notes || null, terms_conditions: terms_conditions || null, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  for (const l of priced.lines) await db.insert('sales_quotation_lines', { quotation_id: q.id, ...l });
  return created(ok({ id: q.id, quotation_number, total_amount: total }, 'Quotation created'));
}

async function getQuotationById({ db, params }) {
  const q = await db.get('sales_quotations', params.id);
  if (!q) fail(404, 'Quotation not found');
  const c = await db.get('customers', q.customer_id);
  const lines = await linesWithProducts(db, await db.all('sales_quotation_lines', { quotation_id: q.id }));
  return ok({ ...q, customer_name: c?.company_name ?? null, customer_email: c?.email ?? null, customer_phone: c?.phone ?? null, address_line1: c?.address_line1 ?? null, city: c?.city ?? null, lines });
}

async function updateQuotationStatus({ db, params, body }) {
  const { status } = body;
  if (!['draft', 'sent', 'accepted', 'rejected', 'expired', 'converted'].includes(status)) fail(400, 'Invalid status');
  const q = await db.get('sales_quotations', params.id);
  if (!q) fail(404, 'Quotation not found');
  await db.update('sales_quotations', q.id, { status, updated_at: nowIso() });
  return ok(null, `Quotation marked as ${status}`);
}

async function convertQuotationToSO({ db, params, body, user }) {
  const q = await db.get('sales_quotations', params.id);
  if (!q) fail(404, 'Quotation not found');
  if (q.status === 'converted') fail(400, 'Quotation already converted');
  const order_number = await db.docNumber('SO');
  const so = await db.insert('sales_orders', {
    order_number, order_date: today(), delivery_date: body.delivery_date || null, customer_id: q.customer_id, quotation_id: q.id,
    currency_code: q.currency_code, exchange_rate: q.exchange_rate, subtotal: q.subtotal, discount_amount: q.discount_amount, tax_amount: q.tax_amount,
    shipping_cost: q.shipping_cost, total_amount: q.total_amount, amount_invoiced: 0, amount_paid: 0, payment_terms: q.payment_terms,
    delivery_terms: q.delivery_terms, status: 'draft', notes: body.notes || q.notes, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  const lines = (await db.all('sales_quotation_lines', { quotation_id: q.id })).sort((a, b) => a.line_no - b.line_no);
  for (const l of lines) {
    await db.insert('sales_order_lines', {
      order_id: so.id, quotation_line_id: l.id, line_no: l.line_no, product_id: l.product_id, description: l.description, quantity: l.quantity,
      quantity_shipped: 0, unit_id: l.unit_id, unit_price: l.unit_price, discount_pct: l.discount_pct, tax_rate_id: l.tax_rate_id,
      tax_pct: l.tax_pct, tax_amount: l.tax_amount, line_subtotal: l.line_subtotal,
    });
  }
  await db.update('sales_quotations', q.id, { status: 'converted', updated_at: nowIso() });
  return created(ok({ id: so.id, order_number }, 'Sales order created from quotation'));
}

// ── Sales orders ────────────────────────────────────────────────────────────
async function getSalesOrders({ db, query }) {
  const { rows, customers, page, limit } = await listWithCustomer(db, 'sales_orders', 'order_number', query);
  const users = await usersById(db);
  const { data, pagination } = paginate(rows.sort(newestFirst), page, limit);
  return ok({ data: data.map((o) => ({ ...o, customer_name: customers.get(o.customer_id)?.company_name ?? null, created_by_name: fullName(users.get(o.created_by)) })), pagination });
}

async function getSalesOrderById({ db, params }) {
  const o = await db.get('sales_orders', params.id);
  if (!o) fail(404, 'Sales order not found');
  const c = await db.get('customers', o.customer_id);
  const lines = (await linesWithProducts(db, await db.all('sales_order_lines', { order_id: o.id }))).map((l) => ({ ...l, unit_name: null }));
  return ok({ ...o, customer_name: c?.company_name ?? null, customer_email: c?.email ?? null, lines });
}

async function createSalesOrder({ db, body, user }) {
  const { order_date, delivery_date, customer_id, quotation_id, ship_to_address, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, shipping_cost = 0, payment_terms = 30, delivery_terms, warehouse_id, notes, terms_conditions, lines = [] } = body;
  if (!customer_id) fail(400, 'Customer is required');
  if (!lines.length) fail(400, 'At least one line item is required');
  const priced = await priceLines(db, await describeLines(db, lines));
  const total = round2(priced.subtotal - num(discount_amount) + priced.tax + num(shipping_cost));
  const order_number = await db.docNumber('SO');
  const so = await db.insert('sales_orders', {
    order_number, order_date: order_date || today(), delivery_date: delivery_date || null, customer_id: num(customer_id),
    quotation_id: quotation_id ? num(quotation_id) : null, ship_to_address: ship_to_address || null, currency_code, exchange_rate: num(exchange_rate) || 1,
    subtotal: priced.subtotal, discount_amount: num(discount_amount), tax_amount: priced.tax, shipping_cost: num(shipping_cost), total_amount: total,
    amount_invoiced: 0, amount_paid: 0, payment_terms: num(payment_terms), delivery_terms: delivery_terms || null,
    warehouse_id: warehouse_id ? num(warehouse_id) : null, status: 'confirmed', notes: notes || null, terms_conditions: terms_conditions || null,
    created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  for (const l of priced.lines) await db.insert('sales_order_lines', { order_id: so.id, quantity_shipped: 0, ...l });
  if (quotation_id) await db.update('sales_quotations', num(quotation_id), { status: 'converted', updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'SALES_SO', recordId: so.id, newValues: { order_number, customer_id } });
  return created(ok({ id: so.id, order_number, total_amount: total }, 'Sales order created'));
}

const ORDER_STATUSES = ['draft', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'closed'];
async function updateOrderStatus({ db, params, body, user }) {
  const o = await db.get('sales_orders', params.id);
  if (!o) fail(404, 'Sales order not found');
  if (!ORDER_STATUSES.includes(body.status)) fail(400, 'Invalid status');
  await db.update('sales_orders', o.id, { status: body.status, updated_at: nowIso() });
  await db.audit(user, { action: 'status', module: 'SALES_SO', recordId: o.id, oldValues: { status: o.status }, newValues: { status: body.status } });
  return ok(null, 'Order status updated');
}

// ── Sales invoices ──────────────────────────────────────────────────────────
async function getSalesInvoices({ db, query }) {
  const wanted = query.status;
  const { rows, customers, page, limit } = await listWithCustomer(db, 'sales_invoices', 'invoice_number', query,
    wanted ? (inv) => invoiceStatus(inv) === wanted : null);
  const orders = byId(await db.all('sales_orders'));
  rows.sort((a, b) => String(b.invoice_date).localeCompare(String(a.invoice_date)) || b.id - a.id);
  const { data, pagination } = paginate(rows, page, limit);
  return ok({
    data: data.map((inv) => ({
      ...inv, status: invoiceStatus(inv), balance_due: balanceDue(inv),
      customer_name: customers.get(inv.customer_id)?.company_name ?? null, order_number: orders.get(inv.order_id)?.order_number ?? null,
    })),
    pagination,
  });
}

async function createSalesInvoice({ db, body, user }) {
  const { invoice_date, due_date, customer_id, order_id, sales_order_id, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, total_amount: directAmount = 0, notes, lines = [] } = body;
  if (!customer_id || !invoice_date) fail(400, 'Customer and invoice date are required');
  const orderId = num(order_id || sales_order_id) || null;
  const order = orderId ? await db.get('sales_orders', orderId) : null;
  if (orderId && !order) fail(404, 'Sales order not found');
  if (order && order.customer_id !== num(customer_id)) fail(400, 'The sales order belongs to another customer');
  let subtotal, tax = 0, priced = null;
  if (lines.length) {
    priced = await priceLines(db, await describeLines(db, lines));
    subtotal = priced.subtotal; tax = priced.tax;
  } else if (num(directAmount) > 0) {
    subtotal = round2(num(directAmount));
  } else if (order) {
    subtotal = round2(num(order.total_amount) - num(order.amount_invoiced));
  } else subtotal = 0;
  const total = round2(lines.length ? subtotal - num(discount_amount) + tax : subtotal);
  if (total <= 0) fail(400, order ? 'This sales order is already fully invoiced. Enter an amount.' : 'Enter the invoice amount or its lines.');
  const customer = await db.get('customers', customer_id);
  const invoice_number = await db.docNumber('SINV');
  const inv = await db.insert('sales_invoices', {
    invoice_number, invoice_date, due_date: due_date || addDays(invoice_date, num(customer?.payment_terms)), customer_id: num(customer_id),
    order_id: orderId, currency_code, exchange_rate: num(exchange_rate) || 1, subtotal, discount_amount: lines.length ? num(discount_amount) : 0,
    tax_amount: tax, total_amount: total, amount_paid: 0, status: 'posted', notes: notes || null, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  if (priced) for (const l of priced.lines) await db.insert('sales_invoice_lines', { invoice_id: inv.id, ...l });
  if (order) await db.update('sales_orders', order.id, { amount_invoiced: round2(num(order.amount_invoiced) + total), updated_at: nowIso() });
  return created(ok({ id: inv.id, invoice_number, total_amount: total }, 'Sales invoice created'));
}

// ── Customer payments (receipts) ────────────────────────────────────────────
async function getCustomerPayments({ db, query }) {
  const { customer_id = '', page = 1, limit = 20 } = query;
  const rows = await db.all('customer_payments', customer_id ? { customer_id: num(customer_id) } : undefined);
  const customers = await customersById(db);
  rows.sort((a, b) => String(b.payment_date).localeCompare(String(a.payment_date)) || b.id - a.id);
  const { data, pagination } = paginate(rows, page, limit);
  return ok({ data: data.map((p) => ({ ...p, customer_name: customers.get(p.customer_id)?.company_name ?? null })), pagination });
}

async function createCustomerPayment({ db, body, user }) {
  const { payment_date, customer_id, bank_account_id, currency_code = 'AED', amount, payment_method = 'bank_transfer', reference_no, cheque_no, notes } = body;
  if (!customer_id || !num(amount)) fail(400, 'Customer and amount are required');
  let allocations = (body.allocations || []).map((a) => ({ invoice_id: num(a.invoice_id), amount: round2(num(a.amount ?? a.allocated_amount)) })).filter((a) => a.invoice_id && a.amount > 0);
  const open = (await db.all('sales_invoices', { customer_id: num(customer_id) }))
    .filter((i) => OPEN.includes(i.status) && balanceDue(i) > 0.005)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || a.id - b.id);
  const openById = byId(open);
  if (allocations.length) {
    for (const a of allocations) {
      const inv = openById.get(a.invoice_id);
      if (!inv) fail(400, `Invoice ${a.invoice_id} is not an open invoice of this customer`);
      if (a.amount > balanceDue(inv) + 0.01) fail(400, `${inv.invoice_number}: the amount is more than its balance (${balanceDue(inv).toFixed(2)})`);
    }
    if (allocations.reduce((s, a) => s + a.amount, 0) > num(amount) + 0.01) fail(400, 'The allocations are more than the payment amount');
  } else {
    // Oldest invoices first
    let left = round2(num(amount));
    for (const inv of open) {
      if (left <= 0.005) break;
      const take = round2(Math.min(left, balanceDue(inv)));
      allocations.push({ invoice_id: inv.id, amount: take });
      left = round2(left - take);
    }
  }
  const payment_number = await db.docNumber('RCPT');
  const pay = await db.insert('customer_payments', {
    payment_number, payment_date: payment_date || today(), customer_id: num(customer_id), bank_account_id: bank_account_id ? num(bank_account_id) : null,
    currency_code, amount: round2(num(amount)), payment_method, reference_no: reference_no || null, cheque_no: cheque_no || null,
    status: 'posted', notes: notes || null, created_by: user.id, created_at: nowIso(),
  });
  const paidPerOrder = new Map();
  for (const a of allocations) {
    const inv = openById.get(a.invoice_id);
    await db.insert('customer_payment_allocations', { payment_id: pay.id, invoice_id: inv.id, allocated_amount: a.amount, created_at: nowIso() });
    const paid = round2(num(inv.amount_paid) + a.amount);
    await db.update('sales_invoices', inv.id, { amount_paid: paid, status: num(inv.total_amount) - paid <= 0.01 ? 'paid' : 'partial', updated_at: nowIso() });
    if (inv.order_id) paidPerOrder.set(inv.order_id, (paidPerOrder.get(inv.order_id) || 0) + a.amount);
  }
  for (const [orderId, amt] of paidPerOrder) {
    const o = await db.get('sales_orders', orderId);
    if (o) await db.update('sales_orders', o.id, { amount_paid: round2(num(o.amount_paid) + amt), updated_at: nowIso() });
  }
  if (bank_account_id) {
    const bank = await db.get('bank_accounts', bank_account_id);
    if (bank) await db.update('bank_accounts', bank.id, { current_balance: round2(num(bank.current_balance) + num(amount)) });
  }
  const allocated = round2(allocations.reduce((s, a) => s + a.amount, 0));
  const message = allocated < num(amount) - 0.01
    ? `Customer payment recorded. ${(num(amount) - allocated).toFixed(2)} is not allocated to an invoice.`
    : 'Customer payment recorded';
  return created(ok({ id: pay.id, payment_number, allocated }, message));
}

// ── Dashboard ───────────────────────────────────────────────────────────────
async function getSalesDashboard({ db }) {
  const [orders, invoices, leads, customers] = await Promise.all([db.all('sales_orders'), db.all('sales_invoices'), db.all('crm_leads'), db.all('customers')]);
  const ym = today().slice(0, 7);
  const live = orders.filter((o) => o.status !== 'cancelled');
  const count = (rows, f) => rows.filter(f).length;
  const billed = invoices.filter((i) => i.status !== 'cancelled');
  const names = byId(customers);
  const perCustomer = new Map();
  for (const i of billed) {
    const t = perCustomer.get(i.customer_id) || { company_name: names.get(i.customer_id)?.company_name ?? null, total_sales: 0, outstanding: 0 };
    t.total_sales += num(i.total_amount); t.outstanding += balanceDue(i);
    perCustomer.set(i.customer_id, t);
  }
  return ok({
    so_stats: {
      total_orders: live.length, draft: count(live, (o) => o.status === 'draft'), confirmed: count(live, (o) => o.status === 'confirmed'),
      processing: count(live, (o) => o.status === 'processing'), total_value: sumOrNull(live, (o) => o.total_amount),
      this_month: round2(live.filter((o) => String(o.order_date).startsWith(ym)).reduce((s, o) => s + num(o.total_amount), 0)),
    },
    ar_stats: { total_invoices: billed.length, total_billed: sumOrNull(billed, (i) => i.total_amount), total_outstanding: sumOrNull(billed, balanceDue) },
    lead_stats: {
      total_leads: leads.length, won: count(leads, (l) => l.status === 'won'),
      active: count(leads, (l) => ['new', 'contacted', 'qualified', 'proposal', 'negotiation'].includes(l.status)),
    },
    active_customers: count(customers, (c) => num(c.is_active) === 1),
    recent_orders: [...orders].sort(newestFirst).slice(0, 5).map((o) => ({
      order_number: o.order_number, order_date: o.order_date, total_amount: o.total_amount, status: o.status, currency_code: o.currency_code,
      customer_name: names.get(o.customer_id)?.company_name ?? null,
    })),
    top_customers: [...perCustomer.values()].map((t) => ({ ...t, total_sales: round2(t.total_sales), outstanding: round2(t.outstanding) }))
      .sort((a, b) => b.total_sales - a.total_sales).slice(0, 5),
  });
}

export default {
  getCustomers, getCustomersList, createCustomer, updateCustomer,
  getLeads, createLead, updateLeadStatus,
  getQuotations, createQuotation, getQuotationById, updateQuotationStatus, convertQuotationToSO,
  getSalesOrders, getSalesOrderById, createSalesOrder, updateOrderStatus,
  getSalesInvoices, createSalesInvoice, getCustomerPayments, createCustomerPayment,
  getSalesDashboard,
};

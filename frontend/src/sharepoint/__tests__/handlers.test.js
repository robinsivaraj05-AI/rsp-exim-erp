import axios from 'axios';
import { createMemoryStore } from '../store/memoryStore';
import { makeDb, today } from '../core';
import { dispatch } from '../router';
import { buildUser } from '../session';
import { createSharePointAdapter } from '../adapter';
import { calcEmployee, calcGratuity } from '../handlers/hr';

const manager = buildUser({ id: 7, name: 'Hana Manager', email: 'hana@example.com', isOwner: false, groups: ['ERP HR Managers'] });
const staff = buildUser({ id: 8, name: 'Sam Staff', email: 'sam@example.com', isOwner: false, groups: ['ERP HR Staff'] });
const fin = buildUser({ id: 9, name: 'Fiona Finance', email: 'fiona@example.com', isOwner: false, groups: ['ERP Finance'] });

let db;
const call = (method, path, { body, query, user = manager } = {}) => dispatch({ method, path, body, query, user, db });

beforeEach(() => { db = makeDb(createMemoryStore()); });

async function addEmployee(extra = {}) {
  const r = await call('POST', '/hr/employees', { body: { full_name: 'Aisha Khan', hire_date: '2020-01-01', basic_salary: 3000, housing_allowance: 1500, transport_allowance: 500, other_allowance: 0, department_id: 3, ...extra } });
  expect(r.status).toBe(201);
  return r.body.data;
}

test('employees: create, number, leave balances, list shape and detail', async () => {
  const e = await addEmployee();
  expect(e.employee_code).toBe('EMP-00001');
  const list = await call('GET', '/hr/employees', { query: { search: 'aisha' } });
  expect(list.body).toMatchObject({ success: true, pagination: { total: 1, page: 1, limit: 20, totalPages: 1 } });
  expect(list.body.data[0].dept_name).toBe('Human Resources');
  const detail = await call('GET', `/hr/employees/${e.id}`);
  expect(detail.body.data.leave_balances).toHaveLength(7);
  expect(detail.body.data.leave_balances.find((b) => b.leave_type_name === 'Annual Leave').entitled_days).toBe(30);
  const missing = await call('POST', '/hr/employees', { body: { full_name: 'X' } });
  expect(missing).toEqual({ status: 400, body: { success: false, message: 'Full name and hire date are required' } });
});

test('leave approval writes attendance on working days and locks them', async () => {
  const e = await addEmployee();
  // Mon 2026-03-02 .. Sun 2026-03-08 → 5 working days with weekend 0,6
  const lr = await call('POST', '/hr/leave', { body: { employee_id: e.id, leave_type_id: 1, start_date: '2026-03-02', end_date: '2026-03-08' } });
  expect(lr.body.data).toMatchObject({ request_number: 'LVE-00001', days_requested: 7 });
  const ap = await call('PATCH', `/hr/leave/${lr.body.data.id}/action`, { body: { action: 'approve' } });
  expect(ap.body.message).toBe('Leave request approved — attendance auto-updated');
  const att = await db.all('attendance', { employee_id: e.id });
  expect(att.map((a) => a.attendance_date).sort()).toEqual(['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06']);
  expect(att.every((a) => a.status === 'AL' && a.month === '2026-03')).toBe(true);
  const locked = await call('POST', '/hr/attendance', { body: { employee_id: e.id, attendance_date: '2026-03-03', status: 'PR' } });
  expect(locked.status).toBe(403);
  const bulk = await call('POST', '/hr/attendance/bulk', { body: { records: [{ employee_id: e.id, attendance_date: '2026-03-03', status: 'PR' }, { employee_id: e.id, attendance_date: '2026-03-09', status: 'PR', check_in: '08:00', check_out: '19:30' }] } });
  expect(bulk.body.data).toEqual({ count: 1, skipped: 1 });
  expect((await db.one('attendance', { employee_id: e.id, attendance_date: '2026-03-09' })).overtime_hrs).toBe(2.5);
  const bal = await db.one('leave_balances', { employee_id: e.id, leave_type_id: 1 });
  expect(bal.used_days).toBe(7);
  // Rejecting the approved leave removes its attendance
  await call('PATCH', `/hr/leave/${lr.body.data.id}/action`, { body: { action: 'reject' } });
  expect((await db.all('attendance', { leave_request_id: lr.body.data.id }))).toHaveLength(0);
  const view = await call('GET', '/hr/attendance/month-view', { query: { month: '2026-03' } });
  expect(Object.keys(view.body.data)).toEqual(['employees', 'attendance', 'codes', 'departments']);
  expect(view.body.data.attendance).toHaveLength(1);
});

test('payroll: period totals, overlap check, earnings, approval and payment', async () => {
  const e = await addEmployee();
  // March 2026: 22 weekdays. Mark 20 present, 2 absent, plus 3h OT on one day
  const records = [];
  for (let d = 1; d <= 31; d++) {
    const date = `2026-03-${String(d).padStart(2, '0')}`;
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) records.push({ employee_id: e.id, attendance_date: date, status: 'PR', overtime_hrs: 0 });
  }
  records.splice(0, 2); // first two weekdays: absent
  records[0].overtime_hrs = 3;
  await call('POST', '/hr/attendance/bulk', { body: { records } });

  const p = await call('POST', '/hr/payroll', { body: { period_name: 'March 2026', start_date: '2026-03-01', end_date: '2026-03-31' } });
  expect(p.status).toBe(201);
  expect(p.body.data.employee_count).toBe(1);
  const entries = (await call('GET', `/hr/payroll/${p.body.data.id}/entries`)).body.data;
  expect(entries[0]).toMatchObject({ present_days: 20, absent_days: 2, gross_salary: 5050, absent_deduction: 333.33, net_salary: 4716.67 });
  // OT: 3h × (3000/30/9) × 1.5 = 50
  expect(entries[0].overtime_amount).toBe(50);

  const dup = await call('POST', '/hr/payroll', { body: { period_name: 'Again', start_date: '2026-03-15', end_date: '2026-04-15' } });
  expect(dup.status).toBe(409);

  const earn = await call('POST', `/hr/payroll/${p.body.data.id}/entries/${entries[0].id}/earnings`, { body: { description: 'Bonus', amount: 200 } });
  expect(earn.status).toBe(201);
  const detail = (await call('GET', `/hr/payroll/${p.body.data.id}/entries/${entries[0].id}`)).body.data;
  expect(detail.entry).toMatchObject({ additional_earnings: 200, gross_salary: 5250, net_salary: 4916.67 });
  expect(detail.earnings).toHaveLength(1);

  expect((await call('PATCH', `/hr/payroll/${p.body.data.id}/pay`)).status).toBe(400);
  await call('PATCH', `/hr/payroll/${p.body.data.id}/approve`);
  const paid = await call('PATCH', `/hr/payroll/${p.body.data.id}/pay`);
  expect(paid.body.data).toMatchObject({ total_net: 4916.67, employee_count: 1, journal_entry_no: 'JV-00001' });
  // The payroll journal is posted and balances, bonus included in other allowances
  const je = (await call('GET', `/finance/journal/${paid.body.data.journal_entry_id}`, { user: owner })).body.data;
  expect(je).toMatchObject({ status: 'posted', entry_type: 'payroll', total_debit: 5250, total_credit: 5250 });
  expect(je.lines.find((l) => l.account_code === '2131').credit_amount).toBe(5250);
  expect((await db.one('chart_of_accounts', { account_code: '2131' })).current_balance).toBe(5250);
  expect((await call('DELETE', `/hr/payroll/${p.body.data.id}`)).status).toBe(400);
});

test('calcEmployee classifies days like the server', () => {
  const codeMap = { PR: { is_work_day: 1, is_paid: 1 }, SL: { is_leave: 1, is_paid: 1 }, RP: { is_paid: 0 }, NH: { is_holiday: 1, is_paid: 1 } };
  const att = [
    { attendance_date: '2026-03-02', status: 'PR', overtime_hrs: 0 },
    { attendance_date: '2026-03-03', status: 'SL', overtime_hrs: 0 },
    { attendance_date: '2026-03-04', status: 'RP', overtime_hrs: 0 },
    { attendance_date: '2026-03-05', status: 'NH', overtime_hrs: 0 },
  ];
  const c = calcEmployee({ basic_salary: 3000 }, '2026-03-02', '2026-03-08', {}, codeMap, att, []);
  expect(c).toMatchObject({ presentDays: 1, paidLeaveDays: 1, unpaidDays: 1, holidayDays: 1, absentDays: 1, woDays: 2, absentDeduction: 200, netSalary: 2800, attPct: 14 });
});

test('final settlement: gratuity, totals, approval, payment exits employee', async () => {
  expect(calcGratuity(3000, 365 * 2, 'resignation')).toEqual({ eligibleDays: 42, ratePct: 33.33, amount: 1399.86 });
  expect(calcGratuity(3000, 365 * 7, 'termination')).toEqual({ eligibleDays: 165, ratePct: 100, amount: 16500 });
  expect(calcGratuity(3000, 200, 'termination').amount).toBe(0);
  const e = await addEmployee({ hire_date: '2021-01-01' });
  const fs = await call('POST', '/hr/settlement', { body: { employee_id: e.id, last_working_day: '2026-01-01', exit_reason: 'termination', pending_leave_days: 10, advance_deduction: 100 } });
  expect(fs.body.data.settlement_number).toBe('FS-0001');
  const again = await call('POST', '/hr/settlement', { body: { employee_id: e.id, last_working_day: '2026-01-01' } });
  expect(again.status).toBe(409);
  await call('POST', `/hr/settlement/${fs.body.data.id}/items`, { body: { item_type: 'earning', description: 'Ticket', amount: 900 } });
  const got = (await call('GET', `/hr/settlement/${fs.body.data.id}`)).body.data;
  expect(got.fs.leave_encashment).toBe(1666.67);
  expect(got.fs.total_earnings).toBe(round(got.fs.gratuity_amount + 1666.67 + 900));
  expect(got.fs.net_settlement).toBe(round(got.fs.total_earnings - 100));
  expect(got.items).toHaveLength(1);
  await call('PATCH', `/hr/settlement/${fs.body.data.id}/approve`);
  await call('PATCH', `/hr/settlement/${fs.body.data.id}/pay`);
  const emp = await db.get('employees', e.id);
  expect(emp).toMatchObject({ is_active: 0, employment_status: 'terminated' });
});
const round = (v) => parseFloat(v.toFixed(2));

test('org chart: auto IDs, circular check, tree and delete with reassignment', async () => {
  const a = await call('POST', '/org-chart/nodes', { body: { employee_name: 'CEO' } });
  expect(a.status).toBe(201);
  expect(a.body).toMatchObject({ success: true, data: { employee_id: 'EMP-0001' } });
  const b = (await call('POST', '/org-chart/nodes', { body: { employee_name: 'CFO', reporting_manager_id: a.body.data.id } })).body.data;
  expect(b.employee_id).toBe('EMP-0002');
  expect(b.manager_name).toBe('CEO');
  const circ = await call('PUT', `/org-chart/nodes/${a.body.data.id}`, { body: { reporting_manager_id: b.id } });
  expect(circ.body.message).toBe('This assignment creates a circular reporting relationship');
  const tree = (await call('GET', '/org-chart/tree')).body.data;
  expect(tree).toHaveLength(1);
  expect(tree[0].children[0].employee_name).toBe('CFO');
  expect((await call('DELETE', `/org-chart/nodes/${a.body.data.id}`)).status).toBe(409);
  const del = await call('DELETE', `/org-chart/nodes/${a.body.data.id}`, { query: { reassign_to: '0' } });
  expect(del.body.data).toEqual({ reassigned: 1 });
  const exp = await call('GET', '/org-chart/export');
  expect(exp.blob.size).toBeGreaterThan(1000);
});

test('harmonogram: create, assign, clash and unassigned list', async () => {
  const e = await addEmployee();
  const pos = (await call('POST', '/hr/harmonogram', { body: { position_title: 'HR Officer', department_id: 3, budgeted_ctc: 6000 } })).body.data;
  expect(pos).toMatchObject({ department_name: 'Human Resources', status: 'vacant', actual_ctc: 0 });
  const assigned = (await call('PATCH', `/hr/harmonogram/${pos.id}/assign`, { body: { employee_id: e.id } })).body.data;
  expect(assigned).toMatchObject({ status: 'filled', full_name: 'Aisha Khan', actual_ctc: 5000 });
  const pos2 = (await call('POST', '/hr/harmonogram', { body: { position_title: 'Other' } })).body.data;
  expect((await call('PATCH', `/hr/harmonogram/${pos2.id}/assign`, { body: { employee_id: e.id } })).status).toBe(400);
  const h = (await call('GET', '/hr/harmonogram')).body.data;
  expect(h.unassigned).toHaveLength(0);
  expect(h.positions).toHaveLength(2);
});

test('profile: full profile, salary defaults, expenses with document numbers, files', async () => {
  const e = await addEmployee();
  const comps = (await call('GET', `/hr/employees/${e.id}/salary-components`)).body.data;
  expect(comps.map((c) => c.component_name)).toEqual(['Basic Salary', 'Housing Allowance', 'Transport Allowance', 'Food Allowance', 'General Allowance']);
  const exp = await call('POST', `/hr/employees/${e.id}/expenses`, { body: { expense_category: 'visa_immigration', expense_description: 'Visa', expense_date: '2026-01-10', amount: 100, exchange_rate: 3.6725 } });
  expect(exp.body.data.transaction_ref).toBe('EXP-00001');
  const doc = (await call('POST', `/hr/employees/${e.id}/documents`, { body: { doc_type: 'passport', expiry_date: '2000-01-01T00:00:00.000Z' } })).body.data;
  const fd = new FormData();
  fd.append('document', new File(['hello'], 'passport.pdf', { type: 'application/pdf' }));
  expect((await call('POST', `/hr/employees/${e.id}/documents/${doc.id}/upload`, { body: fd })).status).toBe(200);
  const dl = await call('GET', `/hr/employees/${e.id}/documents/${doc.id}/download`);
  expect(dl.blob.size).toBe(5);
  const prof = (await call('GET', `/hr/employees/${e.id}/profile`)).body.data;
  expect(prof.document_alerts[0].alert_level).toBe('expired');
  expect(prof.cost_summary).toMatchObject({ total_initial_cost: 367.25, gross_monthly_salary: 5000, annual_cost: 60000, total_expense_count: 1 });
  const cost = (await call('GET', `/hr/employees/${e.id}/cost-summary`)).body.data;
  expect(cost.expense_breakdown.total_budget).toBe(367.25);
  const tpl = await call('GET', `/hr/employees/${e.id}/template`);
  expect(tpl.fileName).toBe('EMP_Profile_EMP-00001.xlsx');
});

test('permissions follow SharePoint groups', async () => {
  const e = await addEmployee();
  expect((await call('GET', '/hr/payroll', { user: staff })).status).toBe(403);
  expect((await call('GET', `/hr/employees/${e.id}/salary-components`, { user: staff })).status).toBe(403);
  expect((await call('GET', '/hr/employees', { user: staff })).status).toBe(200);
  const nobody = buildUser({ id: 9, name: 'Guest', email: 'g@example.com', isOwner: false, groups: [] });
  expect((await call('GET', '/hr/employees', { user: nobody })).status).toBe(403);
  expect((await call('GET', '/sellers')).status).toBe(404);
});

test('axios adapter returns the same shapes as the Node API', async () => {
  const api = axios.create({ baseURL: '/api', adapter: createSharePointAdapter(async () => ({ db, user: manager })) });
  const r = await api.post('/hr/employees', { full_name: 'Omar', hire_date: '2024-05-01', department_id: 3 });
  expect(r.status).toBe(201);
  expect(r.data).toEqual({ success: true, message: 'Employee created', data: { id: 1, employee_code: 'EMP-00001' } });
  const list = await api.get('/hr/employees', { params: { page: 1, limit: 10 } });
  expect(list.data.data).toHaveLength(1);
  await expect(api.get('/hr/employees/999')).rejects.toMatchObject({ response: { status: 404, data: { message: 'Employee not found' } } });
  const blob = await api.get('/org-chart/template', { responseType: 'blob' });
  expect(blob.data).toBeInstanceOf(Blob);
  expect(blob.headers['content-disposition']).toContain('OrgChart_Import_Template.xlsx');
  const depts = await api.get('/master/departments');
  expect(depts.data.data.find((d) => d.dept_code === 'HR').employee_count).toBe(1);
});

// ── Purchase & Inventory ────────────────────────────────────────────────────
const owner = buildUser({ id: 1, name: 'Robin Owner', email: 'owner@example.com', isOwner: true, groups: [] });
const buyer = buildUser({ id: 10, name: 'Priya Purchase', email: 'priya@example.com', isOwner: false, groups: ['ERP Purchase'] });
const storekeeper = buildUser({ id: 11, name: 'Sanjay Stores', email: 'sanjay@example.com', isOwner: false, groups: ['ERP Stores'] });

async function receivedOrder({ rejected = 0 } = {}) {
  const sup = (await call('POST', '/purchase/suppliers', { user: buyer, body: { company_name: 'Gulf Lift Components', contact_person: 'Ahmed' } })).body.data;
  const prod = (await call('POST', '/inventory/products', { user: buyer, body: { product_name: 'Door Operator Motor', cost_price: 1800 } })).body.data;
  const po = await call('POST', '/purchase/orders', {
    user: buyer,
    body: { supplier_id: sup.id, po_date: '2026-11-20', shipping_cost: 50, discount_amount: 10, lines: [
      { item_description: 'Door Operator Motor', item_code: prod.product_code, quantity: 4, unit_price: 1850, discount_pct: 10 },
      { item_description: 'Installation kit (no stock item)', quantity: 2, unit_price: 100 },
    ] },
  });
  expect(po.status).toBe(201);
  // 4×1850×0.9 + 200 = 6860; − 10 discount + 50 shipping
  expect(po.body.data).toMatchObject({ po_number: 'PO-00001', total_amount: 6900 });
  expect((await call('POST', '/purchase/grn', { user: storekeeper, body: { po_id: po.body.data.id, lines: [{ quantity_received: 1 }] } })).body.message)
    .toBe('Only approved purchase orders can have receipts');
  expect((await call('PATCH', `/purchase/orders/${po.body.data.id}/action`, { user: buyer, body: { action: 'approve' } })).body.message).toBe('Purchase order approved');
  const lines = (await call('GET', `/purchase/orders/${po.body.data.id}/lines`, { user: storekeeper })).body.data;
  const grn = await call('POST', '/purchase/grn', {
    user: storekeeper,
    body: { po_id: po.body.data.id, grn_date: '2026-12-01', lines: lines.map((l) => ({ po_line_id: l.id, item_description: l.item_description, item_code: l.item_code, quantity_ordered: l.quantity, quantity_received: l.quantity, quantity_rejected: l.line_no === 1 ? rejected : 0, unit_price: l.unit_price })) },
  });
  expect(grn.status).toBe(201);
  return { sup, prod, po: po.body.data, grn: grn.body.data };
}

test('purchase: order → approval → goods receipt books stock and closes the order', async () => {
  const { prod, po, grn } = await receivedOrder({ rejected: 1 });
  expect(grn.grn_number).toBe('GRN-00001');
  const bal = await call('GET', '/inventory/stock-balances', { user: storekeeper });
  expect(bal.body.data).toHaveLength(1);
  expect(bal.body.data[0]).toMatchObject({ product_id: prod.id, quantity: 3, avg_cost: 1850, stock_value: 5550, warehouse_code: 'WH-MAIN', last_movement_type: 'receipt' });
  const order = await call('GET', `/purchase/orders/${po.id}`, { user: buyer });
  expect(order.body.data).toMatchObject({ status: 'received', approval_status: 'approved', amount_received: 7600, supplier_name: 'Gulf Lift Components' });
  const summary = (await call('GET', `/purchase/orders/${po.id}/receipt-summary`, { user: buyer })).body.data;
  expect(summary.lines[0]).toMatchObject({ qty_ordered: 4, qty_received: 4, qty_rejected: 1, qty_accepted: 3, qty_pending: 0 });
  const list = await call('GET', '/purchase/orders', { user: buyer });
  expect(list.body.data[0]).toMatchObject({ line_count: 2, created_by_name: null, invoiced_amount: null });
  const moves = await call('GET', '/inventory/movements', { user: storekeeper });
  expect(moves.body.data[0]).toMatchObject({ movement_number: 'MOV-00001', movement_type: 'receipt', reference_number: 'GRN-00001', product_name: 'Door Operator Motor', total_cost: 5550 });
});

test('purchase: quality check changes, deleting a receipt reverses order and stock', async () => {
  const { prod, po, grn } = await receivedOrder();
  const g = (await call('GET', `/purchase/grn/${grn.id}`, { user: storekeeper })).body.data;
  const motorLine = g.lines.find((l) => l.product_id === prod.id);
  await call('PATCH', `/purchase/grn/${grn.id}/items`, { user: storekeeper, body: { lines: [{ id: motorLine.id, quantity_rejected: 1, condition_notes: 'Dented' }] } });
  expect((await db.all('stock_balances'))[0].quantity).toBe(3);
  // Only site owners may delete receipts
  expect((await call('DELETE', `/purchase/grn/${grn.id}`, { user: storekeeper })).status).toBe(403);
  const del = await call('DELETE', `/purchase/grn/${grn.id}`, { user: owner });
  expect(del.body.message).toBe('GRN GRN-00001 deleted and PO quantities reversed');
  expect((await db.all('stock_balances'))[0].quantity).toBe(0);
  const order = (await call('GET', `/purchase/orders/${po.id}`, { user: buyer })).body.data;
  expect(order).toMatchObject({ status: 'approved', amount_received: 0 });
  expect(order.lines.every((l) => l.quantity_received === 0)).toBe(true);
});

test('purchase: supplier invoices and payments update balances and statuses', async () => {
  const { sup, po } = await receivedOrder();
  const inv = await call('POST', '/purchase/invoices', {
    user: buyer, body: { supplier_id: sup.id, po_id: po.id, supplier_inv_no: 'GLC-889', invoice_date: '2026-12-02', due_date: '2027-01-01', lines: [{ item_description: 'Motors', quantity: 4, unit_price: 1000 }] },
  });
  expect(inv.body.data).toMatchObject({ invoice_number: 'API-00001', total_amount: 4000 });
  const pay1 = await call('POST', '/purchase/payments', { user: buyer, body: { supplier_id: sup.id, payment_date: '2026-12-03', amount: 1500, allocations: [{ invoice_id: inv.body.data.id, amount: 1500 }] } });
  expect(pay1.body.data.payment_number).toBe('SPY-00001');
  let invoices = (await call('GET', '/purchase/invoices', { user: buyer })).body.data;
  expect(invoices[0]).toMatchObject({ status: 'partial', amount_paid: 1500, balance_due: 2500, po_number: 'PO-00001' });
  await call('POST', '/purchase/payments', { user: buyer, body: { supplier_id: sup.id, payment_date: '2026-12-04', amount: 2500, allocations: [{ invoice_id: inv.body.data.id, amount: 2500 }] } });
  invoices = (await call('GET', '/purchase/invoices', { user: buyer })).body.data;
  expect(invoices[0]).toMatchObject({ status: 'paid', balance_due: 0 });
  const payments = (await call('GET', '/purchase/payments', { user: buyer })).body.data;
  expect(payments.map((p) => p.linked_invoices)).toEqual(['API-00001', 'API-00001']);
  const s = (await call('GET', `/purchase/suppliers/${sup.id}`, { user: buyer })).body.data;
  expect(s).toMatchObject({ outstanding_balance: 0, last_payment_date: '2026-12-04', supplier_code: 'SUP-00001' });
  const orders = (await call('GET', '/purchase/orders', { user: buyer })).body.data;
  expect(orders[0]).toMatchObject({ invoiced_amount: 4000, amount_paid: 4000, balance_due: 0, invoice_statuses: 'paid', invoice_numbers: 'API-00001' });
  const dash = (await call('GET', '/purchase/dashboard', { user: buyer })).body.data;
  expect(dash.ap_stats).toMatchObject({ total_invoices: 1, total_billed: 4000, total_outstanding: 0 });
  expect(dash.active_suppliers).toBe(1);
  expect((await call('DELETE', `/purchase/suppliers/${sup.id}`, { user: buyer })).body.message).toMatch(/Cannot delete supplier/);
});

test('purchase: RFQ → request → approval → order', async () => {
  const sup = (await call('POST', '/purchase/suppliers', { user: buyer, body: { company_name: 'Shanghai Parts' } })).body.data;
  const rfq = await call('POST', '/purchase/rfq', { user: buyer, body: { rfq_date: '2026-12-01', raised_by: 'Aisha Khan', supplier_ids: [sup.id, sup.id], lines: [{ item_description: 'Guide shoes', quantity: 10, estimated_price: 40 }] } });
  expect(rfq.body.data.rfq_number).toBe('RFQ-00001');
  const rfqs = (await call('GET', '/purchase/rfq', { user: buyer })).body.data;
  expect(rfqs[0]).toMatchObject({ line_count: 1, supplier_count: 1, total_budget: 400, supplier_names: 'Shanghai Parts' });
  const pr = await call('POST', `/purchase/rfq/${rfq.body.data.id}/create-pr`, { user: buyer, body: {} });
  expect(pr.body.message).toBe('Purchase Request PR-00001 created from RFQ RFQ-00001');
  const conv = () => call('POST', `/purchase/requests/${pr.body.data.id}/convert-to-po`, { user: buyer, body: { supplier_id: sup.id, lines: [{ item_description: 'Guide shoes', quantity: 10, unit_price: 38 }] } });
  expect((await conv()).body.message).toBe('Only approved purchase requests can be converted to a Purchase Order');
  await call('PATCH', `/purchase/requests/${pr.body.data.id}/action`, { user: buyer, body: { action: 'approve' } });
  const po = await conv();
  expect(po.body.message).toBe('Purchase Order PO-00001 created from PR-00001');
  expect((await call('GET', `/purchase/requests/${pr.body.data.id}`, { user: buyer })).body.data.status).toBe('converted');
  expect((await call('GET', `/purchase/orders/${po.body.data.id}`, { user: buyer })).body.data).toMatchObject({ total_amount: 380, request_id: pr.body.data.id });
});

test('inventory: issue slips check stock, deduct, return and delete', async () => {
  const { prod } = await receivedOrder();
  const wh = (await db.all('warehouses')).sort((a, b) => a.id - b.id)[0];
  const short = await call('POST', '/inventory/issue-slips', { user: storekeeper, body: { issued_to: 'Aisha', warehouse_id: wh.id, lines: [{ product_id: prod.id, quantity: 9 }] } });
  expect(short).toEqual({ status: 400, body: { success: false, message: 'Insufficient stock for Door Operator Motor: available 4, requested 9' } });
  const slip = await call('POST', '/inventory/issue-slips', { user: storekeeper, body: { issued_to: 'Aisha', department: 'Installation', warehouse_id: wh.id, lines: [{ product_id: prod.id, quantity: 3 }] } });
  expect(slip.body.message).toBe('Issue Slip ISS-00001 created');
  expect((await db.all('stock_balances'))[0].quantity).toBe(1);
  const detail = (await call('GET', `/inventory/issue-slips/${slip.body.data.id}`, { user: storekeeper })).body.data;
  expect(detail).toMatchObject({ total_value: 5550, warehouse_name: 'Main Warehouse - Dubai' });
  expect(detail.lines[0]).toMatchObject({ product_name: 'Door Operator Motor', quantity: 3, available_qty: 1 });
  await call('POST', `/inventory/issue-slips/${slip.body.data.id}/return`, { user: storekeeper, body: { remarks: 'Not used' } });
  expect((await db.all('stock_balances'))[0].quantity).toBe(4);
  expect((await call('POST', `/inventory/issue-slips/${slip.body.data.id}/return`, { user: storekeeper })).body.message).toBe('Already returned to stock');
  const products = (await call('GET', '/inventory/products', { user: storekeeper, query: { search: 'motor' } })).body;
  expect(products.data[0]).toMatchObject({ stock_qty: 4, available_qty: 4 });
  const slip2 = await call('POST', '/inventory/issue-slips', { user: storekeeper, body: { issued_to: 'Omar', warehouse_id: wh.id, lines: [{ product_id: prod.id, quantity: 2 }] } });
  expect((await call('DELETE', `/inventory/issue-slips/${slip2.body.data.id}`, { user: owner })).status).toBe(200);
  expect((await db.all('stock_balances'))[0].quantity).toBe(4);
});

test('purchase and stores permissions follow SharePoint groups', async () => {
  const sup = (await call('POST', '/purchase/suppliers', { user: buyer, body: { company_name: 'A' } })).body.data;
  // Stores can look at purchasing but not raise orders or invoices
  expect((await call('GET', '/purchase/orders', { user: storekeeper })).status).toBe(200);
  expect((await call('POST', '/purchase/orders', { user: storekeeper, body: { supplier_id: sup.id, lines: [{ quantity: 1 }] } })).status).toBe(403);
  expect((await call('POST', '/purchase/invoices', { user: storekeeper, body: {} })).status).toBe(403);
  // Purchase can see stock but not issue it
  expect((await call('GET', '/inventory/stock-balances', { user: buyer })).status).toBe(200);
  expect((await call('POST', '/inventory/issue-slips', { user: buyer, body: {} })).status).toBe(403);
  // HR does not see purchasing, purchasing does not see HR details
  expect((await call('GET', '/purchase/suppliers', { user: manager })).status).toBe(403);
  await addEmployee();
  await db.insert('users', { sp_user_id: 10, email: 'priya@example.com', first_name: 'Priya', last_name: 'Purchase', is_active: 1 });
  const people = await call('GET', '/hr/employees', { user: buyer });
  expect(people.status).toBe(200);
  expect(people.body.data).toEqual([{ id: 10, employee_code: 'priya@example.com', full_name: 'Priya Purchase', designation: null }]);
  expect((await call('GET', '/hr/employees/1', { user: buyer })).status).toBe(403);
  // Search only covers what the person may see
  const po = (await call('POST', '/purchase/orders', { user: buyer, body: { supplier_id: sup.id, lines: [{ item_description: 'x', quantity: 1, unit_price: 1 }] } })).body.data;
  const found = (await call('GET', '/search', { user: buyer, query: { q: 'PO-0' } })).body.data.results;
  expect(found).toEqual([{ id: po.id, type: 'purchase_order', title: 'PO-00001', subtitle: 'Purchase Order · A · draft', link: '/purchase/orders' }]);
  expect((await call('GET', '/search', { user: buyer, query: { q: 'aisha' } })).body.data.results).toEqual([]);
  expect((await call('GET', '/search', { user: manager, query: { q: 'aisha' } })).body.data.results[0].type).toBe('employee');
  // Deleting draft documents is for site owners
  expect((await call('DELETE', `/purchase/orders/${po.id}`, { user: buyer })).status).toBe(403);
  expect((await call('DELETE', `/purchase/orders/${po.id}`, { user: owner })).status).toBe(200);
});

test('document numbers start a new sequence for unknown types', async () => {
  expect(await db.docNumber('ZZZ')).toBe('ZZZ-00001');
  expect(await db.docNumber('ZZZ')).toBe('ZZZ-00002');
});

// ── Finance ────────────────────────────────────────────────────────────────
const accId = async (code) => (await db.one('chart_of_accounts', { account_code: code })).id;
const fcall = (method, path, opts = {}) => call(method, path, { user: fin, ...opts });

test('finance: chart of accounts lists, tree, create and update', async () => {
  const posting = (await fcall('GET', '/finance/accounts')).body.data;
  expect(posting.every((a) => a.allow_direct_posting === 1)).toBe(true);
  const all = (await fcall('GET', '/finance/accounts', { query: { include_header: 'true', is_active: 'all' } })).body.data;
  expect(all).toHaveLength(144);
  expect(all.find((a) => a.account_code === '1121')).toMatchObject({ parent_name: 'Bank Accounts', is_bank_account: 1 });
  const tree = (await fcall('GET', '/finance/accounts/tree')).body.data;
  expect(tree.map((t) => t.account_code)).toEqual(['1000', '2000', '3000', '4000', '5000', '6000']);
  expect(tree[0].children[0].children.map((c) => c.account_code)).toContain('1120');
  const parent = await accId('6200');
  const c = await fcall('POST', '/finance/accounts', { body: { account_code: '6290', account_name: 'Cleaning', account_type: 'expense', normal_balance: 'debit', parent_account_id: parent } });
  expect(c.status).toBe(201);
  expect(await db.get('chart_of_accounts', c.body.data.id)).toMatchObject({ level: 3, parent_code: '6200', allow_direct_posting: 1 });
  expect((await fcall('POST', '/finance/accounts', { body: { account_code: '6290', account_name: 'X', account_type: 'expense', normal_balance: 'debit' } })).status).toBe(409);
  await fcall('PUT', `/finance/accounts/${c.body.data.id}`, { body: { account_name: 'Cleaning Services' } });
  expect(await db.get('chart_of_accounts', c.body.data.id)).toMatchObject({ account_name: 'Cleaning Services', is_active: 1 });
});

test('finance: journal entries validate, post, reverse and feed the reports', async () => {
  const bank = await accId('1121'), capital = await accId('3100'), rent = await accId('6210'), sales = await accId('4130');
  const bad = await fcall('POST', '/finance/journal', { body: { entry_date: '2026-11-01', description: 'x', lines: [{ account_id: bank, debit_amount: 10 }, { account_id: capital, credit_amount: 9 }] } });
  expect(bad).toMatchObject({ status: 400, body: { message: 'Journal entry is not balanced. Debit: 10.00, Credit: 9.00' } });
  const header = await fcall('POST', '/finance/journal', { body: { entry_date: '2026-11-01', description: 'x', lines: [{ account_id: await accId('1120'), debit_amount: 10 }, { account_id: capital, credit_amount: 10 }] } });
  expect(header.status).toBe(400);
  const je = async (date, lines, description = 'Test') => {
    const r = await fcall('POST', '/finance/journal', { body: { entry_date: date, description, lines } });
    expect(r.status).toBe(201);
    return r.body.data;
  };
  const a = await je('2026-11-01', [{ account_id: bank, debit_amount: 100000 }, { account_id: capital, credit_amount: 100000 }], 'Capital');
  const b = await je('2026-11-10', [{ account_id: bank, debit_amount: 30000 }, { account_id: sales, credit_amount: 30000 }]);
  const c = await je('2026-11-15', [{ account_id: rent, debit_amount: 12000 }, { account_id: bank, credit_amount: 12000 }]);
  const draft = await je('2026-11-20', [{ account_id: rent, debit_amount: 999 }, { account_id: bank, credit_amount: 999 }]);
  expect([a.entry_no, draft.entry_no]).toEqual(['JV-00001', 'JV-00004']);
  for (const e of [a, b, c]) expect((await fcall('POST', `/finance/journal/${e.id}/post`)).status).toBe(200);
  expect((await fcall('POST', `/finance/journal/${a.id}/post`)).status).toBe(400);
  expect((await db.get('chart_of_accounts', bank)).current_balance).toBe(118000);

  // Drafts do not count in the reports
  const pl = (await fcall('GET', '/finance/reports/profit-loss', { query: { from_date: '2026-11-01', to_date: '2026-11-30' } })).body.data;
  expect(pl).toMatchObject({ revenue: { total: 30000 }, operating_expenses: { total: 12000 }, net_profit: 18000, net_margin: '60.00' });
  const bs = (await fcall('GET', '/finance/reports/balance-sheet', { query: { as_of_date: '2026-11-30' } })).body.data;
  expect(bs).toMatchObject({ assets: { total: 118000 }, liabilities: { total: 0 }, equity: { total: 118000 }, is_balanced: true });
  expect(bs.assets.items.find((i) => i.account_code === '1121')).toMatchObject({ balance: 118000, amount: 118000 });
  const tb = (await fcall('GET', '/finance/reports/trial-balance', { query: { as_of_date: '2026-11-30' } })).body.data;
  expect(tb.totals).toEqual({ debit: 130000, credit: 130000, is_balanced: true });
  expect(tb.accounts.find((r) => r.account_code === '1121')).toMatchObject({ period_debit: 130000, period_credit: 12000, closing_debit: 118000, closing_credit: 0 });

  // Reverse the rent: a draft reversal; once posted the rent is cancelled
  const rev = await fcall('POST', `/finance/journal/${c.id}/reverse`, { body: { reversal_date: '2026-11-30' } });
  expect(rev.body.data.entry_no).toBe('JV-00005');
  expect((await fcall('GET', `/finance/journal/${c.id}`)).body.data.status).toBe('reversed');
  const revDetail = (await fcall('GET', `/finance/journal/${rev.body.data.id}`)).body.data;
  expect(revDetail).toMatchObject({ status: 'draft', description: 'Reversal of JV-00003', reversed_entry_id: c.id });
  expect(revDetail.lines.find((l) => l.account_code === '6210')).toMatchObject({ debit_amount: 0, credit_amount: 12000 });
  const before = (await fcall('GET', '/finance/reports/profit-loss', { query: { from_date: '2026-11-01', to_date: '2026-11-30' } })).body.data;
  expect(before.net_profit).toBe(18000);
  await fcall('POST', `/finance/journal/${rev.body.data.id}/post`);
  const after = (await fcall('GET', '/finance/reports/profit-loss', { query: { from_date: '2026-11-01', to_date: '2026-11-30' } })).body.data;
  expect(after.net_profit).toBe(30000);
  expect((await db.get('chart_of_accounts', bank)).current_balance).toBe(130000);

  const list = (await fcall('GET', '/finance/journal', { query: { status: 'draft' } })).body.data;
  expect(list.entries.map((e) => e.entry_no)).toEqual(['JV-00004']);
  expect(list.entries[0]).toMatchObject({ first_name: null });
  const ledger = (await fcall('GET', `/finance/accounts/${bank}/ledger`, { query: { limit: 2, page: 2 } })).body.data;
  expect(ledger.pagination).toMatchObject({ total: 4, page: 2 });
  expect(ledger.lines.map((l) => l.running_balance)).toEqual([118000, 130000]);
});

test('finance: vouchers post journals, move the bank balance and the cash flow', async () => {
  const ba = await fcall('POST', '/finance/bank-accounts', { body: { account_code: 'BNK1', account_name: 'Main', bank_name: 'ENBD', account_number: '123', opening_balance: 5000, coa_account_id: await accId('1121') } });
  expect(ba.status).toBe(201);
  expect((await fcall('POST', '/finance/bank-accounts', { body: { account_code: 'BNK1', account_name: 'Dup', bank_name: 'X', account_number: '9' } })).status).toBe(409);
  const pv = await fcall('POST', '/finance/vouchers', { body: { type: 'payment', voucher_date: '2026-12-01', payment_type: 'bank_transfer', paid_to: 'Landlord', bank_account_id: ba.body.data.id, account_id: await accId('6210'), amount: 2000 } });
  expect(pv.body.data.voucher_no).toBe('PV-00001');
  const rv = await fcall('POST', '/finance/vouchers', { body: { type: 'receipt', voucher_date: '2026-12-02', payment_type: 'cheque', received_from: 'Customer', bank_account_id: ba.body.data.id, account_id: await accId('4130'), amount: 3500 } });
  const cash = await fcall('POST', '/finance/vouchers', { body: { type: 'payment', voucher_date: '2026-12-03', payment_type: 'cash', paid_to: 'Courier', account_id: await accId('6260'), amount: 80 } });
  expect((await fcall('POST', '/finance/vouchers', { body: { type: 'payment', voucher_date: '2026-12-03' } })).status).toBe(400);
  const ap = await fcall('POST', `/finance/vouchers/payment/${pv.body.data.id}/approve`);
  expect(ap.body).toMatchObject({ message: 'Voucher approved and posted', data: { entry_no: 'JV-00001' } });
  expect((await fcall('POST', `/finance/vouchers/payment/${pv.body.data.id}/approve`)).status).toBe(400);
  await fcall('POST', `/finance/vouchers/receipt/${rv.body.data.id}/approve`);
  await fcall('POST', `/finance/vouchers/payment/${cash.body.data.id}/approve`);

  const banks = (await fcall('GET', '/finance/bank-accounts')).body.data;
  expect(banks[0]).toMatchObject({ current_balance: 6500, coa_account_name: 'Main Bank Account - AED' });
  const tx = (await fcall('GET', '/finance/bank-transactions')).body.data.transactions;
  expect(tx.map((t) => [t.transaction_no, t.transaction_type, t.debit_amount, t.credit_amount, t.running_balance])).toEqual([
    ['BT-00002', 'deposit', 3500, 0, 6500], ['BT-00001', 'withdrawal', 0, 2000, 3000],
  ]);
  const vouchers = (await fcall('GET', '/finance/vouchers', { query: { type: 'payment' } })).body.data.vouchers;
  expect(vouchers.map((v) => [v.voucher_no, v.status, v.bank_account_name])).toEqual([['PV-00002', 'paid', null], ['PV-00001', 'paid', 'Main']]);
  expect((await db.one('chart_of_accounts', { account_code: '1112' })).current_balance).toBe(-80);
  const cf = (await fcall('GET', '/finance/reports/cash-flow', { query: { from_date: '2026-12-01', to_date: '2026-12-31' } })).body.data;
  expect(cf.summary).toEqual({ total_inflow: 3500, total_outflow: 2000, net_cash_flow: 1500 });

  const cc = (await fcall('GET', '/finance/cost-centers')).body.data;
  expect(cc.find((c) => c.cc_code === 'HR')).toMatchObject({ dept_name: 'Human Resources' });
  expect((await fcall('GET', '/finance/tax-rates')).body.data.find((t) => t.tax_code === 'VAT5').tax_account_name).toBe('VAT Payable');
  const fp = (await fcall('GET', '/finance/fiscal-periods')).body.data;
  expect(fp[0].period_no).toBe(12);
  const fa = await fcall('POST', '/finance/fixed-assets', { body: { asset_name: 'Forklift', purchase_cost: 60000, salvage_value: 5000, useful_life_years: 5 } });
  expect((await fcall('GET', '/finance/fixed-assets')).body.data.assets[0]).toMatchObject({ id: fa.body.data.id, asset_code: 'FA-00001', net_book_value: 60000, depreciation_rate: 20 });
});

test('fixed expenses: schedule, payments, summary, monthly view and delete rule', async () => {
  const { buildPaymentSchedule, effectiveStatus } = require('../handlers/fixedExpenses');
  const sched = buildPaymentSchedule({ amount: 300, frequency: 'quarterly', due_day: 31, start_date: '2026-01-10', end_date: '2026-12-31' }, '2026-05-01');
  expect(sched.map((r) => [r.due_date, r.status])).toEqual([['2026-01-28', 'overdue'], ['2026-04-28', 'overdue'], ['2026-07-28', 'pending'], ['2026-10-28', 'pending']]);
  expect(effectiveStatus({ status: 'pending', due_date: '2020-01-01' })).toBe('overdue');

  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth() + 1;
  const ym = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}`;
  const r = await fcall('POST', '/finance/fixed-expenses', { body: { expense_name: 'Office rent', category: 'Rent & Lease', amount: 6000, frequency: 'monthly', due_day: 1, start_date: `${ym(y - 1, m)}-01`, account_id: await accId('6210') } });
  expect(r.status).toBe(201);
  const id = r.body.data.id;
  const nextY = m === 12 ? y + 1 : y, nextM = m === 12 ? 1 : m + 1;
  await fcall('POST', '/finance/fixed-expenses', { body: { expense_name: 'Insurance', amount: 1200, frequency: 'yearly', start_date: `${ym(nextY, nextM)}-01` } });
  expect((await fcall('POST', '/finance/fixed-expenses', { body: { amount: 1 } })).status).toBe(400);
  // 12 past months + this month + 24 ahead
  expect(await db.all('fixed_expense_payments', { expense_id: id })).toHaveLength(37);
  await fcall('POST', `/finance/fixed-expenses/${id}/mark-paid`, { body: { period_month: m, period_year: y, actual_amount: 6100, payment_ref: 'TRF-1' } });

  const list = (await fcall('GET', '/finance/fixed-expenses')).body.data;
  expect(list.find((e) => e.id === id)).toMatchObject({ current_month_status: 'paid', ytd_paid: 6100, account_code: '6210' });
  const sum = (await fcall('GET', '/finance/fixed-expenses/summary')).body.data;
  expect(sum).toMatchObject({ total_active: 2, monthly_outflow: 6100, paid_this_month: 6100, pending_this_month: 0, overdue_count: 12, salary_total: 0 });
  expect(sum.by_category[0]).toMatchObject({ category: 'Rent & Lease', count: 1, monthly_equiv: 6000 });
  const month = (await fcall('GET', `/finance/fixed-expenses/monthly/${y}/${m}`)).body.data;
  expect(month).toMatchObject({ fixedTotal: 6000, paidFixed: 6100, pendingFixed: 0, overdueFixed: 0, salaries: [] });
  const next = (await fcall('GET', `/finance/fixed-expenses/monthly/${nextY}/${nextM}`)).body.data;
  expect(next.fixed.map((f) => f.expense_name).sort()).toEqual(['Insurance', 'Office rent']);
  expect(next).toMatchObject({ fixedTotal: 7200, pendingFixed: 2 });
  const detail = (await fcall('GET', `/finance/fixed-expenses/${id}`)).body.data;
  expect(detail.payments[0]).toMatchObject({ period_year: y + 2 });

  // Salaries show only for people who may see payroll
  await addEmployee();
  expect((await call('GET', `/finance/fixed-expenses/monthly/${y}/${m}`, { user: owner })).body.data.salaryTotal).toBe(5000);
  expect((await fcall('GET', `/finance/fixed-expenses/monthly/${y}/${m}`)).body.data.salaries).toEqual([]);

  // Changing the amount rebuilds unpaid payments, keeps paid ones
  await fcall('PUT', `/finance/fixed-expenses/${id}`, { body: { ...detail, amount: 6500 } });
  const pays = await db.all('fixed_expense_payments', { expense_id: id });
  expect(pays.filter((p) => p.status === 'paid')).toHaveLength(1);
  expect(pays.filter((p) => p.status !== 'paid').every((p) => p.amount === 6500)).toBe(true);
  expect((await fcall('DELETE', `/finance/fixed-expenses/${id}`)).body.message).toBe('Cannot delete — 1 payment(s) already recorded');
  const other = list.find((e) => e.id !== id);
  expect((await fcall('DELETE', `/finance/fixed-expenses/${other.id}`)).status).toBe(200);
  expect(await db.all('fixed_expense_payments', { expense_id: other.id })).toHaveLength(0);
});

test('finance permissions follow SharePoint groups', async () => {
  const purchaser = buildUser({ id: 4, name: 'P', email: 'p@example.com', isOwner: false, groups: ['ERP Purchase'] });
  expect((await call('GET', '/finance/accounts', { user: purchaser })).status).toBe(403);
  expect((await call('GET', '/finance/journal', { user: manager })).status).toBe(403);
  expect((await call('GET', '/finance/reports/trial-balance', { user: staff, query: { as_of_date: '2026-12-31' } })).status).toBe(403);
  // Finance: all of Finance, supplier invoices and payments; orders read-only; no HR
  expect(fin.permissions.FIN_AR.view).toBe(true);
  expect(fin.permissions.PUR_INV).toMatchObject({ view: true, create: true, delete: false });
  expect(fin.permissions.PUR_PO).toMatchObject({ view: true, create: false });
  expect((await fcall('GET', '/purchase/invoices')).status).toBe(200);
  expect((await fcall('POST', '/purchase/orders', { body: {} })).status).toBe(403);
  expect((await fcall('GET', '/hr/payroll')).status).toBe(403);
  expect(fin.roleCode).toBe('FINANCE');
  expect(owner.permissions.FIN_RPT.delete).toBe(true);
});

// ── Sales ──────────────────────────────────────────────────────────────────
const seller = buildUser({ id: 12, name: 'Samir Sales', email: 'samir@example.com', isOwner: false, groups: ['ERP Sales'] });
const scall = (method, path, opts = {}) => call(method, path, { user: seller, ...opts });

async function addCustomer(extra = {}) {
  const r = await scall('POST', '/sales/customers', { body: { company_name: 'Al Barsha Towers', payment_terms: 30, ...extra } });
  expect(r.status).toBe(201);
  return r.body.data;
}

test('sales: customers and leads', async () => {
  const c = await addCustomer({ email: 'ops@barsha.example', website: 'barsha.example' });
  expect(c.customer_code).toBe('CST-00001');
  expect((await scall('POST', '/sales/customers', { body: {} })).status).toBe(400);
  const list = await scall('GET', '/sales/customers', { query: { search: 'barsha' } });
  expect(list.body).toMatchObject({ success: true, pagination: { total: 1 } });
  expect(list.body.data[0]).toMatchObject({ total_ordered: null, outstanding_balance: null });
  await scall('PUT', `/sales/customers/${c.id}`, { body: { company_name: 'Al Barsha Towers LLC', phone: '04 123' } });
  expect(await db.get('customers', c.id)).toMatchObject({ company_name: 'Al Barsha Towers LLC', phone: '04 123', website: 'barsha.example', is_active: 1 });
  expect((await scall('GET', '/sales/customers/list')).body.data).toEqual([{ id: c.id, customer_code: 'CST-00001', company_name: 'Al Barsha Towers LLC', currency_code: 'AED', payment_terms: 30 }]);

  const lead = await scall('POST', '/sales/leads', { body: { contact_name: 'Sara', company_name: 'JV Mall', probability: 40, assigned_to: 12 } });
  expect(lead.body.data.lead_number).toBe('LEAD-00001');
  await db.insert('users', { sp_user_id: 12, email: 'samir@example.com', first_name: 'Samir', last_name: 'Sales', is_active: 1 });
  await scall('PATCH', `/sales/leads/${lead.body.data.id}/status`, { body: { status: 'proposal' } });
  expect((await scall('PATCH', `/sales/leads/${lead.body.data.id}/status`, { body: { status: 'bogus' } })).status).toBe(400);
  const leads = (await scall('GET', '/sales/leads', { query: { status: 'proposal' } })).body.data;
  expect(leads[0]).toMatchObject({ status: 'proposal', probability: 40, assigned_to_name: 'Samir Sales' });
});

test('sales: quotation → order → invoice → receipt', async () => {
  const c = await addCustomer();
  const prod = await db.insert('products', { product_code: 'PRD-00001', product_name: 'Door Operator Motor', is_active: 1, selling_price: 3200 });
  const qt = await scall('POST', '/sales/quotations', { body: {
    customer_id: c.id, quotation_date: '2026-11-25', shipping_cost: 100, lines: [
      { product_id: prod.id, quantity: 2, unit_price: 3200, discount_pct: 10, tax_pct: 5 },
      { description: 'Installation', quantity: 1, unit_price: 1000 },
    ],
  } });
  // 2 × 3200 × 0.9 = 5760 (+288 VAT) + 1000 + 100 shipping = 7148
  expect(qt.body.data).toMatchObject({ quotation_number: 'SQ-00001', total_amount: 7148 });
  const detail = (await scall('GET', `/sales/quotations/${qt.body.data.id}`)).body.data;
  expect(detail).toMatchObject({ subtotal: 6760, tax_amount: 288, customer_name: 'Al Barsha Towers' });
  expect(detail.lines[0]).toMatchObject({ description: 'Door Operator Motor', product_code: 'PRD-00001', line_subtotal: 5760, line_total: 6048 });

  const so = await scall('POST', `/sales/quotations/${qt.body.data.id}/convert`, { body: {} });
  expect(so.body.data.order_number).toBe('SO-00001');
  expect((await scall('POST', `/sales/quotations/${qt.body.data.id}/convert`, { body: {} })).status).toBe(400);
  const order = (await scall('GET', `/sales/orders/${so.body.data.id}`)).body.data;
  expect(order).toMatchObject({ status: 'draft', total_amount: 7148, quotation_id: qt.body.data.id });
  expect(order.lines).toHaveLength(2);
  await scall('PATCH', `/sales/orders/${order.id}/status`, { body: { status: 'confirmed' } });

  // Invoice the order without an amount: takes what is not invoiced yet
  const inv1 = await scall('POST', '/sales/invoices', { body: { customer_id: c.id, sales_order_id: order.id, invoice_date: '2026-12-01', total_amount: 3000 } });
  expect(inv1.body.data).toMatchObject({ invoice_number: 'INV-00001', total_amount: 3000 });
  const inv2 = await scall('POST', '/sales/invoices', { body: { customer_id: c.id, sales_order_id: order.id, invoice_date: '2026-12-05', total_amount: 0 } });
  expect(inv2.body.data.total_amount).toBe(4148);
  expect((await scall('POST', '/sales/invoices', { body: { customer_id: c.id, sales_order_id: order.id, invoice_date: '2026-12-05' } })).status).toBe(400);
  expect((await db.get('sales_orders', order.id)).amount_invoiced).toBe(7148);
  expect((await db.get('sales_invoices', inv1.body.data.id)).due_date).toBe('2026-12-31');

  // A receipt with no allocations pays the oldest invoice first
  const pay = await scall('POST', '/sales/payments', { body: { customer_id: c.id, payment_date: '2026-12-06', amount: 5000 } });
  expect(pay.body).toMatchObject({ message: 'Customer payment recorded', data: { payment_number: 'RCP-00001', allocated: 5000 } });
  const invs = (await scall('GET', '/sales/invoices')).body.data;
  expect(invs.map((i) => [i.invoice_number, i.status, i.balance_due, i.order_number])).toEqual([
    ['INV-00002', 'partial', 2148, 'SO-00001'], ['INV-00001', 'paid', 0, 'SO-00001'],
  ]);
  expect((await db.get('sales_orders', order.id)).amount_paid).toBe(5000);
  const over = await scall('POST', '/sales/payments', { body: { customer_id: c.id, amount: 3000 } });
  expect(over.body.message).toBe('Customer payment recorded. 852.00 is not allocated to an invoice.');
  const tooMuch = await scall('POST', '/sales/payments', { body: { customer_id: c.id, amount: 10, allocations: [{ invoice_id: inv2.body.data.id, amount: 10 }] } });
  expect(tooMuch.status).toBe(400);
  expect((await scall('GET', '/sales/payments')).body.data.map((p) => p.customer_name)).toEqual(['Al Barsha Towers', 'Al Barsha Towers']);

  const cust = (await scall('GET', '/sales/customers')).body.data[0];
  expect(cust).toMatchObject({ total_ordered: 7148, outstanding_balance: null });
  const dash = (await scall('GET', '/sales/dashboard')).body.data;
  expect(dash).toMatchObject({ active_customers: 1, ar_stats: { total_invoices: 2, total_billed: 7148, total_outstanding: 0 } });
  expect(dash.top_customers[0]).toMatchObject({ company_name: 'Al Barsha Towers', total_sales: 7148 });
});

test('sales: orders with tax, overdue invoices, search and permissions', async () => {
  const c = await addCustomer({ payment_terms: 0 });
  const so = await scall('POST', '/sales/orders', { body: { customer_id: c.id, order_date: '2026-01-10', lines: [{ description: 'AMC', quantity: 1, unit_price: 1000, tax_pct: 5 }] } });
  expect(so.body.data).toMatchObject({ order_number: 'SO-00001', total_amount: 1050 });
  expect((await db.get('sales_orders', so.body.data.id)).status).toBe('confirmed');
  const inv = await scall('POST', '/sales/invoices', { body: { customer_id: c.id, sales_order_id: so.body.data.id, invoice_date: '2026-01-15' } });
  expect((await scall('GET', '/sales/invoices', { query: { status: 'overdue' } })).body.data.map((i) => i.id)).toEqual([inv.body.data.id]);
  const other = await addCustomer({ company_name: 'Other' });
  expect((await scall('POST', '/sales/invoices', { body: { customer_id: other.id, sales_order_id: so.body.data.id, invoice_date: '2026-01-15', total_amount: 5 } })).status).toBe(400);

  const found = (await scall('GET', '/search', { query: { q: 'SO-0' } })).body.data.results;
  expect(found.map((r) => r.type)).toEqual(['sales_order']);
  // Sales reads the product list for its lines, but not the rest of inventory
  expect((await scall('GET', '/inventory/products/list')).status).toBe(200);
  expect((await scall('GET', '/inventory/products')).status).toBe(403);
  expect((await scall('GET', '/finance/journal')).status).toBe(403);
  expect((await scall('GET', '/purchase/orders')).status).toBe(403);
  // Finance works receivables; HR and Purchase cannot see sales
  expect((await fcall('GET', '/sales/invoices')).status).toBe(200);
  expect((await fcall('POST', '/sales/payments', { body: { customer_id: c.id, amount: 1050 } })).status).toBe(201);
  expect((await fcall('POST', '/sales/orders', { body: {} })).status).toBe(403);
  expect((await call('GET', '/sales/customers')).status).toBe(403);
  expect(seller.roleCode).toBe('SALES');
  expect(seller.permissions.SALES_SO).toMatchObject({ view: true, create: true, edit: true, delete: false });
});

// ── Logistics ───────────────────────────────────────────────────────────────
const shipper = buildUser({ id: 13, name: 'Layla Logistics', email: 'layla@example.com', isOwner: false, groups: ['ERP Logistics'] });
const lcall = (method, path, opts = {}) => call(method, path, { user: shipper, ...opts });

test('logistics: shipments, landed cost, status dates and dashboard', async () => {
  const lines = (await lcall('GET', '/logistics/shipping-lines')).body.data;
  expect(lines.map((l) => l.code)).toEqual(['CMA', 'EMI', 'EVERGRN', 'MAERSK', 'MSC']);
  const c = await addCustomer({ company_name: 'Sohar Port Authority' });
  const msc = lines.find((l) => l.code === 'MSC');
  expect((await lcall('POST', '/logistics/shipments', { body: { shipment_date: '2026-12-01' } })).status).toBe(400);
  const r = await lcall('POST', '/logistics/shipments', { body: {
    shipment_type: 'export', shipment_date: '2026-12-01', customer_id: c.id, shipping_line_id: String(msc.id), incoterms: 'FOB',
    bl_number: 'MEDU123', container_number: 'MSCU999', cargo_value: 10000, freight_cost: '800', insurance_cost: 50.5, customs_duty: 0, other_charges: 25,
    items: [{ product_id: '', quantity: 3, unit: 'PCS', gross_weight_kg: 120, volume_cbm: 1.5, description: 'Handrail set' }],
  } });
  expect(r.status).toBe(201);
  expect(r.body.data.shipment_number).toBe('SHP-00001');
  const id = r.body.data.id;
  const one = (await lcall('GET', `/logistics/shipments/${id}`)).body.data;
  expect(one).toMatchObject({ status: 'draft', total_landed_cost: 10875.5, customer_name: 'Sohar Port Authority', shipping_line_name: 'MSC Mediterranean Shipping' });
  expect(one.items[0]).toMatchObject({ description: 'Handrail set', quantity: 3, unit: 'PCS', total_weight_kg: 120, volume_cbm: 1.5 });
  expect(one.documents).toEqual([]);

  expect((await lcall('PATCH', `/logistics/shipments/${id}/status`, { body: { status: 'lost' } })).status).toBe(400);
  await lcall('PATCH', `/logistics/shipments/${id}/status`, { body: { status: 'in_transit', atd_date: '2026-12-02' } });
  await lcall('PATCH', `/logistics/shipments/${id}/status`, { body: { status: 'arrived' } });
  const moved = await db.get('shipments', id);
  expect(moved.atd_date).toBe('2026-12-02');
  expect(moved.ata_date).toBeTruthy();

  await lcall('POST', '/logistics/shipments', { body: { shipment_type: 'import', shipment_date: '2026-11-01', cargo_value: 500 } });
  const imports = (await lcall('GET', '/logistics/shipments', { query: { type: 'import' } })).body;
  expect(imports.data.map((s) => s.shipment_number)).toEqual(['SHP-00002']);
  expect((await lcall('GET', '/logistics/shipments', { query: { search: 'MSCU9' } })).body.data.map((s) => s.id)).toEqual([id]);
  const dash = (await lcall('GET', '/logistics/dashboard')).body.data;
  expect(dash.stats).toMatchObject({ total: 2, imports: 1, exports: 1, in_transit: 0, pending: 1, total_value: 11375.5 });
  expect(dash.recent_shipments).toHaveLength(2);
  const found = (await lcall('GET', '/search', { query: { q: 'SHP' } })).body.data.results;
  expect(found.map((x) => x.type)).toEqual(['shipment', 'shipment']);
});

test('logistics permissions follow SharePoint groups', async () => {
  expect(shipper.roleCode).toBe('LOGISTICS');
  expect(shipper.permissions.LOG_IMP).toMatchObject({ view: true, create: true, edit: true, delete: false });
  // Logistics picks customers and products for shipments, nothing else of Sales or Inventory
  expect((await lcall('GET', '/sales/customers/list')).status).toBe(200);
  expect((await lcall('GET', '/inventory/products/list')).status).toBe(200);
  expect((await lcall('GET', '/sales/customers')).status).toBe(403);
  expect((await lcall('GET', '/inventory/products')).status).toBe(403);
  expect((await lcall('GET', '/purchase/orders')).status).toBe(403);
  expect((await lcall('GET', '/hr/employees')).status).toBe(403);
  // Other groups cannot open shipments; site owners can
  for (const u of [manager, fin, seller, buyer]) expect((await call('GET', '/logistics/shipments', { user: u })).status).toBe(403);
  expect((await call('GET', '/logistics/shipments', { user: owner })).status).toBe(200);
  expect((await call('GET', '/sales/customers/list', { user: buyer })).status).toBe(403);
});

// ── Projects ────────────────────────────────────────────────────────────────
const pm = buildUser({ id: 14, name: 'Peter Projects', email: 'peter@example.com', isOwner: false, groups: ['ERP Projects'] });
const pcall = (method, path, opts = {}) => call(method, path, { user: pm, ...opts });

async function projectToActive({ days = 10 } = {}) {
  const tech = (await call('POST', '/hr/employees', { body: { full_name: 'Ravi Fitter', hire_date: '2024-01-01', designation: 'Lift Technician', basic_salary: 2000, housing_allowance: 600 } })).body.data;
  const c = await addCustomer({ company_name: 'Marina Tower Owners' });
  const p = (await pcall('POST', '/projects', { body: { project_name: '2 × 13-stop passenger lifts', customer_id: String(c.id), total_working_days: days, site_location: 'Dubai Marina' } })).body.data;
  return { tech, c, p };
}

test('projects: estimation totals, markup, approval lock and quotation', async () => {
  const { tech, p } = await projectToActive({ days: 10 });
  expect(p.project_number).toBe('PROJ-0001');
  // Daily cost from the staff directory: (2000 + 600) / 26 = 100
  const m = await pcall('POST', `/projects/${p.id}/estimation/manpower`, { body: { designation: 'Technician', employee_id: tech.id, quantity: 2, working_days: 10 } });
  expect(m.body.data.total_cost).toBe(2000);
  await pcall('POST', `/projects/${p.id}/estimation/items`, { body: { category_code: 'materials', description: 'Guide rails', quantity: 4, unit_rate: 250 } });
  await pcall('POST', `/projects/${p.id}/estimation/items`, { body: { category_code: 'transportation', description: 'Pickup', quantity: 1, unit_rate: 50, is_per_day: 1 } });
  const cfg = await pcall('PATCH', `/projects/${p.id}/estimation/config`, { body: { markup_type: 'markup_on_cost', markup_percentage: 20, contingency_percentage: 5, overhead_percentage: 10, apply_vat: true, vat_percentage: 5 } });
  // direct 2000 + 1000 + 500 = 3500; +5% +10% = 4025; +20% = 4830; VAT 241.5
  expect(cfg.body.data).toEqual({ direct_cost: 3500, total_estimated_cost: 4025, selling_price: 4830, vat_amount: 241.5, final_quotation_amount: 5071.5 });
  // Per-day lines follow the working days
  await pcall('PUT', `/projects/${p.id}`, { body: { total_working_days: 12 } });
  let est = (await pcall('GET', `/projects/${p.id}/estimation`)).body.data;
  expect(est.total_transportation_cost).toBe(600);
  expect((await db.get('projects', p.id)).project_name).toBe('2 × 13-stop passenger lifts');
  expect((await pcall('POST', `/projects/${p.id}/quotations`, { body: {} })).status).toBe(400);
  expect((await pcall('PATCH', `/projects/${p.id}/estimation/approve`, { body: { action: 'approve' } })).status).toBe(200);
  expect((await db.get('projects', p.id)).status).toBe('quotation');
  // An approved estimation is locked on every route
  expect((await pcall('PATCH', `/projects/${p.id}/estimation/config`, { body: { markup_percentage: 50 } })).status).toBe(400);
  expect((await pcall('DELETE', `/projects/${p.id}/estimation/manpower/${est.manpower_items[0].id}`)).status).toBe(400);
  const q = await pcall('POST', `/projects/${p.id}/quotations`, { body: { discount_percentage: 10, payment_terms: '30/40/20/10' } });
  expect(q.body.data.quotation_number).toBe('PQ-0001');
  const detail = (await pcall('GET', `/projects/${p.id}/quotations/${q.body.data.id}`)).body.data;
  // subtotal 4830 (with the 600 transport: 3600 direct → 4140 → 4968); discount 10%
  est = (await pcall('GET', `/projects/${p.id}/estimation`)).body.data;
  expect(detail.subtotal).toBe(est.selling_price);
  expect(detail.total_amount).toBe(Math.round(est.selling_price * 0.9 * 1.05 * 100) / 100);
  expect(detail.items.map((i) => i.category)).toEqual(['Manpower', 'materials', 'transportation']);
  expect(detail).toMatchObject({ our_company: 'Jizoku Lifts & Escalators LLC', customer_name: 'Marina Tower Owners' });
  expect((await pcall('GET', '/projects/quotations', { query: { project_id: p.id } })).body.data).toHaveLength(1);
  expect((await pcall('POST', `/projects/${p.id}/quotations/${q.body.data.id}/convert`)).status).toBe(400);
  for (const action of ['review', 'approve', 'submit', 'accept']) await pcall('PATCH', `/projects/${p.id}/quotations/${q.body.data.id}/status`, { body: { action } });
  const conv = await pcall('POST', `/projects/${p.id}/quotations/${q.body.data.id}/convert`);
  expect(conv.body.data.budget).toBe(detail.total_amount);
  expect((await db.get('projects', p.id))).toMatchObject({ status: 'active', approved_budget: detail.total_amount });
  // Activation adds the standard lift installation stages
  const stages = (await pcall('GET', `/projects/${p.id}/milestones`)).body;
  expect(stages.data).toHaveLength(11);
  expect(stages.summary).toMatchObject({ total_weight: 100, total_billing: 100, stages_completed: 0 });
  expect((await pcall('DELETE', `/projects/${p.id}`)).status).toBe(400);
});

test('projects: installation stages drive progress and milestone billing', async () => {
  const { p } = await projectToActive();
  await db.update('projects', p.id, { status: 'active', approved_budget: 100000, quotation_value: 100000 });
  expect((await pcall('POST', `/projects/${p.id}/milestones/standard`)).status).toBe(201);
  expect((await pcall('POST', `/projects/${p.id}/milestones/standard`)).status).toBe(400);
  const stages = (await pcall('GET', `/projects/${p.id}/milestones`)).body.data;
  const st = (code) => stages.find((m) => m.stage_code === code);
  expect(st('DELIVERY').billing_amount).toBe(40000);
  // Billing is only for completed stages
  expect((await pcall('POST', `/projects/${p.id}/milestones/${st('ORDER').id}/invoice`, { body: {} })).status).toBe(400);
  await pcall('PATCH', `/projects/${p.id}/milestones/${st('ORDER').id}/complete`, { body: { actual_date: '2026-11-01' } });
  const inv = await pcall('POST', `/projects/${p.id}/milestones/${st('ORDER').id}/invoice`, { body: { invoice_date: '2026-11-02' } });
  expect(inv.status).toBe(201);
  expect(inv.body.data).toMatchObject({ invoice_number: 'INV-PROJ-0001-P1', invoice_amount: 30000, cumulative_percentage: 30 });
  expect((await pcall('POST', `/projects/${p.id}/milestones/${st('ORDER').id}/invoice`, { body: {} })).status).toBe(400);
  for (const code of ['SURVEY', 'DRAWINGS', 'DELIVERY']) await pcall('PATCH', `/projects/${p.id}/milestones/${st(code).id}/complete`, { body: {} });
  expect((await db.get('projects', p.id)).completion_percentage).toBe(25);
  // Starting a stage records its start date; reopening clears the completion
  await pcall('PUT', `/projects/${p.id}/milestones/${st('RAILS').id}`, { body: { status: 'in_progress' } });
  expect((await db.get('project_milestones', st('RAILS').id)).start_date).toBeTruthy();
  await pcall('PUT', `/projects/${p.id}/milestones/${st('DRAWINGS').id}`, { body: { status: 'pending' } });
  expect((await db.get('projects', p.id)).completion_percentage).toBe(20);
  // Totals cannot pass 100%; an invoiced stage keeps its billing %
  expect((await pcall('POST', `/projects/${p.id}/milestones`, { body: { stage_name: 'Extra', billing_pct: 5 } })).status).toBe(400);
  expect((await pcall('PUT', `/projects/${p.id}/milestones/${st('ORDER').id}`, { body: { billing_pct: 25 } })).status).toBe(400);
  expect((await pcall('DELETE', `/projects/${p.id}/milestones/${st('ORDER').id}`)).status).toBe(400);
  // Cancelling the stage invoice frees the stage to be billed again
  await pcall('PATCH', `/projects/${p.id}/invoices/${inv.body.data.id}/status`, { body: { status: 'cancelled' } });
  expect((await db.get('project_milestones', st('ORDER').id)).invoice_id).toBeNull();
  const sum = (await pcall('GET', `/projects/${p.id}/milestones`)).body.summary;
  expect(sum).toMatchObject({ stages_completed: 3, ready_to_bill: 2, completed_weight: 20 });
  // A manual claim cannot pass 100%
  expect((await pcall('POST', `/projects/${p.id}/invoices`, { body: { claim_percentage: 101, invoice_date: '2026-12-01' } })).status).toBe(400);
  const inv2 = await pcall('POST', `/projects/${p.id}/invoices`, { body: { claim_percentage: 60, invoice_date: '2026-12-01' } });
  expect(inv2.body.data.phase_number).toBe(2);
  const list = (await pcall('GET', `/projects/${p.id}/invoices`)).body.data;
  expect(list.summary).toMatchObject({ total_claimed_pct: 60, remaining_pct: 40, total_raised_amount: 60000 });
  expect(list.company.company_name).toBe('Jizoku Lifts & Escalators LLC');
});

test('projects: manpower allocation, expenses, progress, cost control and closure', async () => {
  const { tech, p } = await projectToActive();
  await db.update('projects', p.id, { status: 'active', approved_budget: 2000, quotation_value: 2000 });
  // Allocation: hourly = 100 / 8 = 12.5; cost = 12.5 × (8 + 2 × 1.5) = 137.5
  const a = await pcall('POST', '/projects/allocations', { body: { allocation_date: '2026-12-01', employee_id: tech.id, project_id: p.id, working_hours: 8, overtime_hours: 2 } });
  expect(a.body.data).toMatchObject({ hourly_rate: 12.5, calculated_cost: 137.5 });
  expect((await pcall('POST', '/projects/allocations', { body: { allocation_date: '2026-12-01', employee_id: tech.id, project_id: p.id } })).status).toBe(409);
  const other = (await pcall('POST', '/projects', { body: { project_name: 'Escalator mall' } })).body.data;
  expect((await pcall('POST', '/projects/allocations', { body: { allocation_date: '2026-12-01', employee_id: tech.id, project_id: other.id, working_hours: 15 } })).status).toBe(400);
  const allocs = (await pcall('GET', '/projects/allocations', { query: { date: '2026-12-01' } })).body.data;
  expect(allocs[0]).toMatchObject({ employee_name: 'Ravi Fitter', project_number: 'PROJ-0001' });
  const dash = (await pcall('GET', '/projects/allocations/dashboard', { query: { date: '2026-12-01' } })).body.data;
  expect(dash).toMatchObject({ total_emp: 1, alloc_count: 1, available_count: 0 });
  await pcall('PUT', `/projects/allocations/${a.body.data.id}`, { body: { working_hours: 8, overtime_hours: 0, verification_status: 'verified' } });
  expect((await pcall('DELETE', `/projects/allocations/${a.body.data.id}`)).status).toBe(400);

  const ex = await pcall('POST', `/projects/${p.id}/expenses`, { body: { project_id: p.id, expense_date: '2026-12-01', expense_category: 'materials', quantity: 2, unit_rate: 400, invoice_number: 'INV-77', payment_status: 'paid' } });
  expect(ex.body.data.total_amount).toBe(800);
  expect((await pcall('POST', `/projects/${p.id}/expenses`, { body: { expense_date: '2026-12-02', expense_category: 'food', unit_rate: 10, invoice_number: 'INV-77' } })).status).toBe(409);
  await pcall('POST', `/projects/${p.id}/expenses`, { body: { expense_date: '2026-12-02', expense_category: 'food', quantity: 3, unit_rate: 20 } });
  expect((await pcall('PATCH', `/projects/${p.id}/expenses/${ex.body.data.id}/verify`, { body: { verification_status: 'maybe' } })).status).toBe(400);
  await pcall('PATCH', `/projects/${p.id}/expenses/${ex.body.data.id}/verify`, { body: { verification_status: 'verified' } });
  expect((await pcall('PUT', `/projects/${p.id}/expenses/${ex.body.data.id}`, { body: { unit_rate: 1 } })).status).toBe(400);
  expect((await pcall('GET', '/projects/expenses', { query: { category: 'food' } })).body.data).toHaveLength(1);

  await pcall('POST', `/projects/${p.id}/progress`, { body: { log_date: '2026-12-01', completion_percentage: 30, deployed_employees: [{ employee_id: tech.id, hours: 8, daily_rate: 100 }] } });
  const again = await pcall('POST', `/projects/${p.id}/progress`, { body: { log_date: '2026-12-01', completion_percentage: 35 } });
  expect(again.body.data.id).toBeNull();
  expect((await pcall('GET', `/projects/${p.id}/progress`)).body.data).toHaveLength(1);
  expect((await db.get('projects', p.id)).completion_percentage).toBe(35);

  const cc = (await pcall('GET', `/projects/${p.id}/cost-control`)).body.data;
  // 100 (8h verified) + 800 + 60 = 960 of 2000
  expect(cc.actual).toMatchObject({ manpower: 100, material: 800, food: 60, total_cost: 960 });
  expect(cc).toMatchObject({ approved_budget: 2000, remaining_budget: 1040, utilization_pct: 48, alert: 'ok', paid_expenses: 800, unpaid_expenses: 60 });
  const rep = (await pcall('GET', '/projects/reports/profitability')).body.data;
  expect(rep[0]).toMatchObject({ actual_cost: 960, actual_profit: 1040, profit_pct: 52 });
  expect((await pcall('GET', '/projects/reports/manpower')).body.data[0]).toMatchObject({ full_name: 'Ravi Fitter', total_hours: 8, working_days: 1 });

  expect((await pcall('PATCH', `/projects/${p.id}/close`)).status).toBe(400);
  await pcall('POST', `/projects/${p.id}/closure`, { body: { lessons_learned: 'Order rails earlier', actual_end_date: '2026-12-20' } });
  expect((await pcall('PATCH', `/projects/${p.id}/close`)).status).toBe(200);
  expect((await pcall('GET', `/projects/${p.id}/closure`)).body.data).toMatchObject({ status: 'approved', total_project_cost: 960, actual_profit: 1040 });
  expect((await db.get('projects', p.id)).status).toBe('completed');
  const pd = (await pcall('GET', '/projects/dashboard')).body.data;
  expect(pd.counts).toMatchObject({ total_projects: 2, completed_count: 1, estimation_count: 1 });
  // Deleting a project in estimation removes its estimation too
  await pcall('DELETE', `/projects/${other.id}`);
  expect(await db.all('project_estimations', { project_id: other.id })).toHaveLength(0);
});

test('projects permissions and the staff directory', async () => {
  const { tech } = await projectToActive();
  expect(pm.roleCode).toBe('PROJECTS');
  // Projects sees names and daily cost, never salaries or the employee list
  const emps = (await pcall('GET', '/hr/employees')).body.data;
  expect(emps[0]).toMatchObject({ id: tech.id, full_name: 'Ravi Fitter', daily_cost_rate: 100, housing_allowance: 0 });
  expect(emps[0].iban).toBeUndefined();
  expect((await pcall('GET', `/hr/employees/${tech.id}`)).status).toBe(403);
  expect((await pcall('GET', '/hr/payroll')).status).toBe(403);
  // A salary change reaches the directory
  await call('PUT', `/hr/employees/${tech.id}`, { body: { basic_salary: 2600, housing_allowance: 0 } });
  expect((await db.one('staff_directory', { employee_id: tech.id })).daily_cost_rate).toBe(100);
  await call('PUT', `/hr/employees/${tech.id}`, { body: { basic_salary: 5200 } });
  expect((await db.one('staff_directory', { employee_id: tech.id })).daily_cost_rate).toBe(200);
  // Attendance of a day for allocation, customers for the project form
  expect((await pcall('GET', '/hr/attendance', { query: { date: '2026-12-01' } })).status).toBe(200);
  expect((await pcall('GET', '/sales/customers')).body.data[0]).toEqual(expect.objectContaining({ company_name: 'Marina Tower Owners' }));
  expect((await pcall('GET', '/sales/customers')).body.data[0].total_ordered).toBeUndefined();
  expect((await pcall('GET', '/sales/orders')).status).toBe(403);
  // Finance follows projects read-only; other groups cannot open them
  expect((await call('GET', '/projects', { user: fin })).status).toBe(200);
  expect((await call('POST', '/projects', { user: fin, body: { project_name: 'X' } })).status).toBe(403);
  for (const u of [seller, buyer, shipper, staff]) expect((await call('GET', '/projects', { user: u })).status).toBe(403);
  // Company settings: everyone reads, only site owners change
  expect((await pcall('GET', '/master/company')).body.data.company_name).toBe('Jizoku Lifts & Escalators LLC');
  expect((await pcall('PUT', '/master/company', { body: { food_rate_per_person_per_day: 15 } })).status).toBe(403);
  expect((await call('PUT', '/master/company', { user: owner, body: { food_rate_per_person_per_day: 15 } })).status).toBe(200);
  expect((await pcall('GET', '/master/company')).body.data.food_rate_per_person_per_day).toBe(15);
});

// ── Service ──────────────────────────────────────────────────────────────────
const tech2 = buildUser({ id: 15, name: 'Sami Service', email: 'sami@example.com', isOwner: false, groups: ['ERP Service'] });
const vcall = (method, path, opts = {}) => call(method, path, { user: tech2, ...opts });

async function liftsUnderContract({ start = '2026-01-01', value = 12000 } = {}) {
  const c = await addCustomer({ company_name: 'Al Barsha Towers', payment_terms: 30 });
  const lift = async (extra) => (await vcall('POST', '/service/lifts', { body: { customer_id: c.id, building_name: 'Tower 1', unit_type: 'passenger', stops: 16, ...extra } })).body.data;
  const l1 = await lift({ handover_date: '2020-01-01' });
  const l2 = await lift({ handover_date: '2020-01-01' });
  const k = (await vcall('POST', '/service/contracts', { body: { customer_id: c.id, start_date: start, contract_value: value, visits_per_year: 4, billing_frequency: 'quarterly', lift_ids: [l1.id, l2.id] } })).body.data;
  return { c, l1, l2, k };
}

test('service: lift register, contract activation, billing and renewal', async () => {
  const { c, l1, l2, k } = await liftsUnderContract();
  expect(tech2.roleCode).toBe('SERVICE');
  expect(l1.unit_code).toBe('LFT-00001');
  expect(k.contract_number).toMatch(/^AMC-/);
  let lift = (await vcall('GET', `/service/lifts/${l1.id}`)).body.data;
  expect(lift.warranty_end).toBe('2020-12-31');
  expect(lift.under_warranty).toBe(false);
  expect(lift.contract_id).toBeNull();
  // A lift of another customer cannot join
  const other = await addCustomer({ company_name: 'Other LLC' });
  const ol = (await vcall('POST', '/service/lifts', { body: { customer_id: other.id, building_name: 'X' } })).body.data;
  expect((await vcall('PUT', `/service/contracts/${k.id}`, { body: { lift_ids: [l1.id, ol.id] } })).status).toBe(400);
  // Activate: 4 visits per lift, 4 quarterly billings
  const act = await vcall('PATCH', `/service/contracts/${k.id}/activate`);
  expect(act.body.data.visits_scheduled).toBe(8);
  expect((await vcall('PATCH', `/service/contracts/${k.id}/activate`)).status).toBe(400);
  expect((await vcall('PUT', `/service/contracts/${k.id}`, { body: { contract_value: 1 } })).status).toBe(400);
  const detail = (await vcall('GET', `/service/contracts/${k.id}`)).body.data;
  expect(detail.end_date).toBe('2026-12-31');
  expect(detail.billings.map((b) => [b.period_start, b.amount, b.total_amount])).toEqual([
    ['2026-01-01', 3000, 3150], ['2026-04-01', 3000, 3150], ['2026-07-01', 3000, 3150], ['2026-10-01', 3000, 3150]]);
  const visits = (await vcall('GET', '/service/visits', { query: { lift_id: l1.id } })).body.data;
  expect(visits.map((v) => v.scheduled_date)).toEqual(['2026-01-01', '2026-04-01', '2026-07-01', '2026-10-01']);
  // A second contract on the same lifts overlapping is refused
  const k2 = (await vcall('POST', '/service/contracts', { body: { customer_id: c.id, start_date: '2026-06-01', contract_value: 1, lift_ids: [l2.id] } })).body.data;
  expect((await vcall('PATCH', `/service/contracts/${k2.id}/activate`)).status).toBe(400);
  // Raise the first billing: a posted sales invoice in AR
  const inv = await vcall('POST', `/service/contracts/${k.id}/billings/${detail.billings[0].id}/invoice`, { body: { invoice_date: '2026-01-01' } });
  expect(inv.status).toBe(201);
  const si = await db.get('sales_invoices', inv.body.data.id);
  expect(si).toMatchObject({ customer_id: c.id, subtotal: 3000, tax_amount: 150, total_amount: 3150, status: 'posted', due_date: '2026-01-31' });
  expect(await db.all('sales_invoice_lines', { invoice_id: si.id })).toHaveLength(1);
  expect((await vcall('POST', `/service/contracts/${k.id}/billings/${detail.billings[0].id}/invoice`)).status).toBe(400);
  // Finance sees it in receivables and may raise the next period, but not change contracts
  expect((await call('GET', '/sales/invoices', { user: fin })).body.data.some((x) => x.invoice_number === inv.body.data.invoice_number)).toBe(true);
  expect((await call('POST', `/service/contracts/${k.id}/billings/${detail.billings[1].id}/invoice`, { user: fin })).status).toBe(201);
  expect((await call('POST', '/service/contracts', { user: fin, body: {} })).status).toBe(403);
  expect((await call('GET', '/service/lifts', { user: seller })).status).toBe(403);
  // Renewal: a draft for next year with the same lifts, value +5%
  const ren = await vcall('POST', `/service/contracts/${k.id}/renew`, { body: { increase_pct: 5 } });
  expect(ren.body.data).toMatchObject({ contract_value: 12600, start_date: '2027-01-01', end_date: '2027-12-31' });
  expect((await vcall('GET', `/service/contracts/${ren.body.data.id}`)).body.data.lifts).toHaveLength(2);
  expect((await vcall('POST', `/service/contracts/${k.id}/renew`)).status).toBe(400);
  lift = (await vcall('GET', '/service/lifts', { query: { coverage: 'contract' } })).body.data;
  expect(lift.map((x) => x.id).sort()).toEqual([l1.id, l2.id]);
});

test('service: visits with checklist, breakdown calls, SLA and chargeable invoice', async () => {
  const { l1, k } = await liftsUnderContract({ start: '2026-01-01' });
  await vcall('PATCH', `/service/contracts/${k.id}/activate`);
  const v = (await vcall('GET', '/service/visits', { query: { lift_id: l1.id } })).body.data[0];
  const full = (await vcall('GET', `/service/visits/${v.id}`)).body.data;
  expect(full.checklist).toHaveLength(18);
  const bad = full.checklist.map((x, i) => ({ ...x, result: i === 6 ? 'attention' : 'ok' }));
  expect((await vcall('PATCH', `/service/visits/${v.id}/complete`, { body: { checklist: bad } })).status).toBe(400);
  bad[6].remarks = 'Door operator belt worn';
  const done = await vcall('PATCH', `/service/visits/${v.id}/complete`, { body: { completed_date: '2026-01-03', checklist: bad, findings: 'Belt worn' } });
  expect(done.body.data.attention).toBe(1);
  expect((await db.get('lifts', l1.id)).last_service_date).toBe('2026-01-03');
  expect((await vcall('GET', `/service/visits/${v.id}`)).body.data.checklist[6]).toMatchObject({ result: 'attention', remarks: 'Door operator belt worn' });

  // Entrapment under a comprehensive contract: emergency, 60 min SLA, lift out of service
  const call1 = (await vcall('POST', '/service/calls', { body: { lift_id: l1.id, reported_at: '2026-03-10T08:00:00Z', passengers_trapped: 1, description: 'Trapped' } })).body.data;
  expect(call1).toMatchObject({ priority: 'emergency', coverage: 'comprehensive', sla_response_min: 60 });
  expect((await db.get('lifts', l1.id)).status).toBe('out_of_service');
  expect((await vcall('PATCH', `/service/calls/${call1.id}/close`)).status).toBe(400);
  await vcall('PATCH', `/service/calls/${call1.id}/assign`, { body: { assigned_to: 3 } });
  const att = await vcall('PATCH', `/service/calls/${call1.id}/attend`, { body: { attended_at: '2026-03-10T08:40:00Z' } });
  expect(att.body.data).toMatchObject({ response_min: 40, sla_met: true });
  const res = await vcall('PATCH', `/service/calls/${call1.id}/resolve`, { body: { resolved_at: '2026-03-10T10:00:00Z', action_taken: 'Released passengers, reset door lock', labour_charge: 300, parts: [{ description: 'Door contact', quantity: 1, unit_price: 80 }] } });
  expect(res.body.data.chargeable_total).toBe(0);
  expect((await db.get('lifts', l1.id)).status).toBe('active');
  expect((await vcall('POST', `/service/calls/${call1.id}/invoice`)).status).toBe(400);
  expect((await vcall('PATCH', `/service/calls/${call1.id}/close`, { body: { customer_rep: 'Guard' } })).status).toBe(200);

  // After the contract ends the call is chargeable; late attendance misses the SLA
  const call2 = (await vcall('POST', '/service/calls', { body: { lift_id: l1.id, reported_at: '2027-02-01T08:00:00Z', priority: 'normal' } })).body.data;
  expect(call2).toMatchObject({ coverage: 'chargeable', sla_response_min: 1440 });
  await vcall('PATCH', `/service/calls/${call2.id}/attend`, { body: { attended_at: '2027-02-02T10:00:00Z' } });
  await vcall('PATCH', `/service/calls/${call2.id}/resolve`, { body: { action_taken: 'Replaced button', labour_charge: 250, parts: [{ description: 'Push button', quantity: 2, unit_price: 60 }] } });
  const c2 = (await vcall('GET', `/service/calls/${call2.id}`)).body.data;
  expect(c2).toMatchObject({ sla_met: 0, labour_charge: 250, parts_charge: 120 });
  const inv = await vcall('POST', `/service/calls/${call2.id}/invoice`, { body: { invoice_date: '2027-02-03' } });
  expect(inv.body.data.total_amount).toBe(388.5);
  expect((await vcall('POST', `/service/calls/${call2.id}/invoice`)).status).toBe(400);

  // Inspections and the dashboard
  await vcall('POST', '/service/inspections', { body: { lift_id: l1.id, inspection_date: '2020-01-10', certificate_no: 'C-1' } });
  const insp = (await vcall('GET', '/service/inspections', { query: { state: 'expired' } })).body.data;
  expect(insp.map((x) => x.lift_id)).toContain(l1.id);
  const dash = (await vcall('GET', '/service/dashboard')).body.data;
  expect(dash.lifts.total).toBe(2);
  expect(dash.certificates.none).toBe(1);
});

test('preview demo data loads, service included', async () => {
  const { seedDemoData } = require('../demoData');
  await seedDemoData(db);
  const dash = (await vcall('GET', '/service/dashboard')).body.data;
  expect(dash.lifts.total).toBe(5);
  expect(dash.contracts.active).toBe(1);
  expect(dash.calls.trapped_open).toBe(1);
  expect(dash.certificates.expiring).toBe(1);
  expect((await vcall('GET', '/service/contracts')).body.data.map((c) => c.status).sort()).toEqual(['active', 'draft', 'expired']);
  const orders = (await mcall('GET', '/production/orders')).body.data;
  expect(orders.map((o) => o.status).sort()).toEqual(['completed', 'draft', 'in_progress', 'released']);
  expect(orders.find((o) => o.status === 'completed')).toMatchObject({ produced_qty: 118 });
  const released = orders.find((o) => o.status === 'released');
  expect((await mcall('GET', `/production/orders/${released.id}`)).body.data.materials.some((m) => m.short)).toBe(true);
});

// ── Production ───────────────────────────────────────────────────────────────
const maker = buildUser({ id: 16, name: 'Pavel Production', email: 'pavel@example.com', isOwner: false, groups: ['ERP Production'] });
const mcall = (method, path, opts = {}) => call(method, path, { user: maker, ...opts });

async function workshop() {
  const prod = async (product_name, cost_price) => (await call('POST', '/inventory/products', { user: owner, body: { product_name, cost_price } })).body.data;
  const plate = await prod('Steel plate 10 mm (kg)', 4);
  const bolt = await prod('Anchor bolt M16', 2.5);
  const bracket = await prod('Rail bracket (fabricated)', 0);
  const [wh] = (await db.all('warehouses')).sort((a, b) => a.id - b.id);
  for (const [p, q, c] of [[plate, 100, 4], [bolt, 50, 2.5]]) {
    await call('POST', '/inventory/movements', { user: owner, body: { movement_type: 'opening', product_id: p.id, to_warehouse_id: wh.id, quantity: q, unit_cost: c } });
  }
  return { plate, bolt, bracket, wh };
}
const qtyOf = async (productId, whId) => (await db.all('stock_balances', { product_id: productId, warehouse_id: whId }))[0]?.quantity ?? 0;

test('production: BOM, order with default BOM, issuing materials and receiving finished goods', async () => {
  const { plate, bolt, bracket, wh } = await workshop();
  expect(maker.roleCode).toBe('PRODUCTION');
  expect((await mcall('GET', '/inventory/products/list')).status).toBe(200);
  expect((await mcall('POST', '/production/bom', { body: { product_id: bracket.id, lines: [{ component_id: bracket.id, quantity: 1 }] } })).status).toBe(400);
  // 2 brackets need 5 kg plate (+10% scrap) and 4 bolts
  const bom = await mcall('POST', '/production/bom', { body: { product_id: bracket.id, quantity: 2, lines: [{ component_id: plate.id, quantity: 5, scrap_pct: 10 }, { component_id: bolt.id, quantity: 4 }] } });
  expect(bom.status).toBe(201);
  expect((await mcall('POST', '/production/bom', { body: { product_id: bracket.id, lines: [{ component_id: plate.id, quantity: 1 }] } })).status).toBe(400); // same version
  const boms = (await mcall('GET', '/production/bom')).body.data;
  expect(boms[0]).toMatchObject({ bom_number: 'BOM-00001', status: 'active', component_count: 2, unit_cost: 16 }); // (5.5×4 + 4×2.5) ÷ 2
  // Order of 10 with no BOM chosen picks the active one: 27.5 kg plate, 20 bolts
  const o = await mcall('POST', '/production/orders', { body: { product_id: bracket.id, planned_qty: 10, planned_start: '2026-12-01' } });
  expect(o.body.data).toMatchObject({ order_number: 'MFG-00001', bom_id: bom.body.data.id });
  let d = (await mcall('GET', `/production/orders/${o.body.data.id}`)).body.data;
  expect(d).toMatchObject({ status: 'draft', warehouse_id: wh.id });
  expect(d.materials.map((m) => [m.product_id, m.planned_qty, m.available_qty])).toEqual([[plate.id, 27.5, 100], [bolt.id, 20, 50]]);
  // Forward only; starting issues the materials
  expect((await mcall('PATCH', `/production/orders/${o.body.data.id}/status`, { body: { status: 'bogus' } })).status).toBe(400);
  expect((await mcall('PATCH', `/production/orders/${o.body.data.id}/status`, { body: { status: 'released' } })).status).toBe(200);
  expect((await mcall('PATCH', `/production/orders/${o.body.data.id}/status`, { body: { status: 'in_progress', actual_start: '2026-12-02' } })).status).toBe(200);
  expect(await qtyOf(plate.id, wh.id)).toBe(72.5);
  expect(await qtyOf(bolt.id, wh.id)).toBe(30);
  expect((await mcall('PATCH', `/production/orders/${o.body.data.id}/status`, { body: { status: 'draft' } })).status).toBe(400);
  expect((await mcall('PUT', `/production/orders/${o.body.data.id}`, { body: { planned_qty: 5 } })).status).toBe(400);
  // Complete 9 good + 1 rejected, with labour: cost 110 + 50 materials + 40 labour = 200 → 22.2222 each
  expect((await mcall('PATCH', `/production/orders/${o.body.data.id}/status`, { body: { status: 'completed', produced_qty: 0 } })).status).toBe(400);
  const done = await mcall('PATCH', `/production/orders/${o.body.data.id}/status`, { body: { status: 'completed', produced_qty: 9, rejected_qty: 1, total_labour_cost: 40, actual_end: '2026-12-04' } });
  expect(done.status).toBe(200);
  d = (await mcall('GET', `/production/orders/${o.body.data.id}`)).body.data;
  expect(d).toMatchObject({ status: 'completed', produced_qty: 9, rejected_qty: 1, total_material_cost: 160, total_cost: 200, actual_start: '2026-12-02', actual_end: '2026-12-04' });
  expect(await qtyOf(bracket.id, wh.id)).toBe(9);
  expect((await db.all('stock_balances', { product_id: bracket.id }))[0].avg_cost).toBeCloseTo(22.2222, 3);
  const movs = await db.all('stock_movements', { reference_number: 'MFG-00001' });
  expect(movs.map((m) => m.movement_type).sort()).toEqual(['issue', 'issue', 'receipt']);
  expect((await mcall('PATCH', `/production/orders/${o.body.data.id}/status`, { body: { status: 'cancelled' } })).status).toBe(400);
  const dash = (await mcall('GET', '/production/dashboard')).body.data;
  expect(dash.stats).toMatchObject({ total: 1, completed: 1, total_produced: 9 });
});

test('production: short stock, cancelling returns materials, permissions', async () => {
  const { plate, bolt, bracket, wh } = await workshop();
  await mcall('POST', '/production/bom', { body: { product_id: bracket.id, lines: [{ component_id: plate.id, quantity: 5 }, { component_id: bolt.id, quantity: 2 }] } });
  const big = (await mcall('POST', '/production/orders', { body: { product_id: bracket.id, planned_qty: 30 } })).body.data;
  const short = await mcall('PATCH', `/production/orders/${big.id}/status`, { body: { status: 'in_progress' } });
  expect(short.status).toBe(400);
  expect(short.body.message).toMatch(/Not enough Steel plate 10 mm \(kg\) in stock: 150 needed, 100 available/);
  expect(await qtyOf(bolt.id, wh.id)).toBe(50); // nothing moved
  expect((await mcall('PUT', `/production/orders/${big.id}`, { body: { planned_qty: 10 } })).status).toBe(200);
  await mcall('PATCH', `/production/orders/${big.id}/status`, { body: { status: 'in_progress' } });
  expect(await qtyOf(plate.id, wh.id)).toBe(50);
  await mcall('PATCH', `/production/orders/${big.id}/status`, { body: { status: 'cancelled' } });
  expect(await qtyOf(plate.id, wh.id)).toBe(100);
  expect(await qtyOf(bolt.id, wh.id)).toBe(50);
  // Stores and Finance read only; Sales cannot open production; Production cannot open inventory screens
  expect((await call('GET', '/production/orders', { user: storekeeper })).status).toBe(200);
  expect((await call('POST', '/production/orders', { user: fin, body: { product_id: bracket.id, planned_qty: 1 } })).status).toBe(403);
  expect((await call('GET', '/production/bom', { user: seller })).status).toBe(403);
  expect((await mcall('GET', '/inventory/stock-balances')).status).toBe(403);
  expect((await mcall('GET', '/production/warehouses')).body.data[0]).toEqual({ id: wh.id, warehouse_code: wh.warehouse_code, warehouse_name: wh.warehouse_name });
});

// ── Asset Management ─────────────────────────────────────────────────────────
const keeper = buildUser({ id: 17, name: 'Asha Assets', email: 'asha@example.com', isOwner: false, groups: ['ERP Assets'] });
const acall = (method, path, opts = {}) => call(method, path, { user: keeper, ...opts });
const balanceOf = async (code) => (await db.all('chart_of_accounts', { account_code: code }))[0].current_balance;

test('assets: register, schedule, posting depreciation to the ledger, rebuild, disposal', async () => {
  expect(keeper.roleCode).toBe('ASSETS');
  expect((await acall('POST', '/assets', { body: { asset_name: 'Van' } })).status).toBe(400);
  expect((await acall('POST', '/assets', { body: { asset_name: 'Van', purchase_date: '2025-01-10', purchase_cost: 100, salvage_value: 100, useful_life_years: 1 } })).status).toBe(400);
  const c = await acall('POST', '/assets', { body: { asset_name: 'Service van', asset_category: 'Vehicles', purchase_date: '2025-01-10', purchase_cost: 12000, useful_life_years: 1, assigned_to: 'Team A' } });
  expect(c.status).toBe(201);
  expect(c.body.data.asset_code).toBe('FA-00001');
  const id = c.body.data.id;
  let a = (await acall('GET', `/assets/${id}`)).body.data;
  expect(a).toMatchObject({ net_book_value: 12000, depreciation_rate: 100, status: 'active', assigned_to: 'Team A' });
  expect(a.schedule).toHaveLength(12);
  expect(a.schedule[0]).toMatchObject({ period_date: '2025-02-01', depreciation_amount: 1000, net_book_value: 11000 });
  expect(a.schedule[11]).toMatchObject({ period_date: '2026-01-01', net_book_value: 0, accumulated_depreciation: 12000 });
  expect((await acall('GET', '/purchase/suppliers/list')).status).toBe(200);
  // Asset keepers do not post to the ledger or delete
  expect((await acall('POST', `/assets/${id}/depreciate`, { body: { period: '2025-03' } })).status).toBe(403);
  expect((await acall('POST', `/assets/${id}/dispose`, { body: { disposal_date: '2025-05-01' } })).status).toBe(403);
  expect((await acall('DELETE', `/assets/${id}`)).status).toBe(403);
  // Finance posts March: February comes with it, one journal entry
  expect((await call('POST', `/assets/${id}/depreciate`, { user: fin, body: { period: '2999-01' } })).status).toBe(400);
  const p = await call('POST', `/assets/${id}/depreciate`, { user: fin, body: { period: '2025-03' } });
  expect(p.status).toBe(200);
  expect(p.body.data).toMatchObject({ depreciation_amount: 2000, accumulated_depreciation: 2000, net_book_value: 10000, periods: 2, status: 'active' });
  const je = await db.get('journal_entries', p.body.data.journal_entry_id);
  expect(je).toMatchObject({ entry_type: 'depreciation', status: 'posted', total_debit: 2000, total_credit: 2000, entry_date: '2025-03-31' });
  expect(await balanceOf('6540')).toBe(2000);
  expect(await balanceOf('1224')).toBe(2000);
  expect((await call('POST', `/assets/${id}/depreciate`, { user: fin, body: { period: '2025-02' } })).status).toBe(400);
  const stats = (await acall('GET', '/assets/stats')).body.data;
  expect(stats.summary).toMatchObject({ total_assets: 1, total_cost: 12000, total_accum_dep: 2000, total_nbv: 10000 });
  expect(stats.upcoming_depreciation[0]).toMatchObject({ asset_id: id, period_date: '2025-04-01', depreciation_amount: 1000 });
  // Two years of life instead of one: the 22 months left spread the 10,000 left
  expect((await acall('PUT', `/assets/${id}`, { body: { useful_life_years: 2 } })).status).toBe(200);
  a = (await acall('GET', `/assets/${id}`)).body.data;
  expect(a.schedule).toHaveLength(24);
  expect(a.schedule[2]).toMatchObject({ period_date: '2025-04-01', depreciation_amount: 454.55 });
  expect(a.schedule[23]).toMatchObject({ period_date: '2027-01-01', accumulated_depreciation: 12000, net_book_value: 0 });
  expect((await acall('PUT', `/assets/${id}`, { body: { purchase_date: '2025-01-01' } })).status).toBe(400);
  expect((await call('DELETE', `/assets/${id}`, { user: fin })).status).toBe(400);
  // Sold for 11,000 with a book value of 10,000: gain 1,000
  expect((await call('POST', `/assets/${id}/dispose`, { user: fin, body: { disposal_date: '2025-02-15', disposal_amount: 11000 } })).status).toBe(400);
  const d = await call('POST', `/assets/${id}/dispose`, { user: fin, body: { disposal_date: '2025-04-20', disposal_amount: 11000, disposal_reason: 'Sold' } });
  expect(d.status).toBe(200);
  expect(d.body.data).toMatchObject({ book_value: 10000, proceeds: 11000, gain_loss: 1000 });
  expect(await balanceOf('4240')).toBe(1000);
  expect(await balanceOf('1112')).toBe(11000);
  expect(await balanceOf('1224')).toBe(0);
  a = (await acall('GET', `/assets/${id}`)).body.data;
  expect(a).toMatchObject({ status: 'disposed', disposal_gain_loss: 1000, net_book_value: 0 });
  expect(a.schedule).toHaveLength(2);
  expect((await call('POST', `/assets/${id}/dispose`, { user: fin, body: { disposal_date: '2025-04-21' } })).status).toBe(400);
  expect((await acall('PUT', `/assets/${id}`, { body: { asset_name: 'x' } })).status).toBe(400);
  const rep = (await acall('GET', '/assets/reports/depreciation', { query: { year: 2025 } }));
  expect(rep.status).toBe(200);
  expect(rep.body.data[0]).toMatchObject({ asset_code: 'FA-00001', year_depreciation: 2000, posted_periods: 2, total_periods: 2 });
});

test('assets: declining balance, bulk run, maintenance, permissions', async () => {
  const mk = async (body) => (await acall('POST', '/assets', { body: { purchase_date: '2025-01-05', ...body } })).body.data;
  const kit = await mk({ asset_name: 'Test kit', asset_category: 'Tools & Instruments', purchase_cost: 10000, useful_life_years: 4, depreciation_method: 'declining_balance' });
  const pc = await mk({ asset_name: 'Laptops', asset_category: 'Computer & IT Equipment', purchase_cost: 3600, useful_life_years: 3 });
  const s = (await acall('GET', `/assets/${kit.id}`)).body.data;
  expect(s.depreciation_rate).toBe(50);
  expect(s.schedule).toHaveLength(48);
  expect(s.schedule[0].depreciation_amount).toBe(416.67); // 10,000 × 50% ÷ 12
  expect(s.schedule[1].depreciation_amount).toBeLessThan(416.67);
  expect(s.schedule[47]).toMatchObject({ accumulated_depreciation: 10000, net_book_value: 0 });
  // One journal entry for both assets, February to April
  const b = await call('POST', '/assets/depreciation/bulk', { user: fin, body: { period: '2025-04' } });
  expect(b.status).toBe(200);
  expect(b.body.data).toMatchObject({ posted: 2, skipped: 0, periods: 6 });
  const lines = await db.all('journal_entry_lines', { entry_id: b.body.data.journal_entry_id });
  expect(lines).toHaveLength(4);
  expect(await balanceOf('6530')).toBe(300); // 3 × 100
  expect(await balanceOf('1223')).toBe(300);
  expect((await call('POST', '/assets/depreciation/bulk', { user: fin, body: { period: '2025-04' } })).body.data.posted).toBe(0);
  // Maintenance log
  expect((await acall('POST', `/assets/${pc.id}/maintenance`, { body: { maintenance_date: '2026-02-01', next_due_date: '2026-01-01' } })).status).toBe(400);
  const m = await acall('POST', `/assets/${pc.id}/maintenance`, { body: { maintenance_date: '2026-02-01', maintenance_type: 'corrective', description: 'Battery', cost: 350, next_due_date: '2027-02-01' } });
  expect(m.status).toBe(201);
  expect((await acall('GET', `/assets/${pc.id}/maintenance`)).body.data[0]).toMatchObject({ description: 'Battery', cost: 350 });
  expect((await acall('DELETE', `/assets/${kit.id}/maintenance/${m.body.data.id}`)).status).toBe(404);
  expect((await acall('DELETE', `/assets/${pc.id}/maintenance/${m.body.data.id}`)).status).toBe(200);
  expect((await acall('GET', '/assets', { query: { search: 'lapt' } })).body.data.map((x) => x.id)).toEqual([pc.id]);
  expect((await acall('GET', '/assets/categories')).body.data.map((x) => x.category)).toEqual(['Computer & IT Equipment', 'Tools & Instruments']);
  // An asset with nothing posted can be deleted by Finance
  const spare = await mk({ asset_name: 'Spare', purchase_cost: 500, useful_life_years: 2, purchase_date: today() });
  expect((await call('DELETE', `/assets/${spare.id}`, { user: fin })).status).toBe(200);
  expect(await db.all('asset_depreciation_schedule', { asset_id: spare.id })).toHaveLength(0);
  expect((await call('GET', '/assets', { user: seller })).status).toBe(403);
  expect((await call('GET', '/assets', { user: fin })).status).toBe(200);
  expect((await call('GET', '/search', { user: keeper, query: { q: 'test kit' } })).body.data.results.some((r) => r.type === 'asset')).toBe(true);
});

test('preview demo data: assets', async () => {
  const { seedDemoData } = require('../demoData');
  await seedDemoData(db);
  const stats = (await acall('GET', '/assets/stats')).body.data;
  expect(stats.summary).toMatchObject({ total_assets: 8, disposed_count: 1, warranty_expiring: 1 });
  expect(stats.upcoming_depreciation.length).toBeGreaterThan(0);
  expect(stats.upcoming_depreciation.every((r) => r.asset_id)).toBe(true);
  const sold = (await acall('GET', '/assets', { query: { status: 'disposed' } })).body.data[0];
  expect(sold).toMatchObject({ asset_name: 'Forklift 2.5 t (diesel)', disposal_amount: 9000 });
});

// ── Expense classification ───────────────────────────────────────────────────
const clerk = buildUser({ id: 18, name: 'Elena Expenses', email: 'elena@example.com', isOwner: false, groups: ['ERP Expenses'] });
const ecall = (method, path, opts = {}) => call(method, path, { user: clerk, ...opts });
const fcall2 = (method, path, opts = {}) => call(method, path, { user: fin, ...opts });

async function expenseSetup() {
  const cats = (await ecall('GET', '/expenses/lookups')).body.data.categories;
  const cat = (code) => cats.find((c) => c.code === code).id;
  const project = await db.insert('projects', { project_number: 'PROJ-0001', project_name: 'Marina Heights', status: 'active', approved_budget: 50000 });
  const emp = await db.insert('employees', { employee_code: 'EMP-00001', full_name: 'Ravi Kumar', designation: 'Technician', is_active: 1, employment_status: 'active' });
  const sup = await db.insert('suppliers', { supplier_code: 'SUP-00001', company_name: 'Gulf Manpower LLC', is_active: 1 });
  return { cat, project, emp, sup };
}

test('expenses: classification, maker-checker posting, VAT, payables, payments and void', async () => {
  expect(clerk.roleCode).toBe('EXPENSES');
  const { cat, project, emp, sup } = await expenseSetup();
  const d = today();
  const lk = (await ecall('GET', '/expenses/lookups')).body.data;
  expect(lk.classes.map((c) => c.name)).toEqual(['Assets', 'Liabilities', 'Direct Project Costs', 'Employee Expenses', 'HSE & Safety', 'Technical Training', 'Vehicle Expenses', 'Administrative Expenses']);
  expect(lk.can_approve).toBe(false);
  expect(lk.employees.map((e) => e.full_name)).toEqual(['Ravi Kumar']);
  // Rules: direct costs need a project, VAT only where it applies and at most 5%
  expect((await ecall('POST', '/expenses', { body: { expense_date: d, category_id: cat('DPC-MAN'), description: 'Installers', amount: 100 } })).body.message).toMatch(/choose the project/);
  expect((await ecall('POST', '/expenses', { body: { expense_date: d, category_id: cat('VEH-SALIK'), description: 'Salik', amount: 100, vat_amount: 5 } })).status).toBe(400);
  expect((await ecall('POST', '/expenses', { body: { expense_date: d, category_id: cat('VEH-FUEL'), description: 'Fuel', amount: 100, vat_amount: 6 } })).status).toBe(400);
  expect((await ecall('POST', '/expenses', { body: { expense_date: d, category_id: cat('LIA-VAT'), description: 'VAT Q3', amount: 100, payment_mode: 'credit', payee_name: 'FTA' } })).status).toBe(400);
  expect((await ecall('POST', '/expenses', { body: { expense_date: '2999-01-01', category_id: cat('VEH-FUEL'), description: 'Fuel', amount: 100 } })).status).toBe(400);

  // Fuel paid in cash: staff submit, Finance posts
  const fuel = await ecall('POST', '/expenses', { body: { expense_date: d, category_id: cat('VEH-FUEL'), description: 'Fuel van D 48213', amount: 100, vat_amount: 5, payee_name: 'ENOC', submit: true } });
  expect(fuel.status).toBe(201);
  expect(fuel.body.data).toMatchObject({ expense_no: 'EXV-00001', status: 'submitted' });
  expect((await ecall('POST', `/expenses/${fuel.body.data.id}/post`)).status).toBe(403);
  const posted = await fcall2('POST', `/expenses/${fuel.body.data.id}/post`);
  expect(posted.status).toBe(200);
  expect(await balanceOf('6951')).toBe(100);
  expect(await balanceOf('1161')).toBe(5);
  expect(await balanceOf('1112')).toBe(-105);
  expect((await ecall('PUT', `/expenses/${fuel.body.data.id}`, { body: { amount: 50 } })).status).toBe(400);
  expect((await ecall('DELETE', `/expenses/${fuel.body.data.id}`)).status).toBe(400);

  // Outsourced manpower on credit for a project: Accounts Payable
  const man = { expense_date: d, category_id: cat('DPC-MAN'), description: 'Installers, 4 men × 5 days', amount: 2000, vat_amount: 100, project_id: project.id, supplier_id: sup.id, invoice_no: 'GM-1001', payment_mode: 'credit' };
  const m = await ecall('POST', '/expenses', { body: man });
  expect(m.status).toBe(201);
  // The same invoice again is refused; the same payee and amount without an invoice needs a reason
  const dup = await ecall('POST', '/expenses', { body: { ...man, invoice_no: 'gm 1001' } });
  expect(dup.status).toBe(409);
  expect(dup.body.message).toMatch(/Duplicate: invoice gm 1001 from Gulf Manpower LLC is already recorded as EXV-00002/);
  const maybe = await ecall('POST', '/expenses', { body: { ...man, invoice_no: '' } });
  expect(maybe.status).toBe(409);
  expect(maybe.body.message).toMatch(/^Possible duplicate of EXV-00002/);
  const ok2 = await ecall('POST', '/expenses', { body: { ...man, invoice_no: '', duplicate_reason: 'Second crew, different week' } });
  expect(ok2.status).toBe(201);
  await ecall('DELETE', `/expenses/${ok2.body.data.id}`);
  // Staff see only their own entries
  expect((await ecall('GET', '/expenses')).body.data.length).toBe(2);
  await ecall('POST', `/expenses/${m.body.data.id}/submit`);
  // Finance sends it back, staff fix and resubmit, Finance posts
  expect((await fcall2('POST', `/expenses/${m.body.data.id}/reject`, { body: {} })).status).toBe(400);
  await fcall2('POST', `/expenses/${m.body.data.id}/reject`, { body: { reason: 'Attach the timesheet' } });
  expect((await ecall('PUT', `/expenses/${m.body.data.id}`, { body: { description: 'Installers, 4 men × 5 days (timesheet attached)' } })).status).toBe(200);
  await ecall('POST', `/expenses/${m.body.data.id}/submit`);
  expect((await fcall2('POST', `/expenses/${m.body.data.id}/post`)).status).toBe(200);
  expect(await balanceOf('5510')).toBe(2000);
  expect(await balanceOf('2110')).toBe(2100);
  let out = (await fcall2('GET', '/expenses/outstanding')).body.data;
  expect(out.summary).toMatchObject({ total: 2100, suppliers: 2100, count: 1 });
  expect(out.liabilities.find((l) => l.account_code === '2110').balance).toBe(2100);
  // Part payment by bank
  expect((await fcall2('POST', `/expenses/${m.body.data.id}/pay`, { body: { amount: 5000, payment_mode: 'bank' } })).status).toBe(400);
  const pay = await fcall2('POST', `/expenses/${m.body.data.id}/pay`, { body: { amount: 1000, payment_mode: 'bank', reference: 'TT-55' } });
  expect(pay.body.data).toMatchObject({ payment_no: 'EPY-00001', balance_due: 1100, payment_status: 'partial' });
  expect(await balanceOf('2110')).toBe(1100);
  expect(await balanceOf('1121')).toBe(-1000);
  out = (await fcall2('GET', '/expenses/outstanding')).body.data;
  expect(out.summary.total).toBe(1100);

  // Paid by an employee: owed back to them
  const visa = await ecall('POST', '/expenses', { body: { expense_date: d, category_id: cat('EMP-VISA'), description: 'Visa renewal', amount: 1500, employee_id: emp.id, payment_mode: 'employee', submit: true } });
  await fcall2('POST', `/expenses/${visa.body.data.id}/post`);
  expect(await balanceOf('2134')).toBe(1500);
  expect((await fcall2('GET', '/expenses/outstanding')).body.data.summary.employees).toBe(1500);

  // Void: reversing entries, the trail keeps every step
  const v = await fcall2('POST', `/expenses/${m.body.data.id}/void`, { body: { reason: 'Billed to the wrong project' } });
  expect(v.status).toBe(200);
  expect(await balanceOf('5510')).toBe(0);
  expect(await balanceOf('2110')).toBe(0);
  expect(await balanceOf('1121')).toBe(0);
  const detail = (await fcall2('GET', `/expenses/${m.body.data.id}`)).body.data;
  expect(detail.status).toBe('void');
  expect(detail.events.map((e) => e.action)).toEqual(['created', 'submitted', 'rejected', 'edited', 'submitted', 'posted', 'paid', 'voided']);
  expect(detail.journals.length).toBe(4); // expense, payment, and their reversals
  // The voided invoice number can be entered again
  expect((await ecall('POST', '/expenses', { body: man })).status).toBe(201);
});

test('expenses: assets, closed periods, reports, project profitability and categories', async () => {
  const { cat, project } = await expenseSetup();
  const d = today();
  const post = async (body) => {
    const r = await fcall2('POST', '/expenses', { body });
    expect(r.status).toBe(201);
    const p = await fcall2('POST', `/expenses/${r.body.data.id}/post`);
    expect(p.status).toBe(200);
    return { ...r.body.data, ...p.body.data };
  };
  // A laptop bought on the card is capitalised and added to the asset register
  expect((await fcall2('POST', '/expenses', { body: { expense_date: d, category_id: cat('AST-IT'), description: 'Laptop', amount: 4000, register_asset: 1 } })).status).toBe(400);
  const lap = await post({ expense_date: d, category_id: cat('AST-IT'), description: 'Engineering laptop', amount: 4000, vat_amount: 200, payment_mode: 'credit_card', register_asset: 1, useful_life_years: 3 });
  expect(lap.fixed_asset_id).toBeTruthy();
  expect((await db.get('fixed_assets', lap.fixed_asset_id))).toMatchObject({ asset_category: 'Computer & IT Equipment', purchase_cost: 4000 });
  expect(await balanceOf('1213')).toBe(4000);
  expect(await balanceOf('2170')).toBe(4200);
  // Paying the card is a liability payment, not an expense
  await post({ expense_date: d, category_id: cat('LIA-CC'), description: 'Card statement', amount: 4200, payment_mode: 'bank' });
  expect(await balanceOf('2170')).toBe(0);
  await post({ expense_date: d, category_id: cat('DPC-CON'), description: 'Anchors and welding rods', amount: 800, vat_amount: 40, project_id: project.id });
  await post({ expense_date: d, category_id: cat('HSE-HARN'), description: 'Full body harnesses (6)', amount: 1200, vat_amount: 60, project_id: project.id });
  await post({ expense_date: d, category_id: cat('ADM-RENT'), description: 'Office rent', amount: 10000, vat_amount: 500, payment_mode: 'bank' });
  await db.insert('project_invoices', { project_id: project.id, invoice_number: 'PI-1', invoice_amount: 15000, invoice_date: d, status: 'sent' });
  await db.insert('project_expenses', { project_id: project.id, expense_date: d, total_amount: 300, invoice_number: 'S-9' });
  // Cross-module duplicate: the site expense S-9 is already in the project
  const dupSite = await fcall2('POST', '/expenses', { body: { expense_date: d, category_id: cat('DPC-TRN'), description: 'Crane', amount: 300, project_id: project.id, invoice_no: 'S-9', payee_name: 'Crane Co' } });
  expect(dupSite.status).toBe(409);
  expect(dupSite.body.message).toMatch(/site expense/);

  const month = d.slice(0, 7);
  const pl = (await fcall2('GET', '/expenses/reports/profit-loss', { query: { month } })).body.data;
  expect(pl.direct_project_costs.month).toBe(800);
  expect(pl.overheads.map((g) => [g.name, g.month])).toEqual([['HSE & Safety', 1200], ['Administrative Expenses', 10000]]);
  expect(pl.total_overheads.month).toBe(11200);
  expect(pl.net_profit.month).toBe(-12000);
  const bs = (await fcall2('GET', '/expenses/reports/balance-sheet', { query: { month } })).body.data;
  expect(bs.is_balanced).toBe(true);
  expect(bs.assets.groups.map((g) => g.name)).toEqual(['Current Assets', 'Non-Current Assets']);
  const monthly = (await fcall2('GET', '/expenses/reports/monthly', { query: { year: d.slice(0, 4) } })).body.data;
  const m = Number(d.slice(5, 7)) - 1;
  expect(monthly.totals.direct.months[m]).toBe(800);
  expect(monthly.totals.overhead.months[m]).toBe(11200);
  expect(monthly.totals.asset.total).toBe(4000);
  expect(monthly.totals.liability.total).toBe(4200);
  expect(monthly.by_project[0]).toMatchObject({ project_number: 'PROJ-0001', direct: 800, overhead: 1200 });
  const pp = (await fcall2('GET', '/expenses/reports/projects')).body.data[0];
  expect(pp).toMatchObject({ project_number: 'PROJ-0001', invoiced: 15000, gross_profit: 13900, project_overheads: 1200, contribution: 12700 });
  expect(pp.direct_costs).toMatchObject({ classified: 800, site_expenses: 300, total: 1100 });
  // Reports and outstanding are Finance only
  expect((await ecall('GET', '/expenses/reports/profit-loss')).status).toBe(403);
  expect((await ecall('GET', '/expenses/outstanding')).status).toBe(403);

  // A closed month takes no postings
  const [period] = await db.all('fiscal_periods', { fiscal_year: d.slice(0, 4), period_no: Number(d.slice(5, 7)) });
  await db.update('fiscal_periods', period.id, { status: 'closed' });
  const late = await fcall2('POST', '/expenses', { body: { expense_date: d, category_id: cat('ADM-STAT'), description: 'Paper', amount: 50 } });
  expect((await fcall2('POST', `/expenses/${late.body.data.id}/post`)).body.message).toMatch(/is closed/);

  // Categories: Finance adds one; the account must fit the class
  expect((await fcall2('POST', '/expenses/categories', { body: { class_code: 'HSE', name: 'Fire extinguishers', account_code: '1213' } })).status).toBe(400);
  expect((await fcall2('POST', '/expenses/categories', { body: { class_code: 'DIRECT', name: 'Scaffolding hire', account_code: '6660' } })).status).toBe(400);
  const nc = await fcall2('POST', '/expenses/categories', { body: { class_code: 'HSE', name: 'Fire extinguishers', account_code: '6810' } });
  expect(nc.status).toBe(201);
  expect((await ecall('POST', '/expenses/categories', { body: { class_code: 'HSE', name: 'X', account_code: '6810' } })).status).toBe(403);
  const cats = (await ecall('GET', '/expenses/categories')).body.data;
  expect(cats.classes.find((c) => c.code === 'HSE').categories.map((c) => c.name)).toContain('Fire extinguishers');
});

test('preview demo data: expenses', async () => {
  const { seedDemoData } = require('../demoData');
  await seedDemoData(db);
  const list = (await fcall2('GET', '/expenses')).body;
  expect(list.data.length).toBeGreaterThan(30);
  expect(list.data.every((e) => e.status === 'posted' || e.status === 'submitted')).toBe(true);
  expect(list.summary.awaiting_approval).toBe(2);
  expect(list.summary.direct).toBeGreaterThan(0);
  const out = (await fcall2('GET', '/expenses/outstanding')).body.data;
  expect(out.items.length).toBeGreaterThan(0);
  const month = today().slice(0, 7);
  const pnl = (await fcall2('GET', '/expenses/reports/profit-loss', { query: { month } })).body.data;
  expect(pnl.direct_project_costs.ytd).toBeGreaterThan(0);
  expect(pnl.overheads.map((g) => g.code)).toEqual(expect.arrayContaining(['EMP', 'HSE', 'TRAIN', 'VEH', 'ADMIN']));
  const bs = (await fcall2('GET', '/expenses/reports/balance-sheet', { query: { month } })).body.data;
  expect(bs.is_balanced).toBe(true);
  const proj = (await fcall2('GET', '/expenses/reports/projects')).body;
  expect(proj.data.some((p) => p.direct_costs.classified > 0)).toBe(true);
  const monthly = (await fcall2('GET', '/expenses/reports/monthly', { query: { year: today().slice(0, 4) } })).body.data;
  expect(monthly.classes.find((c) => c.code === 'ADMIN').total).toBeGreaterThan(0);
});

// ── Visa tracking ────────────────────────────────────────────────────────────
test('visa tracking: SL per year, passport duplicates, steps, auto completion, salary for payroll only', async () => {
  const d = today();
  const yr = Number(d.slice(0, 4));
  expect((await call('POST', '/hr/visa-tracking', { body: { full_name: 'Ravi Kumar' } })).status).toBe(400);
  const a = await call('POST', '/hr/visa-tracking', { body: { full_name: 'Ravi Kumar', passport_no: 'p 1234567', nationality: 'India', job_title: 'Lift Technician', basic_contract: 2500, allowance_contract: 1000 } });
  expect(a.status).toBe(201);
  expect(a.body.data).toMatchObject({ file_no: 'VT-00001', sl_no: 1, visa_year: yr });
  const b = await call('POST', '/hr/visa-tracking', { body: { full_name: 'Joel Cruz', passport_no: 'P7654321', visa_type: 'transfer' } });
  expect(b.body.data.sl_no).toBe(2);
  // Same passport while the first record is open
  const dup = await call('POST', '/hr/visa-tracking', { body: { full_name: 'Ravi K', passport_no: 'P1234567' } });
  expect(dup.status).toBe(409);
  expect(dup.body.message).toMatch(/VT-00001/);

  // A new visa has no cancellation document; a transfer does
  const one = (await call('GET', `/hr/visa-tracking/${a.body.data.id}`)).body.data;
  expect(one.steps.find((s) => s.key === 'cancel_doc').status).toBe('na');
  expect(one).toMatchObject({ basic_contract: 2500, allowance_contract: 1000, steps_done: 0, steps_total: 17, next_step: 'JIZOKU Offer' });
  const two = (await call('GET', `/hr/visa-tracking/${b.body.data.id}`)).body.data;
  expect(two.steps_total).toBe(18);

  // HR Staff work the steps but do not see the contract salary
  const id = a.body.data.id;
  const step = (key, body, user = staff) => call('PATCH', `/hr/visa-tracking/${id}/steps/${key}`, { body, user });
  expect((await step('entry', { status: 'done' })).status).toBe(400);
  expect((await step('labour_fee', { status: 'done', date: '2999-01-01' })).status).toBe(400);
  expect((await step('labour_fee', { status: 'done', amount: -5 })).status).toBe(400);
  const fee = await step('labour_fee', { status: 'done', amount: 3450, note: 'Paid by card' });
  expect(fee.status).toBe(200);
  expect(fee.body.message).toBe('Ravi Kumar: Labour Fee paid');
  const asStaff = (await call('GET', '/hr/visa-tracking', { user: staff })).body;
  expect(asStaff.sees_salary).toBe(false);
  expect(asStaff.data.find((r) => r.id === id)).toMatchObject({ basic_contract: null, cost_total: 3450 });
  expect(asStaff.data.find((r) => r.id === id).steps.find((s) => s.key === 'labour_fee')).toMatchObject({ status: 'done', date: d, amount: 3450, note: 'Paid by card' });
  expect((await call('PUT', `/hr/visa-tracking/${id}`, { body: { basic_contract: 9999 }, user: staff })).status).toBe(200);
  expect((await db.all('visa_tracker_salaries'))[0].basic_contract).toBe(2500);
  expect((await call('GET', '/hr/visa-tracking', { user: fin })).status).toBe(403);

  // Entry permit issued 50 days ago without entry: flagged
  const issued = new Date(`${d}T00:00:00`); issued.setDate(issued.getDate() - 50);
  const iso = `${issued.getFullYear()}-${String(issued.getMonth() + 1).padStart(2, '0')}-${String(issued.getDate()).padStart(2, '0')}`;
  await step('entry_permit', { status: 'done', date: iso, ref: 'EP-778', amount: 1200 });
  let list = (await call('GET', '/hr/visa-tracking')).body;
  expect(list.data.find((r) => r.id === id).alerts[0]).toBe('Entry permit expires in 10 day(s)');
  expect(list.summary).toMatchObject({ total: 2, in_progress: 2, alerts: 1, awaiting_entry: 1 });

  // Employee link: the Emirates ID number is copied to the employee
  const emp = await addEmployee({ full_name: 'Ravi Kumar' });
  await call('PUT', `/hr/visa-tracking/${id}`, { body: { employee_id: emp.id } });
  // Every step done or N/A completes the record; reopening one puts it back
  for (const s of one.steps.filter((x) => x.status !== 'na' && !['labour_fee', 'entry_permit'].includes(x.key))) {
    const r = await step(s.key, { status: s.key === 'welcome_kit' ? 'na' : 'done', date: d, ...(s.key === 'eid_status' ? { ref: '784-1990-1234567-1' } : {}) });
    expect(r.status).toBe(200);
  }
  let rec = (await call('GET', `/hr/visa-tracking/${id}`)).body.data;
  expect(rec).toMatchObject({ status: 'completed', progress: 100, alerts: [] });
  expect(rec.completed_at).toBeTruthy();
  expect((await db.get('employees', emp.id)).emirates_id).toBe('784-1990-1234567-1');
  await step('medical_ins', { status: 'in_progress' });
  rec = (await call('GET', `/hr/visa-tracking/${id}`)).body.data;
  expect(rec).toMatchObject({ status: 'in_progress', next_step: 'Medical Insurance', completed_at: null });

  // On hold / cancelled need a reason; a cancelled record frees the passport
  expect((await call('PUT', `/hr/visa-tracking/${b.body.data.id}`, { body: { status: 'cancelled' } })).status).toBe(400);
  expect((await call('PUT', `/hr/visa-tracking/${b.body.data.id}`, { body: { status: 'cancelled', status_reason: 'Candidate declined' } })).status).toBe(200);
  expect((await call('PATCH', `/hr/visa-tracking/${b.body.data.id}/steps/medical`, { body: { status: 'done' } })).status).toBe(400);
  expect((await call('POST', '/hr/visa-tracking', { body: { full_name: 'Joel Cruz', passport_no: 'P7654321' } })).status).toBe(201);
  // Filters
  list = (await call('GET', '/hr/visa-tracking', { query: { step: 'medical_ins' } })).body;
  expect(list.data.map((r) => r.full_name)).toEqual(['Ravi Kumar', 'Joel Cruz']);
  list = (await call('GET', '/hr/visa-tracking', { query: { status: 'cancelled' } })).body;
  expect(list.data).toHaveLength(1);
  expect(list.summary.pending_by_step.find((s) => s.key === 'jizoku_offer').count).toBe(1);
  // Delete (with its salary row)
  expect((await call('DELETE', `/hr/visa-tracking/${id}`)).status).toBe(200);
  expect(await db.all('visa_tracker_salaries')).toHaveLength(0);
});

test('preview demo data: visa tracking', async () => {
  const { seedDemoData } = require('../demoData');
  await seedDemoData(db);
  const all = (await call('GET', '/hr/visa-tracking', { query: { status: '' } })).body;
  expect(all.data).toHaveLength(6);
  expect(all.summary).toMatchObject({ completed: 1, on_hold: 1, alerts: 1, eid_pending: 1 });
  expect(all.data.find((r) => r.full_name === 'Imran Shah').alerts[0]).toMatch(/Entry permit expires in 12 day/);
});

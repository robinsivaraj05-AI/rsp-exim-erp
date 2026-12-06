import axios from 'axios';
import { createMemoryStore } from '../store/memoryStore';
import { makeDb } from '../core';
import { dispatch } from '../router';
import { buildUser } from '../session';
import { createSharePointAdapter } from '../adapter';
import { calcEmployee, calcGratuity } from '../handlers/hr';

const manager = buildUser({ id: 7, name: 'Hana Manager', email: 'hana@example.com', isOwner: false, groups: ['ERP HR Managers'] });
const staff = buildUser({ id: 8, name: 'Sam Staff', email: 'sam@example.com', isOwner: false, groups: ['ERP HR Staff'] });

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
  expect(paid.body.data).toMatchObject({ total_net: 4916.67, employee_count: 1 });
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
  expect((await call('GET', '/sales/orders')).status).toBe(404);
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

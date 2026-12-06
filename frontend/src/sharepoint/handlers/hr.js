// Port of backend/src/controllers/hrController.js for SharePoint mode.
// Same routes, same rules, same response shapes — the data lives in
// SharePoint lists instead of MySQL.
import {
  ok, created, fail, paginate, like, num, round2, sum, byId, parallel,
  nowIso, today, currentYear, dateRange, dayOfWeek, monthsBetween, daysBetween, toDate,
} from '../core';
import { postPayrollJournal } from './ledger';

const STANDARD_WORK_HOURS = 9;

// dept_name as in the SQL join; department_name is what EmployeesPage reads
const withDept = (emp, depts) => {
  const name = depts.get(emp.department_id)?.dept_name ?? null;
  return { ...emp, dept_name: name, department_name: name };
};

// ── Employees ───────────────────────────────────────────────────────────────
async function getEmployees({ db, query }) {
  const { search = '', dept = '', status = 'active', page = 1, limit = 20 } = query;
  const where = {};
  if (dept) where.department_id = dept;
  if (status === 'active') where.is_active = 1;
  if (status === 'inactive') where.is_active = 0;
  let rows = await db.all('employees', where, { orderBy: 'full_name' });
  if (search) rows = rows.filter((e) => [e.employee_code, e.full_name, e.email, e.designation].some((v) => like(v, search)));
  const depts = await db.departments();
  return ok(paginate(rows.map((e) => withDept(e, depts)), page, limit));
}

async function getEmployeeById({ db, params }) {
  const emp = await db.get('employees', params.id);
  if (!emp) fail(404, 'Employee not found');
  const depts = await db.departments();
  const types = byId(await db.all('leave_types'));
  const balances = (await db.all('leave_balances', { employee_id: emp.id, year: currentYear() }))
    .filter((b) => types.has(b.leave_type_id))
    .map((b) => ({ ...b, leave_type_name: types.get(b.leave_type_id).name }));
  return ok({ ...withDept(emp, depts), leave_balances: balances });
}

const EMP_FIELDS = ['full_name', 'arabic_name', 'email', 'phone', 'mobile', 'nationality', 'date_of_birth', 'gender', 'marital_status', 'department_id', 'designation', 'employment_type', 'basic_salary', 'housing_allowance', 'transport_allowance', 'other_allowance', 'passport_no', 'passport_expiry', 'visa_no', 'visa_expiry', 'emirates_id', 'emirates_id_expiry', 'bank_name', 'bank_account', 'iban', 'address', 'city', 'country_code', 'notes'];

async function createEmployee({ db, body, user }) {
  const { full_name, hire_date } = body;
  if (!full_name || !hire_date) fail(400, 'Full name and hire date are required');
  const employee_code = await db.docNumber('EMP');
  const values = { employee_code, hire_date, currency_code: body.currency_code || 'AED', created_by: user.id, created_at: nowIso(), updated_at: nowIso() };
  for (const f of EMP_FIELDS) if (body[f] !== undefined && body[f] !== '') values[f] = body[f];
  values.employment_type = body.employment_type || 'full_time';
  const emp = await db.insert('employees', values);
  const leaveTypes = await db.all('leave_types', { is_active: 1 });
  await parallel(leaveTypes, (lt) => db.insert('leave_balances', { employee_id: emp.id, leave_type_id: lt.id, year: currentYear(), entitled_days: lt.days_per_year }));
  await db.audit(user, { action: 'create', module: 'employees', recordId: emp.id, newValues: { employee_code, full_name } });
  return created(ok({ id: emp.id, employee_code }, 'Employee created'));
}

async function updateEmployee({ db, params, body }) {
  const patch = { updated_at: nowIso() };
  // The original UPDATE writes every column; blanks clear the value
  for (const f of EMP_FIELDS) patch[f] = body[f] === undefined ? null : body[f];
  for (const f of ['date_of_birth', 'department_id', 'passport_expiry', 'visa_expiry', 'emirates_id_expiry']) if (!body[f]) patch[f] = null;
  patch.is_active = body.is_active !== undefined ? body.is_active : 1;
  await db.update('employees', params.id, patch);
  return ok(null, 'Employee updated');
}

// ── Leave ───────────────────────────────────────────────────────────────────
async function getLeaveRequests({ db, query }) {
  const { employee_id = '', status = '', page = 1, limit = 20 } = query;
  const where = {};
  if (employee_id) where.employee_id = employee_id;
  if (status) where.status = status;
  const rows = await db.all('leave_requests', where, { orderBy: 'created_at', desc: true });
  const [emps, types, users] = await Promise.all([db.all('employees').then(byId), db.all('leave_types').then(byId), db.userNames()]);
  const out = rows.map((lr) => ({
    ...lr,
    employee_name: emps.get(lr.employee_id)?.full_name ?? null,
    employee_code: emps.get(lr.employee_id)?.employee_code ?? null,
    leave_type_name: types.get(lr.leave_type_id)?.name ?? null,
    approved_by_name: lr.approved_by ? users.get(lr.approved_by) ?? null : null,
  }));
  return ok(paginate(out, page, limit));
}

async function weekendDays(db) {
  const cfg = await db.one('payroll_config', { config_key: 'weekend_days' }).catch(() => null);
  return (cfg?.config_value || '0,6').split(',').map(Number);
}

// Create or delete the attendance rows of an approved leave
async function syncLeaveAttendance(db, lr, attCode, action, weekend) {
  if (action === 'delete') {
    await db.removeWhere('attendance', { leave_request_id: lr.id });
    return;
  }
  const days = dateRange(lr.start_date, lr.end_date).filter((d) => !weekend.includes(dayOfWeek(d)));
  if (!days.length) return;
  const months = monthsBetween(days[0], days[days.length - 1]);
  const existing = await db.all('attendance', { employee_id: lr.employee_id, month: months });
  const byDate = new Map(existing.map((a) => [a.attendance_date, a]));
  const notes = `Auto: Leave #${lr.request_number}`;
  await parallel(days, async (d) => {
    const ex = byDate.get(d);
    if (ex && ex.leave_request_id && ex.leave_request_id !== lr.id) return; // locked by another leave
    if (ex) await db.update('attendance', ex.id, { status: attCode, leave_request_id: lr.id, notes });
    else await db.insert('attendance', { employee_id: lr.employee_id, attendance_date: d, month: d.slice(0, 7), status: attCode, leave_request_id: lr.id, notes });
  });
}

const leaveDays = (start, end) => daysBetween(start, end) + 1;

async function createLeaveRequest({ db, body }) {
  const { employee_id, leave_type_id, start_date, end_date, reason } = body;
  if (!employee_id || !leave_type_id || !start_date || !end_date) fail(400, 'Employee, leave type, start and end dates are required');
  const request_number = await db.docNumber('LVE');
  const days = leaveDays(start_date, end_date);
  const rec = await db.insert('leave_requests', { request_number, employee_id, leave_type_id, start_date, end_date, days_requested: days, reason: reason || null, status: 'pending', created_at: nowIso() });
  return created(ok({ id: rec.id, request_number, days_requested: days }, 'Leave request submitted'));
}

async function editLeaveRequest({ db, params, body }) {
  const lr = await db.get('leave_requests', params.id);
  if (!lr) fail(404, 'Leave request not found');
  if (lr.status === 'approved') fail(400, 'Cannot edit an approved leave. Reject it first, then re-submit.');
  if (lr.status === 'cancelled') fail(400, 'Cannot edit a cancelled leave.');
  const start = body.start_date || lr.start_date;
  const end = body.end_date || lr.end_date;
  const days = leaveDays(start, end);
  await db.update('leave_requests', lr.id, { leave_type_id: body.leave_type_id || lr.leave_type_id, start_date: start, end_date: end, days_requested: days, reason: body.reason ?? lr.reason });
  return ok({ days_requested: days }, 'Leave request updated');
}

async function deleteLeaveRequest({ db, params }) {
  const lr = await db.get('leave_requests', params.id);
  if (!lr) fail(404, 'Leave request not found');
  if (lr.status === 'paid') fail(400, 'Cannot delete a paid leave.');
  if (lr.status === 'approved') await syncLeaveAttendance(db, lr, null, 'delete');
  await db.remove('leave_requests', lr.id);
  return ok(null, 'Leave request deleted');
}

async function resyncLeaveAttendance({ db }) {
  const approved = await db.all('leave_requests', { status: 'approved' });
  const types = byId(await db.all('leave_types'));
  const weekend = await weekendDays(db);
  let synced = 0;
  for (const lr of approved) {
    if (!types.has(lr.leave_type_id)) continue;
    await syncLeaveAttendance(db, lr, types.get(lr.leave_type_id).attendance_code || 'AL', 'create', weekend);
    synced++;
  }
  return ok({ synced }, `Re-synced ${synced} approved leave(s) to attendance`);
}

async function actionLeaveRequest({ db, params, body, user }) {
  const { action, rejection_reason } = body;
  const lr = await db.get('leave_requests', params.id);
  const lt = lr && await db.get('leave_types', lr.leave_type_id);
  if (!lr || !lt) fail(404, 'Leave request not found');
  const newStatus = action === 'approve' ? 'approved' : 'rejected';
  await db.update('leave_requests', lr.id, { status: newStatus, approved_by: user.id, approved_at: nowIso(), rejection_reason: rejection_reason || null });
  if (action === 'approve') {
    await syncLeaveAttendance(db, lr, lt.attendance_code || 'AL', 'create', await weekendDays(db));
    const bal = await db.one('leave_balances', { employee_id: lr.employee_id, leave_type_id: lr.leave_type_id, year: currentYear() });
    if (bal) await db.update('leave_balances', bal.id, { used_days: num(bal.used_days) + num(lr.days_requested) });
  } else if (action === 'reject' && lr.status === 'approved') {
    await syncLeaveAttendance(db, lr, null, 'delete');
  }
  return ok(null, `Leave request ${newStatus}${action === 'approve' ? ' — attendance auto-updated' : ''}`);
}

async function getLeaveTypes({ db }) {
  return ok(await db.all('leave_types', { is_active: 1 }, { orderBy: 'name' }));
}

// ── Attendance ──────────────────────────────────────────────────────────────
async function getAttendance({ db, query }) {
  const { employee_id = '', month = '', date = '', page = 1, limit = 50 } = query;
  const where = {};
  if (employee_id) where.employee_id = employee_id;
  if (date) { where.month = String(date).slice(0, 7); where.attendance_date = date; }
  else if (month) where.month = month;
  const rows = await db.all('attendance', where, { orderBy: 'attendance_date', desc: true });
  const emps = byId(await db.all('employees'));
  const out = rows.map((a) => ({ ...a, employee_name: emps.get(a.employee_id)?.full_name ?? null, employee_code: emps.get(a.employee_id)?.employee_code ?? null }));
  return ok(paginate(out, page, limit));
}

function otFromTimes(check_in, check_out) {
  if (!check_in || !check_out) return { ot: 0, hours: 0 };
  const [inH, inM] = check_in.split(':').map(Number);
  const [outH, outM] = check_out.split(':').map(Number);
  const mins = (outH * 60 + outM) - (inH * 60 + inM);
  if (mins <= 0) return { ot: 0, hours: 0 };
  const hours = mins / 60;
  return { ot: Math.max(0, parseFloat((hours - STANDARD_WORK_HOURS).toFixed(2))), hours };
}

const attKey = (employee_id, attendance_date) => ({ employee_id, month: String(attendance_date).slice(0, 7), attendance_date });

async function markAttendance({ db, body }) {
  const { employee_id, attendance_date, check_in, check_out, status = 'present', notes } = body;
  const existing = await db.one('attendance', attKey(employee_id, attendance_date));
  if (existing?.leave_request_id) fail(403, 'This date is locked by an approved leave. To change it, modify the leave request in Leave Management.');
  const { ot, hours } = otFromTimes(check_in, check_out);
  const values = { check_in: check_in || null, check_out: check_out || null, status, overtime_hrs: ot, notes: notes || null };
  if (existing) await db.update('attendance', existing.id, values);
  else await db.insert('attendance', { ...attKey(employee_id, attendance_date), ...values });
  return ok({ ot_hours: ot, hours_worked: parseFloat(hours.toFixed(2)) }, 'Attendance recorded');
}

async function bulkMarkAttendance({ db, body }) {
  const { records = [] } = body;
  if (!records.length) fail(400, 'No records provided');
  // Load the affected months once instead of one query per record
  const months = [...new Set(records.map((r) => String(r.attendance_date).slice(0, 7)))];
  const empIds = [...new Set(records.map((r) => Number(r.employee_id)))];
  const existing = await db.all('attendance', { month: months, employee_id: empIds });
  const map = new Map(existing.map((a) => [`${a.employee_id}|${a.attendance_date}`, a]));
  let skipped = 0;
  const work = [];
  for (const rec of records) {
    const ex = map.get(`${Number(rec.employee_id)}|${rec.attendance_date}`);
    if (ex?.leave_request_id) { skipped++; continue; }
    let ot = rec.overtime_hrs != null ? parseFloat(rec.overtime_hrs) : 0;
    if (rec.check_in && rec.check_out && rec.overtime_hrs == null) ot = otFromTimes(rec.check_in, rec.check_out).ot;
    const values = { check_in: rec.check_in || null, check_out: rec.check_out || null, status: rec.status || 'present', overtime_hrs: ot, notes: rec.notes || null };
    work.push(ex ? () => db.update('attendance', ex.id, values) : () => db.insert('attendance', { ...attKey(rec.employee_id, rec.attendance_date), ...values }));
  }
  await parallel(work, (fn) => fn());
  const saved = records.length - skipped;
  return ok({ count: saved, skipped }, `${saved} records saved${skipped ? `, ${skipped} leave-locked dates skipped` : ''}`);
}

async function clearAttendanceBulk({ db, body }) {
  const { records = [] } = body;
  if (!records.length) fail(400, 'No records');
  const months = [...new Set(records.map((r) => String(r.attendance_date).slice(0, 7)))];
  const existing = await db.all('attendance', { month: months });
  const wanted = new Set(records.map((r) => `${Number(r.employee_id)}|${r.attendance_date}`));
  const del = existing.filter((a) => wanted.has(`${a.employee_id}|${a.attendance_date}`));
  await parallel(del, (a) => db.remove('attendance', a.id));
  return ok({ count: records.length }, `${records.length} records cleared`);
}

async function getAttendanceCodes({ db }) {
  return ok(await db.all('attendance_codes', { is_active: 1 }, { orderBy: ['sort_order', 'code'] }));
}

async function getAttendanceMonthView({ db, query }) {
  const { month, dept } = query;
  if (!month) fail(400, 'month parameter required (YYYY-MM)');
  const where = { is_active: 1 };
  if (dept) where.department_id = dept;
  const [emps, depts, attendance, codes] = await Promise.all([
    db.all('employees', where, { orderBy: 'full_name' }),
    db.all('departments', {}, { orderBy: 'dept_name' }),
    db.all('attendance', { month }, { orderBy: ['employee_id', 'attendance_date'] }),
    db.all('attendance_codes', { is_active: 1 }, { orderBy: 'sort_order' }),
  ]);
  const dmap = byId(depts);
  const employees = emps.map((e) => ({
    id: e.id, employee_code: e.employee_code, full_name: e.full_name, designation: e.designation,
    basic_salary: e.basic_salary, housing_allowance: e.housing_allowance, transport_allowance: e.transport_allowance,
    other_allowance: e.other_allowance, dept_name: dmap.get(e.department_id)?.dept_name ?? null,
    department_id: dmap.has(e.department_id) ? e.department_id : null,
  }));
  const att = attendance.map(({ employee_id, attendance_date, status, check_in, check_out, overtime_hrs, notes, leave_request_id }) =>
    ({ employee_id, attendance_date, status, check_in, check_out, overtime_hrs, notes, leave_request_id }));
  return ok({ employees, attendance: att, codes, departments: depts.map((d) => ({ id: d.id, dept_name: d.dept_name })) });
}

// ── Overtime ────────────────────────────────────────────────────────────────
async function getOvertimeRecords({ db, query }) {
  const { month } = query;
  if (!month) fail(400, 'month required');
  const [rows, emps, depts] = await Promise.all([db.all('overtime_records', { month }), db.all('employees').then(byId), db.departments()]);
  const out = rows.filter((o) => emps.has(o.employee_id)).map((o) => {
    const e = emps.get(o.employee_id);
    return { ...o, full_name: e.full_name, employee_code: e.employee_code, dept_name: depts.get(e.department_id)?.dept_name ?? null };
  });
  out.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)) || String(a.record_date).localeCompare(String(b.record_date)));
  return ok(out);
}

async function upsertOvertimeRecord({ db, body, user }) {
  const { employee_id, record_date, normal_hours = 9, actual_hours, ot_hours, ot_rate = 1.5, notes } = body;
  if (!employee_id || !record_date) fail(400, 'employee_id and record_date required');
  const otHrs = num(ot_hours), actHrs = num(actual_hours);
  const emp = await db.get('employees', employee_id);
  const hourlyRate = emp ? num(emp.basic_salary) / 26 / 9 : 0;
  const otAmount = round2(otHrs * hourlyRate * parseFloat(ot_rate));
  const update = { actual_hours: actHrs, ot_hours: otHrs, ot_rate: parseFloat(ot_rate), ot_amount: otAmount, notes: notes || null, updated_at: nowIso() };
  await db.upsert('overtime_records', { employee_id, record_date, month: String(record_date).slice(0, 7) },
    { ...update, normal_hours: parseFloat(normal_hours), status: 'pending', created_by: user?.id || null, created_at: nowIso() }, update);
  return ok({ ot_amount: otAmount }, 'OT record saved');
}

async function approveOvertimeRecord({ db, params, body }) {
  const { status } = body;
  if (!['approved', 'rejected'].includes(status)) fail(400, 'status must be approved or rejected');
  await db.update('overtime_records', params.id, { status, updated_at: nowIso() });
  return ok(null, `OT record ${status}`);
}

// ── Payroll ─────────────────────────────────────────────────────────────────
async function loadPayrollCfg(db) {
  const rows = await db.all('payroll_config');
  return Object.fromEntries(rows.map((r) => [r.config_key, r.config_value]));
}

async function codeMapOf(db) {
  const rows = await db.all('attendance_codes', { is_active: 1 });
  return Object.fromEntries(rows.map((c) => [c.code, c]));
}

// Attendance and approved overtime for a date range, grouped by employee
async function loadPeriodData(db, start, end) {
  const months = monthsBetween(start, end);
  const [att, ot] = await Promise.all([db.all('attendance', { month: months }), db.all('overtime_records', { month: months, status: 'approved' })]);
  const inRange = (d) => d >= start && d <= end;
  const group = (rows, dateCol) => {
    const m = new Map();
    for (const r of rows) if (inRange(r[dateCol])) { if (!m.has(r.employee_id)) m.set(r.employee_id, []); m.get(r.employee_id).push(r); }
    return m;
  };
  return { attByEmp: group(att, 'attendance_date'), otByEmp: group(ot, 'record_date') };
}

// Same calculation as _calcEmployee in hrController.js
export function calcEmployee(emp, start_date, end_date, cfg, codeMap, attRows = [], otRows = []) {
  const prorBasis = parseInt(cfg.proration_basis || 30, 10);
  const workHrsDay = parseFloat(cfg.working_hours_day || 9);
  const otRate = parseFloat(cfg.ot_rate_normal || 1.5);
  const weekend = (cfg.weekend_days || '0,6').split(',').map(Number);
  const attMap = Object.fromEntries(attRows.map((a) => [a.attendance_date, a]));

  let presentDays = 0, absentDays = 0, paidLeaveDays = 0, unpaidDays = 0, woDays = 0, holidayDays = 0, attOtHrs = 0;
  for (const d of dateRange(start_date, end_date)) {
    const att = attMap[d];
    if (att) {
      const c = codeMap[att.status] || {};
      if (c.is_work_day) presentDays++;
      else if (att.status === 'NH' || c.is_holiday) holidayDays++;
      else if (att.status === 'WO' || att.status === 'CO') woDays++;
      else if (c.is_leave) { if (c.is_paid !== 0) paidLeaveDays++; else unpaidDays++; }
      else if (!c.is_paid) unpaidDays++;
      else woDays++;
      attOtHrs += num(att.overtime_hrs);
    } else if (weekend.includes(dayOfWeek(d))) woDays++;
    else absentDays++;
  }

  const formalOtHrs = sum(otRows, 'ot_hours');
  const formalOtAmount = sum(otRows, 'ot_amount');
  const totalOtHrs = formalOtHrs > 0 ? formalOtHrs : attOtHrs;

  const basic = num(emp.basic_salary), housing = num(emp.housing_allowance), transport = num(emp.transport_allowance), other = num(emp.other_allowance);
  const monthGross = basic + housing + transport + other;
  const dailyRate = monthGross / prorBasis;
  const hourlyRate = basic / prorBasis / workHrsDay;
  let otAmount = formalOtAmount;
  if (otAmount === 0 && totalOtHrs > 0) otAmount = round2(totalOtHrs * hourlyRate * otRate);

  const absentDeduction = round2((absentDays + unpaidDays) * dailyRate);
  const grossSalary = round2(monthGross + otAmount);
  const netSalary = round2(grossSalary - absentDeduction);
  const tracked = presentDays + woDays + holidayDays + paidLeaveDays + absentDays + unpaidDays;
  const attPct = tracked > 0 ? Math.round((presentDays / tracked) * 100) : 0;
  return { basic, housing, transport, other, otAmount, totalOtHrs: round2(totalOtHrs), presentDays, absentDays, paidLeaveDays, unpaidDays, woDays, holidayDays, grossSalary, absentDeduction, netSalary, attPct };
}

// Build the entries of a period for all active employees
async function buildEntries(db, periodId, start, end) {
  const [cfg, codeMap, employees, { attByEmp, otByEmp }] = await Promise.all([
    loadPayrollCfg(db), codeMapOf(db), db.all('employees', { is_active: 1 }), loadPeriodData(db, start, end),
  ]);
  let totalBasic = 0, totalAllowance = 0, totalNet = 0;
  await parallel(employees, async (emp) => {
    const c = calcEmployee(emp, start, end, cfg, codeMap, attByEmp.get(emp.id), otByEmp.get(emp.id));
    await db.insert('payroll_entries', {
      period_id: periodId, employee_id: emp.id, basic_salary: c.basic, housing_allowance: c.housing,
      transport_allowance: c.transport, other_allowance: c.other, overtime_amount: c.otAmount, ot_hours: c.totalOtHrs,
      present_days: c.presentDays, absent_days: c.absentDays, paid_leave_days: c.paidLeaveDays, unpaid_days: c.unpaidDays,
      gross_salary: c.grossSalary, absent_deduction: c.absentDeduction, total_deductions: c.absentDeduction,
      net_salary: c.netSalary, attendance_pct: c.attPct, proration_method: cfg.proration_method || '30day',
    });
    totalBasic += c.basic; totalAllowance += c.housing + c.transport + c.other; totalNet += c.netSalary;
  });
  return { count: employees.length, totalBasic: round2(totalBasic), totalAllowance: round2(totalAllowance), totalNet: round2(totalNet) };
}

async function recalcEntryTotals(db, entryId, periodId) {
  const entry = await db.get('payroll_entries', entryId);
  if (!entry) return;
  const [earn, ded] = await Promise.all([
    db.all('payroll_additional_earnings', { period_id: periodId, employee_id: entry.employee_id, status: 'approved' }),
    db.all('payroll_deductions_detail', { period_id: periodId, employee_id: entry.employee_id, status: 'approved' }),
  ]);
  const baseGross = num(entry.basic_salary) + num(entry.housing_allowance) + num(entry.transport_allowance) + num(entry.other_allowance) + num(entry.overtime_amount);
  const addEarn = sum(earn, 'amount');
  const gross = round2(baseGross + addEarn);
  const totalDed = num(entry.absent_deduction) + num(entry.advance_deduction) + num(entry.late_deduction) + num(entry.other_deduction) + sum(ded, 'amount');
  await db.update('payroll_entries', entryId, { additional_earnings: addEarn, gross_salary: gross, total_deductions: round2(totalDed), net_salary: round2(gross - totalDed) });
}

async function getPayrollPeriods({ db }) {
  const [rows, users] = await Promise.all([db.all('payroll_periods', {}, { orderBy: 'start_date', desc: true }), db.userNames()]);
  return ok(rows.map((p) => ({ ...p, processed_by_name: p.processed_by ? users.get(p.processed_by) ?? null : null })));
}

async function deletePeriodChildren(db, periodId) {
  await db.removeWhere('payroll_additional_earnings', { period_id: periodId });
  await db.removeWhere('payroll_deductions_detail', { period_id: periodId });
  await db.removeWhere('payroll_entries', { period_id: periodId });
}

async function deletePayrollPeriod({ db, params }) {
  const period = await db.get('payroll_periods', params.id);
  if (!period) fail(404, 'Payroll period not found');
  if (['approved', 'paid'].includes(period.status)) fail(400, `Cannot delete a payroll period with status "${period.status}". Only draft or processing periods can be deleted.`);
  await deletePeriodChildren(db, period.id);
  await db.remove('payroll_periods', period.id);
  return ok(null, 'Payroll period deleted');
}

async function createPayrollPeriod({ db, body, user }) {
  const { period_name, start_date, end_date, payment_date } = body;
  if (!period_name || !start_date || !end_date) fail(400, 'Period name, start and end dates are required');
  const overlap = (await db.all('payroll_periods')).find((p) => p.start_date <= end_date && p.end_date >= start_date);
  if (overlap) fail(409, `A payroll period "${overlap.period_name}" (${overlap.status}) already covers this date range. Delete or recalculate the existing period instead.`);
  const period = await db.insert('payroll_periods', { period_name, start_date, end_date, payment_date: payment_date || null, status: 'draft', created_at: nowIso() });
  const t = await buildEntries(db, period.id, start_date, end_date);
  await db.update('payroll_periods', period.id, { total_basic: t.totalBasic, total_allowance: t.totalAllowance, total_net: t.totalNet, processed_by: user.id, processed_at: nowIso() });
  return created(ok({ id: period.id, employee_count: t.count }, 'Payroll period created'));
}

async function recalculatePayroll({ db, params, user }) {
  const period = await db.get('payroll_periods', params.id);
  if (!period) fail(404, 'Period not found');
  if (!['draft', 'processing'].includes(period.status)) fail(400, 'Only draft or processing payroll can be recalculated');
  await deletePeriodChildren(db, period.id);
  const t = await buildEntries(db, period.id, period.start_date, period.end_date);
  await db.update('payroll_periods', period.id, { total_basic: t.totalBasic, total_allowance: t.totalAllowance, total_net: t.totalNet, processed_by: user.id, processed_at: nowIso(), status: 'draft' });
  return ok({ employee_count: t.count }, 'Payroll recalculated successfully');
}

async function getPayrollEntries({ db, params }) {
  const [rows, emps, depts] = await Promise.all([db.all('payroll_entries', { period_id: params.id }), db.all('employees').then(byId), db.departments()]);
  const out = rows.filter((pe) => emps.has(pe.employee_id)).map((pe) => {
    const e = emps.get(pe.employee_id);
    return { ...pe, employee_name: e.full_name, employee_code: e.employee_code, dept_name: depts.get(e.department_id)?.dept_name ?? null };
  });
  out.sort((a, b) => String(a.employee_name).localeCompare(String(b.employee_name)));
  return ok(out);
}

async function approvePayroll({ db, params, user }) {
  await db.update('payroll_periods', params.id, { status: 'approved', approved_by: user.id, approved_at: nowIso() });
  return ok(null, 'Payroll approved');
}

// In SharePoint mode there is no Finance module yet, so paying a payroll
// marks it paid without posting a journal entry.
async function payPayroll({ db, params, user }) {
  const period = await db.get('payroll_periods', params.id);
  if (!period) fail(404, 'Payroll period not found');
  if (period.status !== 'approved') fail(400, 'Only approved payroll can be processed for payment');
  const entries = await db.all('payroll_entries', { period_id: period.id });
  if (!entries.length) fail(400, 'No payroll entries found for this period');
  const gross = sum(entries, 'gross_salary'), net = sum(entries, 'net_salary');
  // Post the salary expense to Finance first, as the server version did
  const je = await postPayrollJournal(db, user, period, entries);
  await db.update('payroll_periods', period.id, { status: 'paid', total_net: round2(net) });
  return ok({ journal_entry_no: je.entry_no, journal_entry_id: je.id, total_gross: round2(gross), total_net: round2(net), employee_count: entries.length },
    `Payroll paid. Journal entry ${je.entry_no} posted to Finance.`);
}

async function getPayrollEntryDetail({ db, params }) {
  const entry = await db.get('payroll_entries', params.eid);
  if (!entry || entry.period_id !== Number(params.id)) fail(404, 'Entry not found');
  const e = await db.get('employees', entry.employee_id);
  if (!e) fail(404, 'Entry not found');
  const depts = await db.departments();
  const full = {
    ...entry, employee_name: e.full_name, employee_code: e.employee_code, designation: e.designation,
    bank_name: e.bank_name, bank_account: e.bank_account, iban: e.iban, hire_date: e.hire_date, email: e.email,
    nationality: e.nationality, dept_name: depts.get(e.department_id)?.dept_name ?? null,
  };
  const [earnings, deductions, period] = await Promise.all([
    db.all('payroll_additional_earnings', { period_id: entry.period_id, employee_id: entry.employee_id }, { orderBy: 'created_at' }),
    db.all('payroll_deductions_detail', { period_id: entry.period_id, employee_id: entry.employee_id }, { orderBy: 'created_at' }),
    db.get('payroll_periods', entry.period_id),
  ]);
  return ok({ entry: full, earnings, deductions, period });
}

function payrollLine(table, typeCol, label) {
  const add = async ({ db, params, body, user }) => {
    const entry = await db.get('payroll_entries', params.eid);
    if (!entry || entry.period_id !== Number(params.id)) fail(404, 'Entry not found');
    const { description, amount, remarks } = body;
    if (!description || !amount) fail(400, 'Description and amount required');
    const rec = await db.insert(table, { period_id: entry.period_id, employee_id: entry.employee_id, description, amount: parseFloat(amount), [typeCol]: body[typeCol] || 'other', remarks: remarks || null, status: 'approved', created_by: user.id, created_at: nowIso() });
    await recalcEntryTotals(db, entry.id, entry.period_id);
    return created(ok({ id: rec.id }, `${label} added`));
  };
  const del = (paramName, notFound) => async ({ db, params }) => {
    const line = await db.get(table, params[paramName]);
    if (!line || line.period_id !== Number(params.id)) fail(404, notFound);
    await db.remove(table, line.id);
    const entry = await db.one('payroll_entries', { period_id: line.period_id, employee_id: line.employee_id });
    if (entry) await recalcEntryTotals(db, entry.id, line.period_id);
    return ok(null, `${label} removed`);
  };
  return { add, del };
}
const earningOps = payrollLine('payroll_additional_earnings', 'earning_type', 'Earning');
const deductionOps = payrollLine('payroll_deductions_detail', 'deduction_type', 'Deduction');

async function getPayrollConfig({ db }) {
  const [rows, codes] = await Promise.all([db.all('payroll_config', {}, { orderBy: 'config_key' }), db.all('attendance_codes', { is_active: 1 }, { orderBy: 'sort_order' })]);
  return ok({ config: Object.fromEntries(rows.map((r) => [r.config_key, r.config_value])), codes });
}

async function updatePayrollConfig({ db, body, user }) {
  for (const [key, value] of Object.entries(body || {})) {
    if (key.startsWith('code_is_paid_')) {
      const code = await db.one('attendance_codes', { code: key.replace('code_is_paid_', '') });
      if (code) await db.update('attendance_codes', code.id, { is_paid: parseInt(value, 10) ? 1 : 0 });
    } else {
      await db.upsert('payroll_config', { config_key: key }, { config_value: String(value), updated_by: user.id, updated_at: nowIso() });
    }
  }
  return ok(null, 'Payroll configuration updated');
}

// ── Dashboard ───────────────────────────────────────────────────────────────
async function getHRDashboard({ db }) {
  const [emps, leaves, periods, depts] = await Promise.all([db.all('employees'), db.all('leave_requests'), db.all('payroll_periods', { status: 'paid' }), db.departments()]);
  const year = String(currentYear());
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const in90 = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const count = (rows, f) => rows.filter(f).length;
  const emp_stats = {
    total: emps.length, active: count(emps, (e) => e.is_active === 1), full_time: count(emps, (e) => e.employment_type === 'full_time'),
    contract: count(emps, (e) => e.employment_type === 'contract'), new_this_month: count(emps, (e) => e.hire_date && e.hire_date >= monthAgo),
  };
  const yl = leaves.filter((l) => String(l.created_at || '').startsWith(year));
  const leave_stats = { total_requests: yl.length, pending: count(yl, (l) => l.status === 'pending'), approved: count(yl, (l) => l.status === 'approved') };
  const yp = periods.filter((p) => String(p.start_date || '').startsWith(year));
  const payroll_stats = { total_periods: yp.length, total_paid: yp.length ? round2(sum(yp, 'total_net')) : null };
  const deptCount = new Map();
  for (const e of emps) if (e.is_active === 1 && depts.has(e.department_id)) deptCount.set(e.department_id, (deptCount.get(e.department_id) || 0) + 1);
  const dept_breakdown = [...deptCount].map(([id, c]) => ({ dept_name: depts.get(id).dept_name, count: c })).sort((a, b) => b.count - a.count);
  const expiring_documents = emps
    .filter((e) => e.is_active === 1 && ((e.passport_expiry && e.passport_expiry <= in90) || (e.visa_expiry && e.visa_expiry <= in90)))
    .sort((a, b) => [a.passport_expiry || '9999-12-31', a.visa_expiry || '9999-12-31'].sort()[0].localeCompare([b.passport_expiry || '9999-12-31', b.visa_expiry || '9999-12-31'].sort()[0]))
    .slice(0, 10)
    .map(({ employee_code, full_name, passport_expiry, visa_expiry, emirates_id_expiry }) => ({ employee_code, full_name, passport_expiry, visa_expiry, emirates_id_expiry }));
  return ok({ emp_stats, leave_stats, payroll_stats, dept_breakdown, expiring_documents });
}

// ── Final settlement ────────────────────────────────────────────────────────
export function calcGratuity(basicSalary, totalDays, exitReason) {
  const years = totalDays / 365;
  const dailyRate = basicSalary / 30;
  if (years < 1) return { eligibleDays: 0, ratePct: 0, amount: 0 };
  const eligibleDays = years <= 5 ? 21 * years : 21 * 5 + 30 * (years - 5);
  let ratePct = 100;
  if (exitReason === 'resignation') ratePct = years < 3 ? 33.33 : years < 5 ? 66.67 : 100;
  return { eligibleDays: round2(eligibleDays), ratePct, amount: round2(eligibleDays * dailyRate * (ratePct / 100)) };
}

async function paidPayrollSummary(db, employeeId) {
  const [entries, paid] = await Promise.all([db.all('payroll_entries', { employee_id: employeeId }), db.all('payroll_periods', { status: 'paid' })]);
  const paidIds = new Set(paid.map((p) => p.id));
  const rows = entries.filter((e) => paidIds.has(e.period_id));
  return { total_paid: round2(sum(rows, 'net_salary')), total_gross: round2(sum(rows, 'gross_salary')), months_paid: new Set(rows.map((r) => r.period_id)).size };
}

async function getFinalSettlements({ db }) {
  const [rows, emps, depts] = await Promise.all([db.all('final_settlements', {}, { orderBy: 'created_at', desc: true }), db.all('employees').then(byId), db.departments()]);
  return ok(rows.filter((fs) => emps.has(fs.employee_id)).map((fs) => {
    const e = emps.get(fs.employee_id);
    return { ...fs, employee_name: e.full_name, employee_code: e.employee_code, designation: e.designation, dept_name: depts.get(e.department_id)?.dept_name ?? null, photo_url: e.photo_url };
  }));
}

async function getEmployeeForSettlement({ db, params }) {
  const e = await db.get('employees', params.id);
  if (!e) fail(404, 'Employee not found');
  const depts = await db.departments();
  const [components, benefits, payrollSummary, leaves] = await Promise.all([
    db.all('employee_salary_components', { employee_id: e.id, is_active: 1 }),
    db.one('employee_compensation_benefits', { employee_id: e.id }),
    paidPayrollSummary(db, e.id),
    db.all('leave_requests', { employee_id: e.id, status: 'approved' }),
  ]);
  return ok({ emp: withDept(e, depts), components, benefits: benefits || undefined, payrollSummary: { total_paid: payrollSummary.total_paid, total_gross: payrollSummary.total_gross, months_paid: payrollSummary.months_paid }, leaveBalance: { leave_taken: sum(leaves, 'days_requested') } });
}

async function createFinalSettlement({ db, body, user }) {
  const { employee_id, last_working_day, exit_reason, exit_remarks, pending_leave_days, notice_period_days, unpaid_salary_days, other_earnings, other_earnings_remarks, advance_deduction, loan_deduction, other_deduction, deduction_remarks } = body;
  if (!employee_id || !last_working_day) fail(400, 'Employee and last working day are required');
  const active = (await db.all('final_settlements', { employee_id })).find((s) => s.status !== 'paid');
  if (active) fail(409, 'An active final settlement already exists for this employee. Complete or delete it first.');
  const emp = await db.get('employees', employee_id);
  if (!emp) fail(404, 'Employee not found');

  const totalDays = Math.floor((toDate(last_working_day) - toDate(emp.hire_date)) / 86400000);
  const basic = num(emp.basic_salary), housing = num(emp.housing_allowance), transport = num(emp.transport_allowance), otherAllow = num(emp.other_allowance);
  const monthGross = basic + housing + transport + otherAllow;
  const dailyRate = basic / 30;
  const grat = calcGratuity(basic, totalDays, exit_reason || 'resignation');
  const leaveDaysN = num(pending_leave_days), leaveEnc = round2(leaveDaysN * (monthGross / 30));
  const noticeDays = parseInt(notice_period_days || 0, 10), noticePay = round2(noticeDays * dailyRate);
  const unpaidDays = num(unpaid_salary_days), unpaidAmt = round2(unpaidDays * (monthGross / 30));
  const addEarn = num(other_earnings);
  const advDed = num(advance_deduction), loanDed = num(loan_deduction), otherDed = num(other_deduction);
  const totalDed = round2(advDed + loanDed + otherDed);
  const totalEarnings = round2(grat.amount + leaveEnc + noticePay + unpaidAmt + addEarn);
  const ps = await paidPayrollSummary(db, emp.id);
  const count = (await db.all('final_settlements')).length;
  const settlement_number = `FS-${String(count + 1).padStart(4, '0')}`;

  const rec = await db.insert('final_settlements', {
    settlement_number, employee_id: emp.id, last_working_day, exit_reason: exit_reason || 'resignation', exit_remarks: exit_remarks || null,
    joining_date: emp.hire_date, basic_salary: basic, housing_allowance: housing, transport_allowance: transport, other_allowance: otherAllow,
    monthly_gross: monthGross, daily_rate: dailyRate, service_years: Math.floor(totalDays / 365), service_months: Math.floor((totalDays % 365) / 30),
    service_days_rem: Math.floor((totalDays % 365) % 30), total_service_days: totalDays,
    gratuity_eligible_days: grat.eligibleDays, gratuity_rate_pct: grat.ratePct, gratuity_amount: grat.amount,
    pending_leave_days: leaveDaysN, leave_encashment: leaveEnc, notice_period_days: noticeDays, notice_period_pay: noticePay,
    unpaid_salary_days: unpaidDays, unpaid_salary_amount: unpaidAmt, other_earnings: addEarn, other_earnings_remarks: other_earnings_remarks || null,
    total_salary_paid: ps.total_paid, total_payroll_months: ps.months_paid,
    advance_deduction: advDed, loan_deduction: loanDed, other_deduction: otherDed, deduction_remarks: deduction_remarks || null,
    total_deductions: totalDed, total_earnings: totalEarnings, net_settlement: round2(totalEarnings - totalDed),
    status: 'draft', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  return created(ok({ id: rec.id, settlement_number }, 'Final settlement created'));
}

async function getFinalSettlementById({ db, params }) {
  const fs = await db.get('final_settlements', params.id);
  const e = fs && await db.get('employees', fs.employee_id);
  if (!fs || !e) fail(404, 'Settlement not found');
  const [depts, users, items] = await Promise.all([db.departments(), db.userNames(), db.all('final_settlement_items', { settlement_id: fs.id })]);
  return ok({
    fs: {
      ...fs, employee_name: e.full_name, employee_code: e.employee_code, designation: e.designation, email: e.email, phone: e.phone,
      bank_name: e.bank_name, bank_account: e.bank_account, iban: e.iban, nationality: e.nationality, passport_no: e.passport_no,
      visa_no: e.visa_no, emirates_id: e.emirates_id, photo_url: e.photo_url, dept_name: depts.get(e.department_id)?.dept_name ?? null,
      created_by_name: users.get(fs.created_by) ?? null, approved_by_name: users.get(fs.approved_by) ?? null,
    },
    items,
  });
}

const itemTotals = (items) => ({
  earn: items.filter((i) => i.item_type === 'earning').reduce((s, i) => s + num(i.amount), 0),
  ded: items.filter((i) => i.item_type === 'deduction').reduce((s, i) => s + num(i.amount), 0),
});

async function updateFinalSettlement({ db, params, body }) {
  const fs = await db.get('final_settlements', params.id);
  if (!fs) fail(404, 'Settlement not found');
  if (fs.status === 'paid') fail(400, 'Cannot modify a paid settlement');
  const fields = ['pending_leave_days', 'notice_period_days', 'unpaid_salary_days', 'other_earnings', 'other_earnings_remarks', 'advance_deduction', 'loan_deduction', 'other_deduction', 'deduction_remarks', 'exit_reason', 'exit_remarks'];
  const u = {};
  for (const f of fields) if (body[f] !== undefined) u[f] = body[f];
  const basic = num(fs.basic_salary), mGross = num(fs.monthly_gross);
  if (u.exit_reason) {
    const g = calcGratuity(basic, parseInt(fs.total_service_days, 10), u.exit_reason);
    u.gratuity_eligible_days = g.eligibleDays; u.gratuity_rate_pct = g.ratePct; u.gratuity_amount = g.amount;
  }
  const pick = (k) => num(u[k] ?? fs[k]);
  const { earn, ded } = itemTotals(await db.all('final_settlement_items', { settlement_id: fs.id }));
  u.leave_encashment = round2(pick('pending_leave_days') * (mGross / 30));
  u.notice_period_pay = round2(parseInt(u.notice_period_days ?? fs.notice_period_days, 10) * (basic / 30));
  u.unpaid_salary_amount = round2(pick('unpaid_salary_days') * (mGross / 30));
  u.total_deductions = round2(pick('advance_deduction') + pick('loan_deduction') + pick('other_deduction') + ded);
  u.total_earnings = round2(pick('gratuity_amount') + u.leave_encashment + u.notice_period_pay + u.unpaid_salary_amount + pick('other_earnings') + earn);
  u.net_settlement = round2(u.total_earnings - u.total_deductions);
  u.updated_at = nowIso();
  await db.update('final_settlements', fs.id, u);
  return ok(null, 'Settlement updated');
}

async function refreshSettlementTotals(db, fs) {
  const { earn, ded } = itemTotals(await db.all('final_settlement_items', { settlement_id: fs.id }));
  const totalDed = num(fs.advance_deduction) + num(fs.loan_deduction) + num(fs.other_deduction) + ded;
  const totalEarn = num(fs.gratuity_amount) + num(fs.leave_encashment) + num(fs.notice_period_pay) + num(fs.unpaid_salary_amount) + num(fs.other_earnings) + earn;
  await db.update('final_settlements', fs.id, { total_deductions: round2(totalDed), total_earnings: round2(totalEarn), net_settlement: round2(totalEarn - totalDed), updated_at: nowIso() });
}

async function addSettlementItem({ db, params, body }) {
  const fs = await db.get('final_settlements', params.id);
  if (!fs) fail(404, 'Settlement not found');
  if (fs.status === 'paid') fail(400, 'Cannot modify a paid settlement');
  const { item_type, description, amount } = body;
  if (!item_type || !description || !amount) fail(400, 'item_type, description and amount required');
  await db.insert('final_settlement_items', { settlement_id: fs.id, item_type, description, amount: parseFloat(amount), created_at: nowIso() });
  await refreshSettlementTotals(db, fs);
  return created(ok(null, 'Item added'));
}

async function deleteSettlementItem({ db, params }) {
  const item = await db.get('final_settlement_items', params.itemId);
  if (!item || item.settlement_id !== Number(params.id)) fail(404, 'Item not found');
  await db.remove('final_settlement_items', item.id);
  const fs = await db.get('final_settlements', params.id);
  if (fs) await refreshSettlementTotals(db, fs);
  return ok(null, 'Item removed');
}

async function approveSettlement({ db, params, user }) {
  const fs = await db.get('final_settlements', params.id);
  if (!fs) fail(404, 'Settlement not found');
  if (fs.status !== 'draft') fail(400, 'Only draft settlements can be approved');
  await db.update('final_settlements', fs.id, { status: 'approved', approved_by: user.id, updated_at: nowIso() });
  return ok(null, 'Settlement approved');
}

async function paySettlement({ db, params }) {
  const fs = await db.get('final_settlements', params.id);
  if (!fs) fail(404, 'Settlement not found');
  if (fs.status !== 'approved') fail(400, 'Only approved settlements can be marked as paid');
  await db.update('final_settlements', fs.id, { status: 'paid', paid_at: nowIso(), updated_at: nowIso() });
  await db.update('employees', fs.employee_id, { employment_status: fs.exit_reason === 'termination' ? 'terminated' : 'resigned', is_active: 0, updated_at: nowIso() });
  return ok(null, 'Settlement paid and employee marked as exited');
}

async function deleteSettlement({ db, params }) {
  const fs = await db.get('final_settlements', params.id);
  if (!fs) fail(404, 'Settlement not found');
  if (['approved', 'paid'].includes(fs.status)) fail(400, 'Cannot delete an approved or paid settlement');
  await db.removeWhere('final_settlement_items', { settlement_id: fs.id });
  await db.remove('final_settlements', fs.id);
  return ok(null, 'Settlement deleted');
}

export { today };
export default {
  getHRDashboard, getLeaveTypes, getEmployees, createEmployee, getEmployeeById, updateEmployee,
  getLeaveRequests, createLeaveRequest, editLeaveRequest, deleteLeaveRequest, resyncLeaveAttendance, actionLeaveRequest,
  getAttendanceCodes, getAttendanceMonthView, getAttendance, markAttendance, bulkMarkAttendance, clearAttendanceBulk,
  getOvertimeRecords, upsertOvertimeRecord, approveOvertimeRecord,
  getPayrollPeriods, createPayrollPeriod, getPayrollConfig, updatePayrollConfig, deletePayrollPeriod, getPayrollEntries,
  approvePayroll, payPayroll, recalculatePayroll, getPayrollEntryDetail,
  addPayrollEarning: earningOps.add, deletePayrollEarning: earningOps.del('earnId', 'Earning not found'),
  addPayrollDeduction: deductionOps.add, deletePayrollDeduction: deductionOps.del('dedId', 'Deduction not found'),
  getEmployeeForSettlement, getFinalSettlements, createFinalSettlement, getFinalSettlementById, updateFinalSettlement,
  deleteSettlement, approveSettlement, paySettlement, addSettlementItem, deleteSettlementItem,
};

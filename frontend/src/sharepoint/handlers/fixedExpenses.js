// Port of backend/src/controllers/fixedExpenseController.js for SharePoint mode.
// Changes from the server version:
//   • a pending payment whose due date has passed shows as overdue (the
//     server only set "overdue" when the schedule was first built)
//   • due dates are worked out as plain dates, so they no longer move a day
//     back in time zones east of UTC
//   • salaries in the monthly view and summary come from the HR module and
//     only show for people who may see payroll (site owners, HR Managers)
import { ok1, created, fail, like, num, round2, nowIso, today } from '../core';

const FREQ_MONTHS = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const monthIndex = (dateStr) => Number(dateStr.slice(0, 4)) * 12 + Number(dateStr.slice(5, 7)) - 1;
const monthlyEquivalent = (e) => num(e.amount) / (FREQ_MONTHS[e.frequency] || 1);

// Stored status, or overdue once a pending payment's due date has passed
export const effectiveStatus = (p, now = today()) => (p.status === 'pending' && p.due_date && p.due_date < now ? 'overdue' : p.status);
const withStatus = (p) => ({ ...p, status: effectiveStatus(p) });

// Payments due from the start date until 24 months from today
export function buildPaymentSchedule(expense, now = today()) {
  const rows = [];
  const start = String(expense.start_date).slice(0, 10);
  const end = expense.end_date ? String(expense.end_date).slice(0, 10) : null;
  const step = FREQ_MONTHS[expense.frequency] || 1;
  const cap = monthIndex(now) + 24;
  for (let mi = monthIndex(start); mi <= cap; mi += step) {
    const y = Math.floor(mi / 12), m = (mi % 12) + 1;
    if (end && `${y}-${pad(m)}-01` > end) break;
    const due = `${y}-${pad(m)}-${pad(Math.min(num(expense.due_day) || 1, 28))}`;
    if (due >= start) {
      rows.push({ period_month: m, period_year: y, due_date: due, amount: num(expense.amount), status: due < now ? 'overdue' : 'pending' });
    }
  }
  return rows;
}

async function writeSchedule(db, expense) {
  const existing = await db.all('fixed_expense_payments', { expense_id: expense.id });
  const have = new Set(existing.map((p) => `${p.period_year}-${p.period_month}`));
  for (const s of buildPaymentSchedule(expense)) {
    if (have.has(`${s.period_year}-${s.period_month}`)) continue; // INSERT IGNORE
    await db.insert('fixed_expense_payments', { expense_id: expense.id, ...s, created_at: nowIso() });
  }
}

const canSeePayroll = (user) => user?.roleCode === 'SUPER_ADMIN' || user?.permissions?.HR_PAY?.view === true;
const salaryOf = (e) => num(e.basic_salary) + num(e.housing_allowance) + num(e.transport_allowance) + num(e.other_allowance);

async function activeEmployees(db, user) {
  if (!canSeePayroll(user)) return [];
  const rows = await db.all('employees', { is_active: 1 }).catch(() => []);
  return rows.filter((e) => e.employment_status === 'active');
}

async function accountsById(db) {
  return new Map((await db.all('chart_of_accounts').catch(() => [])).map((a) => [a.id, a]));
}

// ── Summary ─────────────────────────────────────────────────────────────────
async function getSummary({ db, user }) {
  const now = today();
  const month = Number(now.slice(5, 7)), year = Number(now.slice(0, 4));
  const [expenses, payments, employees] = await Promise.all([
    db.all('fixed_expenses', { is_active: 1 }), db.all('fixed_expense_payments'), activeEmployees(db, user),
  ]);
  const active = new Set(expenses.map((e) => e.id));
  const thisMonth = payments.filter((p) => p.period_month === month && p.period_year === year).map(withStatus);
  const cats = new Map();
  for (const e of expenses) {
    const c = cats.get(e.category) || { category: e.category, count: 0, monthly_equiv: 0 };
    c.count += 1; c.monthly_equiv += monthlyEquivalent(e);
    cats.set(e.category, c);
  }
  return ok1({
    total_active: expenses.length,
    monthly_outflow: round2(expenses.reduce((s, e) => s + monthlyEquivalent(e), 0)),
    paid_this_month: round2(thisMonth.filter((p) => p.status === 'paid').reduce((s, p) => s + num(p.actual_amount ?? p.amount), 0)),
    pending_this_month: round2(thisMonth.filter((p) => ['pending', 'overdue'].includes(p.status) && active.has(p.expense_id)).reduce((s, p) => s + num(p.amount), 0)),
    overdue_count: payments.filter((p) => active.has(p.expense_id) && effectiveStatus(p) === 'overdue').length,
    by_category: [...cats.values()].map((c) => ({ ...c, monthly_equiv: round2(c.monthly_equiv) })).sort((a, b) => b.monthly_equiv - a.monthly_equiv),
    salary_total: round2(employees.reduce((s, e) => s + salaryOf(e), 0)),
  });
}

// ── Register ────────────────────────────────────────────────────────────────
async function getFixedExpenses({ db, query }) {
  const { search, category, is_active, frequency } = query;
  const now = today();
  const month = Number(now.slice(5, 7)), year = Number(now.slice(0, 4));
  let rows = await db.all('fixed_expenses');
  if (search) rows = rows.filter((e) => like(e.expense_name, search));
  if (category) rows = rows.filter((e) => e.category === category);
  if (frequency) rows = rows.filter((e) => e.frequency === frequency);
  if (is_active != null && is_active !== '') rows = rows.filter((e) => num(e.is_active) === (is_active === 'true' ? 1 : 0));
  const [payments, accounts] = await Promise.all([db.all('fixed_expense_payments', { period_year: year }), accountsById(db)]);
  rows.sort((a, b) => num(b.is_active) - num(a.is_active) || String(a.expense_name).localeCompare(String(b.expense_name)));
  return ok1(rows.map((e) => {
    const mine = payments.filter((p) => p.expense_id === e.id);
    const current = mine.find((p) => p.period_month === month);
    const paid = mine.filter((p) => p.status === 'paid');
    const acc = accounts.get(e.account_id);
    return {
      ...e, account_name: acc?.account_name ?? null, account_code: acc?.account_code ?? null,
      current_month_status: current ? effectiveStatus(current, now) : null,
      ytd_paid: paid.length ? round2(paid.reduce((s, p) => s + num(p.actual_amount ?? p.amount), 0)) : null,
    };
  }));
}

// Is an expense due in this month? (start month, then every 1/3/6/12 months)
function dueInMonth(e, y, m) {
  const first = `${y}-${pad(m)}-01`, last = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
  if (!e.start_date || String(e.start_date) > last) return false;
  if (e.end_date && String(e.end_date) < first) return false;
  return ((y * 12 + m - 1) - monthIndex(String(e.start_date))) % (FREQ_MONTHS[e.frequency] || 1) === 0;
}

async function getMonthlyView({ db, params, user }) {
  const y = parseInt(params.year, 10), m = parseInt(params.month, 10);
  const [expenses, payments, employees, depts] = await Promise.all([
    db.all('fixed_expenses', { is_active: 1 }), db.all('fixed_expense_payments', { period_year: y }), activeEmployees(db, user), db.departments(),
  ]);
  const fixed = expenses.filter((e) => dueInMonth(e, y, m))
    .sort((a, b) => num(a.due_day) - num(b.due_day) || String(a.expense_name).localeCompare(String(b.expense_name)))
    .map((e) => {
      const p = payments.find((x) => x.expense_id === e.id && x.period_month === m);
      return {
        id: e.id, expense_name: e.expense_name, category: e.category, vendor_name: e.vendor_name, amount: e.amount, currency_code: e.currency_code,
        due_day: e.due_day, frequency: e.frequency, payment_id: p?.id ?? null, status: p ? effectiveStatus(p) : null, paid_date: p?.paid_date ?? null,
        actual_amount: p?.actual_amount ?? null, payment_ref: p?.payment_ref ?? null, due_date: p?.due_date ?? null, pay_notes: p?.notes ?? null,
      };
    });
  const salaries = employees.map((e) => ({
    id: e.id, employee_code: e.employee_code, full_name: e.full_name, designation: e.designation,
    basic_salary: e.basic_salary, housing_allowance: e.housing_allowance, transport_allowance: e.transport_allowance,
    other_allowance: e.other_allowance, currency_code: e.currency_code, total_salary: round2(salaryOf(e)),
    department_name: depts.get(e.department_id)?.dept_name ?? null,
  })).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
  return ok1({
    fixed, salaries,
    fixedTotal: round2(fixed.reduce((s, r) => s + num(r.amount), 0)),
    salaryTotal: round2(salaries.reduce((s, r) => s + r.total_salary, 0)),
    paidFixed: round2(fixed.filter((r) => r.status === 'paid').reduce((s, r) => s + num(r.actual_amount || r.amount), 0)),
    pendingFixed: fixed.filter((r) => !r.status || r.status === 'pending').length,
    overdueFixed: fixed.filter((r) => r.status === 'overdue').length,
  });
}

async function paymentsWithNames(db, expenseId, year) {
  const [rows, users] = await Promise.all([
    db.all('fixed_expense_payments', { expense_id: expenseId }), db.all('users'),
  ]);
  const u = new Map(users.map((x) => [x.sp_user_id, x]));
  return rows.filter((p) => !year || p.period_year === Number(year))
    .sort((a, b) => b.period_year - a.period_year || b.period_month - a.period_month)
    .map((p) => ({ ...withStatus(p), first_name: u.get(p.paid_by)?.first_name ?? null, last_name: u.get(p.paid_by)?.last_name ?? null }));
}

async function getFixedExpenseById({ db, params }) {
  const e = await db.get('fixed_expenses', params.id);
  if (!e) fail(404, 'Expense not found');
  const acc = (await accountsById(db)).get(e.account_id);
  return ok1({ ...e, account_name: acc?.account_name ?? null, account_code: acc?.account_code ?? null, payments: await paymentsWithNames(db, e.id) });
}

function expenseFields(b) {
  return {
    expense_name: b.expense_name, category: b.category || 'General', description: b.description || null, amount: num(b.amount),
    currency_code: b.currency_code || 'AED', frequency: b.frequency || 'monthly', due_day: parseInt(b.due_day, 10) || 1,
    vendor_name: b.vendor_name || null, account_id: b.account_id ? num(b.account_id) : null,
    start_date: b.start_date, end_date: b.end_date || null, notes: b.notes || null,
  };
}

async function createFixedExpense({ db, body, user }) {
  if (!body.expense_name || !body.amount || !body.start_date) fail(400, 'Expense name, amount and start date are required');
  const row = await db.insert('fixed_expenses', { ...expenseFields(body), is_active: 1, created_by: user.id, created_at: nowIso(), updated_at: nowIso() });
  await writeSchedule(db, row);
  return created(ok1({ id: row.id }, 'Fixed expense created'));
}

async function updateFixedExpense({ db, params, body }) {
  const existing = await db.get('fixed_expenses', params.id);
  if (!existing) fail(404, 'Expense not found');
  if (!body.expense_name || !body.amount || !body.start_date) fail(400, 'Expense name, amount and start date are required');
  const fields = expenseFields(body);
  const is_active = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;
  await db.update('fixed_expenses', existing.id, { ...fields, is_active, updated_at: nowIso() });
  const changed = fields.amount !== num(existing.amount) || fields.frequency !== existing.frequency || fields.due_day !== num(existing.due_day)
    || fields.start_date !== existing.start_date || fields.end_date !== (existing.end_date || null);
  if (changed) {
    const open = (await db.all('fixed_expense_payments', { expense_id: existing.id })).filter((p) => ['pending', 'overdue'].includes(p.status));
    for (const p of open) await db.remove('fixed_expense_payments', p.id);
    await writeSchedule(db, { ...existing, ...fields });
  }
  return ok1(null, 'Fixed expense updated');
}

async function deleteFixedExpense({ db, params }) {
  const payments = await db.all('fixed_expense_payments', { expense_id: num(params.id) });
  const paid = payments.filter((p) => p.status === 'paid').length;
  if (paid > 0) fail(400, `Cannot delete — ${paid} payment(s) already recorded`);
  for (const p of payments) await db.remove('fixed_expense_payments', p.id); // ON DELETE CASCADE
  await db.remove('fixed_expenses', params.id);
  return ok1(null, 'Fixed expense deleted');
}

async function getPayments({ db, params, query }) {
  return ok1(await paymentsWithNames(db, num(params.id), query.year));
}

async function markPaid({ db, params, body, user }) {
  const { period_month, period_year, paid_date, actual_amount, payment_ref, notes, status = 'paid' } = body;
  const e = await db.get('fixed_expenses', params.id);
  if (!e) fail(404, 'Expense not found');
  const m = parseInt(period_month, 10), y = parseInt(period_year, 10);
  if (!m || !y) fail(400, 'Period month and year are required');
  const values = {
    actual_amount: actual_amount ? num(actual_amount) : null, paid_date: paid_date || today(), status,
    payment_ref: payment_ref || null, notes: notes || null, paid_by: user.id,
  };
  const [existing] = (await db.all('fixed_expense_payments', { expense_id: e.id })).filter((p) => p.period_month === m && p.period_year === y);
  if (existing) await db.update('fixed_expense_payments', existing.id, values);
  else {
    await db.insert('fixed_expense_payments', {
      expense_id: e.id, period_month: m, period_year: y, due_date: `${y}-${pad(m)}-${pad(Math.min(num(e.due_day) || 1, 28))}`,
      amount: num(e.amount), ...values, created_at: nowIso(),
    });
  }
  return ok1(null, `Payment ${status === 'paid' ? 'recorded' : 'updated'}`);
}

export default {
  getSummary, getFixedExpenses, getFixedExpenseById, createFixedExpense, updateFixedExpense, deleteFixedExpense,
  getPayments, markPaid, getMonthlyView,
};

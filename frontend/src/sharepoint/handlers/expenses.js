// Expense classification for SharePoint mode (new in 2.9; the server version
// has no such module).
//
// Every transaction is entered with a sub-category of one of eight classes
// (expenseClasses.js). Each sub-category is tied to a ledger account, so the
// class decides where the transaction lands in the books:
//   assets       → debit an asset account (capitalised, not an expense)
//   liabilities  → debit the liability being paid off
//   direct costs → debit a direct project cost account (cost of revenue);
//                  a project is required
//   overheads    → debit an operating expense account
//
// Accounting rules
//   • accrual basis: the journal is dated on the expense date, so the cost
//     falls in the month it was incurred, paid or not
//   • recoverable input VAT goes to VAT Recoverable (1161), never into the
//     cost; categories outside VAT (salaries, visas, Salik, residential
//     rent, tax and loan payments) refuse a VAT amount
//   • the credit side follows how it was paid: cash, petty cash, bank, the
//     company credit card (a liability), on credit (Accounts Payable) or by
//     an employee out of pocket (Employee Reimbursements Payable). Paying
//     an outstanding expense later clears the payable
//   • maker-checker: staff enter and submit; Finance approves and posts.
//     A posted entry is never edited or deleted: it is voided with a reason,
//     which posts a reversing entry (and reverses its payments)
//   • no posting into a closed fiscal period
//   • every step is kept in the Expense Audit Trail list and the ERP audit log
//
// Duplicates
//   • the same supplier (or payee) and invoice number twice is refused
//   • the same amount for the same payee within 3 days, or an invoice already
//     in Purchase (supplier invoices) or in a project's site expenses, needs
//     a reason before it is accepted (kept on the entry)
import { ok, created, fail, like, num, round2, byId, nowIso, today, addDays, daysBetween } from '../core';
import { writeJournal, accountIdByCode, loadAccounts, BOOKED } from './ledger';
import assetsHandlers from './assets';
import { EXPENSE_CLASSES, CLASS_BY_CODE, PAYMENT_MODES, SETTLE_MODES } from '../expenseClasses';

const safeAll = (db, table, where) => db.all(table, where).catch(() => []);
const VAT_RATE = 0.05;
const LIVE = ['draft', 'submitted', 'posted'];
const canApprove = (user) => user?.roleCode === 'SUPER_ADMIN' || user?.permissions?.EXP_ENTRY?.approve === true;
const userName = (user) => user?.fullName || `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.email || user?.username || 'User';
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const monthOf = (d) => String(d).slice(0, 7);
const monthEnd = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const isMonth = (s) => /^\d{4}-\d{2}$/.test(String(s || ''));
const due = (e) => round2(num(e.total_amount) - num(e.paid_amount));

async function logEvent(db, user, expense, action, from_status, to_status, note) {
  await db.insert('expense_events', {
    expense_id: expense.id, action, from_status: from_status || null, to_status: to_status || null, note: note || null,
    user_id: user.id, user_name: userName(user), created_at: nowIso(),
  });
  await db.audit(user, { action: action.toUpperCase(), module: 'EXPENSES', recordId: expense.id, newValues: { expense_no: expense.expense_no, status: to_status, note } });
}

async function categories(db) {
  return (await db.all('expense_categories')).sort((a, b) =>
    (CLASS_BY_CODE.get(a.class_code)?.sort || 99) - (CLASS_BY_CODE.get(b.class_code)?.sort || 99) || num(a.sort_order) - num(b.sort_order));
}

async function loadEntry(db, id) {
  const e = await db.get('expense_entries', num(id));
  if (!e) fail(404, 'Expense not found');
  return e;
}

function checkOwner(user, e) {
  if (!canApprove(user) && num(e.created_by) !== num(user.id)) fail(403, 'Only the person who entered this expense, or Finance, can change it.');
}

// No postings into a closed month
async function checkOpenPeriod(db, date) {
  const closed = (await safeAll(db, 'fiscal_periods')).find((p) => p.status === 'closed' && p.start_date <= date && p.end_date >= date);
  if (closed) fail(400, `${closed.period_name} is closed: nothing can be posted on ${date}.`);
}

// ── Reading the form ────────────────────────────────────────────────────────
async function readForm(db, body, current = {}) {
  const v = { ...current, ...body };
  const cat = await db.get('expense_categories', num(v.category_id));
  if (!cat) fail(400, 'Choose a category.');
  if (num(cat.is_active) !== 1 && num(cat.id) !== num(current.category_id)) fail(400, `${cat.name} is no longer in use.`);
  const cls = CLASS_BY_CODE.get(cat.class_code);
  const f = {
    expense_date: v.expense_date ? String(v.expense_date).slice(0, 10) : '',
    category_id: cat.id, category_code: cat.code, class_code: cat.class_code, cost_type: cat.cost_type || cls?.nature,
    description: String(v.description || '').trim(), supplier_id: num(v.supplier_id) || null, payee_name: String(v.payee_name || '').trim() || null,
    customer_id: num(v.customer_id) || null, invoice_no: String(v.invoice_no || '').trim() || null,
    amount: round2(num(v.amount)), vat_amount: round2(num(v.vat_amount)), employee_id: num(v.employee_id) || null, project_id: num(v.project_id) || null,
    payment_mode: v.payment_mode || 'cash', bank_account_id: num(v.bank_account_id) || null, due_date: v.due_date ? String(v.due_date).slice(0, 10) : null,
    register_asset: num(v.register_asset) ? 1 : 0, useful_life_years: num(v.useful_life_years) || null,
    duplicate_reason: String(v.duplicate_reason || '').trim() || null,
  };
  if (!f.expense_date) fail(400, 'The expense date is required.');
  if (f.expense_date > today()) fail(400, 'The expense date cannot be in the future.');
  if (!f.description) fail(400, 'A description is required.');
  if (!(f.amount > 0)) fail(400, 'The amount (before VAT) must be more than 0.');
  if (f.vat_amount < 0) fail(400, 'VAT cannot be negative.');
  if (!num(cat.vat_applicable) && f.vat_amount > 0) fail(400, `${cat.name} has no VAT: leave VAT at 0.`);
  if (f.vat_amount > round2(f.amount * VAT_RATE) + 0.01) fail(400, `VAT cannot be more than 5% of the amount (AED ${round2(f.amount * VAT_RATE).toFixed(2)}).`);
  if (!PAYMENT_MODES[f.payment_mode]) fail(400, 'Choose how it was paid.');
  if (num(cat.requires_project) && !f.project_id) fail(400, `${cat.name} is a direct project cost: choose the project.`);
  if (num(cat.requires_employee) && !f.employee_id) fail(400, `${cat.name} needs the employee.`);
  if (num(cat.requires_supplier) && !f.supplier_id) fail(400, `${cat.name} needs the supplier.`);
  if (num(cat.requires_customer) && !f.customer_id) fail(400, `${cat.name} needs the customer who will repay it.`);
  if (f.payment_mode === 'employee' && !f.employee_id) fail(400, 'Choose the employee who paid, to reimburse them.');
  if (f.payment_mode === 'credit' && !f.supplier_id && !f.payee_name) fail(400, 'Choose the supplier (or type the payee) to be paid later.');
  if (['LIAB'].includes(cat.class_code) || ['AST-AR', 'AST-ADV'].includes(cat.code)) {
    if (!PAYMENT_MODES[f.payment_mode].paid) fail(400, `${cat.name} is a payment: choose cash, petty cash, bank or credit card.`);
  }
  if (cat.code === 'LIA-CC' && f.payment_mode === 'credit_card') fail(400, 'Credit card dues cannot be paid with the credit card.');
  if (f.payment_mode !== 'bank') f.bank_account_id = null;
  if (f.register_asset) {
    if (!cat.asset_category) fail(400, `${cat.name} cannot be added to the asset register.`);
    if (!(f.useful_life_years > 0) || f.useful_life_years > 50) fail(400, 'Give the useful life in years (1–50) to add it to the asset register.');
  } else f.useful_life_years = null;
  if (f.due_date && f.due_date < f.expense_date) fail(400, 'The due date cannot be before the expense date.');
  if (!PAYMENT_MODES[f.payment_mode].paid && !f.due_date) f.due_date = f.payment_mode === 'credit' ? addDays(f.expense_date, 30) : f.expense_date;
  if (PAYMENT_MODES[f.payment_mode].paid) f.due_date = null;
  f.total_amount = round2(f.amount + f.vat_amount);
  f.period = monthOf(f.expense_date);

  // Names kept on the entry, so lists and reports read without lookups
  if (f.employee_id) {
    const s = (await safeAll(db, 'staff_directory', { employee_id: f.employee_id }))[0];
    if (!s) fail(400, 'Employee not found.');
    f.employee_name = s.full_name;
  } else f.employee_name = null;
  if (f.project_id) {
    const p = await db.get('projects', f.project_id).catch(() => null);
    if (!p) fail(400, 'Project not found.');
    if (p.status === 'cancelled') fail(400, `${p.project_number} is cancelled.`);
  }
  if (f.supplier_id) {
    const s = await db.get('suppliers', f.supplier_id).catch(() => null);
    if (!s) fail(400, 'Supplier not found.');
    if (!f.payee_name) f.payee_name = s.company_name;
  }
  if (!f.payee_name && f.payment_mode === 'employee') f.payee_name = f.employee_name;
  const payeeKey = f.supplier_id ? `s${f.supplier_id}` : norm(f.payee_name) || (f.employee_id ? `e${f.employee_id}` : '');
  f.duplicate_key = f.invoice_no ? `${payeeKey || 'any'}|${norm(f.invoice_no)}` : null;
  return { f, cat };
}

// Hard duplicates are refused; possible ones need a reason
async function checkDuplicates(db, f, selfId) {
  const others = (await db.all('expense_entries')).filter((e) => e.id !== selfId && LIVE.includes(e.status));
  if (f.duplicate_key) {
    const same = others.find((e) => e.duplicate_key === f.duplicate_key);
    if (same) fail(409, `Duplicate: invoice ${f.invoice_no}${f.payee_name ? ` from ${f.payee_name}` : ''} is already recorded as ${same.expense_no}.`);
  }
  const notes = [];
  const payee = (e) => (e.supplier_id ? `s${e.supplier_id}` : norm(e.payee_name) || (e.employee_id ? `e${e.employee_id}` : ''));
  const mine = f.supplier_id ? `s${f.supplier_id}` : norm(f.payee_name) || (f.employee_id ? `e${f.employee_id}` : '');
  for (const e of others) {
    if (mine && payee(e) === mine && Math.abs(num(e.total_amount) - f.total_amount) < 0.01 && Math.abs(daysBetween(e.expense_date, f.expense_date)) <= 3) {
      notes.push(`${e.expense_no} (${e.expense_date}, AED ${num(e.total_amount).toFixed(2)}, ${e.payee_name || e.employee_name || ''})`);
    }
  }
  if (f.invoice_no) {
    const inv = norm(f.invoice_no);
    if (f.supplier_id) {
      const bill = (await safeAll(db, 'supplier_invoices', { supplier_id: f.supplier_id })).find((s) => s.status !== 'cancelled' && (norm(s.supplier_inv_no) === inv || norm(s.invoice_number) === inv));
      if (bill) notes.push(`supplier invoice ${bill.invoice_number} in Purchase`);
    }
    if (f.project_id) {
      const site = (await safeAll(db, 'project_expenses', { project_id: f.project_id })).find((x) => norm(x.invoice_number) === inv);
      if (site) notes.push(`site expense on ${site.expense_date} in the project (AED ${num(site.total_amount).toFixed(2)})`);
    }
  }
  if (notes.length && !f.duplicate_reason) {
    fail(409, `Possible duplicate of ${notes.join('; ')}. If this is a different expense, give the reason.`);
  }
  if (!notes.length) f.duplicate_reason = null;
}

// ── Lookups for the form ────────────────────────────────────────────────────
async function getLookups({ db, user }) {
  const [cats, projects, staff, suppliers, customers, banks] = await Promise.all([
    categories(db), safeAll(db, 'projects'), safeAll(db, 'staff_directory'), safeAll(db, 'suppliers'), safeAll(db, 'customers'),
    canApprove(user) ? safeAll(db, 'bank_accounts', { is_active: 1 }) : [],
  ]);
  return ok({
    classes: EXPENSE_CLASSES,
    categories: cats.filter((c) => num(c.is_active) === 1),
    payment_modes: Object.entries(PAYMENT_MODES).map(([value, m]) => ({ value, label: m.label, paid: m.paid })),
    settle_modes: SETTLE_MODES.map((value) => ({ value, label: PAYMENT_MODES[value].label })),
    projects: projects.filter((p) => p.status !== 'cancelled').sort((a, b) => String(b.project_number).localeCompare(String(a.project_number)))
      .map((p) => ({ id: p.id, project_number: p.project_number, project_name: p.project_name, status: p.status })),
    employees: staff.filter((s) => num(s.is_active) === 1).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)))
      .map((s) => ({ id: s.employee_id, employee_code: s.employee_code, full_name: s.full_name, designation: s.designation })),
    suppliers: suppliers.filter((s) => num(s.is_active) !== 0).sort((a, b) => String(a.company_name).localeCompare(String(b.company_name)))
      .map((s) => ({ id: s.id, supplier_code: s.supplier_code, company_name: s.company_name })),
    customers: customers.filter((c) => num(c.is_active) !== 0).sort((a, b) => String(a.company_name).localeCompare(String(b.company_name)))
      .map((c) => ({ id: c.id, customer_code: c.customer_code, company_name: c.company_name })),
    bank_accounts: banks.map((b) => ({ id: b.id, account_name: b.account_name, bank_name: b.bank_name })),
    can_approve: canApprove(user),
  });
}

// ── Entries ─────────────────────────────────────────────────────────────────
async function enrichAll(db, rows) {
  const [cats, projects] = await Promise.all([db.all('expense_categories'), safeAll(db, 'projects')]);
  const C = byId(cats), P = byId(projects);
  return rows.map((e) => {
    const c = C.get(e.category_id);
    const p = P.get(e.project_id);
    return {
      ...e, category_name: c?.name || e.category_code, class_name: CLASS_BY_CODE.get(e.class_code)?.name || e.class_code,
      project_number: p?.project_number || null, project_name: p?.project_name || null, balance_due: e.status === 'posted' ? due(e) : 0,
      payment_mode_label: PAYMENT_MODES[e.payment_mode]?.label || e.payment_mode,
    };
  });
}

async function getEntries({ db, user, query = {} }) {
  const { period, from, to, class_code, category_id, status, project_id, employee_id, cost_type, payment_status, search, limit = 500 } = query;
  let rows = await db.all('expense_entries');
  if (!canApprove(user) || query.mine) rows = rows.filter((e) => num(e.created_by) === num(user.id));
  rows = rows
    .filter((e) => !isMonth(period) || e.period === period)
    .filter((e) => !from || e.expense_date >= from).filter((e) => !to || e.expense_date <= to)
    .filter((e) => !class_code || e.class_code === class_code).filter((e) => !num(category_id) || e.category_id === num(category_id))
    .filter((e) => !status || e.status === status).filter((e) => !num(project_id) || e.project_id === num(project_id))
    .filter((e) => !num(employee_id) || e.employee_id === num(employee_id)).filter((e) => !cost_type || e.cost_type === cost_type)
    .filter((e) => !payment_status || (e.status === 'posted' && e.payment_status === payment_status))
    .filter((e) => !search || [e.expense_no, e.description, e.payee_name, e.invoice_no, e.employee_name].some((x) => like(x, search)))
    .sort((a, b) => String(b.expense_date).localeCompare(String(a.expense_date)) || b.id - a.id);
  const posted = rows.filter((e) => e.status === 'posted');
  const t = (type) => round2(posted.filter((e) => e.cost_type === type).reduce((s, e) => s + num(e.amount), 0));
  const summary = {
    count: rows.length, posted_count: posted.length,
    direct: t('direct'), overhead: t('overhead'), asset: t('asset'), liability: t('liability'),
    vat: round2(posted.reduce((s, e) => s + num(e.vat_amount), 0)),
    awaiting_approval: rows.filter((e) => e.status === 'submitted').length,
    outstanding: round2(posted.reduce((s, e) => s + due(e), 0)),
  };
  return ok({ data: await enrichAll(db, rows.slice(0, num(limit) || 500)), summary });
}

async function getEntry({ db, user, params }) {
  const e = await loadEntry(db, params.id);
  if (!canApprove(user) && num(e.created_by) !== num(user.id)) fail(403, 'You can only open the expenses you entered.');
  const [[row], events, payments] = await Promise.all([
    enrichAll(db, [e]), db.all('expense_events', { expense_id: e.id }), db.all('expense_payments', { expense_id: e.id }),
  ]);
  const journalIds = (await safeAll(db, 'journal_entries', { reference_id: e.id }))
    .filter((j) => j.reference_type === 'expense_entry').sort((a, b) => a.id - b.id).map((j) => j.id);
  const journals = [];
  if (journalIds.length) {
    const accounts = byId(await safeAll(db, 'chart_of_accounts'));
    for (const id of journalIds) {
      const j = await db.get('journal_entries', id).catch(() => null);
      if (!j) continue;
      const lines = (await safeAll(db, 'journal_entry_lines', { entry_id: id })).sort((a, b) => a.line_no - b.line_no);
      journals.push({
        id: j.id, entry_no: j.entry_no, entry_date: j.entry_date, description: j.description, status: j.status,
        lines: lines.map((l) => ({ account_code: accounts.get(l.account_id)?.account_code, account_name: accounts.get(l.account_id)?.account_name, description: l.description, debit: l.debit_amount, credit: l.credit_amount })),
      });
    }
  }
  return ok({
    ...row,
    events: events.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id),
    payments: payments.sort((a, b) => String(a.payment_date).localeCompare(String(b.payment_date)) || a.id - b.id),
    journals,
  });
}

async function createEntry({ db, user, body = {} }) {
  const { f } = await readForm(db, body);
  if (f.bank_account_id && !canApprove(user)) f.bank_account_id = null;
  await checkDuplicates(db, f, null);
  const status = body.submit ? 'submitted' : 'draft';
  const row = await db.insert('expense_entries', {
    expense_no: await db.docNumber('EXPENSE'), ...f, currency_code: 'AED', paid_amount: 0, payment_status: 'unpaid', status,
    created_by: user.id, created_by_name: userName(user), created_at: nowIso(), updated_at: nowIso(),
    submitted_by: status === 'submitted' ? user.id : null, submitted_at: status === 'submitted' ? nowIso() : null,
  });
  await logEvent(db, user, row, 'created', null, 'draft', f.duplicate_reason ? `Possible duplicate accepted: ${f.duplicate_reason}` : null);
  if (status === 'submitted') await logEvent(db, user, row, 'submitted', 'draft', 'submitted');
  return created(ok({ id: row.id, expense_no: row.expense_no, status }, status === 'submitted' ? `${row.expense_no} submitted for approval` : `${row.expense_no} saved as draft`));
}

async function updateEntry({ db, user, params, body = {} }) {
  const e = await loadEntry(db, params.id);
  checkOwner(user, e);
  if (!['draft', 'rejected'].includes(e.status)) fail(400, `${e.expense_no} is ${e.status}: only drafts and rejected expenses can be changed.`);
  const { f } = await readForm(db, body, e);
  if (f.bank_account_id && !canApprove(user)) f.bank_account_id = e.bank_account_id || null;
  await checkDuplicates(db, f, e.id);
  const changes = Object.keys(f).filter((k) => String(f[k] ?? '') !== String(e[k] ?? '') && !['period', 'duplicate_key'].includes(k));
  await db.update('expense_entries', e.id, { ...f, status: 'draft', updated_at: nowIso() });
  await logEvent(db, user, e, 'edited', e.status, 'draft', changes.length ? `Changed: ${changes.join(', ')}` : 'No changes');
  return ok({ id: e.id }, `${e.expense_no} updated`);
}

async function deleteEntry({ db, user, params }) {
  const e = await loadEntry(db, params.id);
  checkOwner(user, e);
  if (!['draft', 'rejected'].includes(e.status)) fail(400, `${e.expense_no} is ${e.status}: a posted expense is voided, not deleted.`);
  await db.remove('expense_entries', e.id);
  await db.audit(user, { action: 'DELETE', module: 'EXPENSES', recordId: e.id, oldValues: { expense_no: e.expense_no, total_amount: e.total_amount, description: e.description } });
  // The trail stays: the deletion is recorded against the old id
  await db.insert('expense_events', { expense_id: e.id, action: 'deleted', from_status: e.status, to_status: null, note: `${e.expense_no} deleted`, user_id: user.id, user_name: userName(user), created_at: nowIso() });
  return ok(null, `${e.expense_no} deleted`);
}

async function submitEntry({ db, user, params }) {
  const e = await loadEntry(db, params.id);
  checkOwner(user, e);
  if (!['draft', 'rejected'].includes(e.status)) fail(400, `${e.expense_no} is already ${e.status}.`);
  await db.update('expense_entries', e.id, { status: 'submitted', submitted_by: user.id, submitted_at: nowIso(), reject_reason: null, updated_at: nowIso() });
  await logEvent(db, user, e, 'submitted', e.status, 'submitted');
  return ok({ id: e.id, status: 'submitted' }, `${e.expense_no} submitted for approval`);
}

async function rejectEntry({ db, user, params, body = {} }) {
  const e = await loadEntry(db, params.id);
  if (e.status !== 'submitted') fail(400, 'Only submitted expenses can be rejected.');
  const reason = String(body.reason || '').trim();
  if (!reason) fail(400, 'Give the reason for rejecting it.');
  await db.update('expense_entries', e.id, { status: 'rejected', rejected_by: user.id, rejected_at: nowIso(), reject_reason: reason, updated_at: nowIso() });
  await logEvent(db, user, e, 'rejected', 'submitted', 'rejected', reason);
  return ok({ id: e.id, status: 'rejected' }, `${e.expense_no} sent back: ${reason}`);
}

// ── Posting ─────────────────────────────────────────────────────────────────
async function cashAccount(db, mode, bankAccountId) {
  if (mode === 'bank' && bankAccountId) {
    const bank = await db.get('bank_accounts', bankAccountId).catch(() => null);
    if (!bank) fail(400, 'Bank account not found.');
    return { accountId: bank.coa_account_id || await accountIdByCode(db, '1121'), bank };
  }
  const accountId = await accountIdByCode(db, PAYMENT_MODES[mode].account);
  if (!accountId) fail(400, `Account ${PAYMENT_MODES[mode].account} is missing from the chart of accounts: run "Update ERP lists".`);
  return { accountId, bank: null };
}

// Money leaving a bank account shows in Cash & Bank (as vouchers do)
async function bankMovement(db, user, bank, { date, amount, out = true, description, reference, journalId, refId }) {
  if (!bank) return;
  const balance = round2(num(bank.current_balance) + (out ? -amount : amount));
  await db.update('bank_accounts', bank.id, { current_balance: balance });
  await db.insert('bank_transactions', {
    transaction_no: await db.docNumber('BANK_TXN'), bank_account_id: bank.id, transaction_date: date,
    transaction_type: out ? 'withdrawal' : 'deposit', description, reference_no: reference, reference_type: 'expense_entries', reference_id: refId,
    debit_amount: out ? 0 : amount, credit_amount: out ? amount : 0, running_balance: balance,
    is_reconciled: 0, journal_entry_id: journalId, created_by: user.id, created_at: nowIso(),
  });
}

async function postEntry({ db, user, params, body = {} }) {
  const e = await loadEntry(db, params.id);
  if (!['submitted', 'draft'].includes(e.status)) fail(400, `${e.expense_no} is ${e.status}: only submitted (or draft) expenses can be posted.`);
  const cat = await db.get('expense_categories', e.category_id);
  if (!cat) fail(400, 'The category of this expense no longer exists.');
  await checkOpenPeriod(db, e.expense_date);
  const bankId = num(body.bank_account_id) || e.bank_account_id;
  const debitId = await accountIdByCode(db, cat.account_code);
  if (!debitId) fail(400, `Account ${cat.account_code} (${cat.name}) is missing from the chart of accounts: run "Update ERP lists".`);
  const { accountId: creditId, bank } = await cashAccount(db, e.payment_mode, e.payment_mode === 'bank' ? bankId : null);
  const vatId = num(e.vat_amount) > 0 ? await accountIdByCode(db, '1161') : null;
  if (num(e.vat_amount) > 0 && !vatId) fail(400, 'Account 1161 VAT Recoverable is missing from the chart of accounts.');
  const who = e.payee_name || e.employee_name || '';
  const lines = [
    { account_id: debitId, description: `${cat.name}: ${e.description}`, debit_amount: num(e.amount), credit_amount: 0 },
    ...(vatId ? [{ account_id: vatId, description: 'Input VAT recoverable', debit_amount: num(e.vat_amount), credit_amount: 0 }] : []),
    { account_id: creditId, description: `${PAYMENT_MODES[e.payment_mode].label}${who ? ` – ${who}` : ''}`, debit_amount: 0, credit_amount: num(e.total_amount) },
  ];
  const journal = await writeJournal(db, user, {
    entry_date: e.expense_date, entry_type: 'expense', reference_type: 'expense_entry', reference_id: e.id, reference_no: e.expense_no,
    description: `${e.expense_no} ${CLASS_BY_CODE.get(e.class_code)?.name || ''} / ${cat.name}: ${e.description}`, status: 'posted', lines,
  });
  const paid = PAYMENT_MODES[e.payment_mode].paid;
  await bankMovement(db, user, bank, { date: e.expense_date, amount: num(e.total_amount), description: `${e.expense_no} ${e.description}`, reference: e.invoice_no || e.expense_no, journalId: journal.id, refId: e.id });
  let fixedAssetId = null;
  if (num(e.register_asset) && cat.asset_category) {
    const r = await assetsHandlers.createAsset({ db, user, body: {
      asset_name: e.description, asset_category: cat.asset_category, purchase_date: e.expense_date, purchase_cost: num(e.amount),
      useful_life_years: num(e.useful_life_years), supplier_id: e.supplier_id, purchase_ref: e.invoice_no || e.expense_no,
      assigned_to: e.employee_name || null, notes: `From expense ${e.expense_no}`,
    } });
    fixedAssetId = r.data.id;
  }
  await db.update('expense_entries', e.id, {
    status: 'posted', posted_by: user.id, posted_at: nowIso(), journal_entry_id: journal.id, debit_account_id: debitId, credit_account_id: creditId,
    bank_account_id: bank ? bank.id : null, paid_amount: paid ? num(e.total_amount) : 0, payment_status: paid ? 'paid' : 'unpaid',
    fixed_asset_id: fixedAssetId, updated_at: nowIso(),
  });
  await logEvent(db, user, e, 'posted', e.status, 'posted', `Journal ${journal.entry_no}${fixedAssetId ? ', added to the asset register' : ''}`);
  return ok({ id: e.id, status: 'posted', journal_entry_id: journal.id, entry_no: journal.entry_no, fixed_asset_id: fixedAssetId },
    `${e.expense_no} approved and posted, journal ${journal.entry_no}${paid ? '' : `; AED ${num(e.total_amount).toFixed(2)} outstanding`}`);
}

// ── Paying an outstanding expense ───────────────────────────────────────────
async function payEntry({ db, user, params, body = {} }) {
  const e = await loadEntry(db, params.id);
  if (e.status !== 'posted') fail(400, 'Only posted expenses can be paid.');
  const balance = due(e);
  if (balance <= 0.005) fail(400, `${e.expense_no} is already paid.`);
  const amount = round2(num(body.amount) || balance);
  if (amount <= 0) fail(400, 'The amount must be more than 0.');
  if (amount > balance + 0.005) fail(400, `Only AED ${balance.toFixed(2)} is outstanding on ${e.expense_no}.`);
  const date = body.payment_date || today();
  if (date > today()) fail(400, 'The payment date cannot be in the future.');
  if (date < e.expense_date) fail(400, 'The payment date cannot be before the expense date.');
  const mode = body.payment_mode || 'bank';
  if (!SETTLE_MODES.includes(mode)) fail(400, 'Pay by cash, petty cash, bank or credit card.');
  await checkOpenPeriod(db, date);
  const { accountId, bank } = await cashAccount(db, mode, num(body.bank_account_id) || null);
  const journal = await writeJournal(db, user, {
    entry_date: date, entry_type: 'payment', reference_type: 'expense_entry', reference_id: e.id, reference_no: e.expense_no,
    description: `Payment of ${e.expense_no} – ${e.payee_name || e.employee_name || ''}`, status: 'posted',
    lines: [
      { account_id: e.credit_account_id, description: `Settles ${e.expense_no}`, debit_amount: amount, credit_amount: 0 },
      { account_id: accountId, description: PAYMENT_MODES[mode].label, debit_amount: 0, credit_amount: amount },
    ],
  });
  const pay = await db.insert('expense_payments', {
    payment_no: await db.docNumber('EXPENSE_PAY'), expense_id: e.id, payment_date: date, amount, payment_mode: mode, bank_account_id: bank?.id || null,
    reference: body.reference || null, journal_entry_id: journal.id, notes: body.notes || null, created_by: user.id, created_at: nowIso(),
  });
  await bankMovement(db, user, bank, { date, amount, description: `${pay.payment_no} for ${e.expense_no}`, reference: body.reference || pay.payment_no, journalId: journal.id, refId: e.id });
  const paidAmount = round2(num(e.paid_amount) + amount);
  const payment_status = paidAmount >= num(e.total_amount) - 0.005 ? 'paid' : 'partial';
  await db.update('expense_entries', e.id, { paid_amount: paidAmount, payment_status, updated_at: nowIso() });
  await logEvent(db, user, e, 'paid', 'posted', 'posted', `${pay.payment_no}: AED ${amount.toFixed(2)} by ${PAYMENT_MODES[mode].label} (journal ${journal.entry_no})`);
  return ok({ payment_no: pay.payment_no, paid_amount: paidAmount, balance_due: round2(num(e.total_amount) - paidAmount), payment_status, entry_no: journal.entry_no },
    `${pay.payment_no} recorded: AED ${amount.toFixed(2)} paid on ${e.expense_no}`);
}

// ── Voiding a posted expense: reversing entries, never deleting ─────────────
async function reverse(db, user, journalId, date, why) {
  const j = await db.get('journal_entries', journalId);
  if (!j) return null;
  const lines = (await db.all('journal_entry_lines', { entry_id: j.id })).sort((a, b) => a.line_no - b.line_no);
  const rev = await writeJournal(db, user, {
    entry_date: date, entry_type: 'adjustment', reference_type: j.reference_type, reference_id: j.reference_id, reference_no: j.reference_no,
    description: `Reversal of ${j.entry_no}: ${why}`, reversed_entry_id: j.id, status: 'posted',
    lines: lines.map((l) => ({ account_id: l.account_id, description: l.description, debit_amount: l.credit_amount, credit_amount: l.debit_amount })),
  });
  await db.update('journal_entries', j.id, { status: 'reversed', updated_at: nowIso() });
  return rev;
}

async function voidEntry({ db, user, params, body = {} }) {
  const e = await loadEntry(db, params.id);
  if (e.status !== 'posted') fail(400, 'Only posted expenses are voided (drafts can simply be deleted).');
  const reason = String(body.reason || '').trim();
  if (!reason) fail(400, 'Give the reason for voiding it.');
  const date = body.void_date || today();
  if (date < e.expense_date) fail(400, 'The void date cannot be before the expense date.');
  await checkOpenPeriod(db, date);
  if (e.fixed_asset_id) {
    const posted = (await safeAll(db, 'asset_depreciation_schedule', { asset_id: e.fixed_asset_id })).some((r) => num(r.is_posted) === 1);
    if (posted) fail(400, 'Depreciation has been posted on the asset bought with this expense: dispose of the asset in Asset Management instead.');
  }
  const payments = await db.all('expense_payments', { expense_id: e.id });
  const bank = e.bank_account_id ? await db.get('bank_accounts', e.bank_account_id).catch(() => null) : null;
  for (const p of payments) {
    await reverse(db, user, p.journal_entry_id, date, `void of ${e.expense_no}`);
    if (p.bank_account_id) await bankMovement(db, user, await db.get('bank_accounts', p.bank_account_id), { date, amount: num(p.amount), out: false, description: `Reversal of ${p.payment_no} (${e.expense_no} voided)`, reference: p.payment_no, refId: e.id });
  }
  const rev = await reverse(db, user, e.journal_entry_id, date, reason);
  if (bank) await bankMovement(db, user, bank, { date, amount: num(e.total_amount), out: false, description: `Reversal of ${e.expense_no} (voided)`, reference: e.expense_no, journalId: rev?.id, refId: e.id });
  if (e.fixed_asset_id) {
    await db.removeWhere('asset_depreciation_schedule', { asset_id: e.fixed_asset_id });
    await db.remove('fixed_assets', e.fixed_asset_id).catch(() => {});
  }
  await db.update('expense_entries', e.id, { status: 'void', voided_by: user.id, voided_at: nowIso(), void_date: date, void_reason: reason, reversal_entry_id: rev?.id || null, updated_at: nowIso() });
  await logEvent(db, user, e, 'voided', 'posted', 'void', `${reason} (reversal ${rev?.entry_no || '—'}${payments.length ? `, ${payments.length} payment(s) reversed` : ''})`);
  return ok({ id: e.id, status: 'void', reversal_entry_no: rev?.entry_no }, `${e.expense_no} voided; reversal ${rev?.entry_no}`);
}

// ── Outstanding payments and liabilities ────────────────────────────────────
async function ledgerBalances(db, from, to) {
  const entries = (await db.all('journal_entries', { status: BOOKED })).filter((j) => (!from || j.entry_date >= from) && (!to || j.entry_date <= to));
  const ids = new Set(entries.map((j) => j.id));
  const totals = new Map();
  if (!ids.size) return totals;
  for (const l of await db.all('journal_entry_lines')) {
    if (!ids.has(l.entry_id)) continue;
    const t = totals.get(l.account_id) || { debit: 0, credit: 0 };
    t.debit += num(l.debit_base ?? l.debit_amount); t.credit += num(l.credit_base ?? l.credit_amount);
    totals.set(l.account_id, t);
  }
  return totals;
}
// Balance in the direction the account type grows (assets and expenses: debit)
const balanceOf = (a, t = { debit: 0, credit: 0 }, withOpening = true) => {
  const debitSide = ['asset', 'expense'].includes(a.account_type);
  const move = debitSide ? t.debit - t.credit : t.credit - t.debit;
  const opening = withOpening ? num(a.opening_balance) * ((a.normal_balance === 'debit') === debitSide ? 1 : -1) : 0;
  return round2(move + opening);
};

async function getOutstanding({ db, query = {} }) {
  const asOf = query.as_of || today();
  const rows = (await db.all('expense_entries', { status: 'posted' })).filter((e) => due(e) > 0.005 && e.expense_date <= asOf);
  const bucket = (days) => (days <= 0 ? 'current' : days <= 30 ? 'd1_30' : days <= 60 ? 'd31_60' : days <= 90 ? 'd61_90' : 'over_90');
  const items = (await enrichAll(db, rows)).map((e) => {
    const overdue = Math.max(0, daysBetween(e.due_date || e.expense_date, asOf));
    return { ...e, days_overdue: overdue, bucket: bucket(daysBetween(e.due_date || e.expense_date, asOf)), owed_to: e.payment_mode === 'employee' ? 'employee' : 'supplier' };
  }).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || a.id - b.id);
  const aging = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, over_90: 0 };
  for (const i of items) aging[i.bucket] = round2(aging[i.bucket] + i.balance_due);
  const sum = (f) => round2(items.filter(f).reduce((s, i) => s + i.balance_due, 0));

  // Every liability in the books, from the ledger
  const [accounts, totals] = await Promise.all([loadAccounts(db), ledgerBalances(db, null, asOf)]);
  const liabilities = accounts.filter((a) => a.account_type === 'liability' && num(a.allow_direct_posting) === 1)
    .map((a) => ({ account_code: a.account_code, account_name: a.account_name, balance: balanceOf(a, totals.get(a.id)) }))
    .filter((a) => Math.abs(a.balance) > 0.004).sort((a, b) => a.account_code.localeCompare(b.account_code));

  // Supplier bills kept in Purchase (they are not posted to the ledger)
  const [bills, suppliers] = await Promise.all([safeAll(db, 'supplier_invoices'), safeAll(db, 'suppliers')]);
  const S = byId(suppliers);
  const purchase = bills.filter((b) => !['draft', 'cancelled', 'paid'].includes(b.status) && num(b.total_amount) - num(b.amount_paid) > 0.005)
    .map((b) => ({ id: b.id, invoice_number: b.invoice_number, supplier_inv_no: b.supplier_inv_no, supplier_name: S.get(b.supplier_id)?.company_name || null,
      invoice_date: b.invoice_date, due_date: b.due_date, balance_due: round2(num(b.total_amount) - num(b.amount_paid)), days_overdue: b.due_date ? Math.max(0, daysBetween(b.due_date, asOf)) : 0 }))
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  return ok({
    as_of: asOf, items, aging,
    summary: {
      total: sum(() => true), suppliers: sum((i) => i.owed_to === 'supplier'), employees: sum((i) => i.owed_to === 'employee'),
      overdue: sum((i) => i.days_overdue > 0), count: items.length,
      purchase_bills: round2(purchase.reduce((s, b) => s + b.balance_due, 0)),
      ledger_liabilities: round2(liabilities.reduce((s, a) => s + a.balance, 0)),
    },
    liabilities, purchase_bills: purchase,
  });
}

// ── Monthly tracking ────────────────────────────────────────────────────────
async function getMonthly({ db, query = {} }) {
  const year = String(parseInt(query.year, 10) || new Date().getFullYear());
  const rows = (await db.all('expense_entries', { status: 'posted' })).filter((e) => String(e.expense_date).startsWith(year));
  const cats = byId(await db.all('expense_categories'));
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const blank = () => months.map(() => 0);
  const classes = EXPENSE_CLASSES.map((c) => ({ ...c, months: blank(), total: 0, categories: new Map() }));
  const C = new Map(classes.map((c) => [c.code, c]));
  const nature = { direct: blank(), overhead: blank(), asset: blank(), liability: blank(), vat: blank() };
  const byProject = new Map(), byEmployee = new Map();
  for (const e of rows) {
    const m = Number(e.expense_date.slice(5, 7)) - 1;
    const amt = num(e.amount);
    const c = C.get(e.class_code);
    if (c) {
      c.months[m] = round2(c.months[m] + amt); c.total = round2(c.total + amt);
      const cat = c.categories.get(e.category_id) || { category_id: e.category_id, name: cats.get(e.category_id)?.name || e.category_code, months: blank(), total: 0 };
      cat.months[m] = round2(cat.months[m] + amt); cat.total = round2(cat.total + amt);
      c.categories.set(e.category_id, cat);
    }
    if (nature[e.cost_type]) nature[e.cost_type][m] = round2(nature[e.cost_type][m] + amt);
    nature.vat[m] = round2(nature.vat[m] + num(e.vat_amount));
    if (e.project_id) {
      const p = byProject.get(e.project_id) || { project_id: e.project_id, direct: 0, overhead: 0, total: 0 };
      if (e.cost_type === 'direct') p.direct = round2(p.direct + amt); else if (e.cost_type === 'overhead') p.overhead = round2(p.overhead + amt);
      p.total = round2(p.direct + p.overhead); byProject.set(e.project_id, p);
    }
    if (e.employee_id) {
      const w = byEmployee.get(e.employee_id) || { employee_id: e.employee_id, employee_name: e.employee_name, total: 0, count: 0 };
      w.total = round2(w.total + amt); w.count++; byEmployee.set(e.employee_id, w);
    }
  }
  const projects = byId(await safeAll(db, 'projects'));
  const totals = Object.fromEntries(Object.entries(nature).map(([k, v]) => [k, { months: v, total: round2(v.reduce((s, x) => s + x, 0)) }]));
  const spend = months.map((_, i) => round2(nature.direct[i] + nature.overhead[i]));
  return ok({
    year: Number(year), months,
    classes: classes.map(({ categories: cs, ...c }) => ({ ...c, categories: [...cs.values()].sort((a, b) => b.total - a.total) })),
    totals, spend: { months: spend, total: round2(spend.reduce((s, x) => s + x, 0)) },
    by_project: [...byProject.values()].map((p) => ({ ...p, project_number: projects.get(p.project_id)?.project_number, project_name: projects.get(p.project_id)?.project_name })).sort((a, b) => b.total - a.total),
    by_employee: [...byEmployee.values()].sort((a, b) => b.total - a.total),
  });
}

// ── Monthly Profit & Loss (from the ledger) ─────────────────────────────────
const SUBTYPE_GROUP = {
  payroll: 'EMP', employee: 'EMP', hse: 'HSE', training: 'TRAIN', vehicle: 'VEH', g_and_a: 'ADMIN',
  selling: 'SELL', financial: 'FIN', depreciation: 'DEP', other: 'OTHER',
};
const OVERHEAD_GROUPS = [
  ['EMP', 'Employee Expenses'], ['HSE', 'HSE & Safety'], ['TRAIN', 'Technical Training'], ['VEH', 'Vehicle Expenses'],
  ['ADMIN', 'Administrative Expenses'], ['SELL', 'Selling & Distribution'], ['DEP', 'Depreciation'], ['FIN', 'Finance Costs'], ['OTHER', 'Other Overheads'],
];

async function getProfitAndLoss({ db, query = {} }) {
  const month = isMonth(query.month) ? query.month : monthOf(today());
  const from = `${month}-01`, to = monthEnd(month), yearFrom = `${month.slice(0, 4)}-01-01`;
  const [accounts, mTotals, yTotals, cats] = await Promise.all([loadAccounts(db), ledgerBalances(db, from, to), ledgerBalances(db, yearFrom, to), db.all('expense_categories')]);
  const classOfAccount = new Map(cats.filter((c) => c.cost_type === 'overhead').map((c) => [c.account_code, c.class_code]));
  const posting = accounts.filter((a) => num(a.allow_direct_posting) === 1).sort((a, b) => a.account_code.localeCompare(b.account_code));
  const line = (a) => ({ account_code: a.account_code, account_name: a.account_name, month: balanceOf(a, mTotals.get(a.id), false), ytd: balanceOf(a, yTotals.get(a.id), false) });
  const keep = (rows) => rows.filter((r) => Math.abs(r.month) > 0.004 || Math.abs(r.ytd) > 0.004);
  const section = (rows) => ({ items: keep(rows), month: round2(rows.reduce((s, r) => s + r.month, 0)), ytd: round2(rows.reduce((s, r) => s + r.ytd, 0)) });
  const revenue = section(posting.filter((a) => a.account_type === 'revenue').map(line));
  const expenses = posting.filter((a) => a.account_type === 'expense');
  const costOfSales = section(expenses.filter((a) => ['cogs', 'contra_cogs'].includes(a.account_subtype)).map(line));
  const direct = section(expenses.filter((a) => a.account_subtype === 'direct_project').map(line));
  const tax = section(expenses.filter((a) => a.account_subtype === 'tax').map(line));
  const opex = expenses.filter((a) => !['cogs', 'contra_cogs', 'direct_project', 'tax'].includes(a.account_subtype));
  const groupOf = (a) => classOfAccount.get(a.account_code) || SUBTYPE_GROUP[a.account_subtype] || 'OTHER';
  const overheads = OVERHEAD_GROUPS.map(([code, name]) => ({ code, name, ...section(opex.filter((a) => groupOf(a) === code).map(line)) }))
    .filter((g) => g.items.length);
  const totalOverheads = { month: round2(overheads.reduce((s, g) => s + g.month, 0)), ytd: round2(overheads.reduce((s, g) => s + g.ytd, 0)) };
  const diff = (a, ...b) => ({ month: round2(a.month - b.reduce((s, x) => s + x.month, 0)), ytd: round2(a.ytd - b.reduce((s, x) => s + x.ytd, 0)) });
  const gross = diff(revenue, costOfSales, direct);
  const operating = diff(gross, totalOverheads);
  const net = diff(operating, tax);
  const margin = (p, r) => (r > 0 ? round2((p / r) * 100) : null);
  return ok({
    month, from, to, year_from: yearFrom,
    revenue, cost_of_sales: costOfSales, direct_project_costs: direct, gross_profit: gross,
    overheads, total_overheads: totalOverheads, operating_profit: operating, corporate_tax: tax, net_profit: net,
    margins: { gross: { month: margin(gross.month, revenue.month), ytd: margin(gross.ytd, revenue.ytd) }, net: { month: margin(net.month, revenue.month), ytd: margin(net.ytd, revenue.ytd) } },
  });
}

// ── Balance Sheet at the end of a month (from the ledger) ───────────────────
async function getBalanceSheet({ db, query = {} }) {
  const month = isMonth(query.month) ? query.month : monthOf(today());
  const asOf = monthEnd(month), yearFrom = `${month.slice(0, 4)}-01-01`;
  const [accounts, totals, before] = await Promise.all([loadAccounts(db), ledgerBalances(db, null, asOf), ledgerBalances(db, null, addDays(yearFrom, -1))]);
  const byIdA = byId(accounts);
  const groupName = (a) => {
    let p = a;
    while (p && num(p.level) > 2) p = byIdA.get(p.parent_account_id);
    return p && num(p.level) === 2 && num(p.is_header) === 1 ? p.account_name : null;
  };
  const posting = accounts.filter((a) => num(a.allow_direct_posting) === 1).sort((a, b) => a.account_code.localeCompare(b.account_code));
  const build = (type, fallback) => {
    const groups = new Map();
    for (const a of posting.filter((x) => x.account_type === type)) {
      const balance = balanceOf(a, totals.get(a.id));
      if (Math.abs(balance) < 0.005) continue;
      const g = groupName(a) || fallback;
      const cur = groups.get(g) || { name: g, items: [], total: 0 };
      cur.items.push({ account_code: a.account_code, account_name: a.account_name, balance });
      cur.total = round2(cur.total + balance);
      groups.set(g, cur);
    }
    const list = [...groups.values()];
    return { groups: list, total: round2(list.reduce((s, g) => s + g.total, 0)) };
  };
  const assets = build('asset', 'Other Assets'), liabilities = build('liability', 'Other Liabilities'), equity = build('equity', 'Equity');
  const pnl = (t, withOpening) => round2(posting.reduce((s, a) => {
    if (a.account_type === 'revenue') return s + balanceOf(a, t.get(a.id), withOpening);
    if (a.account_type === 'expense') return s - balanceOf(a, t.get(a.id), withOpening);
    return s;
  }, 0));
  const earlier = pnl(before, true);
  const thisYear = round2(pnl(totals, true) - earlier);
  const eqGroup = equity.groups[0] || { name: 'Equity', items: [], total: 0 };
  if (!equity.groups.length) equity.groups.push(eqGroup);
  if (Math.abs(earlier) > 0.004) eqGroup.items.push({ account_code: '', account_name: 'Profit of earlier years (not yet closed)', balance: earlier });
  if (Math.abs(thisYear) > 0.004) eqGroup.items.push({ account_code: '', account_name: `Profit for ${month.slice(0, 4)} to date`, balance: thisYear });
  eqGroup.total = round2(eqGroup.items.reduce((s, i) => s + i.balance, 0));
  equity.total = round2(equity.groups.reduce((s, g) => s + g.total, 0));
  const totalLE = round2(liabilities.total + equity.total);
  return ok({ month, as_of: asOf, assets, liabilities, equity, total_liabilities_equity: totalLE, is_balanced: Math.abs(assets.total - totalLE) < 0.01, difference: round2(assets.total - totalLE) });
}

// ── Project profitability ───────────────────────────────────────────────────
async function getProjectProfitability({ db, query = {} }) {
  const { from, to } = query;
  const inRange = (d) => (!from || String(d) >= from) && (!to || String(d).slice(0, 10) <= to);
  const [projects, invoices, allocs, siteExp, entries, customers, cats] = await Promise.all([
    safeAll(db, 'projects'), safeAll(db, 'project_invoices'), safeAll(db, 'employee_project_allocations'), safeAll(db, 'project_expenses'),
    db.all('expense_entries', { status: 'posted' }), safeAll(db, 'customers'), db.all('expense_categories'),
  ]);
  const CU = byId(customers), CAT = byId(cats);
  const rows = projects.filter((p) => p.status !== 'cancelled').map((p) => {
    const mine = (list, dateCol) => list.filter((x) => x.project_id === p.id && inRange(x[dateCol]));
    const invoiced = round2(mine(invoices, 'invoice_date').filter((i) => !['draft', 'cancelled'].includes(i.status)).reduce((s, i) => s + num(i.invoice_amount), 0));
    const received = round2(mine(invoices, 'invoice_date').filter((i) => i.status === 'paid').reduce((s, i) => s + num(i.invoice_amount), 0));
    const manpower = round2(mine(allocs, 'allocation_date').reduce((s, a) => s + num(a.calculated_cost), 0));
    const site = round2(mine(siteExp, 'expense_date').reduce((s, x) => s + num(x.total_amount), 0));
    const exp = mine(entries, 'expense_date');
    const directLines = new Map();
    for (const e of exp.filter((x) => x.cost_type === 'direct')) {
      const n = CAT.get(e.category_id)?.name || e.category_code;
      directLines.set(n, round2((directLines.get(n) || 0) + num(e.amount)));
    }
    const classified = round2([...directLines.values()].reduce((s, x) => s + x, 0));
    const overheads = round2(exp.filter((x) => x.cost_type === 'overhead').reduce((s, e) => s + num(e.amount), 0));
    const directCost = round2(classified + manpower + site);
    const contract = num(p.approved_budget) || num(p.quotation_value);
    const gross = round2(invoiced - directCost);
    return {
      project_id: p.id, project_number: p.project_number, project_name: p.project_name, status: p.status, customer_name: CU.get(p.customer_id)?.company_name || null,
      completion_percentage: num(p.completion_percentage), contract_value: contract, invoiced, received, outstanding_receipts: round2(invoiced - received),
      direct_costs: { classified, by_category: Object.fromEntries(directLines), manpower, site_expenses: site, total: directCost },
      gross_profit: gross, gross_margin: invoiced > 0 ? round2((gross / invoiced) * 100) : null,
      project_overheads: overheads, contribution: round2(gross - overheads),
      budget_used_pct: contract > 0 ? round2((directCost / contract) * 100) : null, expected_margin_at_contract: round2(contract - directCost),
    };
  }).filter((r) => r.invoiced || r.direct_costs.total || r.project_overheads || ['active', 'completed', 'in_progress'].includes(r.status))
    .sort((a, b) => String(b.project_number).localeCompare(String(a.project_number)));
  const sumOf = (k) => round2(rows.reduce((s, r) => s + num(typeof k === 'function' ? k(r) : r[k]), 0));
  return ok({
    from: from || null, to: to || null, data: rows,
    totals: { contract_value: sumOf('contract_value'), invoiced: sumOf('invoiced'), direct_costs: sumOf((r) => r.direct_costs.total), gross_profit: sumOf('gross_profit'), project_overheads: sumOf('project_overheads'), contribution: sumOf('contribution') },
  });
}

// ── Categories ──────────────────────────────────────────────────────────────
async function getCategories({ db }) {
  const [cats, accounts, entries] = await Promise.all([categories(db), safeAll(db, 'chart_of_accounts'), db.all('expense_entries')]);
  const A = new Map(accounts.map((a) => [a.account_code, a]));
  const used = new Map();
  for (const e of entries) used.set(e.category_id, (used.get(e.category_id) || 0) + 1);
  return ok({
    classes: EXPENSE_CLASSES.map((c) => ({
      ...c,
      categories: cats.filter((x) => x.class_code === c.code).map((x) => ({ ...x, account_name: A.get(x.account_code)?.account_name || null, entries: used.get(x.id) || 0 })),
    })),
    accounts: accounts.filter((a) => num(a.allow_direct_posting) === 1 && ['asset', 'liability', 'expense'].includes(a.account_type))
      .sort((a, b) => a.account_code.localeCompare(b.account_code)).map((a) => ({ account_code: a.account_code, account_name: a.account_name, account_type: a.account_type })),
  });
}

async function checkCategoryAccount(db, classCode, code) {
  const [a] = await db.all('chart_of_accounts', { account_code: String(code || '') });
  if (!a) fail(400, `Account ${code} is not in the chart of accounts.`);
  if (num(a.allow_direct_posting) !== 1) fail(400, `${a.account_code} ${a.account_name} is a header account.`);
  const nature = CLASS_BY_CODE.get(classCode)?.nature;
  const want = { asset: 'asset', liability: 'liability', direct: 'expense', overhead: 'expense' }[nature];
  if (a.account_type !== want) fail(400, `${CLASS_BY_CODE.get(classCode).name} needs ${want === 'expense' ? 'an expense' : `a${want === 'asset' ? 'n' : ''} ${want}`} account; ${a.account_code} is ${a.account_type}.`);
  if (nature === 'direct' && a.account_subtype !== 'direct_project') fail(400, 'Direct project costs need a Direct Project Costs account (55xx).');
  if (nature === 'overhead' && ['direct_project', 'cogs', 'contra_cogs'].includes(a.account_subtype)) fail(400, 'Overheads need an operating expense account (6xxx), not a cost of sales account.');
}

async function createCategory({ db, user, body = {} }) {
  const cls = CLASS_BY_CODE.get(body.class_code);
  if (!cls) fail(400, 'Choose the class.');
  const name = String(body.name || '').trim();
  if (!name) fail(400, 'The name is required.');
  await checkCategoryAccount(db, cls.code, body.account_code);
  const all = await db.all('expense_categories');
  if (all.some((c) => c.class_code === cls.code && norm(c.name) === norm(name))) fail(400, `${name} already exists in ${cls.name}.`);
  const n = all.filter((c) => c.class_code === cls.code).length + 1;
  const code = String(body.code || `${cls.code}-${String(n).padStart(2, '0')}`).toUpperCase();
  if (all.some((c) => c.code === code)) fail(400, `Code ${code} is already used.`);
  const row = await db.insert('expense_categories', {
    code, class_code: cls.code, name, description: body.description || null, account_code: String(body.account_code), cost_type: cls.nature,
    requires_project: cls.nature === 'direct' ? 1 : num(body.requires_project) ? 1 : 0, requires_employee: num(body.requires_employee) ? 1 : 0,
    requires_supplier: num(body.requires_supplier) ? 1 : 0, requires_customer: 0, vat_applicable: body.vat_applicable === undefined ? 1 : (num(body.vat_applicable) ? 1 : 0),
    asset_category: cls.nature === 'asset' ? body.asset_category || null : null, sort_order: all.length + 1, is_active: 1, updated_by: user.id, updated_at: nowIso(),
  });
  await db.audit(user, { action: 'CREATE', module: 'EXP_CAT', recordId: row.id, newValues: { code, name, account_code: body.account_code } });
  return created(ok({ id: row.id, code }, `Category ${name} added`));
}

async function updateCategory({ db, user, params, body = {} }) {
  const c = await db.get('expense_categories', num(params.id));
  if (!c) fail(404, 'Category not found');
  const patch = {};
  if (body.name !== undefined) { if (!String(body.name).trim()) fail(400, 'The name is required.'); patch.name = String(body.name).trim(); }
  if (body.description !== undefined) patch.description = body.description || null;
  if (body.account_code !== undefined && String(body.account_code) !== c.account_code) { await checkCategoryAccount(db, c.class_code, body.account_code); patch.account_code = String(body.account_code); }
  for (const k of ['requires_employee', 'requires_supplier', 'vat_applicable', 'is_active']) if (body[k] !== undefined) patch[k] = num(body[k]) ? 1 : 0;
  if (body.requires_project !== undefined && c.cost_type !== 'direct') patch.requires_project = num(body.requires_project) ? 1 : 0;
  await db.update('expense_categories', c.id, { ...patch, updated_by: user.id, updated_at: nowIso() });
  await db.audit(user, { action: 'UPDATE', module: 'EXP_CAT', recordId: c.id, oldValues: { account_code: c.account_code, name: c.name, is_active: c.is_active }, newValues: patch });
  return ok(null, patch.account_code ? `${c.name} now posts to ${patch.account_code} (posted expenses keep their account)` : `${c.name} updated`);
}

export default {
  getLookups, getEntries, getEntry, createEntry, updateEntry, deleteEntry, submitEntry, rejectEntry, postEntry, payEntry, voidEntry,
  getOutstanding, getMonthly, getProfitAndLoss, getBalanceSheet, getProjectProfitability, getCategories, createCategory, updateCategory,
};

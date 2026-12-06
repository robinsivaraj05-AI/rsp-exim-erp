// Port of backend/src/controllers/financeController.js for SharePoint mode.
// Same routes and response shapes; data lives in SharePoint lists.
// Changes from the server version (it had bugs here):
//   • reports count only posted lines (the SQL joins also summed draft lines)
//   • reversed entries still count, and their reversal cancels them
//   • contra accounts (accumulated depreciation, sales returns, purchase
//     returns) reduce their section instead of adding to it
//   • the balance sheet shows profit not yet closed to retained earnings, so
//     it balances
//   • approving a voucher with a bank account also records the bank
//     transaction, so Cash & Bank and the cash flow report show it
//   • the ledger's running balance runs across pages
//   • editing an account no longer clears fields the form did not send
//   • fixed asset codes use their own number sequence (FA-00001)
import { ok1, created, fail, paginate, like, num, round2, nowIso, byId } from '../core';
import { childrenOf } from './stock';
import { BOOKED, loadAccounts, writeJournal, applyBalances, checkLineAccounts, accountIdByCode } from './ledger';

const byCode = (a, b) => String(a.account_code).localeCompare(String(b.account_code));
const newestFirst = (dateCol) => (a, b) => String(b[dateCol]).localeCompare(String(a[dateCol])) || b.id - a.id;
const inRange = (d, from, to) => (!from || String(d) >= from) && (!to || String(d).slice(0, 10) <= to);

async function usersById(db) {
  return byId(await db.all('users'), 'sp_user_id');
}

// ── Chart of accounts ───────────────────────────────────────────────────────
async function getAccounts({ db, query }) {
  const { type, search, include_header, is_active = 1 } = query;
  let rows = await loadAccounts(db);
  const names = byId(rows);
  if (type) rows = rows.filter((a) => a.account_type === type);
  if (search) rows = rows.filter((a) => like(a.account_code, search) || like(a.account_name, search));
  if (include_header !== 'true') rows = rows.filter((a) => num(a.allow_direct_posting) === 1);
  if (is_active !== 'all') rows = rows.filter((a) => num(a.is_active) === parseInt(is_active, 10));
  rows.sort(byCode);
  return ok1(rows.map((a) => ({ ...a, parent_name: names.get(a.parent_account_id)?.account_name ?? null })));
}

async function getAccountTree({ db }) {
  const rows = (await loadAccounts(db)).filter((a) => num(a.is_active) === 1).sort(byCode);
  const map = new Map(rows.map((r) => [r.id, { ...r, children: [] }]));
  const tree = [];
  for (const r of rows) {
    if (r.parent_account_id && map.has(r.parent_account_id)) map.get(r.parent_account_id).children.push(map.get(r.id));
    else if (!r.parent_account_id) tree.push(map.get(r.id));
  }
  return ok1(tree);
}

async function createAccount({ db, body, user }) {
  const { account_code, account_name, account_type, account_subtype, parent_account_id, normal_balance, is_header, description, currency_code } = body;
  if (!account_code || !account_name || !account_type || !normal_balance) fail(400, 'Account code, name, type, and normal balance are required.');
  if ((await db.all('chart_of_accounts', { account_code: String(account_code) })).length) fail(409, 'Account code already exists.');
  const parent = parent_account_id ? await db.get('chart_of_accounts', parent_account_id) : null;
  const row = await db.insert('chart_of_accounts', {
    account_code: String(account_code), account_name, account_type, account_subtype: account_subtype || null,
    parent_account_id: parent?.id || null, parent_code: parent?.account_code || null, level: parent ? num(parent.level) + 1 : 1,
    is_header: is_header ? 1 : 0, normal_balance, description: description || null, currency_code: currency_code || 'AED',
    allow_direct_posting: is_header ? 0 : 1, opening_balance: 0, current_balance: 0, is_active: 1, created_at: nowIso(), updated_at: nowIso(),
  });
  await db.audit(user, { action: 'CREATE', module: 'FIN_COA', recordId: row.id, newValues: body });
  return created(ok1({ id: row.id }, 'Account created'));
}

async function updateAccount({ db, params, body }) {
  const acc = await db.get('chart_of_accounts', params.id);
  if (!acc) fail(404, 'Account not found.');
  const patch = { updated_at: nowIso() };
  for (const f of ['account_name', 'account_subtype', 'description']) if (body[f] !== undefined) patch[f] = body[f] === '' && f !== 'account_name' ? null : body[f];
  if (body.is_active !== undefined && body.is_active !== null) patch.is_active = body.is_active ? 1 : 0;
  if (patch.account_name === '') fail(400, 'Account name is required.');
  await db.update('chart_of_accounts', acc.id, patch);
  return ok1(null, 'Account updated');
}

async function getAccountLedger({ db, params, query }) {
  const { from_date, to_date, page = 1, limit = 50 } = query;
  const account = await db.get('chart_of_accounts', params.id);
  if (!account) fail(404, 'Account not found.');
  const lines = await db.all('journal_entry_lines', { account_id: account.id });
  const entries = byId(await childrenOf(db, 'journal_entries', 'id', lines.map((l) => l.entry_id)));
  const rows = lines
    .map((l) => ({ l, e: entries.get(l.entry_id) }))
    .filter(({ e }) => e && BOOKED.includes(e.status) && inRange(e.entry_date, from_date, to_date))
    .sort((a, b) => String(a.e.entry_date).localeCompare(String(b.e.entry_date)) || a.e.id - b.e.id || a.l.line_no - b.l.line_no);
  let balance = num(account.opening_balance);
  const withBalance = rows.map(({ l, e }) => {
    balance += account.normal_balance === 'debit' ? num(l.debit_amount) - num(l.credit_amount) : num(l.credit_amount) - num(l.debit_amount);
    return {
      ...l, entry_no: e.entry_no, entry_date: e.entry_date, entry_description: e.description,
      reference_no: e.reference_no, reference_type: e.reference_type, running_balance: round2(balance),
    };
  });
  const { data, pagination } = paginate(withBalance, page, limit);
  return ok1({ account, lines: data, pagination });
}

// ── Journal entries ─────────────────────────────────────────────────────────
async function getJournalEntries({ db, query }) {
  const { page = 1, limit = 20, search = '', status, entry_type, from_date, to_date } = query;
  let rows = await db.all('journal_entries', status ? { status } : undefined);
  if (search) rows = rows.filter((e) => [e.entry_no, e.description, e.reference_no].some((v) => like(v, search)));
  if (entry_type) rows = rows.filter((e) => e.entry_type === entry_type);
  rows = rows.filter((e) => inRange(e.entry_date, from_date, to_date)).sort(newestFirst('entry_date'));
  const users = await usersById(db);
  const { data, pagination } = paginate(rows, page, limit);
  const entries = data.map((e) => {
    const u = users.get(e.created_by), p = users.get(e.posted_by);
    return { ...e, first_name: u?.first_name ?? null, last_name: u?.last_name ?? null, posted_first: p?.first_name ?? null, posted_last: p?.last_name ?? null };
  });
  return ok1({ entries, pagination });
}

async function getJournalEntryById({ db, params }) {
  const entry = await db.get('journal_entries', params.id);
  if (!entry) fail(404, 'Journal entry not found.');
  const [lines, accounts, centers, users] = await Promise.all([
    db.all('journal_entry_lines', { entry_id: entry.id }), loadAccounts(db), db.all('cost_centers').catch(() => []), usersById(db),
  ]);
  const acc = byId(accounts), cc = byId(centers), u = users.get(entry.created_by);
  return ok1({
    ...entry, first_name: u?.first_name ?? null, last_name: u?.last_name ?? null,
    lines: lines.sort((a, b) => a.line_no - b.line_no).map((l) => ({
      ...l, account_code: acc.get(l.account_id)?.account_code ?? null, account_name: acc.get(l.account_id)?.account_name ?? null,
      cc_name: cc.get(l.cost_center_id)?.cc_name ?? null,
    })),
  });
}

async function createJournalEntry({ db, body, user }) {
  const { entry_date, description, lines, currency_code = 'AED', exchange_rate = 1, reference_no, entry_type = 'manual' } = body;
  if (!entry_date || !description || !lines?.length) fail(400, 'Date, description and at least one line are required.');
  const totalDebit = lines.reduce((s, l) => s + num(l.debit_amount), 0);
  const totalCredit = lines.reduce((s, l) => s + num(l.credit_amount), 0);
  if (Math.abs(totalDebit - totalCredit) > 0.01) fail(400, `Journal entry is not balanced. Debit: ${totalDebit.toFixed(2)}, Credit: ${totalCredit.toFixed(2)}`);
  if (lines.length < 2) fail(400, 'A journal entry must have at least 2 lines.');
  await checkLineAccounts(db, lines);
  const { id, entry_no } = await writeJournal(db, user, { entry_date, description, lines, currency_code, exchange_rate, reference_no, entry_type, status: 'draft' });
  await db.audit(user, { action: 'CREATE', module: 'FIN_JV', recordId: id, newValues: { entryNo: entry_no, entry_date, totalDebit } });
  return created(ok1({ id, entry_no }, 'Journal entry created'));
}

async function postJournalEntry({ db, params, user }) {
  const entry = await db.get('journal_entries', params.id);
  if (!entry) fail(404, 'Entry not found.');
  if (entry.status !== 'draft') fail(400, `Cannot post entry with status: ${entry.status}`);
  await db.update('journal_entries', entry.id, { status: 'posted', posted_at: nowIso(), posted_by: user.id, updated_at: nowIso() });
  await applyBalances(db, await db.all('journal_entry_lines', { entry_id: entry.id }));
  await db.audit(user, { action: 'POST_JE', module: 'FIN_JV', recordId: entry.id });
  return ok1(null, 'Journal entry posted successfully');
}

async function reverseJournalEntry({ db, params, body, user }) {
  const { reversal_date, description } = body;
  if (!reversal_date) fail(400, 'Reversal date required.');
  const entry = await db.get('journal_entries', params.id);
  if (!entry) fail(404, 'Entry not found.');
  if (entry.status !== 'posted') fail(400, 'Only posted entries can be reversed.');
  const lines = (await db.all('journal_entry_lines', { entry_id: entry.id })).sort((a, b) => a.line_no - b.line_no);
  const rev = await writeJournal(db, user, {
    entry_date: reversal_date, entry_type: 'adjustment', description: description || `Reversal of ${entry.entry_no}`,
    currency_code: entry.currency_code, exchange_rate: entry.exchange_rate, reversed_entry_id: entry.id, status: 'draft',
    lines: lines.map((l) => ({ account_id: l.account_id, cost_center_id: l.cost_center_id, description: l.description, debit_amount: l.credit_amount, credit_amount: l.debit_amount })),
  });
  await db.update('journal_entries', entry.id, { status: 'reversed', updated_at: nowIso() });
  return ok1({ id: rev.id, entry_no: rev.entry_no }, 'Reversal entry created');
}

// ── Bank accounts ───────────────────────────────────────────────────────────
async function getBankAccounts({ db }) {
  const [rows, accounts] = await Promise.all([db.all('bank_accounts', { is_active: 1 }), db.all('chart_of_accounts')]);
  const acc = byId(accounts);
  return ok1(rows.sort(byCode).map((b) => ({ ...b, coa_account_name: acc.get(b.coa_account_id)?.account_name ?? null })));
}

async function createBankAccount({ db, body }) {
  const { account_code, account_name, bank_name, branch_name, account_number, iban, swift_code, currency_code, coa_account_id, opening_balance } = body;
  if (!account_code || !account_name || !bank_name || !account_number) fail(400, 'Account code, name, bank name, and account number are required.');
  if ((await db.all('bank_accounts')).some((b) => b.account_code === account_code)) fail(409, 'Account code already exists.');
  const ob = num(opening_balance);
  const row = await db.insert('bank_accounts', {
    account_code, account_name, bank_name, branch_name: branch_name || null, account_number, iban: iban || null, swift_code: swift_code || null,
    currency_code: currency_code || 'AED', coa_account_id: coa_account_id ? num(coa_account_id) : null, opening_balance: ob, current_balance: ob,
    is_active: 1, created_at: nowIso(),
  });
  return created(ok1({ id: row.id }, 'Bank account created'));
}

async function getBankTransactions({ db, query }) {
  const { bank_account_id, from_date, to_date, page = 1, limit = 50 } = query;
  const [rows, banks] = await Promise.all([
    db.all('bank_transactions', bank_account_id ? { bank_account_id: num(bank_account_id) } : undefined), db.all('bank_accounts'),
  ]);
  const b = byId(banks);
  const list = rows.filter((t) => inRange(t.transaction_date, from_date, to_date) && b.has(t.bank_account_id)).sort(newestFirst('transaction_date'))
    .map((t) => ({ ...t, bank_account_name: b.get(t.bank_account_id).account_name, currency_code: b.get(t.bank_account_id).currency_code }));
  const { data, pagination } = paginate(list, page, limit);
  return ok1({ transactions: data, pagination });
}

// ── Payment and receipt vouchers ────────────────────────────────────────────
const voucherTable = (type) => (type === 'receipt' ? 'receipt_vouchers' : 'payment_vouchers');

async function getVouchers({ db, query }) {
  const { type = 'payment', page = 1, limit = 20, status, from_date, to_date, search } = query;
  let rows = await db.all(voucherTable(type), status ? { status } : undefined);
  rows = rows.filter((v) => inRange(v.voucher_date, from_date, to_date));
  if (search) rows = rows.filter((v) => [v.voucher_no, v.paid_to, v.received_from, v.description].some((x) => like(x, search)));
  const [accounts, banks] = await Promise.all([db.all('chart_of_accounts'), db.all('bank_accounts')]);
  const acc = byId(accounts), bank = byId(banks);
  rows = rows.filter((v) => acc.has(v.account_id)).sort(newestFirst('voucher_date'));
  const { data, pagination } = paginate(rows, page, limit);
  return ok1({
    vouchers: data.map((v) => ({ ...v, account_name: acc.get(v.account_id).account_name, bank_account_name: bank.get(v.bank_account_id)?.account_name ?? null })),
    pagination,
  });
}

async function createVoucher({ db, body, user }) {
  const { type = 'payment', voucher_date, payment_type, paid_to, received_from, party_type, party_id, bank_account_id, account_id, amount, currency_code, exchange_rate, reference_no, description, cheque_no, cheque_date } = body;
  const isReceipt = type === 'receipt';
  const party = isReceipt ? (received_from || paid_to) : paid_to;
  if (!voucher_date || !payment_type || !party || !account_id || !amount) fail(400, 'Date, payment type, party, account and amount are required.');
  await checkLineAccounts(db, [{ account_id }]);
  const voucher_no = await db.docNumber(isReceipt ? 'RECEIPT_VOUCHER' : 'PAYMENT_VOUCHER');
  const rate = num(exchange_rate) || 1;
  const row = await db.insert(voucherTable(type), {
    voucher_no, voucher_date, [isReceipt ? 'receipt_type' : 'payment_type']: payment_type, [isReceipt ? 'received_from' : 'paid_to']: party,
    party_type: party_type || 'other', party_id: party_id || null, bank_account_id: bank_account_id ? num(bank_account_id) : null,
    account_id: num(account_id), amount: round2(num(amount)), currency_code: currency_code || 'AED', exchange_rate: rate,
    base_amount: round2(num(amount) * rate), reference_no: reference_no || null, description: description || null,
    cheque_no: cheque_no || null, cheque_date: cheque_date || null, status: 'draft', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  return created(ok1({ id: row.id, voucher_no }, `${isReceipt ? 'Receipt' : 'Payment'} voucher created`));
}

// Cash in Hand (1112) without a bank account; the bank's own GL account or
// the main bank account (1121) with one
async function bankOrCashAccountId(db, bank) {
  if (!bank) return accountIdByCode(db, '1112');
  return bank.coa_account_id || accountIdByCode(db, '1121');
}

async function approveVoucher({ db, params, user }) {
  const isPayment = params.type !== 'receipt';
  const table = voucherTable(params.type);
  const v = await db.get(table, params.id);
  if (!v) fail(404, 'Voucher not found.');
  if (v.status !== 'draft') fail(400, 'Voucher is not in draft status.');
  const bank = v.bank_account_id ? await db.get('bank_accounts', v.bank_account_id) : null;
  const cashId = await bankOrCashAccountId(db, bank);
  if (!cashId) fail(400, 'No cash or bank account in the chart of accounts (1112 / 1121).');
  const amount = num(v.amount);
  const lines = isPayment
    ? [{ account_id: v.account_id, debit_amount: amount, credit_amount: 0 }, { account_id: cashId, debit_amount: 0, credit_amount: amount }]
    : [{ account_id: cashId, debit_amount: amount, credit_amount: 0 }, { account_id: v.account_id, debit_amount: 0, credit_amount: amount }];
  const party = isPayment ? v.paid_to : v.received_from;
  const je = await writeJournal(db, user, {
    entry_date: v.voucher_date, entry_type: isPayment ? 'payment' : 'receipt', description: `${isPayment ? 'Payment' : 'Receipt'} - ${party}`,
    reference_type: table, reference_id: v.id, reference_no: v.voucher_no, currency_code: v.currency_code, exchange_rate: v.exchange_rate,
    status: 'posted', lines,
  });
  await db.update(table, v.id, { status: isPayment ? 'paid' : 'received', approved_by: user.id, approved_at: nowIso(), journal_entry_id: je.id, updated_at: nowIso() });
  if (bank) {
    const base = num(v.base_amount) || amount;
    const balance = round2(num(bank.current_balance) + (isPayment ? -base : base));
    await db.update('bank_accounts', bank.id, { current_balance: balance });
    await db.insert('bank_transactions', {
      transaction_no: await db.docNumber('BANK_TXN'), bank_account_id: bank.id, transaction_date: v.voucher_date,
      transaction_type: isPayment ? 'withdrawal' : 'deposit', description: `${v.voucher_no} ${isPayment ? 'paid to' : 'received from'} ${party}`,
      reference_no: v.reference_no || v.voucher_no, reference_type: table, reference_id: v.id,
      debit_amount: isPayment ? 0 : base, credit_amount: isPayment ? base : 0, running_balance: balance,
      is_reconciled: 0, journal_entry_id: je.id, created_by: user.id, created_at: nowIso(),
    });
  }
  return ok1({ journal_entry_id: je.id, entry_no: je.entry_no }, 'Voucher approved and posted');
}

// ── Financial reports ───────────────────────────────────────────────────────
// Posted lines up to a date (and from a date), with debit/credit in AED
async function bookedTotals(db, from, to) {
  const entries = (await db.all('journal_entries', { status: BOOKED })).filter((e) => inRange(e.entry_date, from, to));
  const ids = new Set(entries.map((e) => e.id));
  const totals = new Map();
  if (!ids.size) return totals;
  for (const l of await db.all('journal_entry_lines')) {
    if (!ids.has(l.entry_id)) continue;
    const t = totals.get(l.account_id) || { debit: 0, credit: 0 };
    t.debit += num(l.debit_base); t.credit += num(l.credit_base);
    totals.set(l.account_id, t);
  }
  return totals;
}

// Assets and expenses grow with debits; the rest with credits. Opening
// balances are kept in the account's own normal-balance direction.
const DEBIT_SIDE = ['asset', 'expense'];
function naturalBalance(a, t = { debit: 0, credit: 0 }, withOpening = true) {
  const debitSide = DEBIT_SIDE.includes(a.account_type);
  const move = debitSide ? t.debit - t.credit : t.credit - t.debit;
  const opening = withOpening ? num(a.opening_balance) * ((a.normal_balance === 'debit') === debitSide ? 1 : -1) : 0;
  return round2(move + opening);
}
const total = (items) => round2(items.reduce((s, r) => s + num(r.amount), 0));
const pct = (part, whole) => (whole > 0 ? ((part / whole) * 100).toFixed(2) : 0);

async function getProfitAndLoss({ db, query }) {
  const { from_date, to_date } = query;
  if (!from_date || !to_date) fail(400, 'Date range required.');
  const [accounts, totals] = await Promise.all([loadAccounts(db), bookedTotals(db, from_date, to_date)]);
  const item = (a) => ({ account_code: a.account_code, account_name: a.account_name, account_subtype: a.account_subtype, amount: naturalBalance(a, totals.get(a.id), false) });
  const posting = accounts.filter((a) => num(a.allow_direct_posting) === 1).sort(byCode);
  const revenue = posting.filter((a) => a.account_type === 'revenue').map(item);
  const expenses = posting.filter((a) => a.account_type === 'expense').map(item);
  const isCogs = (r) => ['cogs', 'contra_cogs'].includes(r.account_subtype);
  const cogs = expenses.filter(isCogs), opex = expenses.filter((r) => !isCogs(r));
  const totalRevenue = total(revenue), totalCOGS = total(cogs), totalOpex = total(opex);
  const grossProfit = round2(totalRevenue - totalCOGS), netProfit = round2(grossProfit - totalOpex);
  return ok1({
    period: { from_date, to_date },
    revenue: { items: revenue, total: totalRevenue },
    cogs: { items: cogs, total: totalCOGS },
    gross_profit: grossProfit, gross_margin: pct(grossProfit, totalRevenue),
    operating_expenses: { items: opex, total: totalOpex },
    net_profit: netProfit, net_margin: pct(netProfit, totalRevenue),
  });
}

async function getBalanceSheet({ db, query }) {
  const { as_of_date } = query;
  if (!as_of_date) fail(400, 'As-of date required.');
  const [accounts, totals] = await Promise.all([loadAccounts(db), bookedTotals(db, null, as_of_date)]);
  const posting = accounts.filter((a) => num(a.allow_direct_posting) === 1).sort(byCode);
  const section = (type) => posting.filter((a) => a.account_type === type).map((a) => {
    const balance = naturalBalance(a, totals.get(a.id));
    return { account_code: a.account_code, account_name: a.account_name, account_subtype: a.account_subtype, level: a.level, is_header: a.is_header, balance, amount: balance };
  });
  const assets = section('asset'), liabilities = section('liability'), equity = section('equity');
  // Income and expenses not yet closed into retained earnings
  const profit = round2(posting.reduce((s, a) => {
    if (a.account_type === 'revenue') return s + naturalBalance(a, totals.get(a.id));
    if (a.account_type === 'expense') return s - naturalBalance(a, totals.get(a.id));
    return s;
  }, 0));
  if (Math.abs(profit) > 0.004) equity.push({ account_code: '', account_name: 'Profit / (loss) not yet closed', account_subtype: 'current_profit', level: 2, is_header: 0, balance: profit, amount: profit });
  const totalAssets = total(assets), totalLiabilities = total(liabilities), totalEquity = total(equity);
  return ok1({
    as_of_date,
    assets: { items: assets, total: totalAssets },
    liabilities: { items: liabilities, total: totalLiabilities },
    equity: { items: equity, total: totalEquity },
    total_liabilities_equity: round2(totalLiabilities + totalEquity),
    is_balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
  });
}

async function getTrialBalance({ db, query }) {
  const { as_of_date } = query;
  if (!as_of_date) fail(400, 'As-of date required.');
  const [accounts, totals] = await Promise.all([loadAccounts(db), bookedTotals(db, null, as_of_date)]);
  const rows = accounts.filter((a) => num(a.allow_direct_posting) === 1 && num(a.is_active) === 1).sort(byCode).map((a) => {
    const t = totals.get(a.id) || { debit: 0, credit: 0 };
    const opening = num(a.opening_balance) * (a.normal_balance === 'debit' ? 1 : -1); // debit positive
    const net = opening + t.debit - t.credit;
    return {
      account_code: a.account_code, account_name: a.account_name, account_type: a.account_type, normal_balance: a.normal_balance,
      opening_balance: num(a.opening_balance), period_debit: round2(t.debit), period_credit: round2(t.credit),
      closing_debit: round2(Math.max(0, net)), closing_credit: round2(Math.max(0, -net)),
    };
  }).filter((r) => r.period_debit > 0 || r.period_credit > 0 || Math.abs(r.opening_balance) > 0);
  const debit = round2(rows.reduce((s, r) => s + r.closing_debit, 0)), credit = round2(rows.reduce((s, r) => s + r.closing_credit, 0));
  return ok1({ as_of_date, accounts: rows, totals: { debit, credit, is_balanced: Math.abs(debit - credit) < 0.01 } });
}

async function getCashFlow({ db, query }) {
  const { from_date, to_date } = query;
  if (!from_date || !to_date) fail(400, 'Date range required.');
  const [txns, banks] = await Promise.all([db.all('bank_transactions'), db.all('bank_accounts')]);
  const b = byId(banks);
  const rows = txns.filter((t) => b.has(t.bank_account_id) && inRange(t.transaction_date, from_date, to_date))
    .sort((x, y) => String(x.transaction_date).localeCompare(String(y.transaction_date)) || x.id - y.id)
    .map((t) => ({
      transaction_date: t.transaction_date, description: t.description, transaction_type: t.transaction_type,
      inflow: num(t.debit_amount), outflow: num(t.credit_amount), bank_account: b.get(t.bank_account_id).account_name, currency_code: b.get(t.bank_account_id).currency_code,
    }));
  const totalInflow = round2(rows.reduce((s, r) => s + r.inflow, 0)), totalOutflow = round2(rows.reduce((s, r) => s + r.outflow, 0));
  return ok1({ period: { from_date, to_date }, transactions: rows, summary: { total_inflow: totalInflow, total_outflow: totalOutflow, net_cash_flow: round2(totalInflow - totalOutflow) } });
}

// ── Supporting lists ────────────────────────────────────────────────────────
async function getCostCenters({ db }) {
  const [rows, depts] = await Promise.all([db.all('cost_centers'), db.all('departments')]);
  const byIdMap = byId(depts), byDeptCode = new Map(depts.map((d) => [d.dept_code, d]));
  return ok1(rows.sort((a, b) => String(a.cc_code).localeCompare(String(b.cc_code))).map((c) => {
    const d = byIdMap.get(c.department_id) || byDeptCode.get(c.cc_code);
    return { ...c, department_id: c.department_id || d?.id || null, dept_name: d?.dept_name ?? null };
  }));
}

async function getTaxRates({ db }) {
  const [rows, accounts] = await Promise.all([db.all('tax_rates', { is_active: 1 }), db.all('chart_of_accounts')]);
  const acc = byId(accounts), accByCode = new Map(accounts.map((a) => [a.account_code, a]));
  return ok1(rows.map((r) => {
    const a = acc.get(r.coa_tax_account_id) || accByCode.get(r.coa_tax_account_code);
    return { ...r, coa_tax_account_id: a?.id ?? null, tax_account_name: a?.account_name ?? null };
  }));
}

async function getFiscalPeriods({ db }) {
  const rows = await db.all('fiscal_periods');
  return ok1(rows.sort((a, b) => String(b.fiscal_year).localeCompare(String(a.fiscal_year)) || b.period_no - a.period_no));
}

async function getFixedAssets({ db, query }) {
  const { status, page = 1, limit = 20 } = query;
  const rows = (await db.all('fixed_assets', status ? { status } : undefined)).sort((a, b) => String(a.asset_code).localeCompare(String(b.asset_code)));
  const { data, pagination } = paginate(rows, page, limit);
  return ok1({ assets: data, pagination });
}

async function createFixedAsset({ db, body }) {
  const { asset_name, asset_category, asset_type, purchase_date, purchase_cost, salvage_value, useful_life_years, depreciation_method, serial_no, location } = body;
  if (!asset_name || !purchase_cost) fail(400, 'Asset name and cost required.');
  const asset_code = await db.docNumber('FIXED_ASSET');
  const life = num(useful_life_years);
  const row = await db.insert('fixed_assets', {
    asset_code, asset_name, asset_category: asset_category || null, asset_type: asset_type || 'tangible', purchase_date: purchase_date || null,
    purchase_cost: num(purchase_cost), salvage_value: num(salvage_value), useful_life_years: life || null,
    depreciation_method: depreciation_method || 'straight_line', depreciation_rate: life ? round2(100 / life) : 0,
    accumulated_depreciation: 0, net_book_value: round2(num(purchase_cost) - num(salvage_value)),
    serial_no: serial_no || null, location: location || null, status: 'active', created_at: nowIso(), updated_at: nowIso(),
  });
  return created(ok1({ id: row.id }, 'Asset created'));
}

export default {
  getAccounts, getAccountTree, createAccount, updateAccount, getAccountLedger,
  getJournalEntries, getJournalEntryById, createJournalEntry, postJournalEntry, reverseJournalEntry,
  getBankAccounts, createBankAccount, getBankTransactions,
  getVouchers, createVoucher, approveVoucher,
  getProfitAndLoss, getBalanceSheet, getTrialBalance, getCashFlow,
  getCostCenters, getTaxRates, getFiscalPeriods, getFixedAssets, createFixedAsset,
};

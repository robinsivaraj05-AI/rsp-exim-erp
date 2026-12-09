// General ledger bookkeeping shared by Finance (journals, vouchers) and
// Payroll (a paid payroll posts its journal entry).
// Port of the journal / balance code in financeController.js and
// hrController.payPayroll.
import { num, round2, nowIso, today, fail } from '../core';

// Entries that count in the books. A reversed entry still counts: its
// reversal entry cancels it once that is posted. (The server version left
// reversed entries out of the reports, so a posted reversal counted twice.)
export const BOOKED = ['posted', 'reversed'];

export const isBooked = (entry) => BOOKED.includes(entry?.status);

// Accounts with parent_account_id filled in from parent_code where needed
export async function loadAccounts(db, where) {
  const all = await db.all('chart_of_accounts');
  const idByCode = new Map(all.map((a) => [a.account_code, a.id]));
  const rows = all.map((a) => ({ ...a, parent_account_id: a.parent_account_id || idByCode.get(a.parent_code) || null }));
  if (!where) return rows;
  return rows.filter((a) => Object.entries(where).every(([k, v]) => a[k] === v));
}

export async function accountIdByCode(db, code) {
  const [row] = await db.all('chart_of_accounts', { account_code: String(code) });
  return row?.id || null;
}

// Change in an account's balance, in the direction of its normal balance
export const balanceChange = (account, debit, credit) =>
  (account.normal_balance === 'credit' ? num(credit) - num(debit) : num(debit) - num(credit));

// Update current_balance of the accounts a set of lines touch
export async function applyBalances(db, lines) {
  const perAccount = new Map();
  for (const l of lines) {
    if (!l.account_id) continue;
    const cur = perAccount.get(l.account_id) || { debit: 0, credit: 0 };
    cur.debit += num(l.debit_base ?? l.debit_amount);
    cur.credit += num(l.credit_base ?? l.credit_amount);
    perAccount.set(l.account_id, cur);
  }
  for (const [id, t] of perAccount) {
    const acc = await db.get('chart_of_accounts', id);
    if (!acc) continue;
    await db.update('chart_of_accounts', id, { current_balance: round2(num(acc.current_balance) + balanceChange(acc, t.debit, t.credit)), updated_at: nowIso() });
  }
}

// Make sure every line points at an account that takes postings
export async function checkLineAccounts(db, lines) {
  if (lines.some((l) => !num(l.account_id))) fail(400, 'Every line needs an account.');
  const ids = [...new Set(lines.map((l) => num(l.account_id)))];
  for (const id of ids) {
    const acc = await db.get('chart_of_accounts', id);
    if (!acc) fail(400, `Account ${id} does not exist.`);
    if (num(acc.is_header) === 1 || num(acc.allow_direct_posting) === 0) fail(400, `${acc.account_code} ${acc.account_name} is a header account and cannot take postings.`);
  }
}

// Create a journal entry with its lines. status 'posted' also updates the
// account balances.
export async function writeJournal(db, user, e) {
  const rate = num(e.exchange_rate) || 1;
  const currency = e.currency_code || 'AED';
  const lines = e.lines.map((l, i) => {
    const debit = round2(num(l.debit_amount)), credit = round2(num(l.credit_amount));
    return {
      line_no: i + 1, account_id: num(l.account_id), cost_center_id: l.cost_center_id ? num(l.cost_center_id) : null,
      description: l.description || null, debit_amount: debit, credit_amount: credit, currency_code: currency, exchange_rate: rate,
      debit_base: round2(debit * rate), credit_base: round2(credit * rate),
    };
  });
  const totalDebit = round2(lines.reduce((s, l) => s + l.debit_amount, 0));
  const totalCredit = round2(lines.reduce((s, l) => s + l.credit_amount, 0));
  const entry_date = e.entry_date || today();
  const entry_no = await db.docNumber('JOURNAL_ENTRY');
  const posted = e.status === 'posted';
  const entry = await db.insert('journal_entries', {
    entry_no, entry_date, fiscal_year: entry_date.slice(0, 4), fiscal_period: Number(entry_date.slice(5, 7)),
    entry_type: e.entry_type || 'manual', reference_type: e.reference_type || null, reference_id: e.reference_id || null,
    reference_no: e.reference_no || null, description: e.description, currency_code: currency, exchange_rate: rate,
    total_debit: totalDebit, total_credit: totalCredit, status: posted ? 'posted' : 'draft',
    posted_at: posted ? nowIso() : null, posted_by: posted ? user.id : null, reversed_entry_id: e.reversed_entry_id || null,
    created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  for (const l of lines) await db.insert('journal_entry_lines', { entry_id: entry.id, ...l });
  if (posted) await applyBalances(db, lines);
  return { id: entry.id, entry_no };
}

// Journal entry for a paid payroll: debit the salary expense accounts,
// credit Accrued Salaries (same accounts as the server version)
export async function postPayrollJournal(db, user, period, entries) {
  const t = entries.reduce((a, e) => {
    a.basic += num(e.basic_salary); a.housing += num(e.housing_allowance); a.transport += num(e.transport_allowance);
    a.other += num(e.other_allowance); a.ot += num(e.overtime_amount); a.gross += num(e.gross_salary);
    return a;
  }, { basic: 0, housing: 0, transport: 0, other: 0, ot: 0, gross: 0 });
  // Additional earnings are in the gross pay but in none of the columns
  // above: book them as other allowances so the entry balances
  const parts = t.basic + t.housing + t.transport + t.other + t.ot;
  if (t.gross - parts > 0.005) t.other += t.gross - parts;
  const ids = {};
  for (const code of ['6110', '6120', '6130', '6140', '6150', '2131']) ids[code] = await accountIdByCode(db, code);
  const debits = [
    [ids['6110'], 'Basic Salaries', t.basic], [ids['6120'], 'Housing Allowance', t.housing],
    [ids['6130'], 'Transport Allowance', t.transport], [ids['6140'], 'Other Allowances', t.other], [ids['6150'], 'Overtime Pay', t.ot],
  ].filter(([id, , amt]) => id && amt > 0.001);
  const totalDebit = round2(debits.reduce((s, [, , amt]) => s + amt, 0));
  const lines = [
    ...debits.map(([account_id, description, amt]) => ({ account_id, description, debit_amount: round2(amt), credit_amount: 0 })),
    { account_id: ids['2131'], description: 'Accrued Salaries Payable', debit_amount: 0, credit_amount: totalDebit },
  ].filter((l) => l.account_id && (l.debit_amount > 0.001 || l.credit_amount > 0.001));
  if (lines.length < 2) fail(400, 'Could not build journal entry — verify COA accounts 6110-6150 and 2131 exist');
  // Round the credit to the debits so a cent of rounding cannot unbalance it
  const credit = lines[lines.length - 1];
  credit.credit_amount = round2(lines.slice(0, -1).reduce((s, l) => s + l.debit_amount, 0));
  return writeJournal(db, user, {
    entry_date: today(), entry_type: 'payroll', reference_type: 'payroll_period', reference_id: period.id, reference_no: period.period_name,
    description: `Payroll Payment: ${period.period_name}`, status: 'posted', lines,
  });
}

const { pool } = require('../config/database');
const { successResponse, errorResponse, paginationMeta, generateDocNumber } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ══════════════════════════════════════════════════════════════
// CHART OF ACCOUNTS
// ══════════════════════════════════════════════════════════════
const getAccounts = async (req, res) => {
  const { type, search, include_header, is_active = 1 } = req.query;
  let where = ['1=1'];
  let params = [];

  if (type) { where.push('a.account_type = ?'); params.push(type); }
  if (search) {
    where.push('(a.account_code LIKE ? OR a.account_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (include_header !== 'true') { where.push('a.allow_direct_posting = 1'); }
  if (is_active !== 'all') { where.push('a.is_active = ?'); params.push(parseInt(is_active)); }

  try {
    const [rows] = await pool.query(
      `SELECT a.*, p.account_name as parent_name
       FROM chart_of_accounts a
       LEFT JOIN chart_of_accounts p ON a.parent_account_id = p.id
       WHERE ${where.join(' AND ')}
       ORDER BY a.account_code`,
      params
    );
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch accounts.', 500);
  }
};

const getAccountTree = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM chart_of_accounts WHERE is_active = 1 ORDER BY account_code`
    );
    // Build tree
    const map = {};
    rows.forEach(r => { map[r.id] = { ...r, children: [] }; });
    const tree = [];
    rows.forEach(r => {
      if (r.parent_account_id && map[r.parent_account_id]) {
        map[r.parent_account_id].children.push(map[r.id]);
      } else if (!r.parent_account_id) {
        tree.push(map[r.id]);
      }
    });
    return successResponse(res, tree);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch account tree.', 500);
  }
};

const createAccount = async (req, res) => {
  const { account_code, account_name, account_type, account_subtype, parent_account_id, normal_balance, is_header, description, currency_code } = req.body;
  if (!account_code || !account_name || !account_type || !normal_balance) {
    return errorResponse(res, 'Account code, name, type, and normal balance are required.', 400);
  }
  try {
    // Auto-derive normal balance from type if not provided
    const nb = normal_balance || (['asset','expense'].includes(account_type) ? 'debit' : 'credit');
    const level = parent_account_id ? await getAccountLevel(parent_account_id) + 1 : 1;
    const [result] = await pool.query(
      `INSERT INTO chart_of_accounts (account_code, account_name, account_type, account_subtype, parent_account_id, level, is_header, normal_balance, description, currency_code, allow_direct_posting)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [account_code, account_name, account_type, account_subtype || null, parent_account_id || null, level, is_header ? 1 : 0, nb, description || null, currency_code || 'AED', is_header ? 0 : 1]
    );
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'CREATE', module: 'FIN_COA', recordId: result.insertId, newValues: req.body, ipAddress: req.ip });
    return successResponse(res, { id: result.insertId }, 'Account created', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return errorResponse(res, 'Account code already exists.', 409);
    return errorResponse(res, 'Failed to create account.', 500);
  }
};

const updateAccount = async (req, res) => {
  const { account_name, account_subtype, description, is_active } = req.body;
  const { id } = req.params;
  try {
    await pool.query(
      'UPDATE chart_of_accounts SET account_name=?, account_subtype=?, description=?, is_active=? WHERE id=?',
      [account_name, account_subtype, description, is_active, id]
    );
    return successResponse(res, null, 'Account updated');
  } catch (err) {
    return errorResponse(res, 'Failed to update account.', 500);
  }
};

const getAccountLedger = async (req, res) => {
  const { id } = req.params;
  const { from_date, to_date, page = 1, limit = 50 } = req.query;
  const offset = (page - 1) * limit;

  let where = ['jel.account_id = ?', 'je.status = "posted"'];
  let params = [id];
  if (from_date) { where.push('je.entry_date >= ?'); params.push(from_date); }
  if (to_date) { where.push('je.entry_date <= ?'); params.push(to_date); }

  try {
    const [[account]] = await pool.query('SELECT * FROM chart_of_accounts WHERE id = ?', [id]);
    if (!account) return errorResponse(res, 'Account not found.', 404);

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM journal_entry_lines jel JOIN journal_entries je ON jel.entry_id = je.id WHERE ${where.join(' AND ')}`,
      params
    );

    const [lines] = await pool.query(
      `SELECT jel.*, je.entry_no, je.entry_date, je.description as entry_description, je.reference_no, je.reference_type
       FROM journal_entry_lines jel
       JOIN journal_entries je ON jel.entry_id = je.id
       WHERE ${where.join(' AND ')}
       ORDER BY je.entry_date, je.id, jel.line_no
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    // Calculate running balance
    let balance = account.opening_balance || 0;
    const linesWithBalance = lines.map(l => {
      if (account.normal_balance === 'debit') {
        balance += (l.debit_amount - l.credit_amount);
      } else {
        balance += (l.credit_amount - l.debit_amount);
      }
      return { ...l, running_balance: balance };
    });

    return successResponse(res, { account, lines: linesWithBalance, pagination: paginationMeta(total, page, limit) });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch ledger.', 500);
  }
};

const getAccountLevel = async (parentId) => {
  const [[row]] = await pool.query('SELECT level FROM chart_of_accounts WHERE id = ?', [parentId]);
  return row ? row.level : 1;
};

// ══════════════════════════════════════════════════════════════
// JOURNAL ENTRIES
// ══════════════════════════════════════════════════════════════
const getJournalEntries = async (req, res) => {
  const { page = 1, limit = 20, search = '', status, entry_type, from_date, to_date } = req.query;
  const offset = (page - 1) * limit;
  let where = ['1=1'];
  let params = [];

  if (search) {
    where.push('(je.entry_no LIKE ? OR je.description LIKE ? OR je.reference_no LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (status) { where.push('je.status = ?'); params.push(status); }
  if (entry_type) { where.push('je.entry_type = ?'); params.push(entry_type); }
  if (from_date) { where.push('je.entry_date >= ?'); params.push(from_date); }
  if (to_date) { where.push('je.entry_date <= ?'); params.push(to_date); }

  try {
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM journal_entries je WHERE ${where.join(' AND ')}`, params
    );
    const [entries] = await pool.query(
      `SELECT je.*, u.first_name, u.last_name, pu.first_name as posted_first, pu.last_name as posted_last
       FROM journal_entries je
       LEFT JOIN users u ON je.created_by = u.id
       LEFT JOIN users pu ON je.posted_by = pu.id
       WHERE ${where.join(' AND ')}
       ORDER BY je.entry_date DESC, je.id DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    return successResponse(res, { entries, pagination: paginationMeta(total, page, limit) });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch journal entries.', 500);
  }
};

const getJournalEntryById = async (req, res) => {
  try {
    const [[entry]] = await pool.query(
      `SELECT je.*, u.first_name, u.last_name FROM journal_entries je LEFT JOIN users u ON je.created_by = u.id WHERE je.id = ?`,
      [req.params.id]
    );
    if (!entry) return errorResponse(res, 'Journal entry not found.', 404);

    const [lines] = await pool.query(
      `SELECT jel.*, a.account_code, a.account_name, cc.cc_name
       FROM journal_entry_lines jel
       JOIN chart_of_accounts a ON jel.account_id = a.id
       LEFT JOIN cost_centers cc ON jel.cost_center_id = cc.id
       WHERE jel.entry_id = ?
       ORDER BY jel.line_no`,
      [req.params.id]
    );
    return successResponse(res, { ...entry, lines });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch journal entry.', 500);
  }
};

const createJournalEntry = async (req, res) => {
  const { entry_date, description, lines, currency_code = 'AED', exchange_rate = 1, reference_no, entry_type = 'manual' } = req.body;

  if (!entry_date || !description || !lines?.length) {
    return errorResponse(res, 'Date, description and at least one line are required.', 400);
  }

  // Validate double-entry balance
  const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit_amount || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit_amount || 0), 0);
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    return errorResponse(res, `Journal entry is not balanced. Debit: ${totalDebit.toFixed(2)}, Credit: ${totalCredit.toFixed(2)}`, 400);
  }
  if (lines.length < 2) return errorResponse(res, 'A journal entry must have at least 2 lines.', 400);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const entryNo = await generateDocNumber('JOURNAL_ENTRY');
    const fiscalYear = new Date(entry_date).getFullYear().toString();
    const fiscalPeriod = new Date(entry_date).getMonth() + 1;

    const [result] = await conn.query(
      `INSERT INTO journal_entries (entry_no, entry_date, fiscal_year, fiscal_period, entry_type, description, currency_code, exchange_rate, total_debit, total_credit, status, reference_no, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,'draft',?,?)`,
      [entryNo, entry_date, fiscalYear, fiscalPeriod, entry_type, description, currency_code, exchange_rate, totalDebit, totalCredit, reference_no || null, req.user.id]
    );
    const entryId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const debit = parseFloat(l.debit_amount || 0);
      const credit = parseFloat(l.credit_amount || 0);
      await conn.query(
        `INSERT INTO journal_entry_lines (entry_id, line_no, account_id, cost_center_id, description, debit_amount, credit_amount, currency_code, exchange_rate, debit_base, credit_base)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [entryId, i + 1, l.account_id, l.cost_center_id || null, l.description || null, debit, credit, currency_code, exchange_rate, debit * exchange_rate, credit * exchange_rate]
      );
    }

    await conn.commit();
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'CREATE', module: 'FIN_JV', recordId: entryId, newValues: { entryNo, entry_date, totalDebit }, ipAddress: req.ip });
    return successResponse(res, { id: entryId, entry_no: entryNo }, 'Journal entry created', 201);
  } catch (err) {
    await conn.rollback();
    console.error(err);
    return errorResponse(res, 'Failed to create journal entry.', 500);
  } finally {
    conn.release();
  }
};

const postJournalEntry = async (req, res) => {
  const { id } = req.params;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[entry]] = await conn.query('SELECT * FROM journal_entries WHERE id = ? FOR UPDATE', [id]);
    if (!entry) { await conn.rollback(); return errorResponse(res, 'Entry not found.', 404); }
    if (entry.status !== 'draft') { await conn.rollback(); return errorResponse(res, `Cannot post entry with status: ${entry.status}`, 400); }

    // Update entry status
    await conn.query('UPDATE journal_entries SET status="posted", posted_at=NOW(), posted_by=? WHERE id=?', [req.user.id, id]);

    // Update account balances
    const [lines] = await conn.query('SELECT * FROM journal_entry_lines WHERE entry_id = ?', [id]);
    for (const line of lines) {
      const [acc] = await conn.query('SELECT normal_balance FROM chart_of_accounts WHERE id = ?', [line.account_id]);
      if (!acc.length) continue;
      const isDebitNormal = acc[0].normal_balance === 'debit';
      const change = isDebitNormal
        ? (line.debit_base - line.credit_base)
        : (line.credit_base - line.debit_base);
      await conn.query('UPDATE chart_of_accounts SET current_balance = current_balance + ? WHERE id = ?', [change, line.account_id]);
    }

    await conn.commit();
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'POST_JE', module: 'FIN_JV', recordId: id, ipAddress: req.ip });
    return successResponse(res, null, 'Journal entry posted successfully');
  } catch (err) {
    await conn.rollback();
    return errorResponse(res, 'Failed to post journal entry.', 500);
  } finally {
    conn.release();
  }
};

const reverseJournalEntry = async (req, res) => {
  const { id } = req.params;
  const { reversal_date, description } = req.body;
  if (!reversal_date) return errorResponse(res, 'Reversal date required.', 400);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[entry]] = await conn.query('SELECT * FROM journal_entries WHERE id = ?', [id]);
    if (!entry) { await conn.rollback(); return errorResponse(res, 'Entry not found.', 404); }
    if (entry.status !== 'posted') { await conn.rollback(); return errorResponse(res, 'Only posted entries can be reversed.', 400); }

    const [lines] = await conn.query('SELECT * FROM journal_entry_lines WHERE entry_id = ?', [id]);

    // Create reversal entry
    const reversalNo = await generateDocNumber('JOURNAL_ENTRY');
    const [reversalResult] = await conn.query(
      `INSERT INTO journal_entries (entry_no, entry_date, entry_type, description, currency_code, exchange_rate, total_debit, total_credit, status, reversed_entry_id, created_by)
       VALUES (?,?,'adjustment',?,?,?,?,?,'draft',?,?)`,
      [reversalNo, reversal_date, description || `Reversal of ${entry.entry_no}`, entry.currency_code, entry.exchange_rate, entry.total_debit, entry.total_credit, id, req.user.id]
    );
    const reversalId = reversalResult.insertId;

    // Mirror lines with swapped debit/credit
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(
        `INSERT INTO journal_entry_lines (entry_id, line_no, account_id, description, debit_amount, credit_amount, currency_code, exchange_rate, debit_base, credit_base)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [reversalId, i + 1, l.account_id, l.description, l.credit_amount, l.debit_amount, l.currency_code, l.exchange_rate, l.credit_base, l.debit_base]
      );
    }

    await conn.query('UPDATE journal_entries SET status="reversed" WHERE id=?', [id]);
    await conn.commit();
    return successResponse(res, { id: reversalId, entry_no: reversalNo }, 'Reversal entry created');
  } catch (err) {
    await conn.rollback();
    return errorResponse(res, 'Failed to reverse entry.', 500);
  } finally {
    conn.release();
  }
};

// ══════════════════════════════════════════════════════════════
// BANK ACCOUNTS
// ══════════════════════════════════════════════════════════════
const getBankAccounts = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ba.*, coa.account_name as coa_account_name
       FROM bank_accounts ba
       LEFT JOIN chart_of_accounts coa ON ba.coa_account_id = coa.id
       WHERE ba.is_active = 1
       ORDER BY ba.account_code`
    );
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch bank accounts.', 500);
  }
};

const createBankAccount = async (req, res) => {
  const { account_code, account_name, bank_name, branch_name, account_number, iban, swift_code, currency_code, coa_account_id, opening_balance } = req.body;
  if (!account_code || !account_name || !bank_name || !account_number) {
    return errorResponse(res, 'Account code, name, bank name, and account number are required.', 400);
  }
  try {
    const ob = parseFloat(opening_balance || 0);
    const [result] = await pool.query(
      `INSERT INTO bank_accounts (account_code, account_name, bank_name, branch_name, account_number, iban, swift_code, currency_code, coa_account_id, opening_balance, current_balance)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [account_code, account_name, bank_name, branch_name || null, account_number, iban || null, swift_code || null, currency_code || 'AED', coa_account_id || null, ob, ob]
    );
    return successResponse(res, { id: result.insertId }, 'Bank account created', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return errorResponse(res, 'Account code already exists.', 409);
    return errorResponse(res, 'Failed to create bank account.', 500);
  }
};

const getBankTransactions = async (req, res) => {
  const { bank_account_id, from_date, to_date, page = 1, limit = 50 } = req.query;
  const offset = (page - 1) * limit;
  let where = ['1=1'];
  let params = [];
  if (bank_account_id) { where.push('bt.bank_account_id = ?'); params.push(bank_account_id); }
  if (from_date) { where.push('bt.transaction_date >= ?'); params.push(from_date); }
  if (to_date) { where.push('bt.transaction_date <= ?'); params.push(to_date); }

  try {
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM bank_transactions bt WHERE ${where.join(' AND ')}`, params);
    const [rows] = await pool.query(
      `SELECT bt.*, ba.account_name as bank_account_name, ba.currency_code
       FROM bank_transactions bt
       JOIN bank_accounts ba ON bt.bank_account_id = ba.id
       WHERE ${where.join(' AND ')}
       ORDER BY bt.transaction_date DESC, bt.id DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    return successResponse(res, { transactions: rows, pagination: paginationMeta(total, page, limit) });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch bank transactions.', 500);
  }
};

// ══════════════════════════════════════════════════════════════
// PAYMENT & RECEIPT VOUCHERS
// ══════════════════════════════════════════════════════════════
const getVouchers = async (req, res) => {
  const { type = 'payment', page = 1, limit = 20, status, from_date, to_date, search } = req.query;
  const table = type === 'receipt' ? 'receipt_vouchers' : 'payment_vouchers';
  const offset = (page - 1) * limit;
  let where = ['1=1'];
  let params = [];
  if (status) { where.push('v.status = ?'); params.push(status); }
  if (from_date) { where.push('v.voucher_date >= ?'); params.push(from_date); }
  if (to_date) { where.push('v.voucher_date <= ?'); params.push(to_date); }
  if (search) { where.push('(v.voucher_no LIKE ? OR v.paid_to LIKE ? OR v.description LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }

  try {
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM ${table} v WHERE ${where.join(' AND ')}`, params);
    const [rows] = await pool.query(
      `SELECT v.*, a.account_name, ba.account_name as bank_account_name
       FROM ${table} v
       JOIN chart_of_accounts a ON v.account_id = a.id
       LEFT JOIN bank_accounts ba ON v.bank_account_id = ba.id
       WHERE ${where.join(' AND ')}
       ORDER BY v.voucher_date DESC, v.id DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    return successResponse(res, { vouchers: rows, pagination: paginationMeta(total, page, limit) });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch vouchers.', 500);
  }
};

const createVoucher = async (req, res) => {
  const { type = 'payment', voucher_date, payment_type, paid_to, received_from, party_type, party_id, bank_account_id, account_id, amount, currency_code, exchange_rate, reference_no, description, cheque_no, cheque_date } = req.body;
  const table = type === 'receipt' ? 'receipt_vouchers' : 'payment_vouchers';
  const party = type === 'receipt' ? (received_from || paid_to) : paid_to;

  if (!voucher_date || !payment_type || !party || !account_id || !amount) {
    return errorResponse(res, 'Date, payment type, party, account and amount are required.', 400);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const voucherNo = await generateDocNumber(type === 'receipt' ? 'RECEIPT_VOUCHER' : 'PAYMENT_VOUCHER');
    const baseAmount = parseFloat(amount) * parseFloat(exchange_rate || 1);

    const col = type === 'receipt' ? 'received_from' : 'paid_to';
    const [result] = await conn.query(
      `INSERT INTO ${table} (voucher_no, voucher_date, ${type}_type, ${col}, party_type, party_id, bank_account_id, account_id, amount, currency_code, exchange_rate, base_amount, reference_no, description, cheque_no, cheque_date, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [voucherNo, voucher_date, payment_type, party, party_type || 'other', party_id || null, bank_account_id || null, account_id, amount, currency_code || 'AED', exchange_rate || 1, baseAmount, reference_no || null, description || null, cheque_no || null, cheque_date || null, req.user.id]
    );

    await conn.commit();
    return successResponse(res, { id: result.insertId, voucher_no: voucherNo }, `${type === 'receipt' ? 'Receipt' : 'Payment'} voucher created`, 201);
  } catch (err) {
    await conn.rollback();
    return errorResponse(res, 'Failed to create voucher.', 500);
  } finally {
    conn.release();
  }
};

const approveVoucher = async (req, res) => {
  const { type = 'payment', id } = req.params;
  const table = type === 'receipt' ? 'receipt_vouchers' : 'payment_vouchers';
  const statusField = type === 'receipt' ? 'received' : 'paid';

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[voucher]] = await conn.query(`SELECT * FROM ${table} WHERE id = ? FOR UPDATE`, [id]);
    if (!voucher) { await conn.rollback(); return errorResponse(res, 'Voucher not found.', 404); }
    if (voucher.status !== 'draft') { await conn.rollback(); return errorResponse(res, 'Voucher is not in draft status.', 400); }

    // Create auto journal entry
    const entryNo = await generateDocNumber('JOURNAL_ENTRY');
    const isPayment = type === 'payment';

    // For payment: Dr Expense/AP, Cr Bank/Cash
    // For receipt: Dr Bank/Cash, Cr Revenue/AR
    const lines = isPayment ? [
      { account_id: voucher.account_id, debit_amount: voucher.amount, credit_amount: 0 },
      { account_id: await getBankOrCashAccountId(conn, voucher.bank_account_id), debit_amount: 0, credit_amount: voucher.amount },
    ] : [
      { account_id: await getBankOrCashAccountId(conn, voucher.bank_account_id), debit_amount: voucher.amount, credit_amount: 0 },
      { account_id: voucher.account_id, debit_amount: 0, credit_amount: voucher.amount },
    ];

    const [jeResult] = await conn.query(
      `INSERT INTO journal_entries (entry_no, entry_date, entry_type, description, currency_code, exchange_rate, total_debit, total_credit, status, posted_at, posted_by, created_by)
       VALUES (?,?,?,?,?,?,?,?,'posted',NOW(),?,?)`,
      [entryNo, voucher.voucher_date, isPayment ? 'payment' : 'receipt', isPayment ? `Payment - ${voucher.paid_to}` : `Receipt - ${voucher.received_from}`, voucher.currency_code, voucher.exchange_rate, voucher.amount, voucher.amount, req.user.id, req.user.id]
    );
    const jeId = jeResult.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.account_id) continue;
      await conn.query(
        `INSERT INTO journal_entry_lines (entry_id, line_no, account_id, debit_amount, credit_amount, currency_code, exchange_rate, debit_base, credit_base)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [jeId, i + 1, l.account_id, l.debit_amount, l.credit_amount, voucher.currency_code, voucher.exchange_rate, l.debit_amount * voucher.exchange_rate, l.credit_amount * voucher.exchange_rate]
      );
      // Update account balance
      const [acc] = await conn.query('SELECT normal_balance FROM chart_of_accounts WHERE id = ?', [l.account_id]);
      if (acc.length) {
        const isDebitNormal = acc[0].normal_balance === 'debit';
        const change = isDebitNormal ? (l.debit_amount - l.credit_amount) : (l.credit_amount - l.debit_amount);
        await conn.query('UPDATE chart_of_accounts SET current_balance = current_balance + ? WHERE id = ?', [change * voucher.exchange_rate, l.account_id]);
      }
    }

    await conn.query(`UPDATE ${table} SET status=?, approved_by=?, approved_at=NOW(), journal_entry_id=? WHERE id=?`, [statusField, req.user.id, jeId, id]);

    // Update bank balance
    if (voucher.bank_account_id) {
      const delta = isPayment ? -voucher.base_amount : voucher.base_amount;
      await conn.query('UPDATE bank_accounts SET current_balance = current_balance + ? WHERE id = ?', [delta, voucher.bank_account_id]);
    }

    await conn.commit();
    return successResponse(res, { journal_entry_id: jeId, entry_no: entryNo }, 'Voucher approved and posted');
  } catch (err) {
    await conn.rollback();
    console.error(err);
    return errorResponse(res, 'Failed to approve voucher.', 500);
  } finally {
    conn.release();
  }
};

const getBankOrCashAccountId = async (conn, bankAccountId) => {
  if (!bankAccountId) {
    const [[row]] = await conn.query('SELECT id FROM chart_of_accounts WHERE account_code = "1112" LIMIT 1');
    return row?.id;
  }
  const [[ba]] = await conn.query('SELECT coa_account_id FROM bank_accounts WHERE id = ?', [bankAccountId]);
  if (ba?.coa_account_id) return ba.coa_account_id;
  const [[row]] = await conn.query('SELECT id FROM chart_of_accounts WHERE account_code = "1121" LIMIT 1');
  return row?.id;
};

// ══════════════════════════════════════════════════════════════
// FINANCIAL REPORTS
// ══════════════════════════════════════════════════════════════
const getProfitAndLoss = async (req, res) => {
  const { from_date, to_date } = req.query;
  if (!from_date || !to_date) return errorResponse(res, 'Date range required.', 400);

  try {
    const [revenueRows] = await pool.query(
      `SELECT a.account_code, a.account_name, a.account_subtype,
              COALESCE(SUM(CASE WHEN a.normal_balance='credit' THEN jel.credit_base - jel.debit_base ELSE jel.debit_base - jel.credit_base END), 0) as amount
       FROM chart_of_accounts a
       LEFT JOIN journal_entry_lines jel ON a.id = jel.account_id
       LEFT JOIN journal_entries je ON jel.entry_id = je.id AND je.status='posted' AND je.entry_date BETWEEN ? AND ?
       WHERE a.account_type = 'revenue' AND a.allow_direct_posting = 1
       GROUP BY a.id ORDER BY a.account_code`,
      [from_date, to_date]
    );

    const [expenseRows] = await pool.query(
      `SELECT a.account_code, a.account_name, a.account_subtype,
              COALESCE(SUM(CASE WHEN a.normal_balance='debit' THEN jel.debit_base - jel.credit_base ELSE jel.credit_base - jel.debit_base END), 0) as amount
       FROM chart_of_accounts a
       LEFT JOIN journal_entry_lines jel ON a.id = jel.account_id
       LEFT JOIN journal_entries je ON jel.entry_id = je.id AND je.status='posted' AND je.entry_date BETWEEN ? AND ?
       WHERE a.account_type = 'expense' AND a.allow_direct_posting = 1
       GROUP BY a.id ORDER BY a.account_code`,
      [from_date, to_date]
    );

    const totalRevenue = revenueRows.reduce((s, r) => s + parseFloat(r.amount), 0);
    const cogsRows = expenseRows.filter(r => r.account_subtype === 'cogs');
    const opexRows = expenseRows.filter(r => r.account_subtype !== 'cogs');
    const totalCOGS = cogsRows.reduce((s, r) => s + parseFloat(r.amount), 0);
    const totalOpex = opexRows.reduce((s, r) => s + parseFloat(r.amount), 0);
    const grossProfit = totalRevenue - totalCOGS;
    const netProfit = grossProfit - totalOpex;

    return successResponse(res, {
      period: { from_date, to_date },
      revenue: { items: revenueRows, total: totalRevenue },
      cogs: { items: cogsRows, total: totalCOGS },
      gross_profit: grossProfit,
      gross_margin: totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(2) : 0,
      operating_expenses: { items: opexRows, total: totalOpex },
      net_profit: netProfit,
      net_margin: totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(2) : 0,
    });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 'Failed to generate P&L.', 500);
  }
};

const getBalanceSheet = async (req, res) => {
  const { as_of_date } = req.query;
  if (!as_of_date) return errorResponse(res, 'As-of date required.', 400);

  try {
    const getBalances = async (type) => {
      const [rows] = await pool.query(
        `SELECT a.account_code, a.account_name, a.account_subtype, a.level, a.is_header,
                COALESCE(SUM(CASE WHEN a.normal_balance='debit' THEN jel.debit_base - jel.credit_base ELSE jel.credit_base - jel.debit_base END), 0)
                + a.opening_balance as balance
         FROM chart_of_accounts a
         LEFT JOIN journal_entry_lines jel ON a.id = jel.account_id
         LEFT JOIN journal_entries je ON jel.entry_id = je.id AND je.status='posted' AND je.entry_date <= ?
         WHERE a.account_type = ? AND a.allow_direct_posting = 1
         GROUP BY a.id ORDER BY a.account_code`,
        [as_of_date, type]
      );
      return rows;
    };

    const assets = await getBalances('asset');
    const liabilities = await getBalances('liability');
    const equity = await getBalances('equity');

    const totalAssets = assets.reduce((s, r) => s + parseFloat(r.balance), 0);
    const totalLiabilities = liabilities.reduce((s, r) => s + parseFloat(r.balance), 0);
    const totalEquity = equity.reduce((s, r) => s + parseFloat(r.balance), 0);

    return successResponse(res, {
      as_of_date,
      assets: { items: assets, total: totalAssets },
      liabilities: { items: liabilities, total: totalLiabilities },
      equity: { items: equity, total: totalEquity },
      total_liabilities_equity: totalLiabilities + totalEquity,
      is_balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
    });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 'Failed to generate Balance Sheet.', 500);
  }
};

const getTrialBalance = async (req, res) => {
  const { as_of_date } = req.query;
  if (!as_of_date) return errorResponse(res, 'As-of date required.', 400);

  try {
    const [rows] = await pool.query(
      `SELECT a.account_code, a.account_name, a.account_type, a.normal_balance,
              a.opening_balance,
              COALESCE(SUM(jel.debit_base), 0) as period_debit,
              COALESCE(SUM(jel.credit_base), 0) as period_credit,
              a.opening_balance + COALESCE(SUM(jel.debit_base), 0) - COALESCE(SUM(jel.credit_base), 0) as closing_debit,
              a.opening_balance + COALESCE(SUM(jel.credit_base), 0) - COALESCE(SUM(jel.debit_base), 0) as closing_credit
       FROM chart_of_accounts a
       LEFT JOIN journal_entry_lines jel ON a.id = jel.account_id
       LEFT JOIN journal_entries je ON jel.entry_id = je.id AND je.status='posted' AND je.entry_date <= ?
       WHERE a.allow_direct_posting = 1 AND a.is_active = 1
       GROUP BY a.id
       HAVING period_debit > 0 OR period_credit > 0 OR ABS(a.opening_balance) > 0
       ORDER BY a.account_code`,
      [as_of_date]
    );

    const totalDebit = rows.reduce((s, r) => s + Math.max(0, parseFloat(r.closing_debit)), 0);
    const totalCredit = rows.reduce((s, r) => s + Math.max(0, parseFloat(r.closing_credit)), 0);

    return successResponse(res, {
      as_of_date,
      accounts: rows,
      totals: { debit: totalDebit, credit: totalCredit, is_balanced: Math.abs(totalDebit - totalCredit) < 0.01 }
    });
  } catch (err) {
    return errorResponse(res, 'Failed to generate Trial Balance.', 500);
  }
};

const getCashFlow = async (req, res) => {
  const { from_date, to_date } = req.query;
  if (!from_date || !to_date) return errorResponse(res, 'Date range required.', 400);

  try {
    // Simple cash flow: changes in bank + cash accounts
    const [rows] = await pool.query(
      `SELECT bt.transaction_date, bt.description, bt.transaction_type,
              bt.debit_amount as inflow, bt.credit_amount as outflow,
              ba.account_name as bank_account, ba.currency_code
       FROM bank_transactions bt
       JOIN bank_accounts ba ON bt.bank_account_id = ba.id
       WHERE bt.transaction_date BETWEEN ? AND ?
       ORDER BY bt.transaction_date, bt.id`,
      [from_date, to_date]
    );

    const totalInflow = rows.reduce((s, r) => s + parseFloat(r.inflow), 0);
    const totalOutflow = rows.reduce((s, r) => s + parseFloat(r.outflow), 0);
    const netCashFlow = totalInflow - totalOutflow;

    return successResponse(res, {
      period: { from_date, to_date },
      transactions: rows,
      summary: { total_inflow: totalInflow, total_outflow: totalOutflow, net_cash_flow: netCashFlow }
    });
  } catch (err) {
    return errorResponse(res, 'Failed to generate Cash Flow.', 500);
  }
};

// ── COST CENTERS ─────────────────────────────────────────────
const getCostCenters = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT cc.*, d.dept_name FROM cost_centers cc LEFT JOIN departments d ON cc.department_id = d.id ORDER BY cc.cc_code');
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch cost centers.', 500);
  }
};

// ── TAX RATES ────────────────────────────────────────────────
const getTaxRates = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT tr.*, a.account_name as tax_account_name FROM tax_rates tr LEFT JOIN chart_of_accounts a ON tr.coa_tax_account_id = a.id WHERE tr.is_active = 1');
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch tax rates.', 500);
  }
};

// ── FISCAL PERIODS ───────────────────────────────────────────
const getFiscalPeriods = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM fiscal_periods ORDER BY fiscal_year DESC, period_no DESC');
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch fiscal periods.', 500);
  }
};

// ── FIXED ASSETS ─────────────────────────────────────────────
const getFixedAssets = async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;
  let where = ['1=1'];
  let params = [];
  if (status) { where.push('status = ?'); params.push(status); }
  try {
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM fixed_assets WHERE ${where.join(' AND ')}`, params);
    const [rows] = await pool.query(`SELECT * FROM fixed_assets WHERE ${where.join(' AND ')} ORDER BY asset_code LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    return successResponse(res, { assets: rows, pagination: paginationMeta(total, page, limit) });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch assets.', 500);
  }
};

const createFixedAsset = async (req, res) => {
  const { asset_name, asset_category, asset_type, purchase_date, purchase_cost, salvage_value, useful_life_years, depreciation_method, serial_no, location } = req.body;
  if (!asset_name || !purchase_cost) return errorResponse(res, 'Asset name and cost required.', 400);
  try {
    const assetCode = await generateDocNumber('PURCHASE_REQUISITION'); // reuse a sequence temporarily
    const nbv = parseFloat(purchase_cost) - parseFloat(salvage_value || 0);
    const rate = useful_life_years ? (100 / useful_life_years) : 0;
    const [result] = await pool.query(
      `INSERT INTO fixed_assets (asset_code, asset_name, asset_category, asset_type, purchase_date, purchase_cost, salvage_value, useful_life_years, depreciation_method, depreciation_rate, net_book_value, serial_no, location)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [assetCode, asset_name, asset_category || null, asset_type || 'tangible', purchase_date || null, purchase_cost, salvage_value || 0, useful_life_years || null, depreciation_method || 'straight_line', rate, nbv, serial_no || null, location || null]
    );
    return successResponse(res, { id: result.insertId }, 'Asset created', 201);
  } catch (err) {
    return errorResponse(res, 'Failed to create asset.', 500);
  }
};

module.exports = {
  // COA
  getAccounts, getAccountTree, createAccount, updateAccount, getAccountLedger,
  // Journal
  getJournalEntries, getJournalEntryById, createJournalEntry, postJournalEntry, reverseJournalEntry,
  // Bank
  getBankAccounts, createBankAccount, getBankTransactions,
  // Vouchers
  getVouchers, createVoucher, approveVoucher,
  // Reports
  getProfitAndLoss, getBalanceSheet, getTrialBalance, getCashFlow,
  // Supporting
  getCostCenters, getTaxRates, getFiscalPeriods, getFixedAssets, createFixedAsset,
};

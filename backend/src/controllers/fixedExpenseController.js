const { pool } = require('../config/database');

// ── helpers ────────────────────────────────────────────────────────────────────
const FREQ_MONTHS = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };

function buildPaymentSchedule(expense) {
  const rows  = [];
  const start = new Date(expense.start_date);
  const end   = expense.end_date ? new Date(expense.end_date) : null;
  const step  = FREQ_MONTHS[expense.frequency] || 1;
  const cap   = new Date();
  cap.setMonth(cap.getMonth() + 24);

  let cur = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cur <= cap) {
    if (end && cur > end) break;
    const dueDay = Math.min(expense.due_day || 1, 28);
    const due    = new Date(cur.getFullYear(), cur.getMonth(), dueDay);
    if (due >= start) {
      rows.push({
        period_month: cur.getMonth() + 1,
        period_year:  cur.getFullYear(),
        due_date:     due.toISOString().slice(0, 10),
        amount:       expense.amount,
        status:       due < new Date() ? 'overdue' : 'pending',
      });
    }
    cur.setMonth(cur.getMonth() + step);
  }
  return rows;
}

// ── GET /api/finance/fixed-expenses/summary ────────────────────────────────────
const getSummary = async (req, res) => {
  try {
    const now = new Date();
    const month = now.getMonth() + 1;
    const year  = now.getFullYear();

    const [[{ total_active }]] = await pool.query(
      `SELECT COUNT(*) AS total_active FROM fixed_expenses WHERE is_active = 1`
    );
    const [[{ monthly_outflow }]] = await pool.query(
      `SELECT COALESCE(SUM(
         CASE frequency
           WHEN 'monthly'     THEN amount
           WHEN 'quarterly'   THEN amount/3
           WHEN 'half_yearly' THEN amount/6
           WHEN 'yearly'      THEN amount/12
         END),0) AS monthly_outflow
       FROM fixed_expenses WHERE is_active = 1`
    );
    const [[{ paid_this_month }]] = await pool.query(
      `SELECT COALESCE(SUM(COALESCE(p.actual_amount, p.amount)),0) AS paid_this_month
       FROM fixed_expense_payments p
       WHERE p.period_month = ? AND p.period_year = ? AND p.status = 'paid'`,
      [month, year]
    );
    const [[{ pending_this_month }]] = await pool.query(
      `SELECT COALESCE(SUM(p.amount),0) AS pending_this_month
       FROM fixed_expense_payments p
       WHERE p.period_month = ? AND p.period_year = ? AND p.status IN ('pending','overdue')`,
      [month, year]
    );
    const [[{ overdue_count }]] = await pool.query(
      `SELECT COUNT(*) AS overdue_count FROM fixed_expense_payments
       WHERE status = 'overdue' AND due_date < CURDATE()`
    );
    const [by_category] = await pool.query(
      `SELECT category,
         COUNT(*) AS count,
         SUM(CASE frequency
           WHEN 'monthly'     THEN amount
           WHEN 'quarterly'   THEN amount/3
           WHEN 'half_yearly' THEN amount/6
           WHEN 'yearly'      THEN amount/12
         END) AS monthly_equiv
       FROM fixed_expenses WHERE is_active = 1
       GROUP BY category ORDER BY monthly_equiv DESC`
    );
    // employee salary total
    const [[{ salary_total }]] = await pool.query(
      `SELECT COALESCE(SUM(basic_salary + housing_allowance + transport_allowance + other_allowance),0) AS salary_total
       FROM employees WHERE is_active = 1 AND employment_status = 'active'`
    );

    res.json({ success: true, data: { total_active, monthly_outflow, paid_this_month, pending_this_month, overdue_count, by_category, salary_total } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/finance/fixed-expenses ───────────────────────────────────────────
const getFixedExpenses = async (req, res) => {
  try {
    const { search, category, is_active, frequency } = req.query;
    const conds = [], vals = [];
    if (search)    { conds.push('e.expense_name LIKE ?'); vals.push(`%${search}%`); }
    if (category)  { conds.push('e.category = ?');        vals.push(category); }
    if (frequency) { conds.push('e.frequency = ?');       vals.push(frequency); }
    if (is_active != null && is_active !== '') {
      conds.push('e.is_active = ?'); vals.push(is_active === 'true' ? 1 : 0);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT e.*,
         ca.account_name, ca.account_code,
         (SELECT p.status FROM fixed_expense_payments p
          WHERE p.expense_id = e.id
            AND p.period_month = MONTH(CURDATE())
            AND p.period_year  = YEAR(CURDATE())
          LIMIT 1) AS current_month_status,
         (SELECT SUM(COALESCE(p2.actual_amount, p2.amount))
          FROM fixed_expense_payments p2
          WHERE p2.expense_id = e.id AND p2.status = 'paid'
            AND p2.period_year = YEAR(CURDATE())) AS ytd_paid
       FROM fixed_expenses e
       LEFT JOIN chart_of_accounts ca ON ca.id = e.account_id
       ${where}
       ORDER BY e.is_active DESC, e.expense_name`,
      vals
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/finance/fixed-expenses/monthly/:year/:month ──────────────────────
// Combined view: fixed expenses due that month + employee salaries
const getMonthlyView = async (req, res) => {
  try {
    const { year, month } = req.params;
    const y = parseInt(year), m = parseInt(month);

    // Fixed expenses due this period
    const [fixed] = await pool.query(
      `SELECT e.id, e.expense_name, e.category, e.vendor_name,
         e.amount, e.currency_code, e.due_day, e.frequency,
         p.id AS payment_id, p.status, p.paid_date,
         p.actual_amount, p.payment_ref, p.due_date, p.notes AS pay_notes
       FROM fixed_expenses e
       LEFT JOIN fixed_expense_payments p
         ON p.expense_id = e.id AND p.period_month = ? AND p.period_year = ?
       WHERE e.is_active = 1
         AND e.start_date <= LAST_DAY(CONCAT(?,'-',LPAD(?,2,'0'),'-01'))
         AND (e.end_date IS NULL OR e.end_date >= CONCAT(?,'-',LPAD(?,2,'0'),'-01'))
         AND MOD(
           TIMESTAMPDIFF(MONTH, DATE_FORMAT(e.start_date,'%Y-%m-01'),
             CONCAT(?,'-',LPAD(?,2,'0'),'-01')),
           CASE e.frequency WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3
             WHEN 'half_yearly' THEN 6 WHEN 'yearly' THEN 12 END
         ) = 0
       ORDER BY e.due_day, e.expense_name`,
      [m, y, y, m, y, m, y, m]
    );

    // Employee salaries (always monthly)
    const [salaries] = await pool.query(
      `SELECT e.id, e.employee_code, e.full_name, e.designation,
         e.basic_salary, e.housing_allowance, e.transport_allowance,
         e.other_allowance, e.currency_code,
         (e.basic_salary + e.housing_allowance + e.transport_allowance + e.other_allowance) AS total_salary,
         d.dept_name AS department_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.is_active = 1 AND e.employment_status = 'active'
       ORDER BY e.full_name`
    );

    // Totals
    const fixedTotal   = fixed.reduce((s, r) => s + Number(r.amount || 0), 0);
    const salaryTotal  = salaries.reduce((s, r) => s + Number(r.total_salary || 0), 0);
    const paidFixed    = fixed.filter(r => r.status === 'paid').reduce((s, r) => s + Number(r.actual_amount || r.amount || 0), 0);
    const pendingFixed = fixed.filter(r => !r.status || r.status === 'pending').length;
    const overdueFixed = fixed.filter(r => r.status === 'overdue').length;

    res.json({ success: true, data: { fixed, salaries, fixedTotal, salaryTotal, paidFixed, pendingFixed, overdueFixed } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/finance/fixed-expenses/:id ───────────────────────────────────────
const getFixedExpenseById = async (req, res) => {
  try {
    const [[expense]] = await pool.query(
      `SELECT e.*, ca.account_name, ca.account_code
       FROM fixed_expenses e
       LEFT JOIN chart_of_accounts ca ON ca.id = e.account_id
       WHERE e.id = ?`, [req.params.id]
    );
    if (!expense) return res.status(404).json({ success: false, message: 'Expense not found' });

    const [payments] = await pool.query(
      `SELECT p.*, u.first_name, u.last_name
       FROM fixed_expense_payments p
       LEFT JOIN users u ON u.id = p.paid_by
       WHERE p.expense_id = ?
       ORDER BY p.period_year DESC, p.period_month DESC`,
      [req.params.id]
    );
    res.json({ success: true, data: { ...expense, payments } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── POST /api/finance/fixed-expenses ──────────────────────────────────────────
const createFixedExpense = async (req, res) => {
  try {
    const {
      expense_name, category = 'General', description, amount,
      currency_code = 'AED', frequency = 'monthly', due_day = 1,
      vendor_name, account_id, start_date, end_date, notes,
    } = req.body;

    if (!expense_name || !amount || !start_date)
      return res.status(400).json({ success: false, message: 'Expense name, amount and start date are required' });

    const [result] = await pool.query(
      `INSERT INTO fixed_expenses (expense_name, category, description, amount, currency_code,
         frequency, due_day, vendor_name, account_id, start_date, end_date, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [expense_name, category, description || null, parseFloat(amount), currency_code,
       frequency, parseInt(due_day), vendor_name || null, account_id || null,
       start_date, end_date || null, notes || null, req.user.id]
    );
    const id = result.insertId;

    const schedule = buildPaymentSchedule({ amount: parseFloat(amount), frequency, due_day: parseInt(due_day), start_date, end_date });
    if (schedule.length) {
      await pool.query(
        `INSERT IGNORE INTO fixed_expense_payments
           (expense_id, period_month, period_year, due_date, amount, status)
         VALUES ?`,
        [schedule.map(s => [id, s.period_month, s.period_year, s.due_date, s.amount, s.status])]
      );
    }
    res.status(201).json({ success: true, message: 'Fixed expense created', data: { id } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── PUT /api/finance/fixed-expenses/:id ───────────────────────────────────────
const updateFixedExpense = async (req, res) => {
  try {
    const {
      expense_name, category, description, amount, currency_code,
      frequency, due_day, vendor_name, account_id, start_date, end_date, notes, is_active,
    } = req.body;

    const [[existing]] = await pool.query('SELECT * FROM fixed_expenses WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, message: 'Expense not found' });

    await pool.query(
      `UPDATE fixed_expenses SET
         expense_name=?, category=?, description=?, amount=?, currency_code=?,
         frequency=?, due_day=?, vendor_name=?, account_id=?,
         start_date=?, end_date=?, notes=?, is_active=?
       WHERE id=?`,
      [expense_name, category || 'General', description || null, parseFloat(amount), currency_code || 'AED',
       frequency || 'monthly', parseInt(due_day) || 1, vendor_name || null, account_id || null,
       start_date, end_date || null, notes || null,
       is_active !== undefined ? is_active : existing.is_active,
       req.params.id]
    );

    const financialChanged = String(amount) !== String(existing.amount) ||
      frequency !== existing.frequency || String(due_day) !== String(existing.due_day) ||
      start_date !== existing.start_date;

    if (financialChanged) {
      await pool.query(
        `DELETE FROM fixed_expense_payments WHERE expense_id = ? AND status IN ('pending','overdue')`,
        [req.params.id]
      );
      const schedule = buildPaymentSchedule({ amount: parseFloat(amount), frequency, due_day: parseInt(due_day), start_date, end_date });
      if (schedule.length) {
        await pool.query(
          `INSERT IGNORE INTO fixed_expense_payments
             (expense_id, period_month, period_year, due_date, amount, status)
           VALUES ?`,
          [schedule.map(s => [req.params.id, s.period_month, s.period_year, s.due_date, s.amount, s.status])]
        );
      }
    }
    res.json({ success: true, message: 'Fixed expense updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── DELETE /api/finance/fixed-expenses/:id ────────────────────────────────────
const deleteFixedExpense = async (req, res) => {
  try {
    const [[{ paid_count }]] = await pool.query(
      `SELECT COUNT(*) AS paid_count FROM fixed_expense_payments WHERE expense_id = ? AND status = 'paid'`,
      [req.params.id]
    );
    if (paid_count > 0)
      return res.status(400).json({ success: false, message: `Cannot delete — ${paid_count} payment(s) already recorded` });

    await pool.query('DELETE FROM fixed_expenses WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Fixed expense deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/finance/fixed-expenses/:id/payments ──────────────────────────────
const getPayments = async (req, res) => {
  try {
    const { year } = req.query;
    const cond = year ? 'AND p.period_year = ?' : '';
    const vals = [req.params.id, ...(year ? [year] : [])];
    const [rows] = await pool.query(
      `SELECT p.*, u.first_name, u.last_name
       FROM fixed_expense_payments p
       LEFT JOIN users u ON u.id = p.paid_by
       WHERE p.expense_id = ? ${cond}
       ORDER BY p.period_year DESC, p.period_month DESC`,
      vals
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── POST /api/finance/fixed-expenses/:id/mark-paid ────────────────────────────
const markPaid = async (req, res) => {
  try {
    const { period_month, period_year, paid_date, actual_amount, payment_ref, notes, status = 'paid' } = req.body;

    const [[expense]] = await pool.query('SELECT * FROM fixed_expenses WHERE id = ?', [req.params.id]);
    if (!expense) return res.status(404).json({ success: false, message: 'Expense not found' });

    const dueDay  = Math.min(expense.due_day || 1, 28);
    const dueDate = `${period_year}-${String(period_month).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;

    await pool.query(
      `INSERT INTO fixed_expense_payments
         (expense_id, period_month, period_year, due_date, amount, actual_amount, paid_date, status, payment_ref, notes, paid_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         actual_amount=VALUES(actual_amount), paid_date=VALUES(paid_date),
         status=VALUES(status), payment_ref=VALUES(payment_ref),
         notes=VALUES(notes), paid_by=VALUES(paid_by)`,
      [req.params.id, period_month, period_year, dueDate, expense.amount,
       actual_amount ? parseFloat(actual_amount) : null,
       paid_date || new Date().toISOString().slice(0, 10),
       status, payment_ref || null, notes || null, req.user.id]
    );
    res.json({ success: true, message: `Payment ${status === 'paid' ? 'recorded' : 'updated'}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  getSummary, getFixedExpenses, getFixedExpenseById,
  createFixedExpense, updateFixedExpense, deleteFixedExpense,
  getPayments, markPaid, getMonthlyView,
};

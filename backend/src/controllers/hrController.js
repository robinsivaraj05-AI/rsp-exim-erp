const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ── Employees ─────────────────────────────────────────────────────────────────
exports.getEmployees = async (req, res) => {
  try {
    const { search = '', dept = '', status = 'active', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(e.employee_code LIKE ? OR e.full_name LIKE ? OR e.email LIKE ? OR e.designation LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`); }
    if (dept) { where.push('e.department_id = ?'); params.push(dept); }
    if (status === 'active') { where.push('e.is_active = 1'); }
    if (status === 'inactive') { where.push('e.is_active = 0'); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM employees e ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT e.*, d.dept_name FROM employees e LEFT JOIN departments d ON d.id = e.department_id ${whereClause} ORDER BY e.full_name ASC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getEmployeeById = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT e.*, d.dept_name FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Employee not found'));
    const [balances] = await pool.query(`SELECT lb.*, lt.name AS leave_type_name FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id WHERE lb.employee_id = ? AND lb.year = YEAR(CURDATE())`, [req.params.id]);
    res.json(successResponse({ ...rows[0], leave_balances: balances }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createEmployee = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const employee_code = await generateDocNumber(conn, 'EMP');
    const { full_name, arabic_name, email, phone, mobile, nationality, date_of_birth, gender, marital_status, department_id, designation, employment_type = 'full_time', hire_date, basic_salary = 0, housing_allowance = 0, transport_allowance = 0, other_allowance = 0, currency_code = 'AED', passport_no, passport_expiry, visa_no, visa_expiry, emirates_id, emirates_id_expiry, bank_name, bank_account, iban, address, city, country_code, notes } = req.body;
    if (!full_name || !hire_date) return res.status(400).json(errorResponse('Full name and hire date are required'));
    const [result] = await conn.query(
      `INSERT INTO employees (employee_code, full_name, arabic_name, email, phone, mobile, nationality, date_of_birth, gender, marital_status, department_id, designation, employment_type, hire_date, basic_salary, housing_allowance, transport_allowance, other_allowance, currency_code, passport_no, passport_expiry, visa_no, visa_expiry, emirates_id, emirates_id_expiry, bank_name, bank_account, iban, address, city, country_code, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [employee_code, full_name, arabic_name || null, email || null, phone || null, mobile || null, nationality || null, date_of_birth || null, gender || null, marital_status || null, department_id || null, designation || null, employment_type, hire_date, basic_salary, housing_allowance, transport_allowance, other_allowance, currency_code, passport_no || null, passport_expiry || null, visa_no || null, visa_expiry || null, emirates_id || null, emirates_id_expiry || null, bank_name || null, bank_account || null, iban || null, address || null, city || null, country_code || null, notes, req.user.id]
    );
    const empId = result.insertId;
    // Create initial leave balances for current year
    const [leaveTypes] = await conn.query('SELECT * FROM leave_types WHERE is_active = 1');
    for (const lt of leaveTypes) {
      await conn.query('INSERT INTO leave_balances (employee_id, leave_type_id, year, entitled_days) VALUES (?,?,YEAR(CURDATE()),?)', [empId, lt.id, lt.days_per_year]);
    }
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'employees', record_id: empId, new_values: { employee_code, full_name } });
    await conn.commit();
    res.status(201).json(successResponse({ id: empId, employee_code }, 'Employee created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateEmployee = async (req, res) => {
  try {
    const { full_name, arabic_name, email, phone, mobile, nationality, date_of_birth, gender, marital_status, department_id, designation, employment_type, basic_salary, housing_allowance, transport_allowance, other_allowance, passport_no, passport_expiry, visa_no, visa_expiry, emirates_id, emirates_id_expiry, bank_name, bank_account, iban, address, city, country_code, notes, is_active } = req.body;
    await pool.query(`UPDATE employees SET full_name=?,arabic_name=?,email=?,phone=?,mobile=?,nationality=?,date_of_birth=?,gender=?,marital_status=?,department_id=?,designation=?,employment_type=?,basic_salary=?,housing_allowance=?,transport_allowance=?,other_allowance=?,passport_no=?,passport_expiry=?,visa_no=?,visa_expiry=?,emirates_id=?,emirates_id_expiry=?,bank_name=?,bank_account=?,iban=?,address=?,city=?,country_code=?,notes=?,is_active=? WHERE id=?`,
      [full_name, arabic_name, email, phone, mobile, nationality, date_of_birth || null, gender, marital_status, department_id || null, designation, employment_type, basic_salary, housing_allowance, transport_allowance, other_allowance, passport_no, passport_expiry || null, visa_no, visa_expiry || null, emirates_id, emirates_id_expiry || null, bank_name, bank_account, iban, address, city, country_code, notes, is_active !== undefined ? is_active : 1, req.params.id]);
    res.json(successResponse(null, 'Employee updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Leave Management ──────────────────────────────────────────────────────────
exports.getLeaveRequests = async (req, res) => {
  try {
    const { employee_id = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (employee_id) { where.push('lr.employee_id = ?'); params.push(employee_id); }
    if (status) { where.push('lr.status = ?'); params.push(status); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM leave_requests lr ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT lr.*, e.full_name AS employee_name, e.employee_code, lt.name AS leave_type_name, CONCAT(ua.first_name, ' ', ua.last_name) AS approved_by_name FROM leave_requests lr LEFT JOIN employees e ON e.id = lr.employee_id LEFT JOIN leave_types lt ON lt.id = lr.leave_type_id LEFT JOIN users ua ON ua.id = lr.approved_by ${whereClause} ORDER BY lr.created_at DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// Helper: sync attendance records for an approved leave (create or delete)
const _syncLeaveAttendance = async (conn, lr, leaveTypeAttCode, action /* 'create' | 'delete' */) => {
  if (action === 'delete') {
    await conn.query('DELETE FROM attendance WHERE leave_request_id = ?', [lr.id]);
    return;
  }
  // action === 'create': insert one attendance record per calendar day (skip weekends Fri=5/Sat=6 in UAE, Sun=0/Sat=6 globally)
  // Use payroll_config weekend_days if available; fall back to 0,6
  let weekendDays = [0, 6];
  try {
    const [[cfg]] = await conn.query("SELECT config_value FROM payroll_config WHERE config_key='weekend_days'");
    if (cfg) weekendDays = cfg.config_value.split(',').map(Number);
  } catch {}

  const start = new Date(lr.start_date);
  const end   = new Date(lr.end_date);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dow  = d.getDay();
    const dateStr = d.toISOString().slice(0, 10);
    if (weekendDays.includes(dow)) continue; // skip weekends

    // Upsert: if record exists and was manually set (no leave_request_id), overwrite; if already locked by another leave, skip
    const [[existing]] = await conn.query('SELECT id, leave_request_id FROM attendance WHERE employee_id=? AND attendance_date=?', [lr.employee_id, dateStr]);
    if (existing && existing.leave_request_id && existing.leave_request_id !== lr.id) continue; // locked by another leave — skip

    if (existing) {
      await conn.query('UPDATE attendance SET status=?, leave_request_id=?, notes=? WHERE id=?',
        [leaveTypeAttCode, lr.id, `Auto: Leave #${lr.request_number}`, existing.id]);
    } else {
      await conn.query('INSERT INTO attendance (employee_id, attendance_date, status, leave_request_id, notes) VALUES (?,?,?,?,?)',
        [lr.employee_id, dateStr, leaveTypeAttCode, lr.id, `Auto: Leave #${lr.request_number}`]);
    }
  }
};

exports.createLeaveRequest = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const request_number = await generateDocNumber(conn, 'LVE');
    const { employee_id, leave_type_id, start_date, end_date, reason } = req.body;
    if (!employee_id || !leave_type_id || !start_date || !end_date)
      return res.status(400).json(errorResponse('Employee, leave type, start and end dates are required'));
    const days = Math.ceil((new Date(end_date) - new Date(start_date)) / (1000 * 60 * 60 * 24)) + 1;
    const [result] = await conn.query(
      `INSERT INTO leave_requests (request_number, employee_id, leave_type_id, start_date, end_date, days_requested, reason) VALUES (?,?,?,?,?,?,?)`,
      [request_number, employee_id, leave_type_id, start_date, end_date, days, reason || null]);
    await conn.commit();
    res.status(201).json(successResponse({ id: result.insertId, request_number, days_requested: days }, 'Leave request submitted'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.editLeaveRequest = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[lr]] = await conn.query('SELECT lr.*, lt.attendance_code FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id WHERE lr.id=?', [req.params.id]);
    if (!lr) return res.status(404).json(errorResponse('Leave request not found'));
    if (lr.status === 'approved') return res.status(400).json(errorResponse('Cannot edit an approved leave. Reject it first, then re-submit.'));
    if (lr.status === 'cancelled') return res.status(400).json(errorResponse('Cannot edit a cancelled leave.'));

    const { leave_type_id, start_date, end_date, reason } = req.body;
    const newLeaveTypeId = leave_type_id || lr.leave_type_id;
    const newStart = start_date || lr.start_date;
    const newEnd   = end_date   || lr.end_date;
    const days = Math.ceil((new Date(newEnd) - new Date(newStart)) / (1000 * 60 * 60 * 24)) + 1;

    await conn.query('UPDATE leave_requests SET leave_type_id=?, start_date=?, end_date=?, days_requested=?, reason=? WHERE id=?',
      [newLeaveTypeId, newStart, newEnd, days, reason ?? lr.reason, req.params.id]);
    await conn.commit();
    res.json(successResponse({ days_requested: days }, 'Leave request updated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deleteLeaveRequest = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[lr]] = await conn.query('SELECT * FROM leave_requests WHERE id=?', [req.params.id]);
    if (!lr) return res.status(404).json(errorResponse('Leave request not found'));
    if (lr.status === 'paid') return res.status(400).json(errorResponse('Cannot delete a paid leave.'));
    // If approved, clean up attendance records
    if (lr.status === 'approved') await _syncLeaveAttendance(conn, lr, null, 'delete');
    await conn.query('DELETE FROM leave_requests WHERE id=?', [req.params.id]);
    await conn.commit();
    res.json(successResponse(null, 'Leave request deleted'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// Re-sync ALL approved leaves to attendance (idempotent — safe to call anytime)
exports.resyncLeaveAttendance = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [approved] = await conn.query(
      `SELECT lr.*, lt.attendance_code FROM leave_requests lr
       JOIN leave_types lt ON lt.id=lr.leave_type_id WHERE lr.status='approved'`
    );
    let synced = 0;
    for (const lr of approved) {
      await _syncLeaveAttendance(conn, lr, lr.attendance_code || 'AL', 'create');
      synced++;
    }
    await conn.commit();
    res.json(successResponse({ synced }, `Re-synced ${synced} approved leave(s) to attendance`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.actionLeaveRequest = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { action, rejection_reason } = req.body;
    const [[lr]] = await conn.query('SELECT lr.*, lt.attendance_code, lt.name AS leave_type_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id WHERE lr.id=?', [req.params.id]);
    if (!lr) return res.status(404).json(errorResponse('Leave request not found'));

    const newStatus = action === 'approve' ? 'approved' : 'rejected';
    await conn.query('UPDATE leave_requests SET status=?, approved_by=?, approved_at=NOW(), rejection_reason=? WHERE id=?',
      [newStatus, req.user.id, rejection_reason || null, req.params.id]);

    if (action === 'approve') {
      // Auto-mark attendance for all working days in the leave range
      await _syncLeaveAttendance(conn, lr, lr.attendance_code || 'AL', 'create');
      // Update leave balance if table exists
      await conn.query('UPDATE leave_balances SET used_days = used_days + ? WHERE employee_id=? AND leave_type_id=? AND year=YEAR(CURDATE())',
        [lr.days_requested, lr.employee_id, lr.leave_type_id]).catch(() => {});
    } else if (action === 'reject' && lr.status === 'approved') {
      // Was previously approved — remove auto-created attendance records
      await _syncLeaveAttendance(conn, lr, null, 'delete');
    }
    await conn.commit();
    res.json(successResponse(null, `Leave request ${newStatus}${action === 'approve' ? ' — attendance auto-updated' : ''}`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Attendance ────────────────────────────────────────────────────────────────
exports.getAttendance = async (req, res) => {
  try {
    const { employee_id = '', month = '', date = '', page = 1, limit = 50 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (employee_id) { where.push('a.employee_id = ?'); params.push(employee_id); }
    if (date) { where.push('a.attendance_date = ?'); params.push(date); }
    else if (month) { where.push('DATE_FORMAT(a.attendance_date, "%Y-%m") = ?'); params.push(month); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM attendance a ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT a.*, e.full_name AS employee_name, e.employee_code, a.leave_request_id FROM attendance a LEFT JOIN employees e ON e.id = a.employee_id ${whereClause} ORDER BY a.attendance_date DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

const STANDARD_WORK_HOURS = 9;   // 09:00–18:00 standard shift
const OT_MULTIPLIER       = 1.5;  // UAE Labour Law: 150% for overtime
const WORKING_DAYS_MONTH  = 26;   // UAE standard working days per month

exports.markAttendance = async (req, res) => {
  try {
    const { employee_id, attendance_date, check_in, check_out, status = 'present', notes } = req.body;

    // Block editing leave-locked records
    const [[locked]] = await pool.query(
      'SELECT leave_request_id FROM attendance WHERE employee_id=? AND attendance_date=? AND leave_request_id IS NOT NULL',
      [employee_id, attendance_date]);
    if (locked) return res.status(403).json(errorResponse('This date is locked by an approved leave. To change it, modify the leave request in Leave Management.'));

    let calcOtHrs = 0, hoursWorked = 0;
    if (check_in && check_out) {
      const [inH, inM]   = check_in.split(':').map(Number);
      const [outH, outM] = check_out.split(':').map(Number);
      const totalMins    = (outH * 60 + outM) - (inH * 60 + inM);
      if (totalMins > 0) {
        hoursWorked = totalMins / 60;
        calcOtHrs   = Math.max(0, parseFloat((hoursWorked - STANDARD_WORK_HOURS).toFixed(2)));
      }
    }
    await pool.query(
      `INSERT INTO attendance (employee_id, attendance_date, check_in, check_out, status, overtime_hrs, notes)
       VALUES (?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         check_in=VALUES(check_in), check_out=VALUES(check_out),
         status=VALUES(status), overtime_hrs=VALUES(overtime_hrs), notes=VALUES(notes)`,
      [employee_id, attendance_date, check_in || null, check_out || null, status, calcOtHrs, notes || null]
    );
    res.json(successResponse({ ot_hours: calcOtHrs, hours_worked: parseFloat(hoursWorked.toFixed(2)) }, 'Attendance recorded'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.bulkMarkAttendance = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { records = [] } = req.body;
    if (!records.length) return res.status(400).json(errorResponse('No records provided'));
    let skipped = 0;
    for (const rec of records) {
      const { employee_id, attendance_date, check_in, check_out, status = 'present', overtime_hrs } = rec;
      // Skip leave-locked dates silently (bulk operations skip, don't fail)
      const [[locked]] = await conn.query(
        'SELECT id FROM attendance WHERE employee_id=? AND attendance_date=? AND leave_request_id IS NOT NULL',
        [employee_id, attendance_date]);
      if (locked) { skipped++; continue; }

      let calcOtHrs = overtime_hrs != null ? parseFloat(overtime_hrs) : 0;
      if (check_in && check_out && overtime_hrs == null) {
        const [inH, inM]   = check_in.split(':').map(Number);
        const [outH, outM] = check_out.split(':').map(Number);
        const mins = (outH * 60 + outM) - (inH * 60 + inM);
        if (mins > 0) calcOtHrs = Math.max(0, parseFloat(((mins / 60) - STANDARD_WORK_HOURS).toFixed(2)));
      }
      await conn.query(
        `INSERT INTO attendance (employee_id, attendance_date, check_in, check_out, status, overtime_hrs, notes)
         VALUES (?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE check_in=VALUES(check_in), check_out=VALUES(check_out),
           status=VALUES(status), overtime_hrs=VALUES(overtime_hrs), notes=VALUES(notes)`,
        [employee_id, attendance_date, check_in || null, check_out || null, status, calcOtHrs, rec.notes || null]
      );
    }
    await conn.commit();
    const saved = records.length - skipped;
    res.json(successResponse({ count: saved, skipped }, `${saved} records saved${skipped ? `, ${skipped} leave-locked dates skipped` : ''}`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Payroll ───────────────────────────────────────────────────────────────────

// Internal helper: build date range array between two date strings
const _buildDateRange = (start_date, end_date) => {
  const range = [];
  const cur = new Date(start_date + 'T00:00:00');
  const end = new Date(end_date   + 'T00:00:00');
  while (cur <= end) { range.push(cur.toISOString().slice(0, 10)); cur.setDate(cur.getDate() + 1); }
  return range;
};

// Internal helper: load payroll config from DB
const _loadPayrollCfg = async (conn) => {
  const q = conn ? conn : pool;
  const [rows] = await q.query('SELECT config_key, config_value FROM payroll_config');
  return Object.fromEntries(rows.map(r => [r.config_key, r.config_value]));
};

// Internal helper: calculate payroll for one employee over a date range
const _calcEmployee = async (conn, emp, start_date, end_date, cfg, codeMap) => {
  const prorBasis   = parseInt(cfg.proration_basis   || 30);
  const workHrsDay  = parseFloat(cfg.working_hours_day || 9);
  const otRate      = parseFloat(cfg.ot_rate_normal   || 1.5);
  const weekendDays = (cfg.weekend_days || '0,6').split(',').map(Number);
  const dateRange   = _buildDateRange(start_date, end_date);

  const [attRows] = await conn.query(
    `SELECT DATE_FORMAT(attendance_date,'%Y-%m-%d') AS d, status, overtime_hrs
     FROM attendance WHERE employee_id=? AND attendance_date BETWEEN ? AND ?`,
    [emp.id, start_date, end_date]
  );
  const attMap = Object.fromEntries(attRows.map(a => [a.d, a]));

  let presentDays=0, absentDays=0, paidLeaveDays=0, unpaidDays=0, woDays=0, holidayDays=0, attOtHrs=0;
  for (const dateStr of dateRange) {
    const att = attMap[dateStr];
    const dow = new Date(dateStr + 'T00:00:00').getDay();
    const isWeekend = weekendDays.includes(dow);
    if (att) {
      const c = codeMap[att.status] || {};
      if      (c.is_work_day)                                   presentDays++;
      else if (att.status === 'NH' || c.is_holiday)             holidayDays++;
      else if (att.status === 'WO' || att.status === 'CO')      woDays++;
      else if (c.is_leave)  { if (c.is_paid !== 0) paidLeaveDays++; else unpaidDays++; }
      else if (!c.is_paid)                                      unpaidDays++;
      else                                                      woDays++;
      attOtHrs += parseFloat(att.overtime_hrs || 0);
    } else {
      if (isWeekend) woDays++;
      else           absentDays++;
    }
  }

  const [[otResult]] = await conn.query(
    `SELECT COALESCE(SUM(ot_hours),0) AS ot, COALESCE(SUM(ot_amount),0) AS ota
     FROM overtime_records WHERE employee_id=? AND status='approved' AND record_date BETWEEN ? AND ?`,
    [emp.id, start_date, end_date]
  );
  const formalOtHrs    = parseFloat(otResult.ot  || 0);
  const formalOtAmount = parseFloat(otResult.ota || 0);
  const totalOtHrs     = formalOtHrs > 0 ? formalOtHrs : attOtHrs;

  const basic     = parseFloat(emp.basic_salary         || 0);
  const housing   = parseFloat(emp.housing_allowance    || 0);
  const transport = parseFloat(emp.transport_allowance  || 0);
  const other     = parseFloat(emp.other_allowance      || 0);
  const monthGross = basic + housing + transport + other;

  const dailyRate  = monthGross / prorBasis;
  const hourlyRate = basic / prorBasis / workHrsDay;
  let otAmount = formalOtAmount;
  if (otAmount === 0 && totalOtHrs > 0) otAmount = parseFloat((totalOtHrs * hourlyRate * otRate).toFixed(2));

  const absentDeduction = parseFloat(((absentDays + unpaidDays) * dailyRate).toFixed(2));
  const grossSalary     = parseFloat((monthGross + otAmount).toFixed(2));
  const netSalary       = parseFloat((grossSalary - absentDeduction).toFixed(2));
  const totalTracked    = presentDays + woDays + holidayDays + paidLeaveDays + absentDays + unpaidDays;
  const attPct          = totalTracked > 0 ? Math.round((presentDays / totalTracked) * 100) : 0;

  return { basic, housing, transport, other, otAmount, totalOtHrs: parseFloat(totalOtHrs.toFixed(2)),
           presentDays, absentDays, paidLeaveDays, unpaidDays, woDays, holidayDays,
           grossSalary, absentDeduction, netSalary, attPct };
};

// Internal helper: recalc a payroll_entry's gross/net from payroll_additional_earnings & payroll_deductions_detail
const _recalcEntryTotals = async (conn, entry_id, period_id) => {
  const [[entry]] = await conn.query('SELECT * FROM payroll_entries WHERE id=?', [entry_id]);
  if (!entry) return;
  const [[earnSum]] = await conn.query(
    'SELECT COALESCE(SUM(amount),0) AS t FROM payroll_additional_earnings WHERE period_id=? AND employee_id=? AND status="approved"',
    [period_id, entry.employee_id]);
  const [[dedSum]] = await conn.query(
    'SELECT COALESCE(SUM(amount),0) AS t FROM payroll_deductions_detail WHERE period_id=? AND employee_id=? AND status="approved"',
    [period_id, entry.employee_id]);
  const baseGross  = parseFloat(entry.basic_salary||0)+parseFloat(entry.housing_allowance||0)+
                     parseFloat(entry.transport_allowance||0)+parseFloat(entry.other_allowance||0)+
                     parseFloat(entry.overtime_amount||0);
  const addEarn    = parseFloat(earnSum.t);
  const grossSal   = parseFloat((baseGross + addEarn).toFixed(2));
  const totalDed   = parseFloat(entry.absent_deduction||0)+parseFloat(entry.advance_deduction||0)+
                     parseFloat(entry.late_deduction||0)+parseFloat(entry.other_deduction||0)+parseFloat(dedSum.t);
  const netSal     = parseFloat((grossSal - totalDed).toFixed(2));
  await conn.query(
    'UPDATE payroll_entries SET additional_earnings=?,gross_salary=?,total_deductions=?,net_salary=? WHERE id=?',
    [addEarn, grossSal, parseFloat(totalDed.toFixed(2)), netSal, entry_id]);
};

exports.getPayrollPeriods = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT pp.*, CONCAT(u.first_name, ' ', u.last_name) AS processed_by_name FROM payroll_periods pp LEFT JOIN users u ON u.id = pp.processed_by ORDER BY pp.start_date DESC`);
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deletePayrollPeriod = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[period]] = await conn.query('SELECT * FROM payroll_periods WHERE id = ?', [req.params.id]);
    if (!period) return res.status(404).json(errorResponse('Payroll period not found'));
    if (['approved','paid'].includes(period.status))
      return res.status(400).json(errorResponse(`Cannot delete a payroll period with status "${period.status}". Only draft or processing periods can be deleted.`));
    await conn.query('DELETE FROM payroll_additional_earnings WHERE period_id = ?', [req.params.id]);
    await conn.query('DELETE FROM payroll_deductions_detail   WHERE period_id = ?', [req.params.id]);
    await conn.query('DELETE FROM payroll_entries             WHERE period_id = ?', [req.params.id]);
    await conn.query('DELETE FROM payroll_periods             WHERE id = ?',        [req.params.id]);
    await conn.commit();
    res.json(successResponse(null, 'Payroll period deleted'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.createPayrollPeriod = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { period_name, start_date, end_date, payment_date } = req.body;
    if (!period_name || !start_date || !end_date) return res.status(400).json(errorResponse('Period name, start and end dates are required'));

    // Block duplicate: reject if any existing period overlaps the same date range
    const [existing] = await conn.query(
      `SELECT id, period_name, status FROM payroll_periods
       WHERE start_date <= ? AND end_date >= ? LIMIT 1`,
      [end_date, start_date]
    );
    if (existing.length)
      return res.status(409).json(errorResponse(
        `A payroll period "${existing[0].period_name}" (${existing[0].status}) already covers this date range. Delete or recalculate the existing period instead.`
      ));

    const [result] = await conn.query(
      'INSERT INTO payroll_periods (period_name, start_date, end_date, payment_date, status) VALUES (?,?,?,?,?)',
      [period_name, start_date, end_date, payment_date || null, 'draft']
    );
    const periodId = result.insertId;

    const cfg = await _loadPayrollCfg(conn);
    const [codeRows] = await conn.query('SELECT code, is_work_day, is_leave, is_holiday, is_paid FROM attendance_codes WHERE is_active=1');
    const codeMap = Object.fromEntries(codeRows.map(c => [c.code, c]));

    const [employees] = await conn.query('SELECT * FROM employees WHERE is_active=1');
    let totalBasic=0, totalAllowance=0, totalNet=0;

    for (const emp of employees) {
      const calc = await _calcEmployee(conn, emp, start_date, end_date, cfg, codeMap);
      await conn.query(
        `INSERT INTO payroll_entries
           (period_id,employee_id,basic_salary,housing_allowance,transport_allowance,other_allowance,
            overtime_amount,ot_hours,present_days,absent_days,paid_leave_days,unpaid_days,
            gross_salary,absent_deduction,total_deductions,net_salary,attendance_pct,proration_method)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [periodId, emp.id, calc.basic, calc.housing, calc.transport, calc.other,
         calc.otAmount, calc.totalOtHrs, calc.presentDays, calc.absentDays,
         calc.paidLeaveDays, calc.unpaidDays,
         calc.grossSalary, calc.absentDeduction, calc.absentDeduction, calc.netSalary,
         calc.attPct, cfg.proration_method || '30day']
      );
      totalBasic    += calc.basic;
      totalAllowance += calc.housing + calc.transport + calc.other;
      totalNet      += calc.netSalary;
    }

    await conn.query(
      'UPDATE payroll_periods SET total_basic=?,total_allowance=?,total_net=?,processed_by=?,processed_at=NOW() WHERE id=?',
      [totalBasic, totalAllowance, totalNet, req.user.id, periodId]
    );
    await conn.commit();
    res.status(201).json(successResponse({ id: periodId, employee_count: employees.length }, 'Payroll period created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.getPayrollEntries = async (req, res) => {
  try {
    const { id: period_id } = req.params;
    const [rows] = await pool.query(`SELECT pe.*, e.full_name AS employee_name, e.employee_code, d.dept_name FROM payroll_entries pe JOIN employees e ON e.id = pe.employee_id LEFT JOIN departments d ON d.id = e.department_id WHERE pe.period_id = ? ORDER BY e.full_name`, [period_id]);
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.approvePayroll = async (req, res) => {
  try {
    await pool.query('UPDATE payroll_periods SET status="approved", approved_by=?, approved_at=NOW() WHERE id=?', [req.user.id, req.params.id]);
    res.json(successResponse(null, 'Payroll approved'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// Pay payroll: marks as paid AND creates finance journal entry (OPEX posting)
exports.payPayroll = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[period]] = await conn.query('SELECT * FROM payroll_periods WHERE id = ?', [req.params.id]);
    if (!period) return res.status(404).json(errorResponse('Payroll period not found'));
    if (period.status !== 'approved') return res.status(400).json(errorResponse('Only approved payroll can be processed for payment'));

    const [entries] = await conn.query('SELECT * FROM payroll_entries WHERE period_id = ?', [req.params.id]);
    if (!entries.length) return res.status(400).json(errorResponse('No payroll entries found for this period'));

    // Aggregate totals for journal entry
    const totals = entries.reduce((acc, e) => {
      acc.basic    += parseFloat(e.basic_salary || 0);
      acc.housing  += parseFloat(e.housing_allowance || 0);
      acc.transport += parseFloat(e.transport_allowance || 0);
      acc.other    += parseFloat(e.other_allowance || 0);
      acc.ot       += parseFloat(e.overtime_amount || 0);
      acc.gross    += parseFloat(e.gross_salary || 0);
      acc.net      += parseFloat(e.net_salary || 0);
      return acc;
    }, { basic: 0, housing: 0, transport: 0, other: 0, ot: 0, gross: 0, net: 0 });

    // Look up COA accounts for payroll posting
    const getCoaId = async (code) => {
      const [[row]] = await conn.query('SELECT id FROM chart_of_accounts WHERE account_code = ?', [code]);
      return row?.id || null;
    };
    const [coa6110, coa6120, coa6130, coa6140, coa6150, coa2131] = await Promise.all([
      getCoaId('6110'), getCoaId('6120'), getCoaId('6130'),
      getCoaId('6140'), getCoaId('6150'), getCoaId('2131'),
    ]);

    // Build journal lines (debit OPEX expenses, credit Accrued Salaries)
    const jLines = [
      { account_id: coa6110, desc: 'Basic Salaries',       debit: totals.basic,     credit: 0 },
      { account_id: coa6120, desc: 'Housing Allowance',    debit: totals.housing,   credit: 0 },
      { account_id: coa6130, desc: 'Transport Allowance',  debit: totals.transport, credit: 0 },
      { account_id: coa6140, desc: 'Other Allowances',     debit: totals.other,     credit: 0 },
      { account_id: coa6150, desc: 'Overtime Pay',         debit: totals.ot,        credit: 0 },
      { account_id: coa2131, desc: 'Accrued Salaries Payable', debit: 0,            credit: totals.gross },
    ].filter(l => l.account_id && (l.debit > 0.001 || l.credit > 0.001));

    if (jLines.length < 2) return res.status(400).json(errorResponse('Could not build journal entry — verify COA accounts 6110-6150 and 2131 exist'));

    const entryNo = await generateDocNumber(conn, 'JOURNAL_ENTRY');
    const [jeRes] = await conn.query(
      `INSERT INTO journal_entries
         (entry_no, entry_date, entry_type, reference_type, reference_id, reference_no,
          description, total_debit, total_credit, status, posted_at, posted_by, created_by)
       VALUES (?,CURDATE(),'payroll','payroll_period',?,?,?,?,?,'posted',NOW(),?,?)`,
      [entryNo, req.params.id, period.period_name,
       `Payroll Payment: ${period.period_name}`,
       totals.gross, totals.gross, req.user.id, req.user.id]
    );
    const jeId = jeRes.insertId;

    for (let i = 0; i < jLines.length; i++) {
      const l = jLines[i];
      await conn.query(
        `INSERT INTO journal_entry_lines
           (entry_id, line_no, account_id, description, debit_amount, credit_amount, debit_base, credit_base)
         VALUES (?,?,?,?,?,?,?,?)`,
        [jeId, i + 1, l.account_id, l.desc, l.debit, l.credit, l.debit, l.credit]
      );
      // Update running balance on COA
      const delta = l.debit > 0 ? l.debit : l.credit;
      await conn.query('UPDATE chart_of_accounts SET current_balance = current_balance + ? WHERE id = ?', [delta, l.account_id]);
    }

    // Mark payroll as paid
    await conn.query(
      'UPDATE payroll_periods SET status="paid", total_net=? WHERE id=?',
      [totals.net, req.params.id]
    );

    await conn.commit();
    res.json(successResponse({
      journal_entry_no: entryNo,
      journal_entry_id: jeId,
      total_gross: parseFloat(totals.gross.toFixed(2)),
      total_net: parseFloat(totals.net.toFixed(2)),
      employee_count: entries.length,
    }, `Payroll paid. Journal entry ${entryNo} posted to Finance.`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── HR Dashboard ──────────────────────────────────────────────────────────────
exports.getHRDashboard = async (req, res) => {
  try {
    const [[empStats]] = await pool.query(`SELECT COUNT(*) AS total, SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN employment_type='full_time' THEN 1 ELSE 0 END) AS full_time, SUM(CASE WHEN employment_type='contract' THEN 1 ELSE 0 END) AS contract, SUM(CASE WHEN hire_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS new_this_month FROM employees`);
    const [[leaveStats]] = await pool.query(`SELECT COUNT(*) AS total_requests, SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) AS approved FROM leave_requests WHERE YEAR(created_at) = YEAR(CURDATE())`);
    const [[payrollStats]] = await pool.query(`SELECT COUNT(*) AS total_periods, SUM(total_net) AS total_paid FROM payroll_periods WHERE status='paid' AND YEAR(start_date)=YEAR(CURDATE())`);
    const [deptBreakdown] = await pool.query(`SELECT d.dept_name, COUNT(e.id) AS count FROM employees e JOIN departments d ON d.id = e.department_id WHERE e.is_active=1 GROUP BY e.department_id ORDER BY count DESC`);
    const [expiringDocs] = await pool.query(`SELECT employee_code, full_name, passport_expiry, visa_expiry, emirates_id_expiry FROM employees WHERE is_active=1 AND (passport_expiry <= DATE_ADD(CURDATE(), INTERVAL 90 DAY) OR visa_expiry <= DATE_ADD(CURDATE(), INTERVAL 90 DAY)) ORDER BY LEAST(COALESCE(passport_expiry,'9999-12-31'), COALESCE(visa_expiry,'9999-12-31')) LIMIT 10`);
    res.json(successResponse({ emp_stats: empStats, leave_stats: leaveStats, payroll_stats: payrollStats, dept_breakdown: deptBreakdown, expiring_documents: expiringDocs }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getLeaveTypes = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM leave_types WHERE is_active = 1 ORDER BY name');
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Attendance Codes ──────────────────────────────────────────────────────────
exports.getAttendanceCodes = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM attendance_codes WHERE is_active = 1 ORDER BY sort_order, code');
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Attendance month view (employees + attendance in one call) ─────────────────
exports.getAttendanceMonthView = async (req, res) => {
  try {
    const { month, dept } = req.query;
    if (!month) return res.status(400).json(errorResponse('month parameter required (YYYY-MM)'));
    let empWhere = 'WHERE e.is_active = 1';
    const empParams = [];
    if (dept) { empWhere += ' AND e.department_id = ?'; empParams.push(dept); }
    const [employees] = await pool.query(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.basic_salary,
              e.housing_allowance, e.transport_allowance, e.other_allowance,
              d.dept_name, d.id AS department_id
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id
       ${empWhere} ORDER BY e.full_name`,
      empParams
    );
    const [attendance] = await pool.query(
      `SELECT employee_id, attendance_date, status, check_in, check_out, overtime_hrs, notes, leave_request_id
       FROM attendance
       WHERE DATE_FORMAT(attendance_date, '%Y-%m') = ?
       ORDER BY employee_id, attendance_date`,
      [month]
    );
    const [codes] = await pool.query('SELECT * FROM attendance_codes WHERE is_active = 1 ORDER BY sort_order');
    const [depts]  = await pool.query('SELECT id, dept_name FROM departments ORDER BY dept_name');
    res.json(successResponse({ employees, attendance, codes, departments: depts }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Clear (delete) attendance records ─────────────────────────────────────────
exports.clearAttendanceBulk = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { records = [] } = req.body;
    if (!records.length) return res.status(400).json(errorResponse('No records'));
    for (const r of records) {
      await conn.query('DELETE FROM attendance WHERE employee_id = ? AND attendance_date = ?',
        [r.employee_id, r.attendance_date]);
    }
    await conn.commit();
    res.json(successResponse({ count: records.length }, `${records.length} records cleared`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Overtime records ───────────────────────────────────────────────────────────
exports.getOvertimeRecords = async (req, res) => {
  try {
    const { month } = req.query;
    if (!month) return res.status(400).json(errorResponse('month required'));
    const [rows] = await pool.query(
      `SELECT o.*, e.full_name, e.employee_code, d.dept_name
       FROM overtime_records o
       JOIN employees e ON e.id = o.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE DATE_FORMAT(o.record_date, '%Y-%m') = ?
       ORDER BY e.full_name, o.record_date`,
      [month]
    );
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.upsertOvertimeRecord = async (req, res) => {
  try {
    const { employee_id, record_date, normal_hours = 9, actual_hours, ot_hours, ot_rate = 1.5, notes } = req.body;
    if (!employee_id || !record_date) return res.status(400).json(errorResponse('employee_id and record_date required'));
    const otHrs   = parseFloat(ot_hours   || 0);
    const actHrs  = parseFloat(actual_hours || 0);
    const [[emp]] = await pool.query('SELECT basic_salary FROM employees WHERE id = ?', [employee_id]);
    const hourlyRate = emp ? (parseFloat(emp.basic_salary || 0) / 26 / 9) : 0;
    const otAmount   = parseFloat((otHrs * hourlyRate * parseFloat(ot_rate)).toFixed(2));
    await pool.query(
      `INSERT INTO overtime_records (employee_id, record_date, normal_hours, actual_hours, ot_hours, ot_rate, ot_amount, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE actual_hours=VALUES(actual_hours), ot_hours=VALUES(ot_hours),
         ot_rate=VALUES(ot_rate), ot_amount=VALUES(ot_amount), notes=VALUES(notes)`,
      [employee_id, record_date, parseFloat(normal_hours), actHrs, otHrs, parseFloat(ot_rate), otAmount, notes || null, req.user?.id || null]
    );
    res.json(successResponse({ ot_amount: otAmount }, 'OT record saved'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.approveOvertimeRecord = async (req, res) => {
  try {
    const { status } = req.body; // approved | rejected
    if (!['approved','rejected'].includes(status)) return res.status(400).json(errorResponse('status must be approved or rejected'));
    await pool.query('UPDATE overtime_records SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json(successResponse(null, `OT record ${status}`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Payroll Configuration ─────────────────────────────────────────────────────
exports.getPayrollConfig = async (req, res) => {
  try {
    const [cfgRows] = await pool.query('SELECT config_key, config_value, description FROM payroll_config ORDER BY config_key');
    const config = Object.fromEntries(cfgRows.map(r => [r.config_key, r.config_value]));
    const [codes] = await pool.query('SELECT * FROM attendance_codes WHERE is_active=1 ORDER BY sort_order');
    res.json(successResponse({ config, codes }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updatePayrollConfig = async (req, res) => {
  try {
    const updates = req.body || {};
    for (const [key, value] of Object.entries(updates)) {
      if (key.startsWith('code_is_paid_')) {
        const code = key.replace('code_is_paid_', '');
        await pool.query('UPDATE attendance_codes SET is_paid=? WHERE code=?', [parseInt(value) ? 1 : 0, code]);
      } else {
        await pool.query(
          'INSERT INTO payroll_config (config_key,config_value,updated_by,updated_at) VALUES(?,?,?,NOW()) ON DUPLICATE KEY UPDATE config_value=VALUES(config_value),updated_by=VALUES(updated_by),updated_at=NOW()',
          [key, String(value), req.user.id]
        );
      }
    }
    res.json(successResponse(null, 'Payroll configuration updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Recalculate payroll period (delete entries, rebuild from attendance) ──────
exports.recalculatePayroll = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[period]] = await conn.query('SELECT * FROM payroll_periods WHERE id=?', [req.params.id]);
    if (!period) return res.status(404).json(errorResponse('Period not found'));
    if (!['draft','processing'].includes(period.status))
      return res.status(400).json(errorResponse('Only draft or processing payroll can be recalculated'));

    await conn.query('DELETE FROM payroll_entries            WHERE period_id=?', [req.params.id]);
    await conn.query('DELETE FROM payroll_additional_earnings WHERE period_id=?', [req.params.id]);
    await conn.query('DELETE FROM payroll_deductions_detail  WHERE period_id=?', [req.params.id]);

    const cfg = await _loadPayrollCfg(conn);
    const [codeRows] = await conn.query('SELECT code,is_work_day,is_leave,is_holiday,is_paid FROM attendance_codes WHERE is_active=1');
    const codeMap = Object.fromEntries(codeRows.map(c => [c.code, c]));
    const [employees] = await conn.query('SELECT * FROM employees WHERE is_active=1');
    let totalBasic=0, totalAllowance=0, totalNet=0;

    for (const emp of employees) {
      const calc = await _calcEmployee(conn, emp, period.start_date, period.end_date, cfg, codeMap);
      await conn.query(
        `INSERT INTO payroll_entries
           (period_id,employee_id,basic_salary,housing_allowance,transport_allowance,other_allowance,
            overtime_amount,ot_hours,present_days,absent_days,paid_leave_days,unpaid_days,
            gross_salary,absent_deduction,total_deductions,net_salary,attendance_pct,proration_method)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [req.params.id, emp.id, calc.basic, calc.housing, calc.transport, calc.other,
         calc.otAmount, calc.totalOtHrs, calc.presentDays, calc.absentDays,
         calc.paidLeaveDays, calc.unpaidDays,
         calc.grossSalary, calc.absentDeduction, calc.absentDeduction, calc.netSalary,
         calc.attPct, cfg.proration_method || '30day']
      );
      totalBasic    += calc.basic;
      totalAllowance += calc.housing + calc.transport + calc.other;
      totalNet      += calc.netSalary;
    }

    await conn.query(
      'UPDATE payroll_periods SET total_basic=?,total_allowance=?,total_net=?,processed_by=?,processed_at=NOW(),status="draft" WHERE id=?',
      [totalBasic, totalAllowance, totalNet, req.user.id, req.params.id]
    );
    await conn.commit();
    res.json(successResponse({ employee_count: employees.length }, 'Payroll recalculated successfully'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Single payroll entry detail (with earnings & deductions) ─────────────────
exports.getPayrollEntryDetail = async (req, res) => {
  try {
    const { id: period_id, eid } = req.params;
    const [[entry]] = await pool.query(
      `SELECT pe.*, e.full_name AS employee_name, e.employee_code, e.designation,
              e.bank_name, e.bank_account, e.iban, e.hire_date, e.email, e.nationality,
              d.dept_name
       FROM payroll_entries pe
       JOIN employees e ON e.id = pe.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE pe.id=? AND pe.period_id=?`,
      [eid, period_id]
    );
    if (!entry) return res.status(404).json(errorResponse('Entry not found'));

    const [earnings]   = await pool.query('SELECT * FROM payroll_additional_earnings WHERE period_id=? AND employee_id=? ORDER BY created_at',   [period_id, entry.employee_id]);
    const [deductions] = await pool.query('SELECT * FROM payroll_deductions_detail  WHERE period_id=? AND employee_id=? ORDER BY created_at',   [period_id, entry.employee_id]);
    const [[period]]   = await pool.query('SELECT * FROM payroll_periods WHERE id=?', [period_id]);

    res.json(successResponse({ entry, earnings, deductions, period }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Additional earnings CRUD ─────────────────────────────────────────────────
exports.addPayrollEarning = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id: period_id, eid } = req.params;
    const [[entry]] = await conn.query('SELECT id,employee_id FROM payroll_entries WHERE id=? AND period_id=?', [eid, period_id]);
    if (!entry) return res.status(404).json(errorResponse('Entry not found'));
    const { description, amount, earning_type, remarks } = req.body;
    if (!description || !amount) return res.status(400).json(errorResponse('Description and amount required'));
    const [ins] = await conn.query(
      'INSERT INTO payroll_additional_earnings (period_id,employee_id,description,amount,earning_type,remarks,created_by) VALUES (?,?,?,?,?,?,?)',
      [period_id, entry.employee_id, description, parseFloat(amount), earning_type||'other', remarks||null, req.user.id]
    );
    await _recalcEntryTotals(conn, entry.id, period_id);
    await conn.commit();
    res.status(201).json(successResponse({ id: ins.insertId }, 'Earning added'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deletePayrollEarning = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id: period_id, earnId } = req.params;
    const [[earn]] = await conn.query('SELECT * FROM payroll_additional_earnings WHERE id=? AND period_id=?', [earnId, period_id]);
    if (!earn) return res.status(404).json(errorResponse('Earning not found'));
    await conn.query('DELETE FROM payroll_additional_earnings WHERE id=?', [earnId]);
    const [[entry]] = await conn.query('SELECT id FROM payroll_entries WHERE period_id=? AND employee_id=?', [period_id, earn.employee_id]);
    if (entry) await _recalcEntryTotals(conn, entry.id, period_id);
    await conn.commit();
    res.json(successResponse(null, 'Earning removed'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Additional deductions CRUD ───────────────────────────────────────────────
exports.addPayrollDeduction = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id: period_id, eid } = req.params;
    const [[entry]] = await conn.query('SELECT id,employee_id FROM payroll_entries WHERE id=? AND period_id=?', [eid, period_id]);
    if (!entry) return res.status(404).json(errorResponse('Entry not found'));
    const { description, amount, deduction_type, remarks } = req.body;
    if (!description || !amount) return res.status(400).json(errorResponse('Description and amount required'));
    const [ins] = await conn.query(
      'INSERT INTO payroll_deductions_detail (period_id,employee_id,description,amount,deduction_type,remarks,created_by) VALUES (?,?,?,?,?,?,?)',
      [period_id, entry.employee_id, description, parseFloat(amount), deduction_type||'other', remarks||null, req.user.id]
    );
    await _recalcEntryTotals(conn, entry.id, period_id);
    await conn.commit();
    res.status(201).json(successResponse({ id: ins.insertId }, 'Deduction added'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deletePayrollDeduction = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id: period_id, dedId } = req.params;
    const [[ded]] = await conn.query('SELECT * FROM payroll_deductions_detail WHERE id=? AND period_id=?', [dedId, period_id]);
    if (!ded) return res.status(404).json(errorResponse('Deduction not found'));
    await conn.query('DELETE FROM payroll_deductions_detail WHERE id=?', [dedId]);
    const [[entry]] = await conn.query('SELECT id FROM payroll_entries WHERE period_id=? AND employee_id=?', [period_id, ded.employee_id]);
    if (entry) await _recalcEntryTotals(conn, entry.id, period_id);
    await conn.commit();
    res.json(successResponse(null, 'Deduction removed'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Final Settlement ──────────────────────────────────────────────────────────

// Gratuity calculation — UAE Labour Law (Article 132)
const _calcGratuity = (basicSalary, totalDays, exitReason) => {
  const years       = totalDays / 365;
  const dailyRate   = basicSalary / 30;
  if (years < 1) return { eligibleDays: 0, ratePct: 0, amount: 0 };

  // Full gratuity eligible days
  let eligibleDays = 0;
  if (years <= 5) {
    eligibleDays = 21 * years; // 21 days per year
  } else {
    eligibleDays = (21 * 5) + (30 * (years - 5)); // 21 for first 5 yrs, 30 beyond
  }

  // For resignation (not termination/end_of_contract/retirement):
  // UAE law reduces gratuity for voluntary resignation
  let ratePct = 100;
  if (exitReason === 'resignation') {
    if (years < 3)       ratePct = 33.33;
    else if (years < 5)  ratePct = 66.67;
    else                 ratePct = 100;
  }

  const amount = parseFloat((eligibleDays * dailyRate * (ratePct / 100)).toFixed(2));
  // Cap: 2 years' gross salary equivalent
  return { eligibleDays: parseFloat(eligibleDays.toFixed(2)), ratePct, amount };
};

// Generate settlement number
const _nextSettlementNumber = async (conn) => {
  const [[{ cnt }]] = await conn.query('SELECT COUNT(*) AS cnt FROM final_settlements');
  return `FS-${String(cnt + 1).padStart(4, '0')}`;
};

exports.getFinalSettlements = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT fs.*, e.full_name AS employee_name, e.employee_code, e.designation,
             d.dept_name, e.photo_url
      FROM final_settlements fs
      JOIN employees e ON e.id = fs.employee_id
      LEFT JOIN departments d ON d.id = e.department_id
      ORDER BY fs.created_at DESC
    `);
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// Pre-load employee data for settlement form
exports.getEmployeeForSettlement = async (req, res) => {
  try {
    const { id } = req.params;
    // Employee core
    const [[emp]] = await pool.query(`
      SELECT e.*, d.dept_name
      FROM employees e LEFT JOIN departments d ON d.id=e.department_id
      WHERE e.id=?`, [id]);
    if (!emp) return res.status(404).json(errorResponse('Employee not found'));

    // Salary components
    const [components] = await pool.query(
      'SELECT * FROM employee_salary_components WHERE employee_id=? AND is_active=1', [id]);

    // Compensation benefits
    const [[benefits]] = await pool.query(
      'SELECT * FROM employee_compensation_benefits WHERE employee_id=?', [id]);

    // Total paid salary from payroll (paid periods only)
    const [[payrollSummary]] = await pool.query(`
      SELECT COALESCE(SUM(pe.net_salary),0) AS total_paid,
             COALESCE(SUM(pe.gross_salary),0) AS total_gross,
             COUNT(DISTINCT pe.period_id) AS months_paid
      FROM payroll_entries pe
      JOIN payroll_periods pp ON pp.id=pe.period_id
      WHERE pe.employee_id=? AND pp.status='paid'
    `, [id]);

    // Leave balance (approved leaves taken vs entitlement — simple pending days)
    const [[leaveBalance]] = await pool.query(`
      SELECT COALESCE(SUM(CASE WHEN status='approved' THEN days_requested ELSE 0 END),0) AS leave_taken
      FROM leave_requests WHERE employee_id=? AND status='approved'
    `, [id]);

    res.json(successResponse({ emp, components, benefits, payrollSummary, leaveBalance }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createFinalSettlement = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const {
      employee_id, last_working_day, exit_reason, exit_remarks,
      pending_leave_days, notice_period_days, unpaid_salary_days,
      other_earnings, other_earnings_remarks,
      advance_deduction, loan_deduction, other_deduction, deduction_remarks,
    } = req.body;

    if (!employee_id || !last_working_day)
      return res.status(400).json(errorResponse('Employee and last working day are required'));

    // Block duplicate active settlement for same employee
    const [existing] = await conn.query(
      `SELECT id FROM final_settlements WHERE employee_id=? AND status != 'paid' LIMIT 1`, [employee_id]);
    if (existing.length)
      return res.status(409).json(errorResponse('An active final settlement already exists for this employee. Complete or delete it first.'));

    const [[emp]] = await conn.query('SELECT * FROM employees WHERE id=?', [employee_id]);
    if (!emp) return res.status(404).json(errorResponse('Employee not found'));

    const joining   = new Date(emp.hire_date);
    const exitDate  = new Date(last_working_day);
    const totalDays = Math.floor((exitDate - joining) / (1000*60*60*24));
    const svcYears  = Math.floor(totalDays / 365);
    const svcMonths = Math.floor((totalDays % 365) / 30);
    const svcDaysR  = Math.floor((totalDays % 365) % 30);

    const basic      = parseFloat(emp.basic_salary  || 0);
    const housing    = parseFloat(emp.housing_allowance   || 0);
    const transport  = parseFloat(emp.transport_allowance || 0);
    const otherAllow = parseFloat(emp.other_allowance     || 0);
    const monthGross = basic + housing + transport + otherAllow;
    const dailyRate  = basic / 30;

    // Gratuity
    const grat = _calcGratuity(basic, totalDays, exit_reason || 'resignation');

    // Leave encashment: pending_leave_days × daily_rate (of gross/30)
    const leaveDays     = parseFloat(pending_leave_days || 0);
    const leaveEnc      = parseFloat((leaveDays * (monthGross / 30)).toFixed(2));

    // Notice period pay
    const noticeDays    = parseInt(notice_period_days || 0);
    const noticePay     = parseFloat((noticeDays * dailyRate).toFixed(2));

    // Unpaid last-month salary
    const unpaidDays    = parseFloat(unpaid_salary_days || 0);
    const unpaidAmt     = parseFloat((unpaidDays * (monthGross / 30)).toFixed(2));

    // Additional
    const addEarn       = parseFloat(other_earnings || 0);

    // Deductions
    const advDed        = parseFloat(advance_deduction  || 0);
    const loanDed       = parseFloat(loan_deduction     || 0);
    const otherDed      = parseFloat(other_deduction    || 0);
    const totalDed      = parseFloat((advDed + loanDed + otherDed).toFixed(2));

    // Totals
    const totalEarnings = parseFloat((grat.amount + leaveEnc + noticePay + unpaidAmt + addEarn).toFixed(2));
    const netSettlement = parseFloat((totalEarnings - totalDed).toFixed(2));

    // Payroll summary
    const [[ps]] = await conn.query(`
      SELECT COALESCE(SUM(pe.net_salary),0) AS total_paid, COUNT(DISTINCT pe.period_id) AS months_paid
      FROM payroll_entries pe JOIN payroll_periods pp ON pp.id=pe.period_id
      WHERE pe.employee_id=? AND pp.status='paid'
    `, [employee_id]);

    const settlNo = await _nextSettlementNumber(conn);

    const [ins] = await conn.query(`
      INSERT INTO final_settlements (
        settlement_number, employee_id, last_working_day, exit_reason, exit_remarks,
        joining_date, basic_salary, housing_allowance, transport_allowance, other_allowance,
        monthly_gross, daily_rate,
        service_years, service_months, service_days_rem, total_service_days,
        gratuity_eligible_days, gratuity_rate_pct, gratuity_amount,
        pending_leave_days, leave_encashment,
        notice_period_days, notice_period_pay,
        unpaid_salary_days, unpaid_salary_amount,
        other_earnings, other_earnings_remarks,
        total_salary_paid, total_payroll_months,
        advance_deduction, loan_deduction, other_deduction, deduction_remarks,
        total_deductions, total_earnings, net_settlement,
        status, created_by
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `, [
      settlNo, employee_id, last_working_day, exit_reason||'resignation', exit_remarks||null,
      emp.hire_date, basic, housing, transport, otherAllow, monthGross, dailyRate,
      svcYears, svcMonths, svcDaysR, totalDays,
      grat.eligibleDays, grat.ratePct, grat.amount,
      leaveDays, leaveEnc,
      noticeDays, noticePay,
      unpaidDays, unpaidAmt,
      addEarn, other_earnings_remarks||null,
      ps.total_paid, ps.months_paid,
      advDed, loanDed, otherDed, deduction_remarks||null,
      totalDed, totalEarnings, netSettlement,
      'draft', req.user.id,
    ]);

    await conn.commit();
    res.status(201).json(successResponse({ id: ins.insertId, settlement_number: settlNo }, 'Final settlement created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.getFinalSettlementById = async (req, res) => {
  try {
    const [[fs]] = await pool.query(`
      SELECT fs.*, e.full_name AS employee_name, e.employee_code, e.designation,
             e.email, e.phone, e.bank_name, e.bank_account, e.iban,
             e.nationality, e.passport_no, e.visa_no, e.emirates_id, e.photo_url,
             d.dept_name,
             CONCAT(u.first_name,' ',u.last_name) AS created_by_name,
             CONCAT(a.first_name,' ',a.last_name) AS approved_by_name
      FROM final_settlements fs
      JOIN employees e ON e.id=fs.employee_id
      LEFT JOIN departments d ON d.id=e.department_id
      LEFT JOIN users u ON u.id=fs.created_by
      LEFT JOIN users a ON a.id=fs.approved_by
      WHERE fs.id=?
    `, [req.params.id]);
    if (!fs) return res.status(404).json(errorResponse('Settlement not found'));
    const [items] = await pool.query('SELECT * FROM final_settlement_items WHERE settlement_id=?', [req.params.id]);
    res.json(successResponse({ fs, items }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateFinalSettlement = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[fs]] = await conn.query('SELECT * FROM final_settlements WHERE id=?', [req.params.id]);
    if (!fs) return res.status(404).json(errorResponse('Settlement not found'));
    if (fs.status === 'paid') return res.status(400).json(errorResponse('Cannot modify a paid settlement'));

    // Recalculate totals with updated values
    const fields = [
      'pending_leave_days','notice_period_days','unpaid_salary_days',
      'other_earnings','other_earnings_remarks',
      'advance_deduction','loan_deduction','other_deduction','deduction_remarks',
      'exit_reason','exit_remarks',
    ];
    const updated = {};
    for (const f of fields) if (req.body[f] !== undefined) updated[f] = req.body[f];

    const basic     = parseFloat(fs.basic_salary);
    const mGross    = parseFloat(fs.monthly_gross);
    const totalDays = parseInt(fs.total_service_days);
    const exitReason= updated.exit_reason || fs.exit_reason;

    if (updated.exit_reason) {
      const grat = _calcGratuity(basic, totalDays, exitReason);
      updated.gratuity_eligible_days = grat.eligibleDays;
      updated.gratuity_rate_pct      = grat.ratePct;
      updated.gratuity_amount        = grat.amount;
    }

    const leaveDays  = parseFloat(updated.pending_leave_days  ?? fs.pending_leave_days);
    const noticeDays = parseInt(updated.notice_period_days    ?? fs.notice_period_days);
    const unpaidDays = parseFloat(updated.unpaid_salary_days  ?? fs.unpaid_salary_days);
    const addEarn    = parseFloat(updated.other_earnings      ?? fs.other_earnings);
    const gratAmt    = parseFloat(updated.gratuity_amount     ?? fs.gratuity_amount);
    const advDed     = parseFloat(updated.advance_deduction   ?? fs.advance_deduction);
    const loanDed    = parseFloat(updated.loan_deduction      ?? fs.loan_deduction);
    const otherDed   = parseFloat(updated.other_deduction     ?? fs.other_deduction);

    // Extra items sum
    const [items] = await conn.query('SELECT * FROM final_settlement_items WHERE settlement_id=?', [req.params.id]);
    const extraEarn = items.filter(i=>i.item_type==='earning').reduce((s,i)=>s+parseFloat(i.amount),0);
    const extraDed  = items.filter(i=>i.item_type==='deduction').reduce((s,i)=>s+parseFloat(i.amount),0);

    updated.leave_encashment    = parseFloat((leaveDays * (mGross/30)).toFixed(2));
    updated.notice_period_pay   = parseFloat((noticeDays * (basic/30)).toFixed(2));
    updated.unpaid_salary_amount= parseFloat((unpaidDays * (mGross/30)).toFixed(2));
    updated.total_deductions    = parseFloat((advDed+loanDed+otherDed+extraDed).toFixed(2));
    updated.total_earnings      = parseFloat((gratAmt + updated.leave_encashment + updated.notice_period_pay + updated.unpaid_salary_amount + addEarn + extraEarn).toFixed(2));
    updated.net_settlement      = parseFloat((updated.total_earnings - updated.total_deductions).toFixed(2));

    const setClauses = Object.keys(updated).map(k => `${k}=?`).join(',');
    await conn.query(`UPDATE final_settlements SET ${setClauses} WHERE id=?`, [...Object.values(updated), req.params.id]);
    await conn.commit();
    res.json(successResponse(null, 'Settlement updated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.addSettlementItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[fs]] = await conn.query('SELECT * FROM final_settlements WHERE id=?', [req.params.id]);
    if (!fs) return res.status(404).json(errorResponse('Settlement not found'));
    if (fs.status === 'paid') return res.status(400).json(errorResponse('Cannot modify a paid settlement'));
    const { item_type, description, amount } = req.body;
    if (!item_type || !description || !amount) return res.status(400).json(errorResponse('item_type, description and amount required'));
    await conn.query('INSERT INTO final_settlement_items (settlement_id,item_type,description,amount) VALUES (?,?,?,?)',
      [req.params.id, item_type, description, parseFloat(amount)]);
    // Recalculate totals
    const [items] = await conn.query('SELECT * FROM final_settlement_items WHERE settlement_id=?', [req.params.id]);
    const extraEarn = items.filter(i=>i.item_type==='earning').reduce((s,i)=>s+parseFloat(i.amount),0);
    const extraDed  = items.filter(i=>i.item_type==='deduction').reduce((s,i)=>s+parseFloat(i.amount),0);
    const totalDed  = parseFloat(fs.advance_deduction)+parseFloat(fs.loan_deduction)+parseFloat(fs.other_deduction)+extraDed;
    const totalEarn = parseFloat(fs.gratuity_amount)+parseFloat(fs.leave_encashment)+parseFloat(fs.notice_period_pay)+parseFloat(fs.unpaid_salary_amount)+parseFloat(fs.other_earnings)+extraEarn;
    await conn.query('UPDATE final_settlements SET total_deductions=?,total_earnings=?,net_settlement=? WHERE id=?',
      [totalDed.toFixed(2), totalEarn.toFixed(2), (totalEarn-totalDed).toFixed(2), req.params.id]);
    await conn.commit();
    res.status(201).json(successResponse(null, 'Item added'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deleteSettlementItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[item]] = await conn.query('SELECT * FROM final_settlement_items WHERE id=? AND settlement_id=?', [req.params.itemId, req.params.id]);
    if (!item) return res.status(404).json(errorResponse('Item not found'));
    await conn.query('DELETE FROM final_settlement_items WHERE id=?', [req.params.itemId]);
    const [[fs]] = await conn.query('SELECT * FROM final_settlements WHERE id=?', [req.params.id]);
    const [items] = await conn.query('SELECT * FROM final_settlement_items WHERE settlement_id=?', [req.params.id]);
    const extraEarn = items.filter(i=>i.item_type==='earning').reduce((s,i)=>s+parseFloat(i.amount),0);
    const extraDed  = items.filter(i=>i.item_type==='deduction').reduce((s,i)=>s+parseFloat(i.amount),0);
    const totalDed  = parseFloat(fs.advance_deduction)+parseFloat(fs.loan_deduction)+parseFloat(fs.other_deduction)+extraDed;
    const totalEarn = parseFloat(fs.gratuity_amount)+parseFloat(fs.leave_encashment)+parseFloat(fs.notice_period_pay)+parseFloat(fs.unpaid_salary_amount)+parseFloat(fs.other_earnings)+extraEarn;
    await conn.query('UPDATE final_settlements SET total_deductions=?,total_earnings=?,net_settlement=? WHERE id=?',
      [totalDed.toFixed(2), totalEarn.toFixed(2), (totalEarn-totalDed).toFixed(2), req.params.id]);
    await conn.commit();
    res.json(successResponse(null, 'Item removed'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.approveSettlement = async (req, res) => {
  try {
    const [[fs]] = await pool.query('SELECT * FROM final_settlements WHERE id=?', [req.params.id]);
    if (!fs) return res.status(404).json(errorResponse('Settlement not found'));
    if (fs.status !== 'draft') return res.status(400).json(errorResponse('Only draft settlements can be approved'));
    await pool.query('UPDATE final_settlements SET status="approved", approved_by=? WHERE id=?', [req.user.id, req.params.id]);
    res.json(successResponse(null, 'Settlement approved'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.paySettlement = async (req, res) => {
  try {
    const [[fs]] = await pool.query('SELECT * FROM final_settlements WHERE id=?', [req.params.id]);
    if (!fs) return res.status(404).json(errorResponse('Settlement not found'));
    if (fs.status !== 'approved') return res.status(400).json(errorResponse('Only approved settlements can be marked as paid'));
    await pool.query('UPDATE final_settlements SET status="paid", paid_at=NOW() WHERE id=?', [req.params.id]);
    // Also mark employee as resigned/terminated in employees table
    await pool.query(`UPDATE employees SET employment_status=?, is_active=0 WHERE id=?`,
      [fs.exit_reason === 'termination' ? 'terminated' : 'resigned', fs.employee_id]);
    res.json(successResponse(null, 'Settlement paid and employee marked as exited'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteSettlement = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[fs]] = await conn.query('SELECT * FROM final_settlements WHERE id=?', [req.params.id]);
    if (!fs) return res.status(404).json(errorResponse('Settlement not found'));
    if (['approved','paid'].includes(fs.status)) return res.status(400).json(errorResponse('Cannot delete an approved or paid settlement'));
    await conn.query('DELETE FROM final_settlement_items WHERE settlement_id=?', [req.params.id]);
    await conn.query('DELETE FROM final_settlements WHERE id=?', [req.params.id]);
    await conn.commit();
    res.json(successResponse(null, 'Settlement deleted'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

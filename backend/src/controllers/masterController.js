const { pool } = require('../config/database');
const { successResponse, errorResponse } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ── COMPANY SETTINGS ────────────────────────────────────────
const getCompanySettings = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM company_settings LIMIT 1');
    return successResponse(res, rows[0] || {});
  } catch (err) {
    return errorResponse(res, 'Failed to fetch company settings.', 500);
  }
};

const updateCompanySettings = async (req, res) => {
  const fields = [
    'company_name','company_name_arabic','trade_license_no','vat_registration_no',
    'address_line1','address_line2','city','state','country','postal_code',
    'phone','fax','email','website','default_currency','financial_year_start',
    'financial_year_end','date_format','time_zone','vat_rate','vat_enabled',
    'po_prefix','so_prefix','inv_prefix'
  ];
  const updates = {};
  fields.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

  if (!Object.keys(updates).length) return errorResponse(res, 'No fields to update.', 400);

  try {
    const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
    const values = Object.values(updates);
    await pool.query(`UPDATE company_settings SET ${setClauses} WHERE id = 1`, values);
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'UPDATE', module: 'COMPANY_SETTINGS', recordId: 1, newValues: updates, ipAddress: req.ip });
    return successResponse(res, null, 'Company settings updated');
  } catch (err) {
    return errorResponse(res, 'Failed to update company settings.', 500);
  }
};

// ── DEPARTMENTS ─────────────────────────────────────────────
const getDepartments = async (req, res) => {
  try {
    const [depts] = await pool.query(
      `SELECT d.*, p.dept_name as parent_name, COUNT(u.id) as employee_count
       FROM departments d
       LEFT JOIN departments p ON d.parent_dept_id = p.id
       LEFT JOIN users u ON d.id = u.department_id AND u.is_active = 1
       GROUP BY d.id ORDER BY d.dept_code`
    );
    return successResponse(res, depts);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch departments.', 500);
  }
};

const createDepartment = async (req, res) => {
  const { dept_code, dept_name, description, parent_dept_id, cost_center } = req.body;
  if (!dept_code || !dept_name) return errorResponse(res, 'Department code and name required.', 400);
  try {
    const [result] = await pool.query(
      'INSERT INTO departments (dept_code, dept_name, description, parent_dept_id, cost_center) VALUES (?,?,?,?,?)',
      [dept_code.toUpperCase(), dept_name, description || null, parent_dept_id || null, cost_center || null]
    );
    return successResponse(res, { id: result.insertId }, 'Department created', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return errorResponse(res, 'Department code already exists.', 409);
    return errorResponse(res, 'Failed to create department.', 500);
  }
};

const updateDepartment = async (req, res) => {
  const { dept_name, description, parent_dept_id, cost_center, is_active } = req.body;
  try {
    await pool.query(
      'UPDATE departments SET dept_name=?, description=?, parent_dept_id=?, cost_center=?, is_active=? WHERE id=?',
      [dept_name, description, parent_dept_id || null, cost_center, is_active, req.params.id]
    );
    return successResponse(res, null, 'Department updated');
  } catch (err) {
    return errorResponse(res, 'Failed to update department.', 500);
  }
};

// ── CURRENCIES ───────────────────────────────────────────────
const getCurrencies = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM currencies WHERE is_active = 1 ORDER BY is_base_currency DESC, currency_code');
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch currencies.', 500);
  }
};

const updateCurrencyRate = async (req, res) => {
  const { exchange_rate } = req.body;
  if (!exchange_rate || exchange_rate <= 0) return errorResponse(res, 'Valid exchange rate required.', 400);
  try {
    await pool.query('UPDATE currencies SET exchange_rate = ? WHERE id = ?', [exchange_rate, req.params.id]);
    return successResponse(res, null, 'Exchange rate updated');
  } catch (err) {
    return errorResponse(res, 'Failed to update exchange rate.', 500);
  }
};

// ── UNITS OF MEASURE ─────────────────────────────────────────
const getUOM = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM units_of_measure WHERE is_active = 1 ORDER BY uom_code');
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch units.', 500);
  }
};

const createUOM = async (req, res) => {
  const { uom_code, uom_name, uom_type } = req.body;
  if (!uom_code || !uom_name) return errorResponse(res, 'UOM code and name required.', 400);
  try {
    const [result] = await pool.query(
      'INSERT INTO units_of_measure (uom_code, uom_name, uom_type) VALUES (?,?,?)',
      [uom_code.toUpperCase(), uom_name, uom_type || null]
    );
    return successResponse(res, { id: result.insertId }, 'Unit created', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return errorResponse(res, 'UOM code already exists.', 409);
    return errorResponse(res, 'Failed to create unit.', 500);
  }
};

// ── COUNTRIES ────────────────────────────────────────────────
const getCountries = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM countries ORDER BY country_name');
    return successResponse(res, rows);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch countries.', 500);
  }
};

// ── AUDIT LOGS ───────────────────────────────────────────────
const getAuditLogs = async (req, res) => {
  const { page = 1, limit = 50, module, action, user_id, from_date, to_date } = req.query;
  const offset = (page - 1) * limit;

  let where = ['1=1'];
  let params = [];
  if (module) { where.push('module = ?'); params.push(module); }
  if (req.query.record_id) { where.push('record_id = ?'); params.push(req.query.record_id); }
  if (action) { where.push('action = ?'); params.push(action); }
  if (user_id) { where.push('user_id = ?'); params.push(user_id); }
  if (from_date) { where.push('created_at >= ?'); params.push(from_date); }
  if (to_date) { where.push('created_at <= ?'); params.push(to_date + ' 23:59:59'); }

  const whereStr = where.join(' AND ');
  try {
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) as total FROM audit_logs WHERE ${whereStr}`, params);
    const [logs] = await pool.query(
      `SELECT al.*, CONCAT(u.first_name,' ',u.last_name) AS user_name, u.email AS user_email
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       WHERE ${whereStr} ORDER BY al.created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    return successResponse(res, { logs, pagination: { total, page: parseInt(page), limit: parseInt(limit), totalPages: Math.ceil(total / limit) } });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch audit logs.', 500);
  }
};

// ── NOTIFICATIONS ────────────────────────────────────────────
const getNotifications = async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.user.id]
    );
    const [[{ unread }]] = await pool.query(
      'SELECT COUNT(*) as unread FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user.id]
    );
    return successResponse(res, { notifications: rows, unread });
  } catch (err) {
    return errorResponse(res, 'Failed to fetch notifications.', 500);
  }
};

const markNotificationsRead = async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET is_read = 1, read_at = NOW() WHERE user_id = ?',
      [req.user.id]
    );
    return successResponse(res, null, 'Notifications marked as read');
  } catch (err) {
    return errorResponse(res, 'Failed to update notifications.', 500);
  }
};

module.exports = {
  getCompanySettings, updateCompanySettings,
  getDepartments, createDepartment, updateDepartment,
  getCurrencies, updateCurrencyRate,
  getUOM, createUOM,
  getCountries,
  getAuditLogs,
  getNotifications, markNotificationsRead,
};

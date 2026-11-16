const bcrypt = require('bcryptjs');
const { pool } = require('../config/database');
const { successResponse, errorResponse, paginationMeta, generateDocNumber } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

const getUsers = async (req, res) => {
  const { page = 1, limit = 20, search = '', role_id, department_id, is_active } = req.query;
  const offset = (page - 1) * limit;

  let where = ['1=1'];
  let params = [];

  if (search) {
    where.push('(u.first_name LIKE ? OR u.last_name LIKE ? OR u.username LIKE ? OR u.email LIKE ? OR u.user_code LIKE ?)');
    params.push(...Array(5).fill(`%${search}%`));
  }
  if (role_id) { where.push('u.role_id = ?'); params.push(role_id); }
  if (department_id) { where.push('u.department_id = ?'); params.push(department_id); }
  if (is_active !== undefined) { where.push('u.is_active = ?'); params.push(is_active); }

  const whereStr = where.join(' AND ');

  try {
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM users u WHERE ${whereStr}`,
      params
    );
    const [users] = await pool.query(
      `SELECT u.id, u.user_code, u.username, u.email, u.first_name, u.last_name,
              u.phone, u.is_active, u.last_login, u.created_at, u.must_change_password,
              r.role_code, r.role_name, d.dept_name, d.dept_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE ${whereStr}
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    return successResponse(res, {
      users,
      pagination: paginationMeta(total, page, limit),
    });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 'Failed to fetch users.', 500);
  }
};

const getUserById = async (req, res) => {
  try {
    const [users] = await pool.query(
      `SELECT u.id, u.user_code, u.username, u.email, u.first_name, u.last_name,
              u.phone, u.role_id, u.department_id, u.is_active, u.must_change_password,
              u.last_login, u.created_at,
              r.role_code, r.role_name, d.dept_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ?`,
      [req.params.id]
    );
    if (!users.length) return errorResponse(res, 'User not found.', 404);
    return successResponse(res, users[0]);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch user.', 500);
  }
};

const createUser = async (req, res) => {
  const { username, email, password, first_name, last_name, phone, role_id, department_id, is_active = 1 } = req.body;

  if (!username || !email || !password || !first_name || !last_name || !role_id) {
    return errorResponse(res, 'Username, email, password, name and role are required.', 400);
  }
  if (password.length < 8) {
    return errorResponse(res, 'Password must be at least 8 characters.', 400);
  }

  try {
    const [existing] = await pool.query(
      'SELECT id FROM users WHERE username = ? OR email = ?',
      [username, email]
    );
    if (existing.length) return errorResponse(res, 'Username or email already exists.', 409);

    const userCode = await generateDocNumber('USER');
    const hash = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      `INSERT INTO users (user_code, username, email, password_hash, first_name, last_name, phone, role_id, department_id, is_active, must_change_password, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [userCode, username, email, hash, first_name, last_name, phone || null, role_id, department_id || null, is_active, req.user.id]
    );

    await auditLog({ userId: req.user.id, username: req.user.username, action: 'CREATE', module: 'USER_MGMT', recordId: result.insertId, newValues: { username, email, role_id }, ipAddress: req.ip });
    return successResponse(res, { id: result.insertId, user_code: userCode }, 'User created successfully', 201);
  } catch (err) {
    console.error(err);
    return errorResponse(res, 'Failed to create user.', 500);
  }
};

const updateUser = async (req, res) => {
  const { first_name, last_name, phone, role_id, department_id, is_active } = req.body;
  const userId = req.params.id;

  try {
    const [existing] = await pool.query('SELECT * FROM users WHERE id = ?', [userId]);
    if (!existing.length) return errorResponse(res, 'User not found.', 404);

    await pool.query(
      `UPDATE users SET first_name=?, last_name=?, phone=?, role_id=?, department_id=?, is_active=?, updated_at=NOW()
       WHERE id=?`,
      [first_name, last_name, phone || null, role_id, department_id || null, is_active, userId]
    );

    await auditLog({ userId: req.user.id, username: req.user.username, action: 'UPDATE', module: 'USER_MGMT', recordId: userId, oldValues: existing[0], newValues: req.body, ipAddress: req.ip });
    return successResponse(res, null, 'User updated successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to update user.', 500);
  }
};

const resetUserPassword = async (req, res) => {
  const { new_password } = req.body;
  const userId = req.params.id;

  if (!new_password || new_password.length < 8) {
    return errorResponse(res, 'New password must be at least 8 characters.', 400);
  }

  try {
    const hash = await bcrypt.hash(new_password, 10);
    await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?',
      [hash, userId]
    );
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'RESET_PASSWORD', module: 'USER_MGMT', recordId: userId, ipAddress: req.ip });
    return successResponse(res, null, 'Password reset successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to reset password.', 500);
  }
};

const toggleUserStatus = async (req, res) => {
  const userId = req.params.id;
  if (parseInt(userId) === req.user.id) return errorResponse(res, 'You cannot deactivate your own account.', 400);

  try {
    const [users] = await pool.query('SELECT is_active FROM users WHERE id = ?', [userId]);
    if (!users.length) return errorResponse(res, 'User not found.', 404);
    const newStatus = users[0].is_active ? 0 : 1;
    await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [newStatus, userId]);
    return successResponse(res, { is_active: newStatus }, newStatus ? 'User activated' : 'User deactivated');
  } catch (err) {
    return errorResponse(res, 'Failed to update user status.', 500);
  }
};

module.exports = { getUsers, getUserById, createUser, updateUser, resetUserPassword, toggleUserStatus };

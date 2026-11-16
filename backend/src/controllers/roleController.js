const { pool } = require('../config/database');
const { successResponse, errorResponse } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

const getRoles = async (req, res) => {
  try {
    const [roles] = await pool.query(
      `SELECT r.*, COUNT(u.id) as user_count
       FROM roles r
       LEFT JOIN users u ON r.id = u.role_id AND u.is_active = 1
       WHERE r.is_active = 1
       GROUP BY r.id
       ORDER BY r.id`
    );
    return successResponse(res, roles);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch roles.', 500);
  }
};

const getRolePermissions = async (req, res) => {
  const roleId = req.params.id;
  try {
    const [modules] = await pool.query(
      `SELECT m.id, m.module_code, m.module_name, m.parent_module_id, m.icon, m.route_path, m.sort_order,
              COALESCE(p.can_view, 0) as can_view,
              COALESCE(p.can_create, 0) as can_create,
              COALESCE(p.can_edit, 0) as can_edit,
              COALESCE(p.can_delete, 0) as can_delete,
              COALESCE(p.can_approve, 0) as can_approve,
              COALESCE(p.can_export, 0) as can_export
       FROM modules m
       LEFT JOIN permissions p ON m.id = p.module_id AND p.role_id = ?
       WHERE m.is_active = 1
       ORDER BY m.sort_order`,
      [roleId]
    );
    return successResponse(res, modules);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch permissions.', 500);
  }
};

const updateRolePermissions = async (req, res) => {
  const roleId = req.params.id;
  const { permissions } = req.body;

  if (!Array.isArray(permissions)) return errorResponse(res, 'Permissions array required.', 400);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Check if system role
    const [[role]] = await conn.query('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!role) { await conn.rollback(); return errorResponse(res, 'Role not found.', 404); }
    if (role.is_system_role && role.role_code === 'SUPER_ADMIN') {
      await conn.rollback();
      return errorResponse(res, 'Cannot modify Super Admin permissions.', 403);
    }

    for (const perm of permissions) {
      await conn.query(
        `INSERT INTO permissions (role_id, module_id, can_view, can_create, can_edit, can_delete, can_approve, can_export)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE can_view=?, can_create=?, can_edit=?, can_delete=?, can_approve=?, can_export=?`,
        [
          roleId, perm.module_id,
          perm.can_view ? 1 : 0, perm.can_create ? 1 : 0, perm.can_edit ? 1 : 0,
          perm.can_delete ? 1 : 0, perm.can_approve ? 1 : 0, perm.can_export ? 1 : 0,
          perm.can_view ? 1 : 0, perm.can_create ? 1 : 0, perm.can_edit ? 1 : 0,
          perm.can_delete ? 1 : 0, perm.can_approve ? 1 : 0, perm.can_export ? 1 : 0,
        ]
      );
    }

    await conn.commit();
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'UPDATE_PERMISSIONS', module: 'ROLE_MGMT', recordId: roleId, ipAddress: req.ip });
    return successResponse(res, null, 'Permissions updated successfully');
  } catch (err) {
    await conn.rollback();
    return errorResponse(res, 'Failed to update permissions.', 500);
  } finally {
    conn.release();
  }
};

const createRole = async (req, res) => {
  const { role_code, role_name, description } = req.body;
  if (!role_code || !role_name) return errorResponse(res, 'Role code and name are required.', 400);

  try {
    const [result] = await pool.query(
      'INSERT INTO roles (role_code, role_name, description) VALUES (?, ?, ?)',
      [role_code.toUpperCase(), role_name, description || null]
    );
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'CREATE', module: 'ROLE_MGMT', recordId: result.insertId, ipAddress: req.ip });
    return successResponse(res, { id: result.insertId }, 'Role created successfully', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return errorResponse(res, 'Role code already exists.', 409);
    return errorResponse(res, 'Failed to create role.', 500);
  }
};

const updateRole = async (req, res) => {
  const { role_name, description, is_active } = req.body;
  const roleId = req.params.id;
  try {
    const [[role]] = await pool.query('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!role) return errorResponse(res, 'Role not found.', 404);
    if (role.is_system_role) return errorResponse(res, 'System roles cannot be modified.', 403);

    await pool.query(
      'UPDATE roles SET role_name=?, description=?, is_active=? WHERE id=?',
      [role_name, description, is_active, roleId]
    );
    return successResponse(res, null, 'Role updated successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to update role.', 500);
  }
};

module.exports = { getRoles, getRolePermissions, updateRolePermissions, createRole, updateRole };

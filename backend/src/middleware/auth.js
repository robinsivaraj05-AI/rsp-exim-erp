const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');
const { errorResponse } = require('../utils/helpers');

const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return errorResponse(res, 'Access denied. No token provided.', 401);
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const [users] = await pool.query(
      `SELECT u.id, u.user_code, u.username, u.email, u.first_name, u.last_name,
              u.role_id, u.department_id, u.is_active, r.role_code, r.role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ? AND u.is_active = 1`,
      [decoded.id]
    );
    if (!users.length) {
      return errorResponse(res, 'User not found or inactive.', 401);
    }
    req.user = users[0];
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return errorResponse(res, 'Token expired. Please login again.', 401);
    }
    return errorResponse(res, 'Invalid token.', 401);
  }
};

const authorize = (moduleCode, permission = 'can_view') => {
  return async (req, res, next) => {
    try {
      if (req.user.role_code === 'SUPER_ADMIN') return next();

      const [perms] = await pool.query(
        `SELECT p.${permission}
         FROM permissions p
         JOIN modules m ON p.module_id = m.id
         WHERE p.role_id = ? AND m.module_code = ?`,
        [req.user.role_id, moduleCode]
      );

      if (!perms.length || !perms[0][permission]) {
        return errorResponse(res, 'You do not have permission to perform this action.', 403);
      }
      next();
    } catch (err) {
      return errorResponse(res, 'Permission check failed.', 500);
    }
  };
};

module.exports = { authenticate, authorize };

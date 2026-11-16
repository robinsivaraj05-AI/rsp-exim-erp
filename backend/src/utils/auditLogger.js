const { pool } = require('../config/database');

const auditLog = async ({ userId, username, action, module, recordId, oldValues, newValues, ipAddress, userAgent, status = 'success', errorMessage }) => {
  try {
    await pool.query(
      `INSERT INTO audit_logs (user_id, username, action, module, record_id, old_values, new_values, ip_address, user_agent, status, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId || null,
        username || null,
        action,
        module || null,
        recordId ? String(recordId) : null,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        ipAddress || null,
        userAgent || null,
        status,
        errorMessage || null,
      ]
    );
  } catch (err) {
    console.error('Audit log failed:', err.message);
  }
};

module.exports = { auditLog };

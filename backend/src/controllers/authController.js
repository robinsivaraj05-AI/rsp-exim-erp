const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');
const { successResponse, errorResponse } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');
const {
  isConfigured: isMicrosoftConfigured,
  verifyMicrosoftToken,
  getEmailFromClaims,
} = require('../utils/microsoftAuth');

const login = async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return errorResponse(res, 'Username and password are required.', 400);
  }

  try {
    const [users] = await pool.query(
      `SELECT u.*, r.role_code, r.role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE (u.username = ? OR u.email = ?)`,
      [username, username]
    );

    if (!users.length) {
      return errorResponse(res, 'Invalid credentials.', 401);
    }

    const user = users[0];

    if (!user.is_active) {
      return errorResponse(res, 'Your account has been disabled. Contact your administrator.', 403);
    }

    // Check account lockout
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const unlockTime = new Date(user.locked_until).toLocaleTimeString();
      return errorResponse(res, `Account locked until ${unlockTime}. Too many failed attempts.`, 403);
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      const attempts = (user.failed_login_attempts || 0) + 1;
      let lockedUntil = null;
      if (attempts >= 5) {
        lockedUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 min
      }
      await pool.query(
        'UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?',
        [attempts, lockedUntil, user.id]
      );
      await auditLog({ userId: user.id, username: user.username, action: 'LOGIN_FAILED', module: 'AUTH', ipAddress: req.ip, status: 'failed', errorMessage: 'Invalid password' });
      return errorResponse(res, 'Invalid credentials.', 401);
    }

    const session = await createSession(user, req, 'LOGIN');
    return successResponse(res, session, 'Login successful');
  } catch (err) {
    console.error('Login error:', err);
    return errorResponse(res, 'Login failed. Please try again.', 500);
  }
};

// Builds the ERP session (permissions + access/refresh tokens) for a user who
// has already been authenticated, by password or by Microsoft sign-in.
const createSession = async (user, req, auditAction) => {
    // Reset failed attempts on success
    await pool.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login = NOW(), last_login_ip = ? WHERE id = ?',
      [req.ip, user.id]
    );

    // Load permissions
    const [permissions] = await pool.query(
      `SELECT m.module_code, p.can_view, p.can_create, p.can_edit, p.can_delete, p.can_approve, p.can_export
       FROM permissions p
       JOIN modules m ON p.module_id = m.id
       WHERE p.role_id = ?`,
      [user.role_id]
    );

    const permMap = {};
    permissions.forEach(p => {
      permMap[p.module_code] = {
        view: !!p.can_view,
        create: !!p.can_create,
        edit: !!p.can_edit,
        delete: !!p.can_delete,
        approve: !!p.can_approve,
        export: !!p.can_export,
      };
    });

    const tokenPayload = { id: user.id, username: user.username, role_code: user.role_code };
    const accessToken = jwt.sign(tokenPayload, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
    const refreshToken = jwt.sign(tokenPayload, process.env.JWT_REFRESH_SECRET, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' });

    // Store refresh token hash
    const refreshHash = require('crypto').createHash('sha256').update(refreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await pool.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
      [user.id, refreshHash, expiresAt]
    );

    await auditLog({ userId: user.id, username: user.username, action: auditAction, module: 'AUTH', ipAddress: req.ip });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        userCode: user.user_code,
        username: user.username,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        fullName: `${user.first_name} ${user.last_name}`,
        roleCode: user.role_code,
        roleName: user.role_name,
        mustChangePassword: !!user.must_change_password,
        permissions: permMap,
      },
    };
};

// POST /api/auth/microsoft
// Body: { token } — an ID token from MSAL or a Teams SSO token.
// The person must already exist as an active ERP user with the same email
// address as their Microsoft 365 account; their ERP role decides what they see.
const microsoftLogin = async (req, res) => {
  if (!isMicrosoftConfigured()) {
    return errorResponse(res, 'Microsoft sign-in is not configured on this server.', 503);
  }
  const { token } = req.body;
  if (!token) return errorResponse(res, 'Microsoft token is required.', 400);

  let claims;
  try {
    claims = await verifyMicrosoftToken(token);
  } catch (err) {
    console.warn('Microsoft token rejected:', err.message);
    return errorResponse(res, 'Microsoft sign-in failed. Please try again.', 401);
  }

  const email = getEmailFromClaims(claims);
  if (!email) return errorResponse(res, 'Your Microsoft account has no email address.', 401);

  try {
    const [users] = await pool.query(
      `SELECT u.*, r.role_code, r.role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE LOWER(u.email) = ?`,
      [email]
    );

    if (!users.length) {
      await auditLog({ username: email, action: 'MS_LOGIN_FAILED', module: 'AUTH', ipAddress: req.ip, status: 'failed', errorMessage: 'No ERP user with this email' });
      return errorResponse(res, `No ERP account is set up for ${email}. Ask your administrator to create one with this email address.`, 403);
    }

    const user = users[0];
    if (!user.is_active) {
      return errorResponse(res, 'Your account has been disabled. Contact your administrator.', 403);
    }

    const session = await createSession(user, req, 'MS_LOGIN');
    // Password change is not needed for people who sign in with Microsoft
    session.user.mustChangePassword = false;
    return successResponse(res, session, 'Login successful');
  } catch (err) {
    console.error('Microsoft login error:', err);
    return errorResponse(res, 'Login failed. Please try again.', 500);
  }
};

// GET /api/auth/microsoft/config — public settings the frontend needs to start sign-in
const microsoftConfig = (req, res) => {
  return successResponse(res, {
    enabled: isMicrosoftConfigured(),
    tenantId: process.env.MS_TENANT_ID || null,
    clientId: process.env.MS_CLIENT_ID || null,
  });
};

const refreshToken = async (req, res) => {
  const { refreshToken: token } = req.body;
  if (!token) return errorResponse(res, 'Refresh token required.', 400);

  try {
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const tokenHash = require('crypto').createHash('sha256').update(token).digest('hex');

    const [rows] = await pool.query(
      'SELECT * FROM refresh_tokens WHERE user_id = ? AND token_hash = ? AND expires_at > NOW()',
      [decoded.id, tokenHash]
    );
    if (!rows.length) return errorResponse(res, 'Invalid or expired refresh token.', 401);

    const [users] = await pool.query(
      'SELECT u.*, r.role_code FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ? AND u.is_active = 1',
      [decoded.id]
    );
    if (!users.length) return errorResponse(res, 'User not found.', 401);

    const user = users[0];
    const newAccessToken = jwt.sign(
      { id: user.id, username: user.username, role_code: user.role_code },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    return successResponse(res, { accessToken: newAccessToken }, 'Token refreshed');
  } catch (err) {
    return errorResponse(res, 'Invalid refresh token.', 401);
  }
};

const logout = async (req, res) => {
  const { refreshToken: token } = req.body;
  if (token) {
    try {
      const tokenHash = require('crypto').createHash('sha256').update(token).digest('hex');
      await pool.query('DELETE FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);
    } catch (err) {}
  }
  if (req.user) {
    await auditLog({ userId: req.user.id, username: req.user.username, action: 'LOGOUT', module: 'AUTH', ipAddress: req.ip });
  }
  return successResponse(res, null, 'Logged out successfully');
};

const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const userId = req.user.id;

  if (!currentPassword || !newPassword) {
    return errorResponse(res, 'Current and new password are required.', 400);
  }
  if (newPassword.length < 8) {
    return errorResponse(res, 'New password must be at least 8 characters.', 400);
  }

  try {
    const [users] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [userId]);
    const isMatch = await bcrypt.compare(currentPassword, users[0].password_hash);
    if (!isMatch) return errorResponse(res, 'Current password is incorrect.', 400);

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?',
      [hash, userId]
    );
    await auditLog({ userId, username: req.user.username, action: 'PASSWORD_CHANGED', module: 'AUTH', ipAddress: req.ip });
    return successResponse(res, null, 'Password changed successfully');
  } catch (err) {
    return errorResponse(res, 'Password change failed.', 500);
  }
};

const getProfile = async (req, res) => {
  try {
    const [users] = await pool.query(
      `SELECT u.id, u.user_code, u.username, u.email, u.first_name, u.last_name, u.phone,
              u.avatar_path, u.last_login, u.created_at,
              r.role_code, r.role_name, d.dept_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ?`,
      [req.user.id]
    );
    return successResponse(res, users[0]);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch profile.', 500);
  }
};

module.exports = { login, microsoftLogin, microsoftConfig, refreshToken, logout, changePassword, getProfile };

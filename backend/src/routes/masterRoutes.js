const express = require('express');
const router = express.Router();
const {
  getCompanySettings, updateCompanySettings,
  getDepartments, createDepartment, updateDepartment,
  getCurrencies, updateCurrencyRate,
  getUOM, createUOM,
  getCountries,
  getAuditLogs,
  getNotifications, markNotificationsRead,
} = require('../controllers/masterController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

// Company settings
router.get('/company', getCompanySettings);
router.put('/company', authorize('SETTINGS_COMP', 'can_edit'), updateCompanySettings);

// Departments
router.get('/departments', getDepartments);
router.post('/departments', authorize('SETTINGS_MAST', 'can_create'), createDepartment);
router.put('/departments/:id', authorize('SETTINGS_MAST', 'can_edit'), updateDepartment);

// Currencies
router.get('/currencies', getCurrencies);
router.put('/currencies/:id/rate', authorize('SETTINGS_MAST', 'can_edit'), updateCurrencyRate);

// Units of measure
router.get('/uom', getUOM);
router.post('/uom', authorize('SETTINGS_MAST', 'can_create'), createUOM);

// Countries
router.get('/countries', getCountries);

// Audit logs
router.get('/audit-logs', authorize('SETTINGS_MAST', 'can_view'), getAuditLogs);

// Notifications
router.get('/notifications', getNotifications);
router.post('/notifications/mark-read', markNotificationsRead);

module.exports = router;

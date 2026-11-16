const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/managementController');
router.use(authenticate);
router.get('/dashboard', authorize('REPORTS', 'can_view'),   ctrl.getManagementDashboard);
module.exports = router;

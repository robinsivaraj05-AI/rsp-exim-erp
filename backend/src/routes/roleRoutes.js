const express = require('express');
const router = express.Router();
const { getRoles, getRolePermissions, updateRolePermissions, createRole, updateRole } = require('../controllers/roleController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', authorize('SETTINGS_ROLE', 'can_view'), getRoles);
router.post('/', authorize('SETTINGS_ROLE', 'can_create'), createRole);
router.put('/:id', authorize('SETTINGS_ROLE', 'can_edit'), updateRole);
router.get('/:id/permissions', authorize('SETTINGS_ROLE', 'can_view'), getRolePermissions);
router.put('/:id/permissions', authorize('SETTINGS_ROLE', 'can_edit'), updateRolePermissions);

module.exports = router;

const express = require('express');
const router = express.Router();
const { getUsers, getUserById, createUser, updateUser, resetUserPassword, toggleUserStatus } = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', authorize('SETTINGS_USR', 'can_view'), getUsers);
router.get('/:id', authorize('SETTINGS_USR', 'can_view'), getUserById);
router.post('/', authorize('SETTINGS_USR', 'can_create'), createUser);
router.put('/:id', authorize('SETTINGS_USR', 'can_edit'), updateUser);
router.post('/:id/reset-password', authorize('SETTINGS_USR', 'can_edit'), resetUserPassword);
router.patch('/:id/toggle-status', authorize('SETTINGS_USR', 'can_edit'), toggleUserStatus);

module.exports = router;

const express = require('express');
const router = express.Router();
const { login, refreshToken, logout, changePassword, getProfile } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

router.post('/login', login);
router.post('/refresh-token', refreshToken);
router.post('/logout', authenticate, logout);
router.post('/change-password', authenticate, changePassword);
router.get('/profile', authenticate, getProfile);

module.exports = router;

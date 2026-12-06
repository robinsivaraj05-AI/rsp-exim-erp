const express = require('express');
const router = express.Router();
const { getStatus, syncAll, syncEntity } = require('../controllers/dynamicsController');
const { authenticate } = require('../middleware/auth');

router.get('/status',          authenticate, getStatus);
router.post('/sync',           authenticate, syncAll);
router.post('/sync/:entity',   authenticate, syncEntity);

module.exports = router;

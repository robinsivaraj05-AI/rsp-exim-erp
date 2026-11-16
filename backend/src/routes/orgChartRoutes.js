const express = require('express');
const router  = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/orgChartController');

router.use(authenticate);

// Tree & reference data
router.get('/tree',               authorize('HR_ORG','can_view'),  ctrl.getTree);
router.get('/departments',        authorize('HR_ORG','can_view'),  ctrl.getDepartments);
router.get('/nodes',              authorize('HR_ORG','can_view'),  ctrl.getNodes);
router.get('/hr-employees',       authorize('HR_ORG','can_view'),  ctrl.getHREmployees);
router.post('/sync-all',          authorize('HR_ORG','can_edit'),  ctrl.syncAllFromHR);

// CRUD
router.post('/nodes',             authorize('HR_ORG','can_create'), ctrl.createNode);
router.put('/nodes/:id',          authorize('HR_ORG','can_edit'),   ctrl.updateNode);
router.delete('/nodes/:id',       authorize('HR_ORG','can_delete'), ctrl.deleteNode);
router.patch('/nodes/:id/status', authorize('HR_ORG','can_edit'),   ctrl.toggleStatus);

// Photos
router.post('/nodes/:id/sync',    authorize('HR_ORG','can_edit'),  ctrl.syncNodeFromHR);
router.post('/nodes/:id/photo',   authorize('HR_ORG','can_edit'),  ctrl.photoUploadMiddleware, ctrl.uploadPhoto);
router.get('/nodes/:id/photo',    authorize('HR_ORG','can_view'),  ctrl.getPhoto);

// Import / Export / Template
router.post('/import',            authorize('HR_ORG','can_edit'),  ctrl.importUploadMiddleware, ctrl.importExcel);
router.get('/export',             authorize('HR_ORG','can_view'),  ctrl.exportExcel);
router.get('/template',           authorize('HR_ORG','can_view'),  ctrl.downloadTemplate);

module.exports = router;

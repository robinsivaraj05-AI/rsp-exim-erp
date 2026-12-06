const express = require('express');
const router  = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/assetController');

router.use(authenticate);

router.get('/stats',                    authorize('ASSET_REG', 'can_view'),    ctrl.getStats);
router.get('/categories',               authorize('ASSET_REG', 'can_view'),    ctrl.getCategories);
router.get('/reports/depreciation',     authorize('ASSET_DEP', 'can_view'),    ctrl.getDepreciationReport);
router.post('/depreciation/bulk',       authorize('ASSET_DEP', 'can_edit'),    ctrl.runBulkDepreciation);

router.get('/',                         authorize('ASSET_REG', 'can_view'),    ctrl.getAssets);
router.post('/',                        authorize('ASSET_REG', 'can_create'),  ctrl.createAsset);
router.get('/:id',                      authorize('ASSET_REG', 'can_view'),    ctrl.getAssetById);
router.put('/:id',                      authorize('ASSET_REG', 'can_edit'),    ctrl.updateAsset);
router.delete('/:id',                   authorize('ASSET_REG', 'can_delete'),  ctrl.deleteAsset);
router.post('/:id/depreciate',          authorize('ASSET_DEP', 'can_edit'),    ctrl.runDepreciation);
router.post('/:id/dispose',             authorize('ASSET_REG', 'can_edit'),    ctrl.disposeAsset);
router.get('/:id/maintenance',          authorize('ASSET_REG', 'can_view'),    ctrl.getMaintenance);
router.post('/:id/maintenance',         authorize('ASSET_REG', 'can_create'),  ctrl.addMaintenance);
router.delete('/:id/maintenance/:mid',  authorize('ASSET_REG', 'can_delete'),  ctrl.deleteMaintenance);

module.exports = router;

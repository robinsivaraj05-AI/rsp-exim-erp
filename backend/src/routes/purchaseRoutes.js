const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/purchaseController');

router.use(authenticate);

// Dashboard
router.get('/dashboard', authorize('PURCHASE_DASHBOARD', 'can_view'), ctrl.getPurchaseDashboard);

// Suppliers
router.get('/suppliers',              authorize('SUPPLIER_MGT', 'can_view'),   ctrl.getSuppliers);
router.get('/suppliers/list',         authorize('SUPPLIER_MGT', 'can_view'),   ctrl.getSuppliersList);
router.get('/suppliers/:id',          authorize('SUPPLIER_MGT', 'can_view'),   ctrl.getSupplierById);
router.post('/suppliers',             authorize('SUPPLIER_MGT', 'can_create'), ctrl.createSupplier);
router.put('/suppliers/:id',          authorize('SUPPLIER_MGT', 'can_edit'),   ctrl.updateSupplier);
router.patch('/suppliers/:id/toggle', authorize('SUPPLIER_MGT', 'can_edit'),   ctrl.toggleSupplierStatus);
router.delete('/suppliers/:id',       authorize('SUPPLIER_MGT', 'can_edit'),   ctrl.deleteSupplier);

// Purchase Requests
router.get('/requests',              authorize('PURCHASE_REQ', 'can_view'),    ctrl.getPurchaseRequests);
router.post('/requests',             authorize('PURCHASE_REQ', 'can_create'),  ctrl.createPurchaseRequest);
router.get('/requests/:id',          authorize('PURCHASE_REQ', 'can_view'),    ctrl.getPurchaseRequestById);
router.put('/requests/:id',          authorize('PURCHASE_REQ', 'can_edit'),    ctrl.updatePurchaseRequest);
router.delete('/requests/:id',       authorize('PURCHASE_REQ', 'can_delete'),  ctrl.deletePurchaseRequest);
router.patch('/requests/:id/action',      authorize('PURCHASE_REQ', 'can_approve'), ctrl.approvePurchaseRequest);
router.post('/requests/:id/convert-to-po', authorize('PURCHASE_ORDER', 'can_create'), ctrl.createPOFromPR);

// Purchase Orders
router.get('/orders',                   authorize('PURCHASE_ORDER', 'can_view'),    ctrl.getPurchaseOrders);
router.get('/orders/:id',               authorize('PURCHASE_ORDER', 'can_view'),    ctrl.getPurchaseOrderById);
router.post('/orders',                  authorize('PURCHASE_ORDER', 'can_create'),  ctrl.createPurchaseOrder);
router.put('/orders/:id',               authorize('PURCHASE_ORDER', 'can_edit'),    ctrl.updatePurchaseOrder);
router.delete('/orders/:id',            authorize('PURCHASE_ORDER', 'can_delete'),  ctrl.deletePurchaseOrder);
router.patch('/orders/:id/action',      authorize('PURCHASE_ORDER', 'can_approve'), ctrl.approvePurchaseOrder);
router.get('/orders/:poId/lines',            authorize('PURCHASE_ORDER', 'can_view'),    ctrl.getPOLines);
router.get('/orders/:id/receipt-summary',    authorize('PURCHASE_ORDER', 'can_view'),    ctrl.getPOReceiptSummary);

// Goods Receipts
router.get('/grn',               authorize('GOODS_RECEIPT', 'can_view'),   ctrl.getGRNs);
router.post('/grn',              authorize('GOODS_RECEIPT', 'can_create'), ctrl.createGRN);
router.get('/grn/:id',           authorize('GOODS_RECEIPT', 'can_view'),   ctrl.getGRNById);
router.patch('/grn/:id/items',   authorize('GOODS_RECEIPT', 'can_edit'),   ctrl.updateGRNItems);
router.delete('/grn/:id',        authorize('GOODS_RECEIPT', 'can_delete'), ctrl.deleteGRN);

// RFQ
router.get('/rfq',                authorize('PUR_REQ', 'can_view'),    ctrl.getRFQs);
router.post('/rfq',               authorize('PUR_REQ', 'can_create'),  ctrl.createRFQ);
router.get('/rfq/:id',            authorize('PUR_REQ', 'can_view'),    ctrl.getRFQById);
router.put('/rfq/:id',            authorize('PUR_REQ', 'can_edit'),    ctrl.updateRFQ);
router.delete('/rfq/:id',         authorize('PUR_REQ', 'can_edit'),    ctrl.deleteRFQ);
router.patch('/rfq/:id/status',   authorize('PUR_REQ', 'can_edit'),    ctrl.updateRFQStatus);
router.post('/rfq/:id/create-pr', authorize('PUR_REQ', 'can_create'),  ctrl.createPRFromRFQ);

// Supplier Invoices (AP)
router.get('/invoices',   authorize('AP_INVOICE', 'can_view'),   ctrl.getSupplierInvoices);
router.post('/invoices',  authorize('AP_INVOICE', 'can_create'), ctrl.createSupplierInvoice);

// Supplier Payments
router.get('/payments',   authorize('AP_PAYMENT', 'can_view'),   ctrl.getSupplierPayments);
router.post('/payments',  authorize('AP_PAYMENT', 'can_create'), ctrl.createSupplierPayment);

module.exports = router;

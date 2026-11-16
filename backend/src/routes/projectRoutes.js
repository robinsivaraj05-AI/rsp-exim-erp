const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/projectController');

router.use(authenticate);

// ── Categories ─────────────────────────────────────────────────────────────────
router.get('/categories',               authorize('PROJ_EST', 'can_view'),     ctrl.getProjectCategories);
router.post('/categories',              authorize('PROJ_EST', 'can_create'),   ctrl.createProjectCategory);

// ── Dashboard ──────────────────────────────────────────────────────────────────
router.get('/dashboard',                authorize('PROJ_EST', 'can_view'),     ctrl.getProjectDashboard);

// ── Reports ────────────────────────────────────────────────────────────────────
router.get('/reports/cost',             authorize('PROJ_RPT', 'can_view'),     ctrl.getCostReport);
router.get('/reports/manpower',         authorize('PROJ_RPT', 'can_view'),     ctrl.getManpowerReport);
router.get('/reports/profitability',    authorize('PROJ_RPT', 'can_view'),     ctrl.getProfitabilityReport);

// ── All Quotations (across projects) ──────────────────────────────────────────
router.get('/quotations',               authorize('PROJ_QUOT', 'can_view'),    ctrl.getQuotations);

// ── Allocations ────────────────────────────────────────────────────────────────
router.get('/allocations/dashboard',    authorize('PROJ_ALLOC', 'can_view'),   ctrl.getAllocationDashboard);
router.get('/allocations',              authorize('PROJ_ALLOC', 'can_view'),   ctrl.getAllocations);
router.post('/allocations',             authorize('PROJ_ALLOC', 'can_create'), ctrl.createAllocation);
router.put('/allocations/:allocId',     authorize('PROJ_ALLOC', 'can_edit'),   ctrl.updateAllocation);
router.delete('/allocations/:allocId',  authorize('PROJ_ALLOC', 'can_edit'),   ctrl.deleteAllocation);

// ── Expenses (all projects) ────────────────────────────────────────────────────
router.get('/expenses',                 authorize('PROJ_EXP', 'can_view'),     ctrl.getExpenses);

// ── Projects CRUD ──────────────────────────────────────────────────────────────
router.get('/',                         authorize('PROJ_EST', 'can_view'),     ctrl.getProjects);
router.post('/',                        authorize('PROJ_EST', 'can_create'),   ctrl.createProject);
router.get('/:id',                      authorize('PROJ_EST', 'can_view'),     ctrl.getProjectById);
router.put('/:id',                      authorize('PROJ_EST', 'can_edit'),     ctrl.updateProject);
router.delete('/:id',                   authorize('PROJ_EST', 'can_edit'),     ctrl.deleteProject);

// ── Estimation ─────────────────────────────────────────────────────────────────
router.get('/:id/estimation',                               authorize('PROJ_EST',  'can_view'),    ctrl.getEstimation);
router.patch('/:id/estimation/config',                      authorize('PROJ_EST',  'can_edit'),    ctrl.updateEstimationConfig);
router.post('/:id/estimation/manpower',                     authorize('PROJ_EST',  'can_edit'),    ctrl.addManpowerItem);
router.put('/:id/estimation/manpower/:itemId',              authorize('PROJ_EST',  'can_edit'),    ctrl.updateManpowerItem);
router.delete('/:id/estimation/manpower/:itemId',           authorize('PROJ_EST',  'can_edit'),    ctrl.deleteManpowerItem);
router.post('/:id/estimation/items',                        authorize('PROJ_EST',  'can_edit'),    ctrl.addLineItem);
router.put('/:id/estimation/items/:itemId',                 authorize('PROJ_EST',  'can_edit'),    ctrl.updateLineItem);
router.delete('/:id/estimation/items/:itemId',              authorize('PROJ_EST',  'can_edit'),    ctrl.deleteLineItem);
router.patch('/:id/estimation/approve',                     authorize('PROJ_EST',  'can_approve'), ctrl.approveEstimation);

// ── Quotations ─────────────────────────────────────────────────────────────────
router.get('/:id/quotations',                               authorize('PROJ_QUOT', 'can_view'),    ctrl.getProjectQuotations);
router.post('/:id/quotations',                              authorize('PROJ_QUOT', 'can_create'),  ctrl.generateQuotation);
router.get('/:id/quotations/:qid',                          authorize('PROJ_QUOT', 'can_view'),    ctrl.getQuotationById);
router.patch('/:id/quotations/:qid/status',                 authorize('PROJ_QUOT', 'can_approve'), ctrl.updateQuotationStatus);
router.post('/:id/quotations/:qid/convert',                 authorize('PROJ_EXEC', 'can_create'),  ctrl.convertToProject);

// ── Expenses (per project) ─────────────────────────────────────────────────────
router.get('/:id/expenses',                                 authorize('PROJ_EXP',  'can_view'),    ctrl.getExpenses);
router.post('/:id/expenses',                                authorize('PROJ_EXP',  'can_create'),  ctrl.addExpense);
router.put('/:id/expenses/:expId',                          authorize('PROJ_EXP',  'can_edit'),    ctrl.updateExpense);
router.delete('/:id/expenses/:expId',                       authorize('PROJ_EXP',  'can_edit'),    ctrl.deleteExpense);
router.patch('/:id/expenses/:expId/verify',                 authorize('PROJ_EXP',  'can_approve'), ctrl.verifyExpense);

// ── Progress Logs ──────────────────────────────────────────────────────────────
router.get('/:id/progress',                                 authorize('PROJ_EXEC', 'can_view'),    ctrl.getProgressLogs);
router.post('/:id/progress',                                authorize('PROJ_EXEC', 'can_create'),  ctrl.saveProgressLog);
router.put('/:id/progress/:logId',                          authorize('PROJ_EXEC', 'can_edit'),    ctrl.updateProgressLog);
router.delete('/:id/progress/:logId',                       authorize('PROJ_EXEC', 'can_edit'),    ctrl.deleteProgressLog);

// ── Cost Control ───────────────────────────────────────────────────────────────
router.get('/:id/cost-control',                             authorize('PROJ_CTRL', 'can_view'),    ctrl.getCostControl);

// ── Closure ────────────────────────────────────────────────────────────────────
router.get('/:id/closure',                                  authorize('PROJ_CLOSE','can_view'),    ctrl.getProjectClosure);
router.post('/:id/closure',                                 authorize('PROJ_CLOSE','can_create'),  ctrl.createOrUpdateClosure);
router.patch('/:id/close',                                  authorize('PROJ_CLOSE','can_approve'), ctrl.closeProject);

// ── Invoices ───────────────────────────────────────────────────────────────────
router.get('/:id/invoices',                                 authorize('PROJ_QUOT','can_view'),     ctrl.getProjectInvoices);
router.post('/:id/invoices',                                authorize('PROJ_QUOT','can_create'),   ctrl.createProjectInvoice);
router.patch('/:id/invoices/:invId/status',                 authorize('PROJ_QUOT','can_edit'),     ctrl.updateInvoiceStatus);
router.delete('/:id/invoices/:invId',                       authorize('PROJ_QUOT','can_edit'),     ctrl.deleteProjectInvoice);

module.exports = router;

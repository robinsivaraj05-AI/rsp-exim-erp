// Maps the ERP's API paths to the in-browser handlers.
// The table mirrors backend/src/routes/hrRoutes.js, orgChartRoutes.js,
// purchaseRoutes.js, inventoryRoutes.js, financeRoutes.js, salesRoutes.js, logisticsRoutes.js, projectRoutes.js and the master/search/auth routes the
// pages use, including the authorize(module, action) checks. Purchase and
// inventory use the module codes of the menu (PUR_PO, PUR_GRN, INV_STK, …).
import hr from './handlers/hr';
import profile from './handlers/employeeProfile';
import harmonogram from './handlers/harmonogram';
import org from './handlers/orgChart';
import common from './handlers/common';
import purchase from './handlers/purchase';
import inventory from './handlers/inventory';
import finance from './handlers/finance';
import fxe from './handlers/fixedExpenses';
import sales from './handlers/sales';
import logistics from './handlers/logistics';
import projects from './handlers/projects';
import service from './handlers/service';
import production from './handlers/production';
import assets from './handlers/assets';
import expenses from './handlers/expenses';
import visa from './handlers/visa';
import { HttpError } from './core';

const R = [
  // [method, path, module, action, handler]
  ['GET', '/hr/dashboard', 'HR_EMP', 'view', hr.getHRDashboard],
  ['GET', '/hr/leave-types', 'HR_EMP', 'view', hr.getLeaveTypes],
  ['GET', '/hr/employees', null, null, employeesOrPeople],
  ['POST', '/hr/employees', 'HR_EMP', 'create', hr.createEmployee],
  ['GET', '/hr/employees/documents/expiring', 'HR_EMP', 'view', profile.getExpiringDocuments],
  ['GET', '/hr/employees/:id', 'HR_EMP', 'view', hr.getEmployeeById],
  ['PUT', '/hr/employees/:id', 'HR_EMP', 'edit', hr.updateEmployee],
  ['GET', '/hr/visa-tracking/lookups', 'HR_VISA', 'view', visa.getLookups],
  ['GET', '/hr/visa-tracking', 'HR_VISA', 'view', visa.getList],
  ['POST', '/hr/visa-tracking', 'HR_VISA', 'create', visa.create],
  ['GET', '/hr/visa-tracking/:id', 'HR_VISA', 'view', visa.getOne],
  ['PUT', '/hr/visa-tracking/:id', 'HR_VISA', 'edit', visa.update],
  ['PATCH', '/hr/visa-tracking/:id/steps/:key', 'HR_VISA', 'edit', visa.updateStep],
  ['DELETE', '/hr/visa-tracking/:id', 'HR_VISA', 'delete', visa.remove],
  ['GET', '/hr/leave', 'HR_LEAVE', 'view', hr.getLeaveRequests],
  ['POST', '/hr/leave', 'HR_LEAVE', 'create', hr.createLeaveRequest],
  ['PATCH', '/hr/leave/:id', 'HR_LEAVE', 'edit', hr.editLeaveRequest],
  ['DELETE', '/hr/leave/:id', 'HR_LEAVE', 'edit', hr.deleteLeaveRequest],
  ['POST', '/hr/leave/resync-attendance', 'HR_LEAVE', 'approve', hr.resyncLeaveAttendance],
  ['PATCH', '/hr/leave/:id/action', 'HR_LEAVE', 'approve', hr.actionLeaveRequest],
  ['GET', '/hr/attendance/codes', 'HR_ATT', 'view', hr.getAttendanceCodes],
  ['GET', '/hr/attendance/month-view', 'HR_ATT', 'view', hr.getAttendanceMonthView],
  ['GET', '/hr/attendance', null, null, attendanceOrAllocation],
  ['POST', '/hr/attendance', 'HR_ATT', 'create', hr.markAttendance],
  ['POST', '/hr/attendance/bulk', 'HR_ATT', 'create', hr.bulkMarkAttendance],
  ['POST', '/hr/attendance/clear-bulk', 'HR_ATT', 'create', hr.clearAttendanceBulk],
  ['GET', '/hr/overtime', 'HR_ATT', 'view', hr.getOvertimeRecords],
  ['POST', '/hr/overtime', 'HR_ATT', 'create', hr.upsertOvertimeRecord],
  ['PATCH', '/hr/overtime/:id/status', 'HR_ATT', 'approve', hr.approveOvertimeRecord],
  ['GET', '/hr/payroll', 'HR_PAY', 'view', hr.getPayrollPeriods],
  ['POST', '/hr/payroll', 'HR_PAY', 'create', hr.createPayrollPeriod],
  ['GET', '/hr/payroll/config', 'HR_PAY', 'view', hr.getPayrollConfig],
  ['PATCH', '/hr/payroll/config', 'HR_PAY', 'approve', hr.updatePayrollConfig],
  ['DELETE', '/hr/payroll/:id', 'HR_PAY', 'edit', hr.deletePayrollPeriod],
  ['GET', '/hr/payroll/:id/entries', 'HR_PAY', 'view', hr.getPayrollEntries],
  ['PATCH', '/hr/payroll/:id/approve', 'HR_PAY', 'approve', hr.approvePayroll],
  ['PATCH', '/hr/payroll/:id/pay', 'HR_PAY', 'approve', hr.payPayroll],
  ['POST', '/hr/payroll/:id/recalculate', 'HR_PAY', 'create', hr.recalculatePayroll],
  ['GET', '/hr/payroll/:id/entries/:eid', 'HR_PAY', 'view', hr.getPayrollEntryDetail],
  ['POST', '/hr/payroll/:id/entries/:eid/earnings', 'HR_PAY', 'create', hr.addPayrollEarning],
  ['DELETE', '/hr/payroll/:id/earnings/:earnId', 'HR_PAY', 'edit', hr.deletePayrollEarning],
  ['POST', '/hr/payroll/:id/entries/:eid/deductions', 'HR_PAY', 'create', hr.addPayrollDeduction],
  ['DELETE', '/hr/payroll/:id/deductions/:dedId', 'HR_PAY', 'edit', hr.deletePayrollDeduction],

  ['GET', '/hr/employees/:id/profile', 'HR_EMP', 'view', profile.getFullProfile],
  ['GET', '/hr/employees/:id/template', 'HR_EMP', 'view', profile.downloadTemplate],
  ['POST', '/hr/employees/:id/import-template', 'HR_EMP', 'edit', profile.importTemplate],
  ['PATCH', '/hr/employees/:id/profile-extended', 'HR_EMP', 'edit', profile.updateProfileExtended],
  ['GET', '/hr/employees/:id/emergency-contacts', 'HR_EMP', 'view', profile.getEmergencyContacts],
  ['POST', '/hr/employees/:id/emergency-contacts', 'HR_EMP', 'edit', profile.saveEmergencyContact],
  ['DELETE', '/hr/employees/:id/emergency-contacts/:cid', 'HR_EMP', 'edit', profile.deleteEmergencyContact],
  ['POST', '/hr/employees/:id/family', 'HR_EMP', 'edit', profile.saveFamilyDetails],
  ['POST', '/hr/employees/:id/documents', 'HR_EMP', 'edit', profile.saveDocument],
  ['DELETE', '/hr/employees/:id/documents/:did', 'HR_EMP', 'edit', profile.deleteDocument],
  ['POST', '/hr/employees/:id/documents/:did/upload', 'HR_EMP', 'edit', profile.uploadDocument],
  ['GET', '/hr/employees/:id/documents/:did/download', 'HR_EMP', 'view', profile.downloadDocument],
  ['POST', '/hr/employees/:id/experience', 'HR_EMP', 'edit', profile.saveExperience],
  ['DELETE', '/hr/employees/:id/experience/:xid', 'HR_EMP', 'edit', profile.deleteExperience],
  ['POST', '/hr/employees/:id/education', 'HR_EMP', 'edit', profile.saveEducation],
  ['DELETE', '/hr/employees/:id/education/:eid', 'HR_EMP', 'edit', profile.deleteEducation],
  ['POST', '/hr/employees/:id/skills', 'HR_EMP', 'edit', profile.saveSkill],
  ['DELETE', '/hr/employees/:id/skills/:sid', 'HR_EMP', 'edit', profile.deleteSkill],
  // Salary, compensation and cost data are payroll information: HR_PAY
  ['GET', '/hr/employees/:id/salary-components', 'HR_PAY', 'view', profile.getSalaryComponents],
  ['POST', '/hr/employees/:id/salary-components', 'HR_PAY', 'edit', profile.saveSalaryComponent],
  ['DELETE', '/hr/employees/:id/salary-components/:cid', 'HR_PAY', 'edit', profile.deleteSalaryComponent],
  ['POST', '/hr/employees/:id/salary-history', 'HR_PAY', 'edit', profile.recordSalaryRevision],
  ['POST', '/hr/employees/:id/compensation', 'HR_PAY', 'edit', profile.saveCompensation],
  ['GET', '/hr/employees/:id/expenses', 'HR_PAY', 'view', profile.getExpenses],
  ['POST', '/hr/employees/:id/expenses', 'HR_PAY', 'create', profile.saveExpense],
  ['PATCH', '/hr/employees/:id/expenses/:eid/status', 'HR_PAY', 'approve', profile.updateExpenseStatus],
  ['DELETE', '/hr/employees/:id/expenses/:eid', 'HR_PAY', 'edit', profile.deleteExpense],
  ['GET', '/hr/employees/:id/cost-summary', 'HR_PAY', 'view', profile.getCostSummary],

  ['GET', '/hr/settlement/employee/:id', 'HR_PAY', 'view', hr.getEmployeeForSettlement],
  ['GET', '/hr/settlement', 'HR_PAY', 'view', hr.getFinalSettlements],
  ['POST', '/hr/settlement', 'HR_PAY', 'create', hr.createFinalSettlement],
  ['GET', '/hr/settlement/:id', 'HR_PAY', 'view', hr.getFinalSettlementById],
  ['PATCH', '/hr/settlement/:id', 'HR_PAY', 'edit', hr.updateFinalSettlement],
  ['DELETE', '/hr/settlement/:id', 'HR_PAY', 'edit', hr.deleteSettlement],
  ['PATCH', '/hr/settlement/:id/approve', 'HR_PAY', 'approve', hr.approveSettlement],
  ['PATCH', '/hr/settlement/:id/pay', 'HR_PAY', 'approve', hr.paySettlement],
  ['POST', '/hr/settlement/:id/items', 'HR_PAY', 'create', hr.addSettlementItem],
  ['DELETE', '/hr/settlement/:id/items/:itemId', 'HR_PAY', 'edit', hr.deleteSettlementItem],

  ['GET', '/hr/harmonogram', 'HR_EMP', 'view', harmonogram.getHarmonogram],
  ['POST', '/hr/harmonogram', 'HR_EMP', 'create', harmonogram.createPosition],
  ['PUT', '/hr/harmonogram/:id', 'HR_EMP', 'edit', harmonogram.updatePosition],
  ['DELETE', '/hr/harmonogram/:id', 'HR_EMP', 'edit', harmonogram.deletePosition],
  ['PATCH', '/hr/harmonogram/:id/assign', 'HR_EMP', 'edit', harmonogram.assignEmployee],
  ['PATCH', '/hr/harmonogram/:id/unassign', 'HR_EMP', 'edit', harmonogram.unassignEmployee],
  ['PATCH', '/hr/harmonogram/:id/freeze', 'HR_EMP', 'edit', harmonogram.freezePosition],
  ['PATCH', '/hr/harmonogram/:id/activate', 'HR_EMP', 'edit', harmonogram.activatePosition],

  ['GET', '/org-chart/tree', 'HR_ORG', 'view', org.getTree],
  ['GET', '/org-chart/departments', 'HR_ORG', 'view', org.getDepartments],
  ['GET', '/org-chart/nodes', 'HR_ORG', 'view', org.getNodes],
  ['GET', '/org-chart/hr-employees', 'HR_ORG', 'view', org.getHREmployees],
  ['POST', '/org-chart/sync-all', 'HR_ORG', 'edit', org.syncAllFromHR],
  ['POST', '/org-chart/nodes', 'HR_ORG', 'create', org.createNode],
  ['PUT', '/org-chart/nodes/:id', 'HR_ORG', 'edit', org.updateNode],
  ['DELETE', '/org-chart/nodes/:id', 'HR_ORG', 'delete', org.deleteNode],
  ['PATCH', '/org-chart/nodes/:id/status', 'HR_ORG', 'edit', org.toggleStatus],
  ['POST', '/org-chart/nodes/:id/sync', 'HR_ORG', 'edit', org.syncNodeFromHR],
  ['POST', '/org-chart/nodes/:id/photo', 'HR_ORG', 'edit', org.uploadPhoto],
  ['GET', '/org-chart/nodes/:id/photo', 'HR_ORG', 'view', org.getPhoto],
  ['POST', '/org-chart/import', 'HR_ORG', 'edit', org.importExcel],
  ['GET', '/org-chart/export', 'HR_ORG', 'view', org.exportExcel],
  ['GET', '/org-chart/template', 'HR_ORG', 'view', org.downloadTemplate],

  ['GET', '/purchase/dashboard', 'PURCHASE', 'view', purchase.getPurchaseDashboard],
  ['GET', '/purchase/suppliers', 'SUPPLIER', 'view', purchase.getSuppliers],
  ['GET', '/purchase/suppliers/list', null, null, suppliersList],
  ['GET', '/purchase/suppliers/:id', 'SUPPLIER', 'view', purchase.getSupplierById],
  ['POST', '/purchase/suppliers', 'SUPPLIER', 'create', purchase.createSupplier],
  ['PUT', '/purchase/suppliers/:id', 'SUPPLIER', 'edit', purchase.updateSupplier],
  ['PATCH', '/purchase/suppliers/:id/toggle', 'SUPPLIER', 'edit', purchase.toggleSupplierStatus],
  ['DELETE', '/purchase/suppliers/:id', 'SUPPLIER', 'edit', purchase.deleteSupplier],
  ['GET', '/purchase/requests', 'PUR_REQ', 'view', purchase.getPurchaseRequests],
  ['POST', '/purchase/requests', 'PUR_REQ', 'create', purchase.createPurchaseRequest],
  ['GET', '/purchase/requests/:id', 'PUR_REQ', 'view', purchase.getPurchaseRequestById],
  ['PUT', '/purchase/requests/:id', 'PUR_REQ', 'edit', purchase.updatePurchaseRequest],
  ['DELETE', '/purchase/requests/:id', 'PUR_REQ', 'delete', purchase.deletePurchaseRequest],
  ['PATCH', '/purchase/requests/:id/action', 'PUR_REQ', 'approve', purchase.approvePurchaseRequest],
  ['POST', '/purchase/requests/:id/convert-to-po', 'PUR_PO', 'create', purchase.createPOFromPR],
  ['GET', '/purchase/orders', 'PUR_PO', 'view', purchase.getPurchaseOrders],
  ['GET', '/purchase/orders/:id', 'PUR_PO', 'view', purchase.getPurchaseOrderById],
  ['POST', '/purchase/orders', 'PUR_PO', 'create', purchase.createPurchaseOrder],
  ['PUT', '/purchase/orders/:id', 'PUR_PO', 'edit', purchase.updatePurchaseOrder],
  ['DELETE', '/purchase/orders/:id', 'PUR_PO', 'delete', purchase.deletePurchaseOrder],
  ['PATCH', '/purchase/orders/:id/action', 'PUR_PO', 'approve', purchase.approvePurchaseOrder],
  ['GET', '/purchase/orders/:poId/lines', 'PUR_PO', 'view', purchase.getPOLines],
  ['GET', '/purchase/orders/:id/receipt-summary', 'PUR_PO', 'view', purchase.getPOReceiptSummary],
  ['GET', '/purchase/grn', 'PUR_GRN', 'view', purchase.getGRNs],
  ['POST', '/purchase/grn', 'PUR_GRN', 'create', purchase.createGRN],
  ['GET', '/purchase/grn/:id', 'PUR_GRN', 'view', purchase.getGRNById],
  ['PATCH', '/purchase/grn/:id/items', 'PUR_GRN', 'edit', purchase.updateGRNItems],
  ['DELETE', '/purchase/grn/:id', 'PUR_GRN', 'delete', purchase.deleteGRN],
  ['GET', '/purchase/rfq', 'PUR_REQ', 'view', purchase.getRFQs],
  ['POST', '/purchase/rfq', 'PUR_REQ', 'create', purchase.createRFQ],
  ['GET', '/purchase/rfq/:id', 'PUR_REQ', 'view', purchase.getRFQById],
  ['PUT', '/purchase/rfq/:id', 'PUR_REQ', 'edit', purchase.updateRFQ],
  ['DELETE', '/purchase/rfq/:id', 'PUR_REQ', 'edit', purchase.deleteRFQ],
  ['PATCH', '/purchase/rfq/:id/status', 'PUR_REQ', 'edit', purchase.updateRFQStatus],
  ['POST', '/purchase/rfq/:id/create-pr', 'PUR_REQ', 'create', purchase.createPRFromRFQ],
  ['GET', '/purchase/invoices', 'PUR_INV', 'view', purchase.getSupplierInvoices],
  ['POST', '/purchase/invoices', 'PUR_INV', 'create', purchase.createSupplierInvoice],
  ['GET', '/purchase/payments', 'PUR_INV', 'view', purchase.getSupplierPayments],
  ['POST', '/purchase/payments', 'PUR_INV', 'create', purchase.createSupplierPayment],

  ['GET', '/inventory/dashboard', 'INV_PROD', 'view', inventory.getInventoryDashboard],
  ['GET', '/inventory/categories', 'INV_PROD', 'view', inventory.getCategories],
  ['POST', '/inventory/categories', 'INV_PROD', 'create', inventory.createCategory],
  ['GET', '/inventory/products', 'INV_PROD', 'view', inventory.getProducts],
  ['GET', '/inventory/products/list', null, null, productsList],
  ['GET', '/inventory/products/:id', 'INV_PROD', 'view', inventory.getProductById],
  ['POST', '/inventory/products', 'INV_PROD', 'create', inventory.createProduct],
  ['PUT', '/inventory/products/:id', 'INV_PROD', 'edit', inventory.updateProduct],
  ['GET', '/inventory/warehouses', 'INV_WHSE', 'view', inventory.getWarehouses],
  ['POST', '/inventory/warehouses', 'INV_WHSE', 'create', inventory.createWarehouse],
  ['GET', '/inventory/movements', 'INV_STK', 'view', inventory.getStockMovements],
  ['POST', '/inventory/movements', 'INV_STK', 'create', inventory.createStockMovement],
  ['GET', '/inventory/stock-balances', 'INV_STK', 'view', inventory.getStockBalances],
  ['GET', '/inventory/adjustments', 'INV_STK', 'view', inventory.getStockAdjustments],
  ['GET', '/inventory/issue-slips', 'INV_STK', 'view', inventory.getIssueSlips],
  ['GET', '/inventory/issue-slips/:id', 'INV_STK', 'view', inventory.getIssueSlipById],
  ['POST', '/inventory/issue-slips', 'INV_STK', 'create', inventory.createIssueSlip],
  ['POST', '/inventory/issue-slips/:id/return', 'INV_STK', 'edit', inventory.returnIssueSlip],
  ['PATCH', '/inventory/issue-slips/:id', 'INV_STK', 'edit', inventory.updateIssueSlip],
  ['DELETE', '/inventory/issue-slips/:id', 'INV_STK', 'delete', inventory.deleteIssueSlip],

  ['GET', '/finance/accounts', 'FIN_COA', 'view', finance.getAccounts],
  ['GET', '/finance/accounts/tree', 'FIN_COA', 'view', finance.getAccountTree],
  ['POST', '/finance/accounts', 'FIN_COA', 'create', finance.createAccount],
  ['PUT', '/finance/accounts/:id', 'FIN_COA', 'edit', finance.updateAccount],
  ['GET', '/finance/accounts/:id/ledger', 'FIN_COA', 'view', finance.getAccountLedger],
  ['GET', '/finance/journal', 'FIN_JV', 'view', finance.getJournalEntries],
  ['GET', '/finance/journal/:id', 'FIN_JV', 'view', finance.getJournalEntryById],
  ['POST', '/finance/journal', 'FIN_JV', 'create', finance.createJournalEntry],
  ['POST', '/finance/journal/:id/post', 'FIN_JV', 'approve', finance.postJournalEntry],
  ['POST', '/finance/journal/:id/reverse', 'FIN_JV', 'approve', finance.reverseJournalEntry],
  ['GET', '/finance/bank-accounts', 'FIN_CASH', 'view', finance.getBankAccounts],
  ['POST', '/finance/bank-accounts', 'FIN_CASH', 'create', finance.createBankAccount],
  ['GET', '/finance/bank-transactions', 'FIN_CASH', 'view', finance.getBankTransactions],
  ['GET', '/finance/vouchers', 'FIN_CASH', 'view', finance.getVouchers],
  ['POST', '/finance/vouchers', 'FIN_CASH', 'create', finance.createVoucher],
  ['POST', '/finance/vouchers/:type/:id/approve', 'FIN_CASH', 'approve', finance.approveVoucher],
  ['GET', '/finance/reports/profit-loss', 'FIN_RPT', 'view', finance.getProfitAndLoss],
  ['GET', '/finance/reports/balance-sheet', 'FIN_RPT', 'view', finance.getBalanceSheet],
  ['GET', '/finance/reports/trial-balance', 'FIN_RPT', 'view', finance.getTrialBalance],
  ['GET', '/finance/reports/cash-flow', 'FIN_RPT', 'view', finance.getCashFlow],
  ['GET', '/finance/cost-centers', 'FINANCE', 'view', finance.getCostCenters],
  ['GET', '/finance/tax-rates', 'FINANCE', 'view', finance.getTaxRates],
  ['GET', '/finance/fiscal-periods', 'FINANCE', 'view', finance.getFiscalPeriods],
  ['GET', '/finance/fixed-assets', 'FINANCE', 'view', finance.getFixedAssets],
  ['POST', '/finance/fixed-assets', 'FINANCE', 'create', finance.createFixedAsset],
  ['GET', '/finance/fixed-expenses/summary', 'FIN_FXE', 'view', fxe.getSummary],
  ['GET', '/finance/fixed-expenses/monthly/:year/:month', 'FIN_FXE', 'view', fxe.getMonthlyView],
  ['GET', '/finance/fixed-expenses', 'FIN_FXE', 'view', fxe.getFixedExpenses],
  ['POST', '/finance/fixed-expenses', 'FIN_FXE', 'create', fxe.createFixedExpense],
  ['GET', '/finance/fixed-expenses/:id', 'FIN_FXE', 'view', fxe.getFixedExpenseById],
  ['PUT', '/finance/fixed-expenses/:id', 'FIN_FXE', 'edit', fxe.updateFixedExpense],
  ['DELETE', '/finance/fixed-expenses/:id', 'FIN_FXE', 'delete', fxe.deleteFixedExpense],
  ['GET', '/finance/fixed-expenses/:id/payments', 'FIN_FXE', 'view', fxe.getPayments],
  ['POST', '/finance/fixed-expenses/:id/mark-paid', 'FIN_FXE', 'edit', fxe.markPaid],

  ['GET', '/sales/dashboard', 'SALES_SO', 'view', sales.getSalesDashboard],
  ['GET', '/sales/customers', null, null, customersOrList],
  ['GET', '/sales/customers/list', null, null, customersList],
  ['POST', '/sales/customers', 'SALES_CUST', 'create', sales.createCustomer],
  ['PUT', '/sales/customers/:id', 'SALES_CUST', 'edit', sales.updateCustomer],
  ['GET', '/sales/leads', 'SALES_CRM', 'view', sales.getLeads],
  ['POST', '/sales/leads', 'SALES_CRM', 'create', sales.createLead],
  ['PATCH', '/sales/leads/:id/status', 'SALES_CRM', 'edit', sales.updateLeadStatus],
  ['GET', '/sales/quotations', 'SALES_QT', 'view', sales.getQuotations],
  ['POST', '/sales/quotations', 'SALES_QT', 'create', sales.createQuotation],
  ['GET', '/sales/quotations/:id', 'SALES_QT', 'view', sales.getQuotationById],
  ['PATCH', '/sales/quotations/:id/status', 'SALES_QT', 'edit', sales.updateQuotationStatus],
  ['POST', '/sales/quotations/:id/convert', 'SALES_QT', 'create', sales.convertQuotationToSO],
  ['GET', '/sales/orders', 'SALES_SO', 'view', sales.getSalesOrders],
  ['GET', '/sales/orders/:id', 'SALES_SO', 'view', sales.getSalesOrderById],
  ['POST', '/sales/orders', 'SALES_SO', 'create', sales.createSalesOrder],
  ['PATCH', '/sales/orders/:id/status', 'SALES_SO', 'edit', sales.updateOrderStatus],
  ['GET', '/sales/invoices', 'SALES_INV', 'view', sales.getSalesInvoices],
  ['POST', '/sales/invoices', 'SALES_INV', 'create', sales.createSalesInvoice],
  ['GET', '/sales/payments', 'SALES_INV', 'view', sales.getCustomerPayments],
  ['POST', '/sales/payments', 'SALES_INV', 'create', sales.createCustomerPayment],

  // ── Logistics ─────────────────────────────────────────────────────────────
  ['GET', '/logistics/dashboard', 'LOG_IMP', 'view', logistics.getShipmentDashboard],
  ['GET', '/logistics/shipping-lines', 'LOG_IMP', 'view', logistics.getShippingLines],
  ['GET', '/logistics/shipments', 'LOG_IMP', 'view', logistics.getShipments],
  ['GET', '/logistics/shipments/:id', 'LOG_IMP', 'view', logistics.getShipmentById],
  ['POST', '/logistics/shipments', 'LOG_IMP', 'create', logistics.createShipment],
  ['PATCH', '/logistics/shipments/:id/status', 'LOG_IMP', 'edit', logistics.updateShipmentStatus],

  // ── Projects ──────────────────────────────────────────────────────────────
  ['GET', '/projects/categories', 'PROJ_EST', 'view', projects.getProjectCategories],
  ['POST', '/projects/categories', 'PROJ_EST', 'create', projects.createProjectCategory],
  ['GET', '/projects/dashboard', 'PROJ_EST', 'view', projects.getProjectDashboard],
  ['GET', '/projects/reports/cost', 'PROJ_RPT', 'view', projects.getCostReport],
  ['GET', '/projects/reports/manpower', 'PROJ_RPT', 'view', projects.getManpowerReport],
  ['GET', '/projects/reports/profitability', 'PROJ_RPT', 'view', projects.getProfitabilityReport],
  ['GET', '/projects/quotations', 'PROJ_QUOT', 'view', projects.getQuotations],
  ['GET', '/projects/allocations/dashboard', 'PROJ_ALLOC', 'view', projects.getAllocationDashboard],
  ['GET', '/projects/allocations', 'PROJ_ALLOC', 'view', projects.getAllocations],
  ['POST', '/projects/allocations', 'PROJ_ALLOC', 'create', projects.createAllocation],
  ['PUT', '/projects/allocations/:allocId', 'PROJ_ALLOC', 'edit', projects.updateAllocation],
  ['DELETE', '/projects/allocations/:allocId', 'PROJ_ALLOC', 'edit', projects.deleteAllocation],
  ['GET', '/projects/expenses', 'PROJ_EXP', 'view', projects.getExpenses],
  ['GET', '/projects', 'PROJ_EST', 'view', projects.getProjects],
  ['POST', '/projects', 'PROJ_EST', 'create', projects.createProject],
  ['GET', '/projects/:id', 'PROJ_EST', 'view', projects.getProjectById],
  ['PUT', '/projects/:id', 'PROJ_EST', 'edit', projects.updateProject],
  ['DELETE', '/projects/:id', 'PROJ_EST', 'edit', projects.deleteProject],
  ['GET', '/projects/:id/estimation', 'PROJ_EST', 'view', projects.getEstimation],
  ['PATCH', '/projects/:id/estimation/config', 'PROJ_EST', 'edit', projects.updateEstimationConfig],
  ['POST', '/projects/:id/estimation/manpower', 'PROJ_EST', 'edit', projects.addManpowerItem],
  ['PUT', '/projects/:id/estimation/manpower/:itemId', 'PROJ_EST', 'edit', projects.updateManpowerItem],
  ['DELETE', '/projects/:id/estimation/manpower/:itemId', 'PROJ_EST', 'edit', projects.deleteManpowerItem],
  ['POST', '/projects/:id/estimation/items', 'PROJ_EST', 'edit', projects.addLineItem],
  ['PUT', '/projects/:id/estimation/items/:itemId', 'PROJ_EST', 'edit', projects.updateLineItem],
  ['DELETE', '/projects/:id/estimation/items/:itemId', 'PROJ_EST', 'edit', projects.deleteLineItem],
  ['PATCH', '/projects/:id/estimation/approve', 'PROJ_EST', 'approve', projects.approveEstimation],
  ['GET', '/projects/:id/quotations', 'PROJ_QUOT', 'view', projects.getProjectQuotations],
  ['POST', '/projects/:id/quotations', 'PROJ_QUOT', 'create', projects.generateQuotation],
  ['GET', '/projects/:id/quotations/:qid', 'PROJ_QUOT', 'view', projects.getQuotationById],
  ['PATCH', '/projects/:id/quotations/:qid/status', 'PROJ_QUOT', 'approve', projects.updateQuotationStatus],
  ['POST', '/projects/:id/quotations/:qid/convert', 'PROJ_EXEC', 'create', projects.convertToProject],
  ['GET', '/projects/:id/expenses', 'PROJ_EXP', 'view', projects.getExpenses],
  ['POST', '/projects/:id/expenses', 'PROJ_EXP', 'create', projects.addExpense],
  ['PUT', '/projects/:id/expenses/:expId', 'PROJ_EXP', 'edit', projects.updateExpense],
  ['DELETE', '/projects/:id/expenses/:expId', 'PROJ_EXP', 'edit', projects.deleteExpense],
  ['PATCH', '/projects/:id/expenses/:expId/verify', 'PROJ_EXP', 'approve', projects.verifyExpense],
  ['GET', '/projects/:id/progress', 'PROJ_EXEC', 'view', projects.getProgressLogs],
  ['POST', '/projects/:id/progress', 'PROJ_EXEC', 'create', projects.saveProgressLog],
  ['PUT', '/projects/:id/progress/:logId', 'PROJ_EXEC', 'edit', projects.updateProgressLog],
  ['DELETE', '/projects/:id/progress/:logId', 'PROJ_EXEC', 'edit', projects.deleteProgressLog],
  ['GET', '/projects/:id/cost-control', 'PROJ_CTRL', 'view', projects.getCostControl],
  ['GET', '/projects/:id/closure', 'PROJ_CLOSE', 'view', projects.getProjectClosure],
  ['POST', '/projects/:id/closure', 'PROJ_CLOSE', 'create', projects.createOrUpdateClosure],
  ['PATCH', '/projects/:id/close', 'PROJ_CLOSE', 'approve', projects.closeProject],
  ['GET', '/projects/:id/invoices', 'PROJ_QUOT', 'view', projects.getProjectInvoices],
  ['POST', '/projects/:id/invoices', 'PROJ_QUOT', 'create', projects.createProjectInvoice],
  ['PATCH', '/projects/:id/invoices/:invId/status', 'PROJ_QUOT', 'edit', projects.updateInvoiceStatus],
  ['DELETE', '/projects/:id/invoices/:invId', 'PROJ_QUOT', 'edit', projects.deleteProjectInvoice],
  // Installation stages (SharePoint version only)
  ['GET', '/projects/:id/milestones', 'PROJ_EXEC', 'view', projects.getMilestones],
  ['POST', '/projects/:id/milestones/standard', 'PROJ_EXEC', 'create', projects.addStandardMilestones],
  ['POST', '/projects/:id/milestones', 'PROJ_EXEC', 'create', projects.addMilestone],
  ['PUT', '/projects/:id/milestones/:mid', 'PROJ_EXEC', 'edit', projects.updateMilestone],
  ['PATCH', '/projects/:id/milestones/:mid/complete', 'PROJ_EXEC', 'edit', projects.completeMilestone],
  ['POST', '/projects/:id/milestones/:mid/invoice', 'PROJ_QUOT', 'create', projects.invoiceMilestone],
  ['DELETE', '/projects/:id/milestones/:mid', 'PROJ_EXEC', 'edit', projects.deleteMilestone],

  ['GET', '/production/dashboard', 'PROD_ORD', 'view', production.getProductionDashboard],
  ['GET', '/production/warehouses', 'PRODUCTION', 'view', production.getWarehousesList],
  ['GET', '/production/bom', 'PROD_BOM', 'view', production.getBOMs],
  ['GET', '/production/bom/:id', 'PROD_BOM', 'view', production.getBOMById],
  ['POST', '/production/bom', 'PROD_BOM', 'create', production.createBOM],
  ['PATCH', '/production/bom/:id/status', 'PROD_BOM', 'edit', production.updateBOMStatus],
  ['GET', '/production/orders', 'PROD_ORD', 'view', production.getProductionOrders],
  ['POST', '/production/orders', 'PROD_ORD', 'create', production.createProductionOrder],
  ['GET', '/production/orders/:id', 'PROD_ORD', 'view', production.getProductionOrderById],
  ['PUT', '/production/orders/:id', 'PROD_ORD', 'edit', production.updateProductionOrder],
  ['PATCH', '/production/orders/:id/status', 'PROD_ORD', 'edit', production.updateProductionStatus],

  // Asset Management (disposal posts to the ledger, so it is a Finance step)
  ['GET', '/assets/stats', 'ASSET_REG', 'view', assets.getStats],
  ['GET', '/assets/categories', 'ASSET_REG', 'view', assets.getCategories],
  ['GET', '/assets/reports/depreciation', 'ASSET_DEP', 'view', assets.getDepreciationReport],
  ['POST', '/assets/depreciation/bulk', 'ASSET_DEP', 'edit', assets.runBulkDepreciation],
  ['GET', '/assets', 'ASSET_REG', 'view', assets.getAssets],
  ['POST', '/assets', 'ASSET_REG', 'create', assets.createAsset],
  ['GET', '/assets/:id', 'ASSET_REG', 'view', assets.getAssetById],
  ['PUT', '/assets/:id', 'ASSET_REG', 'edit', assets.updateAsset],
  ['DELETE', '/assets/:id', 'ASSET_REG', 'delete', assets.deleteAsset],
  ['POST', '/assets/:id/depreciate', 'ASSET_DEP', 'edit', assets.runDepreciation],
  ['POST', '/assets/:id/dispose', 'ASSET_DEP', 'edit', assets.disposeAsset],
  ['GET', '/assets/:id/maintenance', 'ASSET_REG', 'view', assets.getMaintenance],
  ['POST', '/assets/:id/maintenance', 'ASSET_REG', 'create', assets.addMaintenance],
  ['DELETE', '/assets/:id/maintenance/:mid', 'ASSET_REG', 'edit', assets.deleteMaintenance],

  // Expense classification: staff enter and submit; Finance approves, posts, pays and voids
  ['GET', '/expenses/lookups', 'EXP_ENTRY', 'view', expenses.getLookups],
  ['GET', '/expenses/categories', 'EXP_CAT', 'view', expenses.getCategories],
  ['POST', '/expenses/categories', 'EXP_CAT', 'create', expenses.createCategory],
  ['PUT', '/expenses/categories/:id', 'EXP_CAT', 'edit', expenses.updateCategory],
  ['GET', '/expenses/outstanding', 'EXP_PAY', 'view', expenses.getOutstanding],
  ['GET', '/expenses/reports/monthly', 'EXP_RPT', 'view', expenses.getMonthly],
  ['GET', '/expenses/reports/profit-loss', 'EXP_RPT', 'view', expenses.getProfitAndLoss],
  ['GET', '/expenses/reports/balance-sheet', 'EXP_RPT', 'view', expenses.getBalanceSheet],
  ['GET', '/expenses/reports/projects', 'EXP_RPT', 'view', expenses.getProjectProfitability],
  ['GET', '/expenses', 'EXP_ENTRY', 'view', expenses.getEntries],
  ['POST', '/expenses', 'EXP_ENTRY', 'create', expenses.createEntry],
  ['GET', '/expenses/:id', 'EXP_ENTRY', 'view', expenses.getEntry],
  ['PUT', '/expenses/:id', 'EXP_ENTRY', 'edit', expenses.updateEntry],
  ['DELETE', '/expenses/:id', 'EXP_ENTRY', 'edit', expenses.deleteEntry],
  ['POST', '/expenses/:id/submit', 'EXP_ENTRY', 'edit', expenses.submitEntry],
  ['POST', '/expenses/:id/reject', 'EXP_ENTRY', 'approve', expenses.rejectEntry],
  ['POST', '/expenses/:id/post', 'EXP_ENTRY', 'approve', expenses.postEntry],
  ['POST', '/expenses/:id/pay', 'EXP_PAY', 'create', expenses.payEntry],
  ['POST', '/expenses/:id/void', 'EXP_ENTRY', 'approve', expenses.voidEntry],

  // Lift service (SharePoint version only)
  ['GET', '/service/dashboard', 'SERVICE', 'view', service.getServiceDashboard],
  ['GET', '/service/technicians', 'SERVICE', 'view', service.getTechnicians],
  ['GET', '/service/customers', 'SERVICE', 'view', sales.getCustomersList],
  ['GET', '/service/products', 'SERVICE', 'view', inventory.getProductsList],
  ['GET', '/service/lifts', 'SRV_LIFT', 'view', service.getLifts],
  ['POST', '/service/lifts', 'SRV_LIFT', 'create', service.createLift],
  ['GET', '/service/lifts/:id', 'SRV_LIFT', 'view', service.getLiftById],
  ['PUT', '/service/lifts/:id', 'SRV_LIFT', 'edit', service.updateLift],
  ['GET', '/service/inspections', 'SRV_INSP', 'view', service.getInspections],
  ['POST', '/service/inspections', 'SRV_INSP', 'create', service.createInspection],
  ['DELETE', '/service/inspections/:id', 'SRV_INSP', 'edit', service.deleteInspection],
  ['GET', '/service/billing', 'SRV_BILL', 'view', service.getBillingDue],
  ['GET', '/service/contracts', 'SRV_AMC', 'view', service.getContracts],
  ['POST', '/service/contracts', 'SRV_AMC', 'create', service.createContract],
  ['GET', '/service/contracts/:id', 'SRV_AMC', 'view', service.getContractById],
  ['PUT', '/service/contracts/:id', 'SRV_AMC', 'edit', service.updateContract],
  ['PATCH', '/service/contracts/:id/activate', 'SRV_AMC', 'approve', service.activateContract],
  ['PATCH', '/service/contracts/:id/cancel', 'SRV_AMC', 'approve', service.cancelContract],
  ['POST', '/service/contracts/:id/renew', 'SRV_AMC', 'create', service.renewContract],
  ['POST', '/service/contracts/:id/billings/:billingId/invoice', 'SRV_BILL', 'create', service.invoiceBilling],
  ['GET', '/service/visits', 'SRV_PM', 'view', service.getVisits],
  ['POST', '/service/visits', 'SRV_PM', 'create', service.createVisit],
  ['GET', '/service/visits/:id', 'SRV_PM', 'view', service.getVisitById],
  ['PUT', '/service/visits/:id', 'SRV_PM', 'edit', service.updateVisit],
  ['PATCH', '/service/visits/:id/complete', 'SRV_PM', 'edit', service.completeVisit],
  ['GET', '/service/calls', 'SRV_CALL', 'view', service.getCalls],
  ['POST', '/service/calls', 'SRV_CALL', 'create', service.createCall],
  ['GET', '/service/calls/:id', 'SRV_CALL', 'view', service.getCallById],
  ['PATCH', '/service/calls/:id/assign', 'SRV_CALL', 'edit', service.assignCall],
  ['PATCH', '/service/calls/:id/attend', 'SRV_CALL', 'edit', service.attendCall],
  ['PATCH', '/service/calls/:id/resolve', 'SRV_CALL', 'edit', service.resolveCall],
  ['PATCH', '/service/calls/:id/close', 'SRV_CALL', 'edit', service.closeCall],
  ['PATCH', '/service/calls/:id/cancel', 'SRV_CALL', 'edit', service.cancelCall],
  ['POST', '/service/calls/:id/invoice', 'SRV_BILL', 'create', service.invoiceCall],


  ['GET', '/master/departments', null, null, common.getDepartments],
  ['GET', '/master/company', null, null, common.getCompanySettings],
  ['PUT', '/master/company', 'SETTINGS_COMP', 'edit', common.updateCompanySettings],
  ['GET', '/master/currencies', null, null, common.getCurrencies],
  ['GET', '/master/notifications', null, null, common.getNotifications],
  ['PATCH', '/master/notifications/mark-read', null, null, common.markNotificationsRead],
  ['PUT', '/master/notifications/mark-read', null, null, common.markNotificationsRead],
  ['POST', '/master/notifications/mark-read', null, null, common.markNotificationsRead],
  ['GET', '/master/audit-logs', null, null, common.getAuditLogs],
  ['GET', '/search', null, null, common.search],
  ['GET', '/auth/profile', null, null, common.getProfile],
  ['GET', '/auth/me', null, null, common.getProfile],
];

// The employee list is HR data. Purchase and Stores people only need names
// for "raised by" / "issued to" pickers, so they get the ERP's users instead
// (no salaries or other HR details).
async function employeesOrPeople(ctx) {
  const { user, db } = ctx;
  if (canDo(user, 'HR_EMP', 'view')) return hr.getEmployees(ctx);
  if (!['PURCHASE', 'INVENTORY'].some((m) => canDo(user, m, 'view'))) {
    if (PROJECT_MODULES.some((m) => canDo(user, m, 'view'))) return staffAsEmployees(ctx);
    throw new HttpError(403, 'You do not have permission for this action.');
  }
  const users = (await db.all('users', { is_active: 1 })).map((u) => ({
    id: u.sp_user_id, employee_code: u.email, full_name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email, designation: null,
  }));
  users.sort((a, b) => a.full_name.localeCompare(b.full_name));
  return { success: true, message: 'Success', data: users, pagination: { total: users.length, page: 1, limit: users.length, totalPages: 1 } };
}

const PROJECT_MODULES = ['PROJ_EST', 'PROJ_ALLOC', 'PROJ_EXEC'];

// The project screens load customers from the full customer list; Projects
// gets the short list (names and codes), not sales figures
async function customersOrList(ctx) {
  if (canDo(ctx.user, 'SALES_CUST', 'view')) return sales.getCustomers(ctx);
  if (canDo(ctx.user, 'PROJ_EST', 'view')) return sales.getCustomersList(ctx);
  throw new HttpError(403, 'You do not have permission for this action.');
}

// Projects pick employees from the staff directory (no salary breakdown).
// basic_salary carries the monthly cost (daily cost × 26) so the screens'
// hourly cost works; the allowances are 0.
async function staffAsEmployees({ db, query }) {
  const { search = '', status = 'active', page = 1, limit = 200 } = query;
  let rows = await db.all('staff_directory', status === 'active' ? { is_active: 1 } : undefined);
  if (search) rows = rows.filter((s) => [s.employee_code, s.full_name, s.designation].some((v) => v && String(v).toLowerCase().includes(String(search).toLowerCase())));
  rows.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
  const out = rows.map((s) => ({
    id: s.employee_id, employee_code: s.employee_code, full_name: s.full_name, designation: s.designation, department_id: s.department_id,
    is_active: s.is_active, employment_status: s.employment_status, daily_cost_rate: s.daily_cost_rate,
    basic_salary: Math.round(Number(s.daily_cost_rate || 0) * 26 * 100) / 100, housing_allowance: 0, transport_allowance: 0, other_allowance: 0,
  }));
  const start = (Number(page) - 1) * Number(limit);
  return { success: true, message: 'Success', data: out.slice(start, start + Number(limit)), pagination: { total: out.length, page: Number(page), limit: Number(limit), totalPages: Math.max(1, Math.ceil(out.length / Number(limit))) } };
}

// The allocation screen reads the day's attendance: Projects may read it
// (names from the staff directory) without the rest of HR
async function attendanceOrAllocation(ctx) {
  if (canDo(ctx.user, 'HR_ATT', 'view')) return hr.getAttendance(ctx);
  if (canDo(ctx.user, 'PROJ_ALLOC', 'view')) return projects.getAttendanceForAllocation(ctx);
  throw new HttpError(403, 'You do not have permission for this action.');
}

// Quotation, order, shipment and BOM lines pick products: Sales, Logistics and
// Production may read the product list without the rest of Inventory
async function productsList(ctx) {
  if (!['INV_PROD', 'SALES_QT', 'SALES_SO', 'LOG_IMP', 'PROD_BOM', 'PROD_ORD'].some((m) => canDo(ctx.user, m, 'view'))) throw new HttpError(403, 'You do not have permission for this action.');
  return inventory.getProductsList(ctx);
}

// The asset register picks a supplier: asset keepers may read the supplier list
async function suppliersList(ctx) {
  if (!['SUPPLIER', 'ASSET_REG'].some((m) => canDo(ctx.user, m, 'view'))) throw new HttpError(403, 'You do not have permission for this action.');
  return purchase.getSuppliersList(ctx);
}

// Shipments and projects pick a customer: Logistics and Projects may read the customer list
async function customersList(ctx) {
  if (!['SALES_CUST', 'LOG_IMP', 'PROJ_EST'].some((m) => canDo(ctx.user, m, 'view'))) throw new HttpError(403, 'You do not have permission for this action.');
  return sales.getCustomersList(ctx);
}

const compiled = R.map(([method, path, mod, action, handler]) => {
  const keys = [];
  const re = new RegExp(`^${path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}/?$`);
  if (typeof handler !== 'function') throw new Error(`No handler for ${method} ${path}`);
  return { method, path, re, keys, mod, action, handler };
});

export function matchRoute(method, path) {
  let pathMatched = false;
  for (const r of compiled) {
    const m = r.re.exec(path);
    if (!m) continue;
    pathMatched = true;
    if (r.method !== method) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    return { route: r, params };
  }
  return { route: null, pathMatched };
}

export const canDo = (user, mod, action) => !mod || user?.roleCode === 'SUPER_ADMIN' || user?.permissions?.[mod]?.[action] === true;

// Run one API call. Returns { status, body } like an HTTP response.
export async function dispatch({ method, path, query = {}, body, user, db }) {
  const { route, params, pathMatched } = matchRoute(method.toUpperCase(), path);
  if (!route) {
    return { status: 404, body: { success: false, message: pathMatched ? 'Method not allowed' : 'This part of the ERP is not available in the SharePoint version yet.' } };
  }
  if (!canDo(user, route.mod, route.action)) {
    return { status: 403, body: { success: false, message: 'You do not have permission for this action. Ask your SharePoint site owner to add you to the right ERP group.' } };
  }
  try {
    const result = await route.handler({ db, params, query, body: body ?? {}, user });
    if (result && result.__blob) return { status: 200, blob: result.__blob, fileName: result.__fileName };
    const { __status, ...rest } = result || {};
    return { status: __status || 200, body: rest };
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, body: { success: false, message: e.message } };
    if (e.status === 403 || e.status === 401) return { status: 403, body: { success: false, message: 'SharePoint denied access to this data. You may not be in the group that can see it.' } };
    console.error('[ERP SharePoint]', method, path, e);
    return { status: 500, body: { success: false, message: e.message || 'Something went wrong' } };
  }
}

export const ROUTES = compiled;

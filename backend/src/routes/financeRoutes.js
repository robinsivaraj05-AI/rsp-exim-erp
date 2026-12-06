const express = require('express');
const router = express.Router();
const {
  getAccounts, getAccountTree, createAccount, updateAccount, getAccountLedger,
  getJournalEntries, getJournalEntryById, createJournalEntry, postJournalEntry, reverseJournalEntry,
  getBankAccounts, createBankAccount, getBankTransactions,
  getVouchers, createVoucher, approveVoucher,
  getProfitAndLoss, getBalanceSheet, getTrialBalance, getCashFlow,
  getCostCenters, getTaxRates, getFiscalPeriods, getFixedAssets, createFixedAsset,
} = require('../controllers/financeController');
const fxe = require('../controllers/fixedExpenseController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

// ── Chart of Accounts ────────────────────────────────────────
router.get('/accounts', authorize('FIN_COA', 'can_view'), getAccounts);
router.get('/accounts/tree', authorize('FIN_COA', 'can_view'), getAccountTree);
router.post('/accounts', authorize('FIN_COA', 'can_create'), createAccount);
router.put('/accounts/:id', authorize('FIN_COA', 'can_edit'), updateAccount);
router.get('/accounts/:id/ledger', authorize('FIN_COA', 'can_view'), getAccountLedger);

// ── Journal Entries ──────────────────────────────────────────
router.get('/journal', authorize('FIN_JV', 'can_view'), getJournalEntries);
router.get('/journal/:id', authorize('FIN_JV', 'can_view'), getJournalEntryById);
router.post('/journal', authorize('FIN_JV', 'can_create'), createJournalEntry);
router.post('/journal/:id/post', authorize('FIN_JV', 'can_approve'), postJournalEntry);
router.post('/journal/:id/reverse', authorize('FIN_JV', 'can_approve'), reverseJournalEntry);

// ── Bank Accounts ────────────────────────────────────────────
router.get('/bank-accounts', authorize('FIN_CASH', 'can_view'), getBankAccounts);
router.post('/bank-accounts', authorize('FIN_CASH', 'can_create'), createBankAccount);
router.get('/bank-transactions', authorize('FIN_CASH', 'can_view'), getBankTransactions);

// ── Payment/Receipt Vouchers ─────────────────────────────────
router.get('/vouchers', authorize('FIN_CASH', 'can_view'), getVouchers);
router.post('/vouchers', authorize('FIN_CASH', 'can_create'), createVoucher);
router.post('/vouchers/:type/:id/approve', authorize('FIN_CASH', 'can_approve'), approveVoucher);

// ── Reports ──────────────────────────────────────────────────
router.get('/reports/profit-loss', authorize('FIN_RPT', 'can_view'), getProfitAndLoss);
router.get('/reports/balance-sheet', authorize('FIN_RPT', 'can_view'), getBalanceSheet);
router.get('/reports/trial-balance', authorize('FIN_RPT', 'can_view'), getTrialBalance);
router.get('/reports/cash-flow', authorize('FIN_RPT', 'can_view'), getCashFlow);

// ── Supporting Data ──────────────────────────────────────────
router.get('/cost-centers', authorize('FINANCE', 'can_view'), getCostCenters);
router.get('/tax-rates', authorize('FINANCE', 'can_view'), getTaxRates);
router.get('/fiscal-periods', authorize('FINANCE', 'can_view'), getFiscalPeriods);
router.get('/fixed-assets', authorize('FINANCE', 'can_view'), getFixedAssets);
router.post('/fixed-assets', authorize('FINANCE', 'can_create'), createFixedAsset);

// ── Fixed Expenses ───────────────────────────────────────────
router.get('/fixed-expenses/summary',                   authorize('FIN_FXE', 'can_view'),   fxe.getSummary);
router.get('/fixed-expenses/monthly/:year/:month',      authorize('FIN_FXE', 'can_view'),   fxe.getMonthlyView);
router.get('/fixed-expenses',                           authorize('FIN_FXE', 'can_view'),   fxe.getFixedExpenses);
router.post('/fixed-expenses',                          authorize('FIN_FXE', 'can_create'), fxe.createFixedExpense);
router.get('/fixed-expenses/:id',                       authorize('FIN_FXE', 'can_view'),   fxe.getFixedExpenseById);
router.put('/fixed-expenses/:id',                       authorize('FIN_FXE', 'can_edit'),   fxe.updateFixedExpense);
router.delete('/fixed-expenses/:id',                    authorize('FIN_FXE', 'can_delete'), fxe.deleteFixedExpense);
router.get('/fixed-expenses/:id/payments',              authorize('FIN_FXE', 'can_view'),   fxe.getPayments);
router.post('/fixed-expenses/:id/mark-paid',            authorize('FIN_FXE', 'can_edit'),   fxe.markPaid);

module.exports = router;

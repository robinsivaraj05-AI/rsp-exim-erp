import api from './axios';

// Chart of Accounts
export const getAccountsAPI = (params) => api.get('/finance/accounts', { params });
export const getAccountTreeAPI = () => api.get('/finance/accounts/tree');
export const createAccountAPI = (data) => api.post('/finance/accounts', data);
export const updateAccountAPI = (id, data) => api.put(`/finance/accounts/${id}`, data);
export const getAccountLedgerAPI = (id, params) => api.get(`/finance/accounts/${id}/ledger`, { params });

// Journal Entries
export const getJournalEntriesAPI = (params) => api.get('/finance/journal', { params });
export const getJournalEntryByIdAPI = (id) => api.get(`/finance/journal/${id}`);
export const createJournalEntryAPI = (data) => api.post('/finance/journal', data);
export const postJournalEntryAPI = (id) => api.post(`/finance/journal/${id}/post`);
export const reverseJournalEntryAPI = (id, data) => api.post(`/finance/journal/${id}/reverse`, data);

// Bank
export const getBankAccountsAPI = () => api.get('/finance/bank-accounts');
export const createBankAccountAPI = (data) => api.post('/finance/bank-accounts', data);
export const getBankTransactionsAPI = (params) => api.get('/finance/bank-transactions', { params });

// Vouchers
export const getVouchersAPI = (params) => api.get('/finance/vouchers', { params });
export const createVoucherAPI = (data) => api.post('/finance/vouchers', data);
export const approveVoucherAPI = (type, id) => api.post(`/finance/vouchers/${type}/${id}/approve`);

// Reports
export const getProfitLossAPI = (params) => api.get('/finance/reports/profit-loss', { params });
export const getBalanceSheetAPI = (params) => api.get('/finance/reports/balance-sheet', { params });
export const getTrialBalanceAPI = (params) => api.get('/finance/reports/trial-balance', { params });
export const getCashFlowAPI = (params) => api.get('/finance/reports/cash-flow', { params });

// Supporting
export const getCostCentersAPI = () => api.get('/finance/cost-centers');
export const getTaxRatesAPI = () => api.get('/finance/tax-rates');
export const getFiscalPeriodsAPI = () => api.get('/finance/fiscal-periods');
export const getFixedAssetsAPI = (params) => api.get('/finance/fixed-assets', { params });
export const createFixedAssetAPI = (data) => api.post('/finance/fixed-assets', data);

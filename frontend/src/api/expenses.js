import api from './axios';

// Expense classification (SharePoint version)
export const getExpenseLookupsAPI = () => api.get('/expenses/lookups');
export const getExpensesAPI = (params) => api.get('/expenses', { params });
export const getExpenseAPI = (id) => api.get(`/expenses/${id}`);
export const createExpenseAPI = (d) => api.post('/expenses', d);
export const updateExpenseAPI = (id, d) => api.put(`/expenses/${id}`, d);
export const deleteExpenseAPI = (id) => api.delete(`/expenses/${id}`);
export const submitExpenseAPI = (id) => api.post(`/expenses/${id}/submit`);
export const rejectExpenseAPI = (id, d) => api.post(`/expenses/${id}/reject`, d);
export const postExpenseAPI = (id, d) => api.post(`/expenses/${id}/post`, d);
export const payExpenseAPI = (id, d) => api.post(`/expenses/${id}/pay`, d);
export const voidExpenseAPI = (id, d) => api.post(`/expenses/${id}/void`, d);
export const getOutstandingAPI = (params) => api.get('/expenses/outstanding', { params });
export const getExpenseMonthlyAPI = (params) => api.get('/expenses/reports/monthly', { params });
export const getExpensePnLAPI = (params) => api.get('/expenses/reports/profit-loss', { params });
export const getExpenseBalanceSheetAPI = (params) => api.get('/expenses/reports/balance-sheet', { params });
export const getProjectProfitabilityAPI = (params) => api.get('/expenses/reports/projects', { params });
export const getExpenseCategoriesAPI = () => api.get('/expenses/categories');
export const createExpenseCategoryAPI = (d) => api.post('/expenses/categories', d);
export const updateExpenseCategoryAPI = (id, d) => api.put(`/expenses/categories/${id}`, d);

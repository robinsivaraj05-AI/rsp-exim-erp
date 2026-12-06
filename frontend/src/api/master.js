import api from './axios';

export const getCompanySettingsAPI = () => api.get('/master/company');
export const updateCompanySettingsAPI = (data) => api.put('/master/company', data);

export const getDepartmentsAPI = () => api.get('/master/departments');
export const createDepartmentAPI = (data) => api.post('/master/departments', data);
export const updateDepartmentAPI = (id, data) => api.put(`/master/departments/${id}`, data);

export const getCurrenciesAPI = () => api.get('/master/currencies');
export const updateCurrencyRateAPI = (id, data) => api.put(`/master/currencies/${id}/rate`, data);

export const getUOMAPI = () => api.get('/master/uom');
export const createUOMAPI = (data) => api.post('/master/uom', data);

export const getCountriesAPI = () => api.get('/master/countries');

export const getAuditLogsAPI = (params) => api.get('/master/audit-logs', { params });

export const getNotificationsAPI = () => api.get('/master/notifications');
export const markNotificationsReadAPI = () => api.post('/master/notifications/mark-read');

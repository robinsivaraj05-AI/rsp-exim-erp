import api from './axios';
export const getManagementDashboardAPI = () => api.get('/management/dashboard');

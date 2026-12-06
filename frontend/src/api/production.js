import api from './axios';
export const getProductionDashboardAPI = ()       => api.get('/production/dashboard');
export const getBOMsAPI                = ()       => api.get('/production/bom');
export const getBOMByIdAPI             = (id)     => api.get(`/production/bom/${id}`);
export const createBOMAPI              = (d)      => api.post('/production/bom', d);
export const getProductionOrdersAPI    = (params) => api.get('/production/orders', { params });
export const createProductionOrderAPI  = (d)      => api.post('/production/orders', d);
export const updateProductionStatusAPI = (id, d)  => api.patch(`/production/orders/${id}/status`, d);

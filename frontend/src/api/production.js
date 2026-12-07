import api from './axios';
export const getProductionDashboardAPI = ()       => api.get('/production/dashboard');
export const getBOMsAPI                = ()       => api.get('/production/bom');
export const getBOMByIdAPI             = (id)     => api.get(`/production/bom/${id}`);
export const createBOMAPI              = (d)      => api.post('/production/bom', d);
export const getProductionOrdersAPI    = (params) => api.get('/production/orders', { params });
export const createProductionOrderAPI  = (d)      => api.post('/production/orders', d);
export const updateProductionStatusAPI = (id, d)  => api.patch(`/production/orders/${id}/status`, d);
// SharePoint version
export const getProductionOrderAPI     = (id)     => api.get(`/production/orders/${id}`);
export const updateProductionOrderAPI  = (id, d)  => api.put(`/production/orders/${id}`, d);
export const updateBOMStatusAPI        = (id, d)  => api.patch(`/production/bom/${id}/status`, d);
export const getProductionWarehousesAPI = ()      => api.get('/production/warehouses');

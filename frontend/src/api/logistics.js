import api from './axios';
export const getLogisticsDashboardAPI = ()       => api.get('/logistics/dashboard');
export const getShippingLinesAPI      = ()       => api.get('/logistics/shipping-lines');
export const getShipmentsAPI          = (params) => api.get('/logistics/shipments', { params });
export const getShipmentByIdAPI       = (id)     => api.get(`/logistics/shipments/${id}`);
export const createShipmentAPI        = (d)      => api.post('/logistics/shipments', d);
export const updateShipmentStatusAPI  = (id, d)  => api.patch(`/logistics/shipments/${id}/status`, d);

import api from './axios';
export const getSellerDashboardAPI = ()        => api.get('/sellers/dashboard');
export const getSellersAPI         = (params)  => api.get('/sellers', { params });
export const createSellerAPI       = (d)       => api.post('/sellers', d);
export const updateSellerAPI       = (id, d)   => api.put(`/sellers/${id}`, d);
export const getSellerSalesAPI     = (params)  => api.get('/sellers/sales', { params });
export const recordSellerSaleAPI   = (d)       => api.post('/sellers/sales', d);

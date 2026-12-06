import api from './axios';

export const getAssetStatsAPI         = ()        => api.get('/assets/stats');
export const getAssetCategoriesAPI    = ()        => api.get('/assets/categories');
export const getAssetsAPI             = (params)  => api.get('/assets', { params });
export const getAssetByIdAPI          = (id)      => api.get(`/assets/${id}`);
export const createAssetAPI           = (data)    => api.post('/assets', data);
export const updateAssetAPI           = (id, d)   => api.put(`/assets/${id}`, d);
export const deleteAssetAPI           = (id)      => api.delete(`/assets/${id}`);
export const runDepreciationAPI       = (id, d)   => api.post(`/assets/${id}/depreciate`, d);
export const runBulkDepreciationAPI   = (d)       => api.post('/assets/depreciation/bulk', d);
export const disposeAssetAPI          = (id, d)   => api.post(`/assets/${id}/dispose`, d);
export const getMaintenanceAPI        = (id)      => api.get(`/assets/${id}/maintenance`);
export const addMaintenanceAPI        = (id, d)   => api.post(`/assets/${id}/maintenance`, d);
export const deleteMaintenanceAPI     = (id, mid) => api.delete(`/assets/${id}/maintenance/${mid}`);
export const getDepreciationReportAPI = (params)  => api.get('/assets/reports/depreciation', { params });

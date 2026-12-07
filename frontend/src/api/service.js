import api from './axios';

// Lift service (SharePoint version)
export const getServiceDashboardAPI = () => api.get('/service/dashboard');
export const getTechniciansAPI = () => api.get('/service/technicians');
export const getServiceCustomersAPI = () => api.get('/service/customers');
export const getServiceProductsAPI = () => api.get('/service/products');

export const getLiftsAPI = (p) => api.get('/service/lifts', { params: p });
export const getLiftAPI = (id) => api.get(`/service/lifts/${id}`);
export const createLiftAPI = (d) => api.post('/service/lifts', d);
export const updateLiftAPI = (id, d) => api.put(`/service/lifts/${id}`, d);

export const getContractsAPI = (p) => api.get('/service/contracts', { params: p });
export const getContractAPI = (id) => api.get(`/service/contracts/${id}`);
export const createContractAPI = (d) => api.post('/service/contracts', d);
export const updateContractAPI = (id, d) => api.put(`/service/contracts/${id}`, d);
export const activateContractAPI = (id) => api.patch(`/service/contracts/${id}/activate`);
export const cancelContractAPI = (id, d) => api.patch(`/service/contracts/${id}/cancel`, d);
export const renewContractAPI = (id, d) => api.post(`/service/contracts/${id}/renew`, d);
export const invoiceBillingAPI = (id, billingId, d) => api.post(`/service/contracts/${id}/billings/${billingId}/invoice`, d);
export const getBillingDueAPI = (p) => api.get('/service/billing', { params: p });

export const getVisitsAPI = (p) => api.get('/service/visits', { params: p });
export const getVisitAPI = (id) => api.get(`/service/visits/${id}`);
export const createVisitAPI = (d) => api.post('/service/visits', d);
export const updateVisitAPI = (id, d) => api.put(`/service/visits/${id}`, d);
export const completeVisitAPI = (id, d) => api.patch(`/service/visits/${id}/complete`, d);

export const getCallsAPI = (p) => api.get('/service/calls', { params: p });
export const getCallAPI = (id) => api.get(`/service/calls/${id}`);
export const createCallAPI = (d) => api.post('/service/calls', d);
export const callActionAPI = (id, action, d) => api.patch(`/service/calls/${id}/${action}`, d);
export const invoiceCallAPI = (id, d) => api.post(`/service/calls/${id}/invoice`, d);

export const getInspectionsAPI = (p) => api.get('/service/inspections', { params: p });
export const createInspectionAPI = (d) => api.post('/service/inspections', d);
export const deleteInspectionAPI = (id) => api.delete(`/service/inspections/${id}`);

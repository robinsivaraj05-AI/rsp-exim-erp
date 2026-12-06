import api from './axios';

// ── Suppliers ──────────────────────────────────────────────────────────────
export const getSuppliersAPI       = (params) => api.get('/purchase/suppliers', { params });
export const getSupplierByIdAPI    = (id)     => api.get(`/purchase/suppliers/${id}`);
export const getSuppliersListAPI   = ()       => api.get('/purchase/suppliers/list');
export const createSupplierAPI     = (data)   => api.post('/purchase/suppliers', data);
export const updateSupplierAPI     = (id, d)  => api.put(`/purchase/suppliers/${id}`, d);
export const toggleSupplierAPI     = (id)     => api.patch(`/purchase/suppliers/${id}/toggle`);
export const deleteSupplierAPI     = (id)     => api.delete(`/purchase/suppliers/${id}`);

// ── Purchase Requests ──────────────────────────────────────────────────────
export const getPurchaseRequestsAPI  = (params) => api.get('/purchase/requests', { params });
export const getPurchaseRequestByIdAPI = (id)   => api.get(`/purchase/requests/${id}`);
export const createPurchaseRequestAPI= (data)   => api.post('/purchase/requests', data);
export const updatePurchaseRequestAPI= (id, d)  => api.put(`/purchase/requests/${id}`, d);
export const deletePurchaseRequestAPI= (id)     => api.delete(`/purchase/requests/${id}`);
export const actionPurchaseRequestAPI= (id, d)  => api.patch(`/purchase/requests/${id}/action`, d);

// ── Purchase Orders ────────────────────────────────────────────────────────
export const getPurchaseOrdersAPI  = (params) => api.get('/purchase/orders', { params });
export const getPurchaseOrderAPI   = (id)     => api.get(`/purchase/orders/${id}`);
export const createPurchaseOrderAPI= (data)   => api.post('/purchase/orders', data);
export const updatePurchaseOrderAPI= (id, d)  => api.put(`/purchase/orders/${id}`, d);
export const deletePurchaseOrderAPI= (id)     => api.delete(`/purchase/orders/${id}`);
export const actionPurchaseOrderAPI= (id, d)  => api.patch(`/purchase/orders/${id}/action`, d);
export const getPOLinesAPI         = (poId)   => api.get(`/purchase/orders/${poId}/lines`);

// ── Goods Receipts ─────────────────────────────────────────────────────────
export const getGRNsAPI         = (params) => api.get('/purchase/grn', { params });
export const getGRNByIdAPI      = (id)     => api.get(`/purchase/grn/${id}`);
export const createGRNAPI       = (data)   => api.post('/purchase/grn', data);
export const updateGRNItemsAPI  = (id, d)  => api.patch(`/purchase/grn/${id}/items`, d);
export const deleteGRNAPI       = (id)     => api.delete(`/purchase/grn/${id}`);
export const getPOReceiptSummaryAPI = (id) => api.get(`/purchase/orders/${id}/receipt-summary`);

// ── Supplier Invoices (AP) ─────────────────────────────────────────────────
export const getSupplierInvoicesAPI  = (params) => api.get('/purchase/invoices', { params });
export const createSupplierInvoiceAPI= (data)   => api.post('/purchase/invoices', data);

// ── Supplier Payments ──────────────────────────────────────────────────────
export const getSupplierPaymentsAPI  = (params) => api.get('/purchase/payments', { params });
export const createSupplierPaymentAPI= (data)   => api.post('/purchase/payments', data);

// ── RFQ ────────────────────────────────────────────────────────────────────
export const getRFQsAPI          = (params) => api.get('/purchase/rfq', { params });
export const getRFQByIdAPI       = (id)     => api.get(`/purchase/rfq/${id}`);
export const createRFQAPI        = (data)   => api.post('/purchase/rfq', data);
export const updateRFQAPI        = (id, d)  => api.put(`/purchase/rfq/${id}`, d);
export const deleteRFQAPI        = (id)     => api.delete(`/purchase/rfq/${id}`);
export const updateRFQStatusAPI  = (id, d)  => api.patch(`/purchase/rfq/${id}/status`, d);
export const createPRFromRFQAPI  = (id, d)  => api.post(`/purchase/rfq/${id}/create-pr`, d);
export const createPOFromPRAPI   = (id, d)  => api.post(`/purchase/requests/${id}/convert-to-po`, d);

// ── Dashboard ──────────────────────────────────────────────────────────────
export const getPurchaseDashboardAPI = () => api.get('/purchase/dashboard');

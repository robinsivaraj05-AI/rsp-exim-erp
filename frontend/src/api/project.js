import api from './axios';

// ── Categories ─────────────────────────────────────────────────────────────────
export const getProjectCategoriesAPI    = ()        => api.get('/projects/categories');
export const createProjectCategoryAPI   = (d)       => api.post('/projects/categories', d);

// ── Dashboard ──────────────────────────────────────────────────────────────────
export const getProjectDashboardAPI     = ()        => api.get('/projects/dashboard');

// ── Reports ────────────────────────────────────────────────────────────────────
export const getCostReportAPI           = (p)       => api.get('/projects/reports/cost', { params: p });
export const getManpowerReportAPI       = (p)       => api.get('/projects/reports/manpower', { params: p });
export const getProfitabilityReportAPI  = ()        => api.get('/projects/reports/profitability');

// ── All Quotations ─────────────────────────────────────────────────────────────
export const getAllQuotationsAPI        = (p)       => api.get('/projects/quotations', { params: p });

// ── Allocations ────────────────────────────────────────────────────────────────
export const getAllocationDashboardAPI  = (p)       => api.get('/projects/allocations/dashboard', { params: p });
export const getAllocationsAPI          = (p)       => api.get('/projects/allocations', { params: p });
export const createAllocationAPI        = (d)       => api.post('/projects/allocations', d);
export const updateAllocationAPI        = (id, d)   => api.put(`/projects/allocations/${id}`, d);
export const deleteAllocationAPI        = (id)      => api.delete(`/projects/allocations/${id}`);

// ── Expenses (all projects) ────────────────────────────────────────────────────
export const getAllExpensesAPI           = (p)       => api.get('/projects/expenses', { params: p });

// ── Projects ───────────────────────────────────────────────────────────────────
export const getProjectsAPI             = (p)       => api.get('/projects', { params: p });
export const createProjectAPI           = (d)       => api.post('/projects', d);
export const getProjectByIdAPI          = (id)      => api.get(`/projects/${id}`);
export const updateProjectAPI           = (id, d)   => api.put(`/projects/${id}`, d);
export const deleteProjectAPI           = (id)      => api.delete(`/projects/${id}`);

// ── Estimation ─────────────────────────────────────────────────────────────────
export const getEstimationAPI               = (projId)              => api.get(`/projects/${projId}/estimation`);
export const updateEstimationConfigAPI      = (projId, d)           => api.patch(`/projects/${projId}/estimation/config`, d);
export const addManpowerItemAPI             = (projId, d)           => api.post(`/projects/${projId}/estimation/manpower`, d);
export const updateManpowerItemAPI          = (projId, itemId, d)   => api.put(`/projects/${projId}/estimation/manpower/${itemId}`, d);
export const deleteManpowerItemAPI          = (projId, itemId)      => api.delete(`/projects/${projId}/estimation/manpower/${itemId}`);
export const addLineItemAPI                 = (projId, d)           => api.post(`/projects/${projId}/estimation/items`, d);
export const updateLineItemAPI              = (projId, itemId, d)   => api.put(`/projects/${projId}/estimation/items/${itemId}`, d);
export const deleteLineItemAPI              = (projId, itemId)      => api.delete(`/projects/${projId}/estimation/items/${itemId}`);
export const approveEstimationAPI           = (projId, d)           => api.patch(`/projects/${projId}/estimation/approve`, d);

// ── Quotations ─────────────────────────────────────────────────────────────────
export const getProjectQuotationsAPI        = (projId)              => api.get(`/projects/${projId}/quotations`);
export const generateQuotationAPI           = (projId, d)           => api.post(`/projects/${projId}/quotations`, d);
export const getQuotationByIdAPI            = (projId, qid)         => api.get(`/projects/${projId}/quotations/${qid}`);
export const updateQuotationStatusAPI       = (projId, qid, d)      => api.patch(`/projects/${projId}/quotations/${qid}/status`, d);
export const convertToProjectAPI            = (projId, qid)         => api.post(`/projects/${projId}/quotations/${qid}/convert`);

// ── Expenses ───────────────────────────────────────────────────────────────────
export const getProjectExpensesAPI          = (projId, p)           => api.get(`/projects/${projId}/expenses`, { params: p });
export const addExpenseAPI                  = (projId, d)           => api.post(`/projects/${projId}/expenses`, d);
export const updateExpenseAPI               = (projId, eid, d)      => api.put(`/projects/${projId}/expenses/${eid}`, d);
export const deleteExpenseAPI               = (projId, eid)         => api.delete(`/projects/${projId}/expenses/${eid}`);
export const verifyExpenseAPI               = (projId, eid, d)      => api.patch(`/projects/${projId}/expenses/${eid}/verify`, d);

// ── Progress Logs ──────────────────────────────────────────────────────────────
export const getProgressLogsAPI             = (projId, p)           => api.get(`/projects/${projId}/progress`, { params: p });
export const saveProgressLogAPI             = (projId, d)           => api.post(`/projects/${projId}/progress`, d);
export const updateProgressLogAPI           = (projId, logId, d)    => api.put(`/projects/${projId}/progress/${logId}`, d);
export const deleteProgressLogAPI           = (projId, logId)       => api.delete(`/projects/${projId}/progress/${logId}`);

// ── Cost Control ───────────────────────────────────────────────────────────────
export const getCostControlAPI              = (projId)              => api.get(`/projects/${projId}/cost-control`);

// ── Closure ────────────────────────────────────────────────────────────────────
export const getProjectClosureAPI           = (projId)              => api.get(`/projects/${projId}/closure`);
export const saveProjectClosureAPI          = (projId, d)           => api.post(`/projects/${projId}/closure`, d);
export const closeProjectAPI                = (projId)              => api.patch(`/projects/${projId}/close`);


// ── Invoices ───────────────────────────────────────────────────────────────────
export const getProjectInvoicesAPI          = (projId)              => api.get(`/projects/${projId}/invoices`);
export const createProjectInvoiceAPI        = (projId, d)           => api.post(`/projects/${projId}/invoices`, d);
export const updateInvoiceStatusAPI         = (projId, invId, d)    => api.patch(`/projects/${projId}/invoices/${invId}/status`, d);
export const deleteProjectInvoiceAPI        = (projId, invId)       => api.delete(`/projects/${projId}/invoices/${invId}`);

// ── Installation stages (SharePoint version) ───────────────────────────────────
export const getMilestonesAPI               = (projId)              => api.get(`/projects/${projId}/milestones`);
export const addStandardMilestonesAPI       = (projId)              => api.post(`/projects/${projId}/milestones/standard`);
export const addMilestoneAPI                = (projId, d)           => api.post(`/projects/${projId}/milestones`, d);
export const updateMilestoneAPI             = (projId, mid, d)      => api.put(`/projects/${projId}/milestones/${mid}`, d);
export const completeMilestoneAPI           = (projId, mid, d)      => api.patch(`/projects/${projId}/milestones/${mid}/complete`, d);
export const invoiceMilestoneAPI            = (projId, mid, d)      => api.post(`/projects/${projId}/milestones/${mid}/invoice`, d);
export const deleteMilestoneAPI             = (projId, mid)         => api.delete(`/projects/${projId}/milestones/${mid}`);

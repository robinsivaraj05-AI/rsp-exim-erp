import api from './axios';

// ── Tree & reference ───────────────────────────────────────────────────────────
export const getOrgTreeAPI        = (params)  => api.get('/org-chart/tree', { params });
export const getOrgNodesAPI       = (params)  => api.get('/org-chart/nodes', { params });
export const getOrgDepartmentsAPI = ()        => api.get('/org-chart/departments');

// ── CRUD ───────────────────────────────────────────────────────────────────────
export const createOrgNodeAPI     = (d)       => api.post('/org-chart/nodes', d);
export const updateOrgNodeAPI     = (id, d)   => api.put(`/org-chart/nodes/${id}`, d);
export const deleteOrgNodeAPI     = (id, params) => api.delete(`/org-chart/nodes/${id}`, { params });
export const toggleOrgStatusAPI   = (id, d)   => api.patch(`/org-chart/nodes/${id}/status`, d);

// ── Photos ─────────────────────────────────────────────────────────────────────
export const uploadOrgPhotoAPI    = (id, file) => {
  const fd = new FormData(); fd.append('photo', file);
  return api.post(`/org-chart/nodes/${id}/photo`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
};

// ── Import / Export ────────────────────────────────────────────────────────────
export const importOrgExcelAPI    = (file)    => {
  const fd = new FormData(); fd.append('file', file);
  return api.post('/org-chart/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const exportOrgExcelAPI      = ()        => api.get('/org-chart/export', { responseType: 'blob' });
export const downloadOrgTemplateAPI = ()        => api.get('/org-chart/template', { responseType: 'blob' });

// ── HR Employee integration ────────────────────────────────────────────────────
export const getHREmployeesAPI      = ()        => api.get('/org-chart/hr-employees');
export const syncOrgNodeFromHRAPI   = (id)      => api.post(`/org-chart/nodes/${id}/sync`);
export const syncAllFromHRAPI       = ()        => api.post('/org-chart/sync-all');

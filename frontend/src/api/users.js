import api from './axios';

export const getUsersAPI = (params) => api.get('/users', { params });
export const getUserByIdAPI = (id) => api.get(`/users/${id}`);
export const createUserAPI = (data) => api.post('/users', data);
export const updateUserAPI = (id, data) => api.put(`/users/${id}`, data);
export const resetUserPasswordAPI = (id, data) => api.post(`/users/${id}/reset-password`, data);
export const toggleUserStatusAPI = (id) => api.patch(`/users/${id}/toggle-status`);

export const getRolesAPI = () => api.get('/roles');
export const createRoleAPI = (data) => api.post('/roles', data);
export const updateRoleAPI = (id, data) => api.put(`/roles/${id}`, data);
export const getRolePermissionsAPI = (id) => api.get(`/roles/${id}/permissions`);
export const updateRolePermissionsAPI = (id, data) => api.put(`/roles/${id}/permissions`, data);

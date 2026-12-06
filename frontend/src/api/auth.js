import api from './axios';

export const loginAPI = (credentials) => api.post('/auth/login', credentials);
export const logoutAPI = (refreshToken) => api.post('/auth/logout', { refreshToken });
export const changePasswordAPI = (data) => api.post('/auth/change-password', data);
export const getProfileAPI = () => api.get('/auth/profile');
export const refreshTokenAPI = (refreshToken) => api.post('/auth/refresh-token', { refreshToken });

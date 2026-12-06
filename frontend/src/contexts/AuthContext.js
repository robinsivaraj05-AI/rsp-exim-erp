import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { loginAPI, logoutAPI } from '../api/auth';
import toast from 'react-hot-toast';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) {
      try {
        setUser(JSON.parse(stored));
      } catch {
        localStorage.clear();
      }
    }
    setLoading(false);
  }, []);

  const login = useCallback(async (credentials) => {
    const { data } = await loginAPI(credentials);
    const { accessToken, refreshToken, user: userData } = data.data;
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('refreshToken', refreshToken);
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
    return userData;
  }, []);

  const logout = useCallback(async () => {
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      await logoutAPI(refreshToken);
    } catch {}
    localStorage.clear();
    setUser(null);
    toast.success('Logged out successfully');
  }, []);

  const hasPermission = useCallback((moduleCode, action = 'view') => {
    if (!user) return false;
    if (user.roleCode === 'SUPER_ADMIN') return true;
    return user.permissions?.[moduleCode]?.[action] === true;
  }, [user]);

  const isSuperAdmin = useCallback(() => user?.roleCode === 'SUPER_ADMIN', [user]);
  const isAdminOrAbove = useCallback(() => ['SUPER_ADMIN', 'ADMIN'].includes(user?.roleCode), [user]);

  const updateUser = useCallback((updates) => {
    const updated = { ...user, ...updates };
    setUser(updated);
    localStorage.setItem('user', JSON.stringify(updated));
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, hasPermission, isSuperAdmin, isAdminOrAbove, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

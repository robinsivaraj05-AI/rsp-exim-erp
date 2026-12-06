import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { loginAPI, logoutAPI } from '../api/auth';
import { signInWithMicrosoft, signOutOfMicrosoftCache } from '../api/microsoftAuth';
import toast from 'react-hot-toast';

const AuthContext = createContext(null);

// `initialUser` is used by the SharePoint version: the signed-in SharePoint
// user is the ERP user, so there is no login page and no stored token.
export const AuthProvider = ({ children, initialUser = null }) => {
  const [user, setUser] = useState(initialUser);
  const [loading, setLoading] = useState(!initialUser);

  useEffect(() => {
    if (initialUser) return;
    const stored = localStorage.getItem('user');
    if (stored) {
      try {
        setUser(JSON.parse(stored));
      } catch {
        localStorage.clear();
      }
    }
    setLoading(false);
  }, [initialUser]);

  const saveSession = useCallback(({ accessToken, refreshToken, user: userData }) => {
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('refreshToken', refreshToken);
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
    return userData;
  }, []);

  const login = useCallback(async (credentials) => {
    const { data } = await loginAPI(credentials);
    return saveSession(data.data);
  }, [saveSession]);

  // Microsoft 365 sign-in (browser popup, SharePoint page or Teams SSO)
  const loginWithMicrosoft = useCallback(async () => {
    const session = await signInWithMicrosoft();
    return saveSession(session);
  }, [saveSession]);

  const logout = useCallback(async () => {
    if (user?.isSharePoint) {
      toast('You are signed in with your Microsoft 365 account. Sign out from SharePoint.');
      return;
    }
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      await logoutAPI(refreshToken);
    } catch {}
    await signOutOfMicrosoftCache();
    localStorage.clear();
    setUser(null);
    toast.success('Logged out successfully');
  }, [user]);

  const hasPermission = useCallback((moduleCode, action = 'view') => {
    if (!user) return false;
    if (user.roleCode === 'SUPER_ADMIN') return true;
    return user.permissions?.[moduleCode]?.[action] === true;
  }, [user]);

  // In SharePoint the site owners act as administrators (e.g. may delete documents)
  const isSuperAdmin = useCallback(() => user?.roleCode === 'SUPER_ADMIN' || (!!user?.isSharePoint && !!user?.isSiteOwner), [user]);
  const isAdminOrAbove = useCallback(() => ['SUPER_ADMIN', 'ADMIN'].includes(user?.roleCode), [user]);

  const updateUser = useCallback((updates) => {
    const updated = { ...user, ...updates };
    setUser(updated);
    if (!updated.isSharePoint) localStorage.setItem('user', JSON.stringify(updated));
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, loading, login, loginWithMicrosoft, logout, hasPermission, isSuperAdmin, isAdminOrAbove, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

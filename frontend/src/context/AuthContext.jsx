import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authService, notificationService } from '../services';
import { getStoredToken, setStoredToken, setUnauthorizedHandler } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  const clearSession = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setProfile(null);
    setUnreadCount(0);
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!getStoredToken()) {
      setUnreadCount(0);
      return;
    }
    try {
      const res = await notificationService.listMe({ isRead: false, limit: 1 });
      setUnreadCount(res.meta?.unreadCount || 0);
    } catch {
      // Non-blocking badge refresh
    }
  }, []);

  const hydrateSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const data = await authService.me();
      setUser(data.user);
      setProfile(data.profile || null);
      await refreshUnreadCount();
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession, refreshUnreadCount]);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    hydrateSession();
  }, [clearSession, hydrateSession]);

  const login = useCallback(async (credentials) => {
    const data = await authService.login(credentials);
    setStoredToken(data.accessToken);
    const meData = await authService.me();
    setUser(meData.user);
    setProfile(meData.profile || null);
    await refreshUnreadCount();
    return meData.user;
  }, [refreshUnreadCount]);

  const register = useCallback(async (payload) => {
    const data = await authService.register(payload);
    setStoredToken(data.accessToken);
    const meData = await authService.me();
    setUser(meData.user);
    setProfile(meData.profile || null);
    await refreshUnreadCount();
    return meData.user;
  }, [refreshUnreadCount]);

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await authService.logout();
      }
    } catch {
      // Always clear local session even if token was already revoked
    } finally {
      clearSession();
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        unreadCount,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshSession: hydrateSession,
        refreshUnreadCount,
        setUnreadCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setAccessToken, setSessionExpiredHandler } from '../services/apiClient.js';
import {
  loginWithPassword,
  logoutSession,
  registerAccount,
  restoreSession
} from '../services/authService.js';

const AuthContext = createContext(null);

export function AuthProvider({ children, skipInitialRestore = false }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [status, setStatus] = useState(skipInitialRestore ? 'unauthenticated' : 'loading');

  const clearPrivateState = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setPermissions([]);
    setStatus('unauthenticated');
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setSessionExpiredHandler(clearPrivateState);
    return () => setSessionExpiredHandler(null);
  }, [clearPrivateState]);

  useEffect(() => {
    if (skipInitialRestore) return undefined;
    let active = true;
    restoreSession()
      .then((session) => {
        if (!active) return;
        if (session?.accessToken && session?.user) {
          setUser(session.user);
          setPermissions(session.permissions || session.user.permissions || []);
          setStatus('authenticated');
        } else {
          setAccessToken(null);
          setStatus('unauthenticated');
        }
      })
      .catch(() => {
        if (!active) return;
        setAccessToken(null);
        setStatus('unauthenticated');
      });
    return () => {
      active = false;
    };
  }, [skipInitialRestore]);

  const applySession = useCallback((session) => {
    setUser(session.user);
    setPermissions(session.permissions || session.user?.permissions || []);
    setStatus('authenticated');
    return session;
  }, []);

  const login = useCallback(
    async (credentials) => {
      const session = await loginWithPassword(credentials);
      queryClient.clear();
      return applySession(session);
    },
    [applySession, queryClient]
  );

  const register = useCallback(
    async (payload) => {
      const session = await registerAccount(payload);
      queryClient.clear();
      return applySession(session);
    },
    [applySession, queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } finally {
      clearPrivateState();
    }
  }, [clearPrivateState]);

  const hasRole = useCallback(
    (allowedRoles = []) => {
      if (!user?.role) return false;
      return allowedRoles.length === 0 || allowedRoles.includes(user.role);
    },
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      permissions,
      status,
      isAuthenticated: status === 'authenticated' && Boolean(user),
      isLoading: status === 'loading',
      login,
      register,
      logout,
      hasRole
    }),
    [user, permissions, status, login, register, logout, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}

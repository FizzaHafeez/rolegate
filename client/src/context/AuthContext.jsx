import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';

const AuthContext = createContext(null);

/**
 * Session state has three values, and the difference matters: while `status` is
 * 'loading' no route renders anything, which is what prevents a flash of the
 * admin dashboard before the server has confirmed who the visitor is.
 */
export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);

  const boot = useCallback(async () => {
    try {
      await api.bootstrapCsrf();
    } catch {
      /* the API may be cold-starting; login will retry */
    }
    try {
      const { user: session } = await api.me();
      setUser(session);
      setStatus('authenticated');
    } catch {
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  const login = useCallback(async (credentials) => {
    const { user: session } = await api.login(credentials);
    setUser(session);
    setStatus('authenticated');
    return session;
  }, []);

  const register = useCallback(async (details) => {
    const { user: session } = await api.register(details);
    setUser(session);
    setStatus('authenticated');
    return session;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setStatus('anonymous');
      await api.bootstrapCsrf().catch(() => null);
    }
  }, []);

  /** Re-reads the session from the server after a change that may affect grants. */
  const refresh = useCallback(async () => {
    try {
      const { user: session } = await api.me();
      setUser(session);
      setStatus('authenticated');
    } catch {
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const value = useMemo(
    () => ({
      status,
      user,
      isAuthenticated: status === 'authenticated',
      can: (permission) => Boolean(user?.permissions?.includes(permission)),
      login,
      register,
      logout,
      refresh,
    }),
    [status, user, login, register, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

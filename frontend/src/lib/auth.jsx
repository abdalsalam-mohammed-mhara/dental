import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api';

const AuthContext = createContext(null);

/**
 * Session state comes from GET /me (user, account type, permissions, modules).
 * Permissions are used here only to hide UI; the server enforces every one of them.
 */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: tokenStore.get() ? 'loading' : 'guest', user: null, context: null });

  const loadMe = useCallback(async () => {
    try {
      const me = await api.get('/me');
      setState({ status: 'ready', user: me.user, context: me.context });
    } catch {
      tokenStore.clear();
      setState({ status: 'guest', user: null, context: null });
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setState({ status: 'guest', user: null, context: null }));
    if (tokenStore.get()) loadMe();
  }, [loadMe]);

  const login = useCallback(async (email, password, remember) => {
    const res = await api.post('/auth/login', { email, password, device_name: 'web' });
    tokenStore.set(res.token, remember);
    setState({ status: 'ready', user: res.user, context: res.context });
    return res;
  }, []);

  /** Patient portal: consume the one-time activation link, set the password, sign in. */
  const activatePortal = useCallback(async (token, password, password_confirmation) => {
    const res = await api.post('/auth/portal/activate', { token, password, password_confirmation });
    tokenStore.set(res.token, false);
    setState({ status: 'ready', user: res.user, context: res.context });
    return res;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* token may already be invalid */
    }
    tokenStore.clear();
    setState({ status: 'guest', user: null, context: null });
  }, []);

  const value = useMemo(() => {
    const perms = new Set(state.context?.permissions || []);
    return { ...state, login, activatePortal, logout, reload: loadMe, can: (p) => perms.has(p) };
  }, [state, login, activatePortal, logout, loadMe]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

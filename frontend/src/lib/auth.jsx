import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, branchStore, setUnauthorizedHandler, tokenStore } from './api';

const AuthContext = createContext(null);

/**
 * The app always works inside ONE branch: keep the stored one if it is still the user's,
 * else their default branch, else their first active branch.
 */
function validBranch(context) {
  const branches = context?.branches || [];
  if (!branches.length) {
    branchStore.set('');
    return '';
  }
  const stored = branchStore.get();
  const active = branches.filter((b) => b.is_active);
  const pick = branches.find((b) => String(b.id) === stored)
    || active.find((b) => b.id === context.home_branch_id)
    || active[0] || branches[0];
  branchStore.set(pick.id);
  return String(pick.id);
}

/**
 * Session state comes from GET /me (user, account type, permissions, modules).
 * Permissions are used here only to hide UI; the server enforces every one of them.
 */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: tokenStore.get() ? 'loading' : 'guest', user: null, context: null });
  const [branch, setBranchState] = useState(branchStore.get());

  const loadMe = useCallback(async () => {
    try {
      const me = await api.get('/me');
      setBranchState(validBranch(me.context));
      setState({ status: 'ready', user: me.user, context: me.context });
    } catch (error) {
      // Only a refused token signs out (api.js clears it on 401). A network cut or a server
      // problem keeps the session and offers to try again.
      setState((s) => (tokenStore.get() ? (s.status === 'ready' ? s : { status: 'error', user: null, context: null, error }) : { status: 'guest', user: null, context: null }));
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setState({ status: 'guest', user: null, context: null }));
    if (tokenStore.get()) loadMe();
  }, [loadMe]);

  const enter = useCallback((res, remember) => {
    tokenStore.set(res.token, remember);
    branchStore.set('');
    setBranchState(validBranch(res.context));
    setState({ status: 'ready', user: res.user, context: res.context });
    return res;
  }, []);

  const login = useCallback(async (email, password, remember) => {
    const res = await api.post('/auth/login', { email, password, device_name: 'web' });
    if (res.two_factor) return res; // { challenge }: the code comes next, through verifyCode
    return enter(res, remember);
  }, [enter]);

  const verifyCode = useCallback(async (challenge, code, remember) => enter(await api.post('/auth/two-factor', { challenge, code }), remember), [enter]);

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
    branchStore.set('');
    setBranchState('');
    setState({ status: 'guest', user: null, context: null });
  }, []);

  /** Switch the working branch. Every page (dashboard included) remounts and refetches for it. */
  const setBranch = useCallback((id) => {
    branchStore.set(id ? String(id) : '');
    setBranchState(id ? String(id) : '');
  }, []);

  const value = useMemo(() => {
    const perms = new Set(state.context?.permissions || []);
    const branches = state.context?.branches || [];
    const currentBranch = branches.find((b) => String(b.id) === branch) || null;
    return { ...state, login, verifyCode, activatePortal, logout, reload: loadMe, can: (p) => perms.has(p), branch, branches, currentBranch, setBranch };
  }, [state, login, verifyCode, activatePortal, logout, loadMe, branch, setBranch]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/**
 * Clinics with the reception desk (dental) issue invoices there only: every other "new invoice"
 * entry point sends the user to the desk instead.
 */
export function useDeskBilling() {
  const { can, context } = useContext(AuthContext);
  return can('invoices.create') && (context?.modules || []).includes('dental_chart');
}

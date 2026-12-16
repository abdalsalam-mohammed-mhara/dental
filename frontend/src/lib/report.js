import { api, tokenStore } from './api';

const sent = new Set();

/** Tells the platform about a crash in this browser, once per problem. Never throws. */
export function reportError(error, where) {
  try {
    const type = error?.name || 'Error';
    const message = String(error?.message || error || '').slice(0, 1000);
    const key = `${type}|${message}`;
    if (!message || sent.has(key) || sent.size > 10 || !tokenStore.get() || !import.meta.env.PROD) return;
    sent.add(key);
    const location = (String(error?.stack || '').split('\n').find((l) => /\.jsx?[:?]/.test(l)) || where || '').trim().slice(0, 500);
    api.post('/client-errors', { type, message, location, path: window.location.pathname }).catch(() => {});
  } catch {
    /* reporting must not break anything */
  }
}

export function installErrorReporting() {
  window.addEventListener('error', (e) => reportError(e.error || e.message, e.filename));
  // Refused API calls are shown to the user where they happen; only real crashes are reported.
  window.addEventListener('unhandledrejection', (e) => e.reason?.name !== 'AbortError' && e.reason?.status === undefined && reportError(e.reason));
}

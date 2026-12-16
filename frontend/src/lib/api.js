// Thin fetch wrapper for the Laravel API (/api/v1).
// The token lives in sessionStorage by default, or localStorage when the user ticks "remember me".
// Only the token is stored in the browser; all business data comes from the server.

const BASE = (import.meta.env.VITE_API_URL || '') + '/api/v1';
const TOKEN_KEY = 'mp_token';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `HTTP ${status}`);
    this.status = status;
    this.errors = body?.errors || {};
    this.code = body?.code;
    this.body = body;
  }

  /** First validation message for a field, if any. */
  field(name) {
    return this.errors?.[name]?.[0];
  }
}

export const tokenStore = {
  get: () => sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY),
  set(token, remember) {
    this.clear();
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  },
  clear() {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  },
};

// The branch the user is working in (a UI choice for this tab, not data). The server only
// accepts one of the user's own branches and answers 403 otherwise; empty = their default branch.
const BRANCH_KEY = 'mp_branch';
export const branchStore = {
  get: () => sessionStorage.getItem(BRANCH_KEY) || '',
  set: (id) => (id ? sessionStorage.setItem(BRANCH_KEY, String(id)) : sessionStorage.removeItem(BRANCH_KEY)),
};

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

function buildQuery(params) {
  if (!params) return '';
  const qs = new URLSearchParams();
  const add = (key, value) => {
    if (value === undefined || value === null || value === '') return;
    if (typeof value === 'object' && !Array.isArray(value)) {
      Object.entries(value).forEach(([k, v]) => add(`${key}[${k}]`, v));
    } else {
      qs.append(key, value);
    }
  };
  Object.entries(params).forEach(([k, v]) => add(k, v));
  const s = qs.toString();
  return s ? `?${s}` : '';
}

async function request(method, path, { body, params, blob } = {}) {
  const headers = { Accept: blob ? 'application/json, */*' : 'application/json', 'Accept-Language': document.documentElement.lang || 'ar' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  const branch = branchStore.get();
  if (branch) headers['X-Branch-Id'] = branch;
  const isForm = body instanceof FormData; // the browser sets the multipart boundary itself
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(BASE + path + buildQuery(params), {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { message: 'network' });
  }

  if (blob && res.ok) return res.blob();
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.status === 401) {
    tokenStore.clear();
    onUnauthorized();
  }
  if (res.status === 403 && data?.code === 'branch_forbidden' && branch) {
    // The branch was taken away from this user: fall back to their branches and start over.
    branchStore.set('');
    window.location.reload();
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  get: (path, params) => request('GET', path, { params }),
  /** A protected file (the token goes in a header, never in an address). */
  blob: (path, params) => request('GET', path, { params, blob: true }),
  post: (path, body) => request('POST', path, { body: body ?? {} }),
  patch: (path, body) => request('PATCH', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  delete: (path) => request('DELETE', path),
  /** multipart/form-data: { field: File | string } */
  upload: (path, fields) => {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => v !== null && v !== undefined && v !== '' && form.append(k, v));
    return request('POST', path, { body: form });
  },
};

/** Opens a protected file in a new tab. The tab is opened at once, or the browser would block it. */
export async function openFile(path, params) {
  const tab = window.open('', '_blank');
  try {
    const url = URL.createObjectURL(await api.blob(path, params));
    if (tab) tab.location.replace(url);
    else Object.assign(document.createElement('a'), { href: url, download: '' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

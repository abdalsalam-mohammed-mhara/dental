import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from './api';

/** Normalizes both Laravel paginator shapes (raw paginator and resource collection). */
function normalize(res) {
  if (!res) return { rows: [], meta: null };
  const meta = res.meta || (res.current_page ? res : null);
  return {
    rows: res.data || [],
    meta: meta ? { current_page: meta.current_page, last_page: meta.last_page, total: meta.total, per_page: meta.per_page } : null,
  };
}

/**
 * Server-side list with search / filters / sort / page kept in the URL, so lists are
 * linkable and survive refresh. Filters use keys like "filter.status".
 */
export function useList(path, defaults = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [state, setState] = useState({ rows: [], meta: null, loading: true, error: null });
  const reqId = useRef(0);

  const params = { ...defaults };
  searchParams.forEach((v, k) => (params[k] = v));

  const queryKey = JSON.stringify(params);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    const query = {};
    const filter = {};
    Object.entries(JSON.parse(queryKey)).forEach(([k, v]) => {
      if (k.startsWith('filter.')) filter[k.slice(7)] = v;
      else query[k] = v;
    });
    try {
      const res = await api.get(path, { ...query, filter });
      // raw: the whole response, for extra fields next to the page (totals, summaries).
      if (id === reqId.current) setState({ ...normalize(res), raw: res, loading: false, error: null });
    } catch (error) {
      if (id === reqId.current) setState((s) => ({ ...s, loading: false, error }));
    }
  }, [path, queryKey]);

  useEffect(() => {
    load();
  }, [load]);

  const setParam = useCallback(
    (key, value) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value === '' || value == null) next.delete(key);
          else next.set(key, value);
          if (key !== 'page') next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return { ...state, params, setParam, reload: load };
}

/** Simple GET with loading/error state. path = null means "not yet" (nothing is fetched). */
export function useResource(path, params) {
  const [state, setState] = useState({ data: null, loading: !!path, error: null });
  const key = JSON.stringify(params || {});

  const load = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      // Keys starting with "_" only force a reload (e.g. {_v: version}); they are not sent.
      const sent = Object.fromEntries(Object.entries(JSON.parse(key)).filter(([k]) => !k.startsWith('_')));
      const data = await api.get(path, sent);
      setState({ data, loading: false, error: null });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  }, [path, key]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, reload: load, setData: (fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })) };
}

/** Form state with server validation errors ("owner.email" style keys). */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const set = (key, value) => {
    setValues((v) => setPath(v, key, value));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const submit = async (fn) => {
    setSubmitting(true);
    setErrors({});
    try {
      return await fn(values);
    } catch (e) {
      if (e?.status === 422) setErrors(Object.fromEntries(Object.entries(e.errors || {}).map(([k, v]) => [k, v[0]])));
      throw e;
    } finally {
      setSubmitting(false);
    }
  };

  return { values, set, setValues, errors, setErrors, submitting, submit, reset: () => setValues(initial) };
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  const copy = { ...obj };
  let cur = copy;
  keys.slice(0, -1).forEach((k) => {
    cur[k] = { ...(cur[k] || {}) };
    cur = cur[k];
  });
  cur[keys.at(-1)] = value;
  return copy;
}

/** Converts '' to null for optional numeric fields before sending. */
export const nullable = (v) => (v === '' || v === undefined ? null : v);

/** Current time, refreshed every `ms` (live session timers). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Elapsed time "1:05:09" / "05:09" between an ISO start and now (or an ISO end). */
export function elapsed(startIso, endOrNow = Date.now()) {
  if (!startIso) return '—';
  const end = typeof endOrNow === 'string' ? new Date(endOrNow).getTime() : endOrNow;
  const s = Math.max(0, Math.floor((end - new Date(startIso).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

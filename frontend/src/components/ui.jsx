import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ChevronsUpDown, ArrowDown, ArrowUp, Inbox, Loader2, Search, X, XCircle } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useI18n } from '../lib/i18n';
import { ApiError } from '../lib/api';

export const cx = (...c) => c.filter(Boolean).join(' ');

// ---------------------------------------------------------------- buttons

const variants = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-brand-500 shadow-sm',
  secondary: 'bg-white text-brand-700 border border-brand-200 hover:bg-brand-50 hover:border-brand-300 focus-visible:ring-brand-400',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-500 shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100 focus-visible:ring-slate-400',
  'danger-ghost': 'text-rose-600 hover:bg-rose-50 focus-visible:ring-rose-400',
};

export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, className, children, disabled, ...props }) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 active:scale-[.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' ? 'h-8 px-3 text-sm' : size === 'icon' ? 'h-9 w-9' : 'h-10 px-4 text-sm',
        variants[variant],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- layout blocks

export function Card({ title, actions, className, bodyClassName, children }) {
  return (
    <section className={cx('rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md hover:shadow-slate-200/70', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
          <h2 className="flex items-center gap-2 font-semibold text-slate-800"><span className="h-4 w-1 rounded-full bg-brand-gradient" aria-hidden="true" />{title}</h2>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={cx('p-4 sm:p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

/** The icon of the current section (set by the layout from its nav), shown beside every page title. */
export const PageIconContext = createContext(null);

export function PageHeader({ title, subtitle, actions, back, icon }) {
  const contextIcon = useContext(PageIconContext);
  const Icon = icon || contextIcon;
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back}
        <div className="flex items-center gap-3">
          {Icon && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-brand-500/30 animate-pop sm:h-11 sm:w-11">
              <Icon className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{title}</h1>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const badgeTones = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  blue: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
};

export function Badge({ tone = 'slate', children, className }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap', badgeTones[tone], className)}>{children}</span>;
}

export function Spinner({ className }) {
  return <Loader2 className={cx('h-5 w-5 animate-spin text-brand-600', className)} />;
}

export function LoadingBlock() {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500">
      <Spinner /> {t('loading')}
    </div>
  );
}

export function EmptyState({ title, hint, action }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
      <div className="rounded-full bg-slate-100 p-3 text-slate-400"><Inbox className="h-6 w-6" /></div>
      <p className="font-medium text-slate-700">{title || t('empty')}</p>
      <p className="max-w-sm text-sm text-slate-500">{hint ?? t('empty_hint')}</p>
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <div className="rounded-full bg-rose-50 p-3 text-rose-500"><AlertTriangle className="h-6 w-6" /></div>
      <p className="text-sm text-slate-600">{errorMessage(error, t)}</p>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>{t('retry')}</Button>}
    </div>
  );
}

export function errorMessage(error, t) {
  if (error instanceof ApiError) {
    if (error.status === 0) return t('error_network');
    if (error.status === 403 && !error.body?.message) return t('error_forbidden');
    return error.message || t('error_generic');
  }
  return t('error_generic');
}

// ---------------------------------------------------------------- form controls

const inputBase =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 shadow-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 disabled:text-slate-500';

export function Field({ label, error, hint, required, children, className }) {
  return (
    <label className={cx('block', className)}>
      {label && (
        <span className="mb-1.5 block text-sm font-medium text-slate-700">
          {label} {required && <span className="text-rose-500">*</span>}
        </span>
      )}
      {children}
      {error ? <span className="mt-1 block text-xs text-rose-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, invalid, ...props }) {
  return <input className={cx(inputBase, 'h-10', invalid && 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20', className)} {...props} />;
}

export function Textarea({ className, ...props }) {
  return <textarea className={cx(inputBase, 'min-h-[90px] py-2', className)} {...props} />;
}

export function Select({ className, children, ...props }) {
  return (
    <select className={cx(inputBase, 'h-10 pe-8', className)} {...props}>
      {children}
    </select>
  );
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700', disabled && 'cursor-not-allowed opacity-60')}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 shrink-0 rounded-full transition', checked ? 'bg-brand-600' : 'bg-slate-300')}
      >
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'start-[18px]' : 'start-0.5')} />
      </button>
      {label}
    </label>
  );
}

export function Checkbox({ checked, onChange, label, disabled, hint }) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-2 text-sm text-slate-700', disabled && 'cursor-not-allowed opacity-60')}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand-600" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder, className }) {
  const { t } = useI18n();
  const [local, setLocal] = useState(value || '');
  useEffect(() => setLocal(value || ''), [value]);
  useEffect(() => {
    const id = setTimeout(() => local !== (value || '') && onChange(local), 350);
    return () => clearTimeout(id);
  }, [local]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cx('relative w-full sm:w-64', className)}>
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <Input className="ps-9" value={local} placeholder={placeholder || t('search')} onChange={(e) => setLocal(e.target.value)} />
    </div>
  );
}

// ---------------------------------------------------------------- modal

export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  const width = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' }[size];

  // Rendered at <body> level: a transformed/animated ancestor (page transitions) would otherwise
  // become the containing block of `position: fixed` and clip the dialog to the page area.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] animate-fade" onClick={onClose} />
      <div className={cx('relative flex max-h-[92dvh] w-full min-w-0 flex-col rounded-t-2xl bg-white shadow-xl animate-pop sm:rounded-2xl', width)}>
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label={t('close')}>
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 px-4 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-5">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- toasts & confirm

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const { t } = useI18n();

  const push = useCallback((message, tone = 'success') => {
    const id = Math.random();
    setToasts((ts) => [...ts, { id, message, tone }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4500);
  }, []);

  const confirm = useCallback(
    (message, { danger = false, confirmLabel } = {}) => new Promise((resolve) => setConfirmState({ message, danger, confirmLabel, resolve })),
    [],
  );
  const closeConfirm = (result) => {
    confirmState?.resolve(result);
    setConfirmState(null);
  };

  const api = useCallback(
    () => ({
      success: (m) => push(m, 'success'),
      error: (m) => push(m, 'error'),
      apiError: (e) => push(errorMessage(e, t), 'error'),
      confirm,
    }),
    [push, confirm, t],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:end-4 sm:w-[400px]">
        {toasts.map((x) => (
          <div key={x.id} className={cx('animate-toast pointer-events-auto flex items-start gap-2 rounded-xl px-4 py-3 text-sm shadow-lg ring-1', x.tone === 'error' ? 'bg-rose-50 text-rose-800 ring-rose-200' : 'bg-white text-slate-800 ring-slate-200')}>
            {x.tone === 'error' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />}
            <span>{x.message}</span>
          </div>
        ))}
      </div>
      <Modal
        open={!!confirmState}
        onClose={() => closeConfirm(false)}
        title={t('confirm')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => closeConfirm(false)}>{t('cancel')}</Button>
            <Button variant={confirmState?.danger ? 'danger' : 'primary'} onClick={() => closeConfirm(true)}>{confirmState?.confirmLabel || t('confirm')}</Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-600">{confirmState?.message}</p>
      </Modal>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext)();

// ---------------------------------------------------------------- table + pagination

/**
 * columns: [{ key, label, render?(row), sortable?, className? }]
 * On phones every row becomes a card (first column = its title), so nothing scrolls sideways.
 */
export function DataTable({ columns, rows, loading, error, onRetry, sort, onSort, onRowClick, empty, rowKey = 'id' }) {
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (loading && !rows?.length) return <LoadingBlock />;
  if (!rows?.length) return empty || <EmptyState />;

  const sortKey = sort?.replace(/^-/, '');
  const desc = sort?.startsWith('-');

  const cell = (c, row) => (c.render ? c.render(row) : row[c.key] ?? '—');
  const [head, ...rest] = columns;

  return (
    <>
    <ul className={cx('-mx-4 divide-y divide-slate-100 sm:hidden print:hidden', loading && 'opacity-60')}>
      {rows.map((row) => (
        <li key={row[rowKey]} onClick={onRowClick ? () => onRowClick(row) : undefined} className={cx('px-4 py-3 text-sm', onRowClick && 'cursor-pointer active:bg-brand-50/60')}>
          <div className="font-medium text-slate-900">{cell(head, row)}</div>
          <dl className="mt-1.5 space-y-1">
            {rest.filter((c) => c.label).map((c) => (
              <div key={c.key} className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-xs leading-5 text-slate-500">{c.label}</dt>
                <dd className="min-w-0 text-end">{cell(c, row)}</dd>
              </div>
            ))}
          </dl>
          {rest.filter((c) => !c.label).map((c) => <div key={c.key} className="mt-2">{cell(c, row)}</div>)}
        </li>
      ))}
    </ul>
    <div className={cx('scroll-thin -mx-5 hidden overflow-x-auto sm:block print:block', loading && 'opacity-60')}>
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-brand-100 bg-brand-50/80 text-start text-xs font-semibold uppercase tracking-wide text-brand-800">
            {columns.map((c) => (
              <th key={c.key} className={cx('px-4 py-2.5 text-start font-semibold first:ps-4 sm:first:ps-5 last:pe-4 sm:last:pe-5', c.className)}>
                {c.sortable && onSort ? (
                  <button className="inline-flex items-center gap-1 hover:text-slate-800" onClick={() => onSort(sortKey === c.key && !desc ? `-${c.key}` : c.key)}>
                    {c.label}
                    {sortKey === c.key ? desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row[rowKey]} onClick={onRowClick ? () => onRowClick(row) : undefined} className={cx('transition', onRowClick && 'cursor-pointer hover:bg-brand-50/40')}>
              {columns.map((c) => (
                <td key={c.key} className={cx('px-4 py-3 align-middle first:ps-4 sm:first:ps-5 last:pe-4 sm:last:pe-5', c.className)}>
                  {cell(c, row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

export function Pagination({ meta, onPage }) {
  const { t, fmtNumber, dir } = useI18n();
  if (!meta || meta.last_page <= 1) return meta?.total ? <p className="mt-4 text-xs text-slate-500">{t('total_records', { total: fmtNumber(meta.total) })}</p> : null;
  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft;
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      <span className="text-xs text-slate-500">
        {t('total_records', { total: fmtNumber(meta.total) })} · {t('page_of', { page: meta.current_page, last: meta.last_page })}
      </span>
      <div className="flex gap-1">
        <Button variant="secondary" size="sm" icon={Prev} disabled={meta.current_page <= 1} onClick={() => onPage(meta.current_page - 1)}>{t('prev')}</Button>
        <Button variant="secondary" size="sm" disabled={meta.current_page >= meta.last_page} onClick={() => onPage(meta.current_page + 1)}>
          {t('next')} <Next className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="scroll-thin -mx-1 mb-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 px-1">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          onClick={() => onChange(tab.value)}
          className={cx('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition', value === tab.value ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}
        >
          {tab.label}
          {tab.count != null && <span className="ms-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function useOutsideClick(onOutside) {
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => ref.current && !ref.current.contains(e.target) && onOutside();
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onOutside]);
  return ref;
}

export function DefinitionList({ items }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.filter(Boolean).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="mt-0.5 truncate text-sm font-medium text-slate-800">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, UserRound, X } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { patientName } from '../lib/org';
import { Badge, Input, Spinner, cx, errorMessage } from './ui';

const APPT_TONES = { scheduled: 'blue', confirmed: 'brand', arrived: 'violet', in_progress: 'amber', completed: 'green', cancelled: 'slate', no_show: 'red' };

export function AppointmentStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={APPT_TONES[status]}>{t(`as_${status}`)}</Badge>;
}

export function InvoiceStatusBadge({ status, invoice }) {
  const { t } = useI18n();
  // The patient paid his part; the rest is an insurance claim still open.
  if (invoice && ['unpaid', 'partial'].includes(status) && Number(invoice.patient_balance) <= 0 && Number(invoice.insurance_due) > 0) {
    return <Badge tone="blue">{t('is_waiting_insurance')}</Badge>;
  }
  const tone = { unpaid: 'red', partial: 'amber', paid: 'green', void: 'slate' }[status];
  return <Badge tone={tone}>{t(`is_${status}`)}</Badge>;
}

export function PaymentStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={status === 'valid' ? 'green' : 'slate'}>{t(`ps_${status}`)}</Badge>;
}

/**
 * Search-as-you-type patient selector. value is a patient object (or null).
 * Results come from the server (GET /patients?search=), never from a local cache.
 * The result list is rendered on <body> (fixed, under the input) so a dialog's scrolling body
 * cannot clip it. A failed search shows its reason instead of "no patients".
 */
export function PatientPicker({ value, onChange, invalid, autoFocus, disabled }) {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ rows: [], loading: false, error: null });
  const [rect, setRect] = useState(null);
  const reqId = useRef(0);
  const ref = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !ref.current?.contains(e.target) && !listRef.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Keep the floating list under the input while the page or a dialog scrolls.
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const place = () => setRect(ref.current?.getBoundingClientRect() ?? null);
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = ++reqId.current;
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, loading: true }));
      try {
        const res = await api.get('/patients', { search: q, per_page: 8, sort: '-created_at' });
        if (id === reqId.current) setState({ rows: res.data, loading: false, error: null });
      } catch (e) {
        if (id === reqId.current) setState({ rows: [], loading: false, error: e });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, open]);

  if (value) {
    return (
      <div className={cx('flex h-10 items-center justify-between gap-2 rounded-lg border bg-slate-50 px-3 text-sm', invalid ? 'border-rose-400' : 'border-slate-300')}>
        <span className="flex min-w-0 items-center gap-2">
          <UserRound className="h-4 w-4 shrink-0 text-slate-400" />
          <span className="truncate font-medium text-slate-800">{patientName(value)}</span>
          <span className="num shrink-0 text-xs text-slate-500">{value.file_number}</span>
        </span>
        {!disabled && (
          <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600" onClick={() => onChange(null)} aria-label={t('clear')}>
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={ref} className="relative">
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <Input className="ps-9" invalid={invalid} autoFocus={autoFocus} value={q} placeholder={t('patient_search')} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {open && rect && createPortal(
        <div ref={listRef} style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: rect.width }}
          className="z-[70] max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl animate-fade">
          {state.loading && !state.rows.length ? (
            <div className="flex justify-center py-4"><Spinner /></div>
          ) : state.error ? (
            <p className="px-3 py-3 text-sm text-rose-600">{errorMessage(state.error, t)}</p>
          ) : !state.rows.length ? (
            <p className="px-3 py-3 text-sm text-slate-500">{t('patient_none')}</p>
          ) : (
            state.rows.map((p) => (
              <button type="button" key={p.id} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-brand-50" onClick={() => { onChange(p); setOpen(false); setQ(''); }}>
                <span className="truncate font-medium text-slate-800">{patientName(p)}</span>
                <span className="num shrink-0 text-xs text-slate-500">{p.file_number}{p.phone ? ` · ${p.phone}` : ''}</span>
              </button>
            ))
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Printed-document header: logo, name and contact details from the organization's settings. */
export function OrgLetterhead({ org, children }) {
  const { t } = useI18n();
  return (
    <div className="flex items-start gap-3">
      {org?.logo_url && <img src={org.logo_url} alt="" className="h-14 w-auto max-w-[9rem] object-contain" />}
      <div className="min-w-0">
        <p className="text-lg font-bold text-slate-900">{org?.name}</p>
        {(org?.phone || org?.address) && <p className="text-xs text-slate-500">{[org.address, org.phone && <span key="p" className="num">{org.phone}</span>].filter(Boolean).reduce((a, b) => [a, ' · ', b])}</p>}
        {org?.tax_number && <p className="text-xs text-slate-500">{t('tax_number')}: <span className="num">{org.tax_number}</span></p>}
        {children}
      </div>
    </div>
  );
}

/** Printed-document footer text from the organization's settings. */
export function OrgFooter({ org }) {
  if (!org?.invoice_footer) return null;
  return <p className="mt-6 whitespace-pre-line border-t border-slate-100 pt-3 text-center text-xs leading-5 text-slate-500">{org.invoice_footer}</p>;
}

const ORDER_TONES = { sent: 'amber', billed: 'green', cancelled: 'slate' };

/** Doctor work order: sent to the desk → billed (invoice) or cancelled. */
export function VisitOrderStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={ORDER_TONES[status]}>{t(`wf_os_${status}`)}</Badge>;
}

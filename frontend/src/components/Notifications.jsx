import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell, CalendarClock, CheckCheck, ClipboardCheck, ReceiptText, Repeat2, Timer } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useOrg } from '../lib/org';
import { cx } from './ui';

const ICONS = {
  'appointment.booked': CalendarClock,
  'appointment.rescheduled': CalendarClock,
  'appointment.cancelled': CalendarClock,
  'visit_order.sent': ClipboardCheck,
  'session.finished': Timer,
  'invoice.transferred': Repeat2,
};
const POLL_MS = 30000;

/**
 * The header bell: the signed-in staff member's own notifications (bookings for doctors, work
 * orders and finished sessions for the desk, transferred invoices…). Polled every 30 s while
 * the tab is visible; clicking one marks it read and opens its page.
 */
export default function NotificationBell() {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ data: [], unread: 0 });
  const [ring, setRing] = useState(false);
  const last = useRef(0);
  const ref = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/notifications');
      setState({ data: res.data, unread: res.unread });
      if (res.unread > last.current) {
        setRing(true);
        setTimeout(() => setRing(false), 1200);
      }
      last.current = res.unread;
    } catch {
      // A failed poll is retried on the next tick.
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const openOne = async (n) => {
    setOpen(false);
    if (!n.read_at) {
      setState((s) => ({ data: s.data.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)), unread: Math.max(0, s.unread - 1) }));
      last.current = Math.max(0, last.current - 1);
      api.post(`/notifications/${n.id}/read`).catch(() => {});
    }
    if (n.link) navigate(n.link);
  };
  const readAll = async () => {
    await api.post('/notifications/read-all').catch(() => {});
    last.current = 0;
    load();
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => { setOpen((o) => !o); if (!open) load(); }} aria-haspopup="menu" aria-expanded={open}
        className="relative rounded-lg p-2 text-white/90 hover:bg-white/15 hover:text-white" title={t('wf_notifications')} aria-label={t('wf_notifications')}>
        <Bell className={cx('h-5 w-5', ring && 'animate-bounce')} />
        {state.unread > 0 && (
          <span className="num absolute -top-0.5 -end-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white ring-2 ring-white/70">{state.unread > 99 ? '99+' : state.unread}</span>
        )}
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-full z-50 mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xl animate-pop">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold">{t('wf_notifications')}</p>
            {state.unread > 0 && (
              <button type="button" onClick={readAll} className="flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"><CheckCheck className="h-3.5 w-3.5" />{t('wf_notif_read_all')}</button>
            )}
          </div>
          <ul className="scroll-thin max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {state.data.length ? state.data.map((n) => {
              const Icon = ICONS[n.type] || ReceiptText;
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => openOne(n)} className={cx('flex w-full items-start gap-3 px-4 py-3 text-start transition hover:bg-slate-50', !n.read_at && 'bg-brand-50/60')}>
                    <span className={cx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', n.read_at ? 'bg-slate-100 text-slate-500' : 'bg-brand-gradient text-white')}><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className={cx('truncate text-sm', n.read_at ? 'text-slate-700' : 'font-semibold text-slate-900')}>{n.title}</span>
                        {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-500" aria-label={t('wf_notif_unread')} />}
                      </span>
                      {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">{n.body}</span>}
                      <span className="num mt-1 block text-[11px] text-slate-400">{dateTime(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              );
            }) : <li className="px-4 py-10 text-center text-sm text-slate-500">{t('wf_notif_none')}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

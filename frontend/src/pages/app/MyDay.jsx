import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CalendarCheck2, CheckCircle2, ClipboardList, ClipboardPen, Clock, FolderOpen, Hourglass, Play, RefreshCw, Square, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, cx, useToast } from '../../components/ui';
import { AppointmentStatusBadge, VisitOrderStatusBadge } from '../../components/tenant';
import { SessionTimer, sheetLink, useSessionActions } from '../../components/session';
import { TeethChips } from '../../components/teeth';

const STARTABLE = ['scheduled', 'confirmed', 'arrived'];

/**
 * «يومي» — the doctor's working day: today's own appointments with start / finish and a live
 * timer, the patient in the chair, and the work orders sent to the desk (and whether billed).
 */
export default function MyDay() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { ymd, time, dayLabel, money, dateTime } = useOrg();
  const navigate = useNavigate();
  const today = ymd();
  const appts = useResource('/appointments', { from: today, to: today, sort: 'starts_at', per_page: 100, filter: { doctor_id: user?.id } });
  const orders = useResource('/visit-orders', { from: today, to: today, per_page: 50, filter: { doctor_id: user?.id } });
  const reload = () => {
    appts.reload();
    orders.reload();
  };
  const { start, finish } = useSessionActions(reload);
  const [cancelling, setCancelling] = useState(null);

  const rows = appts.data?.data || [];
  const live = rows.filter((a) => a.status === 'in_progress');
  const count = (s) => rows.filter((a) => [].concat(s).includes(a.status)).length;
  const orderRows = orders.data?.data || [];
  const orderTotal = (o) => o.items.reduce((s, i) => s + Number(i.unit_price) * Number(i.quantity), 0);

  const stats = [
    { label: t('wf_md_total'), value: rows.filter((a) => !['cancelled', 'no_show'].includes(a.status)).length, icon: CalendarCheck2, tone: 'from-brand-500 to-brand-600' },
    { label: t('wf_md_waiting'), value: count(['scheduled', 'confirmed', 'arrived']), icon: Hourglass, tone: 'from-sky-500 to-sky-600' },
    { label: t('wf_md_in_progress'), value: live.length, icon: Clock, tone: 'from-amber-500 to-amber-600' },
    { label: t('wf_md_done'), value: count('completed'), icon: CheckCircle2, tone: 'from-emerald-500 to-emerald-600' },
    { label: t('wf_md_orders'), value: orderRows.filter((o) => o.status !== 'cancelled').length, icon: ClipboardList, tone: 'from-violet-500 to-violet-600' },
  ];

  return (
    <>
      <PageHeader title={t('wf_nav_my_day')} subtitle={dayLabel(today)} actions={<Button variant="secondary" icon={RefreshCw} onClick={reload}>{t('wf_refresh')}</Button>} />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow', s.tone)}><s.icon className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="num text-xl font-bold text-slate-900">{s.value}</p>
              <p className="truncate text-xs text-slate-500">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {live.map((a) => (
        <div key={a.id} className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-gradient-to-l from-amber-50 to-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-amber-700">{t('wf_md_in_chair')}</p>
            <p className="truncate text-lg font-bold text-slate-900">{patientName(a.patient)} <span className="num text-xs font-normal text-slate-500">{a.patient?.file_number}</span></p>
            <p className="text-sm text-slate-500">{a.service?.name || t('wf_md_no_service')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SessionTimer appointment={a} big />
            <Button variant="secondary" icon={FolderOpen} onClick={() => navigate(`/app/patients/${a.patient_id}`)}>{t('wf_open_file')}</Button>
            <Button variant="danger" icon={Square} onClick={() => finish(a)}>{t('wf_finish_session')}</Button>
          </div>
        </div>
      ))}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card title={t('wf_md_schedule')}>
          {appts.error ? <ErrorState error={appts.error} onRetry={appts.reload} /> : appts.loading && !appts.data ? <LoadingBlock /> : !rows.length ? (
            <EmptyState title={t('wf_md_none')} hint={t('wf_md_none_hint')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {rows.map((a) => {
                const order = a.visit_order;
                return (
                  <li key={a.id} className={cx('flex flex-col gap-2 py-3 sm:flex-row sm:items-center', ['cancelled', 'no_show'].includes(a.status) && 'opacity-60')}>
                    <span className="num w-14 shrink-0 text-lg font-bold text-slate-900">{time(a.starts_at)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/app/patients/${a.patient_id}`} className="truncate font-semibold text-slate-900 hover:text-brand-700">{patientName(a.patient)}</Link>
                        <AppointmentStatusBadge status={a.status} />
                        <SessionTimer appointment={a} />
                        {order && <VisitOrderStatusBadge status={order.status} />}
                      </div>
                      <p className="truncate text-xs text-slate-500">{[a.service?.name, a.patient?.phone].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {STARTABLE.includes(a.status) && <Button size="sm" icon={Play} onClick={() => start(a)}>{t('wf_start_session')}</Button>}
                      {a.status === 'in_progress' && <Button size="sm" variant="danger" icon={Square} onClick={() => finish(a)}>{t('wf_finish_session')}</Button>}
                      {a.status === 'completed' && !order && <Button size="sm" variant="secondary" icon={ClipboardPen} onClick={() => navigate(sheetLink(a))}>{t('wf_record_visit')}</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={t('wf_md_sent_orders')} actions={<Button size="sm" variant="ghost" icon={ClipboardPen} onClick={() => navigate('/app/visit-orders/new')}>{t('wf_new_order')}</Button>}>
          {orders.error ? <ErrorState error={orders.error} onRetry={orders.reload} /> : orders.loading && !orders.data ? <LoadingBlock /> : !orderRows.length ? (
            <EmptyState title={t('wf_md_no_orders')} hint={t('wf_md_no_orders_hint')} />
          ) : (
            <ul className="space-y-2">
              {orderRows.map((o) => (
                <li key={o.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-slate-900">{patientName(o.patient)}</p>
                    <VisitOrderStatusBadge status={o.status} />
                  </div>
                  <ul className="mt-1.5 space-y-1">
                    {o.items.map((i) => (
                      <li key={i.id} className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
                        <span className="flex flex-wrap items-center gap-1">{i.description}{i.kind === 'product' && <Badge tone="amber">× {Number(i.quantity)}</Badge>} <TeethChips teeth={i.teeth} /></span>
                        <span className="num">{money(Number(i.unit_price) * Number(i.quantity))}</span>
                      </li>
                    ))}
                  </ul>
                  {o.work_done && <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">{o.work_done}</p>}
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                    <span className="num text-slate-400">{dateTime(o.created_at)}</span>
                    <span className="flex items-center gap-2">
                      <b className="num text-slate-800">{money(orderTotal(o))}</b>
                      {o.status === 'sent' && <button type="button" onClick={() => setCancelling(o)} className="flex items-center gap-0.5 text-rose-600 hover:underline"><XCircle className="h-3.5 w-3.5" />{t('cancel')}</button>}
                      {o.invoice && <span className="num text-emerald-700">{o.invoice.number}</span>}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <CancelOrderModal order={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); reload(); }} />
    </>
  );
}

export function CancelOrderModal({ order, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api.post(`/visit-orders/${order.id}/cancel`, { reason: reason.trim() });
      toast.success(t('wf_order_cancelled'));
      setReason('');
      onDone();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!order} onClose={onClose} size="sm" title={t('wf_cancel_order')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('back')}</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={go}>{t('wf_cancel_order')}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{order && patientName(order.patient)}</p>
      <Field label={t('cancel_reason')} required><Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

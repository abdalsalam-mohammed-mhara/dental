import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CalendarClock, CalendarPlus, Check, ChevronLeft, ChevronRight, CircleSlash, ClipboardPen, DoorOpen, FilePlus2, MessageCircle, Play, Square, UserX, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth, useDeskBilling } from '../../lib/auth';
import { patientName, shiftDay, useOrg } from '../../lib/org';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Select, cx, useToast } from '../../components/ui';
import { AppointmentStatusBadge, VisitOrderStatusBadge } from '../../components/tenant';
import { SessionTimer, sheetLink, useSessionActions } from '../../components/session';
import AppointmentFormModal from './AppointmentForm';

// Mirrors Appointment::TRANSITIONS on the server (which re-checks every change).
const NEXT = {
  scheduled: ['confirmed', 'arrived', 'no_show', 'cancelled'],
  confirmed: ['arrived', 'no_show', 'cancelled'],
  arrived: ['in_progress', 'completed', 'cancelled'],
  in_progress: ['completed'],
};
const ACTION = {
  confirmed: { icon: Check, label: 'act_confirm' },
  arrived: { icon: DoorOpen, label: 'act_arrived' },
  in_progress: { icon: Play, label: 'wf_start_session' },
  completed: { icon: Square, label: 'wf_finish_session' },
  no_show: { icon: UserX, label: 'act_no_show', danger: true },
  cancelled: { icon: XCircle, label: 'act_cancel', danger: true },
};
const DOCTOR_STEPS = ['in_progress', 'completed'];
const STATUSES = ['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show'];

export default function Appointments() {
  const { t, dir } = useI18n();
  const { can, user } = useAuth();
  const desk = useDeskBilling();
  const toast = useToast();
  const navigate = useNavigate();
  const { ymd, time, dayLabel } = useOrg();
  const [sp, setSp] = useSearchParams();
  const manage = can('appointments.manage');

  const day = sp.get('date') || ymd();
  const doctorId = sp.get('doctor') || '';
  const status = sp.get('status') || '';
  const setQ = (patch) => setSp((p) => {
    const n = new URLSearchParams(p);
    Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k)));
    return n;
  }, { replace: true });

  const list = useResource('/appointments', { from: day, to: day, sort: 'starts_at', per_page: 100, filter: { doctor_id: doctorId, status } });
  const doctors = useResource(manage ? '/doctors' : null);
  const [editing, setEditing] = useState(null); // null | 'new' | appointment
  const [cancelling, setCancelling] = useState(null);

  const rows = list.data?.data || [];
  const counts = rows.reduce((m, a) => ({ ...m, [a.status]: (m[a.status] || 0) + 1 }), {});

  const session = useSessionActions(() => list.reload());
  const change = async (a, next, reason) => {
    // Starting / finishing a session runs the timer (and notifies the desk on finish).
    if (next === 'in_progress') return session.start(a);
    if (next === 'completed' && a.status === 'in_progress') return session.finish(a);
    try {
      await api.post(`/appointments/${a.id}/status`, { status: next, reason });
      toast.success(t('saved'));
      list.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };

  // Opens WhatsApp with the message written; the desk presses send. The tab opens first (pop-up blockers).
  const remind = async (a) => {
    const tab = window.open('', '_blank');
    try {
      const { whatsapp_url: url } = (await api.get(`/appointments/${a.id}/reminder-text`)).data;
      if (!url) throw new Error('phone');
      if (tab) {
        tab.opener = null;
        tab.location.replace(url);
      } else window.location.assign(url);
    } catch (e) {
      tab?.close();
      if (e.message === 'phone') toast.error(t('rm_no_phone'));
      else toast.apiError(e);
    }
  };

  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft;
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const isToday = day === ymd();

  return (
    <>
      <PageHeader
        title={t('tnav_appointments')}
        subtitle={manage ? null : t('appts_own_only')}
        actions={manage && <Button icon={CalendarPlus} onClick={() => setEditing('new')}>{t('appt_new')}</Button>}
      />

      <Card bodyClassName="p-3 sm:p-4" className="mb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="icon" variant="secondary" icon={Prev} onClick={() => setQ({ date: shiftDay(day, -1) })} aria-label={t('prev_day')} title={t('prev_day')} />
            <Button size="sm" variant={isToday ? 'primary' : 'secondary'} onClick={() => setQ({ date: '' })}>{t('today')}</Button>
            <Button size="icon" variant="secondary" icon={Next} onClick={() => setQ({ date: shiftDay(day, 1) })} aria-label={t('next_day')} title={t('next_day')} />
            <Input type="date" dir="ltr" className="h-9 w-40" value={day} onChange={(e) => e.target.value && setQ({ date: e.target.value })} aria-label={t('date')} />
            <span className="text-sm font-semibold text-slate-800">{dayLabel(day)}</span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            {manage && (
              <Select className="h-9 sm:w-48" value={doctorId} onChange={(e) => setQ({ doctor: e.target.value })} aria-label={t('doctor')}>
                <option value="">{t('doctor')}: {t('all')}</option>
                {doctors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            )}
            <Select className="h-9 sm:w-44" value={status} onChange={(e) => setQ({ status: e.target.value })} aria-label={t('status')}>
              <option value="">{t('status')}: {t('all')}</option>
              {STATUSES.map((s) => <option key={s} value={s}>{t(`as_${s}`)}</option>)}
            </Select>
          </div>
        </div>
        {rows.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span>{t('total')}: <b className="num text-slate-800">{rows.length}</b></span>
            {STATUSES.filter((s) => counts[s]).map((s) => <span key={s}>{t(`as_${s}`)}: <b className="num text-slate-800">{counts[s]}</b></span>)}
          </div>
        )}
      </Card>

      {list.error ? (
        <Card><ErrorState error={list.error} onRetry={list.reload} /></Card>
      ) : list.loading && !list.data ? (
        <LoadingBlock />
      ) : !rows.length ? (
        <Card>
          <EmptyState
            title={t('appts_none_day')}
            hint={manage ? t('appts_none_day_hint') : ''}
            action={manage && <Button size="sm" className="mt-2" icon={CalendarPlus} onClick={() => setEditing('new')}>{t('appt_new')}</Button>}
          />
        </Card>
      ) : (
        <ul className={cx('space-y-2', list.loading && 'opacity-60')}>
          {rows.map((a) => {
            const released = ['cancelled', 'no_show'].includes(a.status);
            let actions = (NEXT[a.status] || []).filter((s) => manage || DOCTOR_STEPS.includes(s));
            // The doctor starts the session straight from a booking (the server marks the arrival too).
            if (a.doctor_id === user?.id && ['scheduled', 'confirmed'].includes(a.status)) actions = ['in_progress', ...actions];
            return (
              <li key={a.id} className={cx('rounded-xl border bg-white p-3 shadow-sm sm:p-4', released ? 'border-slate-200 opacity-70' : 'border-slate-200')}>
                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                  <div className="flex items-center gap-3 md:w-32 md:shrink-0 md:flex-col md:items-start md:gap-0">
                    <span className="num text-lg font-bold text-slate-900">{time(a.starts_at)}</span>
                    <span className="num text-xs text-slate-500">{t('until')} {time(a.ends_at)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/app/patients/${a.patient?.id}`} className="truncate font-semibold text-slate-900 hover:text-brand-700">{patientName(a.patient)}</Link>
                      <span className="num text-xs text-slate-400">{a.patient?.file_number}</span>
                      <AppointmentStatusBadge status={a.status} />
                      {a.source === 'portal' && <Badge tone="violet">{t('appt_portal')}</Badge>}
                      <SessionTimer appointment={a} />
                      {a.visit_order && <VisitOrderStatusBadge status={a.visit_order.status} />}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-slate-500">
                      {[a.doctor?.name, a.service?.name, a.patient?.phone && <span key="ph" className="num">{a.patient.phone}</span>].filter(Boolean).reduce((acc, x, i) => (i ? [...acc, ' · ', x] : [x]), [])}
                    </p>
                    {(a.notes || a.cancellation_reason) && <p className="mt-1 truncate text-xs text-slate-500">{a.cancellation_reason || a.notes}</p>}
                  </div>
                  <div className="flex flex-wrap gap-1.5 md:justify-end">
                    {actions.map((s) => {
                      // Without a running session, "completed" just closes the visit (no timer).
                      const A = s === 'completed' && a.status !== 'in_progress' ? { icon: Check, label: 'act_complete' } : ACTION[s];
                      return (
                        <Button key={s} size="sm" variant={A.danger ? 'danger-ghost' : s === actions[0] ? 'primary' : 'secondary'} icon={A.icon} onClick={() => (s === 'cancelled' ? setCancelling(a) : change(a, s))}>
                          {t(A.label)}
                        </Button>
                      );
                    })}
                    {a.status === 'completed' && !a.visit_order && a.doctor_id === user?.id && can('medical_records.write') && (
                      <Button size="sm" variant="secondary" icon={ClipboardPen} onClick={() => navigate(sheetLink(a))}>{t('wf_record_visit')}</Button>
                    )}
                    {manage && ['scheduled', 'confirmed'].includes(a.status) && (
                      <Button size="sm" variant="ghost" icon={CalendarClock} onClick={() => setEditing(a)}>{t('appt_reschedule')}</Button>
                    )}
                    {manage && ['scheduled', 'confirmed'].includes(a.status) && a.patient?.phone && (
                      <Button size="sm" variant="ghost" icon={MessageCircle} title={t('rm_whatsapp')} aria-label={t('rm_whatsapp')} onClick={() => remind(a)} />
                    )}
                    {can('invoices.create') && ['arrived', 'in_progress', 'completed'].includes(a.status) && (
                      <Button size="sm" variant="ghost" icon={FilePlus2} onClick={() => navigate(`/app/${desk ? 'reception' : 'invoices/new'}?patient=${a.patient_id}&appointment=${a.id}`)}>{t('invoice_new')}</Button>
                    )}
                    {released && <CircleSlash className="h-4 w-4 text-slate-300" />}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <AppointmentFormModal
        open={!!editing || sp.get('new') === '1'}
        appointment={editing && editing !== 'new' ? editing : null}
        defaults={{ date: day >= ymd() ? day : ymd(), doctor_id: doctorId }}
        onClose={() => { setEditing(null); setQ({ new: '' }); }}
        onSaved={(a) => { setEditing(null); setQ({ new: '', date: ymd(a.starts_at) }); list.reload(); }}
      />
      <CancelModal appointment={cancelling} onClose={() => setCancelling(null)} onConfirm={async (reason) => { await change(cancelling, 'cancelled', reason); setCancelling(null); }} />
    </>
  );
}

function CancelModal({ appointment, onClose, onConfirm }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open={!!appointment}
      onClose={onClose}
      size="sm"
      title={t('act_cancel')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('back')}</Button>
          <Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={async () => { setBusy(true); await onConfirm(reason.trim()); setBusy(false); setReason(''); }}>{t('act_cancel')}</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">{appointment && `${patientName(appointment.patient)} — ${appointment.doctor?.name}`}</p>
      <Field label={t('cancel_reason')} required>
        <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Modal>
  );
}

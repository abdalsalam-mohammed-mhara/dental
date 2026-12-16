import { useNavigate } from 'react-router';
import { Timer } from 'lucide-react';
import { api } from '../lib/api';
import { elapsed, useNow } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { cx, useToast } from './ui';

/** Live session timer (from started_at; frozen at finished_at). */
export function SessionTimer({ appointment, className, big }) {
  const { t } = useI18n();
  const running = appointment.status === 'in_progress' && !appointment.finished_at;
  const now = useNow(running ? 1000 : 60000);
  if (!appointment.started_at) return null;
  return (
    <span title={t('wf_session_time')} className={cx('num inline-flex items-center gap-1 rounded-full font-semibold ring-1',
      running ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-slate-50 text-slate-600 ring-slate-200',
      big ? 'px-3 py-1 text-lg' : 'px-2 py-0.5 text-xs', className)}>
      <Timer className={cx(big ? 'h-5 w-5' : 'h-3.5 w-3.5', running && 'animate-pulse')} />
      {elapsed(appointment.started_at, appointment.finished_at || now)}
    </span>
  );
}

/**
 * Start / finish a session. Finishing opens the session sheet (patient file + what was done and
 * given), from which the doctor sends the work order to the desk.
 */
export function useSessionActions(onChanged) {
  const { t } = useI18n();
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const start = async (a) => {
    try {
      await api.post(`/appointments/${a.id}/start`);
      toast.success(t('wf_session_started'));
      onChanged?.();
    } catch (e) {
      toast.apiError(e);
    }
  };
  const finish = async (a) => {
    try {
      await api.post(`/appointments/${a.id}/finish`);
      toast.success(t('wf_session_finished'));
      onChanged?.();
      if (a.doctor_id === user?.id && can('medical_records.write')) navigate(sheetLink(a));
    } catch (e) {
      toast.apiError(e);
    }
  };
  return { start, finish };
}

export const sheetLink = (a) => `/app/visit-orders/new?patient=${a.patient_id || a.patient?.id}&appointment=${a.id}`;

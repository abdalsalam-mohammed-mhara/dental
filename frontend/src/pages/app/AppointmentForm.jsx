import { useEffect, useMemo } from 'react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useOrg } from '../../lib/org';
import { Button, Field, Input, Modal, Select, Spinner, Textarea, cx, useToast } from '../../components/ui';
import { PatientPicker } from '../../components/tenant';

/**
 * Book (appointment = null) or reschedule an appointment.
 * Times typed here are clinic wall-clock time; the API reads "YYYY-MM-DD HH:mm" in the
 * organization's timezone, and refuses overlaps for the doctor and for the patient.
 */
export default function AppointmentFormModal({ open, appointment, patient, defaults, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const { ymd, time } = useOrg();
  const doctors = useResource(open ? '/doctors' : null);
  const services = useResource(open ? '/services' : null, { filter: { is_active: 1 }, per_page: 100 });
  const form = useForm({});
  const v = form.values;

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues(
      appointment
        ? {
            patient: appointment.patient, doctor_id: String(appointment.doctor_id), service_id: appointment.service_id ? String(appointment.service_id) : '',
            date: ymd(appointment.starts_at), time: time(appointment.starts_at),
            duration_minutes: String(Math.round((new Date(appointment.ends_at) - new Date(appointment.starts_at)) / 60000)), notes: appointment.notes || '',
          }
        : { patient: patient || null, doctor_id: defaults?.doctor_id ? String(defaults.doctor_id) : '', service_id: '', date: defaults?.date || ymd(), time: '', duration_minutes: '30', notes: '' },
    );
  }, [open, appointment, patient]); // eslint-disable-line react-hooks/exhaustive-deps

  const slotMinutes = Math.min(Math.max(Number(v.duration_minutes) || 30, 5), 240);
  const availability = useResource(open && v.doctor_id && v.date ? '/appointments/availability' : null, { doctor_id: v.doctor_id, date: v.date, slot_minutes: slotMinutes });

  const serviceList = useMemo(() => services.data?.data || [], [services.data]);
  const pickService = (id) => {
    form.set('service_id', id);
    const s = serviceList.find((x) => String(x.id) === id);
    if (s?.duration_minutes) form.set('duration_minutes', String(s.duration_minutes));
  };

  const submit = async () => {
    if (!v.time) {
      form.setErrors({ starts_at: t('appt_pick_time') });
      return;
    }
    const body = {
      doctor_id: Number(v.doctor_id) || null,
      service_id: v.service_id ? Number(v.service_id) : null,
      starts_at: `${v.date} ${v.time}`,
      duration_minutes: Number(v.duration_minutes) || null,
      notes: v.notes || null,
    };
    if (!appointment) body.patient_id = v.patient?.id;
    try {
      const res = await form.submit(() => (appointment ? api.patch(`/appointments/${appointment.id}`, body) : api.post('/appointments', body)));
      toast.success(appointment ? t('appt_rescheduled') : t('appt_booked'));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  const slots = availability.data?.free_slots || [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={appointment ? t('appt_reschedule') : t('appt_new')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{appointment ? t('save') : t('appt_book')}</Button></>}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('patient')} required className="sm:col-span-2" error={form.errors.patient_id}>
          <PatientPicker value={v.patient} onChange={(p) => form.set('patient', p)} disabled={!!appointment || !!patient} invalid={!!form.errors.patient_id} />
        </Field>
        <Field label={t('doctor')} required error={form.errors.doctor_id}>
          <Select value={v.doctor_id || ''} onChange={(e) => { form.set('doctor_id', e.target.value); form.set('time', ''); }}>
            <option value="">{doctors.loading ? t('loading') : t('choose')}</option>
            {doctors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          {doctors.data && !doctors.data.data.length && <span className="mt-1 block text-xs text-amber-700">{t('no_doctors_hint')}</span>}
        </Field>
        <Field label={t('service')} error={form.errors.service_id}>
          <Select value={v.service_id || ''} onChange={(e) => pickService(e.target.value)}>
            <option value="">{t('none')}</option>
            {serviceList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label={t('date')} required>
          <Input type="date" dir="ltr" value={v.date || ''} min={appointment ? undefined : ymd()} onChange={(e) => { form.set('date', e.target.value); form.set('time', ''); }} />
        </Field>
        <Field label={t('duration_min')} error={form.errors.duration_minutes}>
          <Input type="number" min="5" max="720" step="5" dir="ltr" value={v.duration_minutes || ''} onChange={(e) => form.set('duration_minutes', e.target.value)} />
        </Field>

        <div className="sm:col-span-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700">{t('appt_time')} <span className="text-rose-500">*</span></span>
            <Input type="time" dir="ltr" className="w-32" value={v.time || ''} onChange={(e) => form.set('time', e.target.value)} aria-label={t('appt_time')} />
          </div>
          {!v.doctor_id ? (
            <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">{t('appt_pick_doctor_first')}</p>
          ) : availability.loading ? (
            <div className="flex justify-center py-4"><Spinner /></div>
          ) : (
            <>
              <p className="mb-2 text-xs text-slate-500">{slots.length ? t('appt_free_slots') : t('appt_no_free_slots')}</p>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {slots.map((s) => {
                  const hhmm = time(s.starts_at);
                  return (
                    <button
                      type="button"
                      key={s.starts_at}
                      onClick={() => form.set('time', hhmm)}
                      className={cx('num rounded-lg border px-2.5 py-1 text-sm transition', v.time === hhmm ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-400')}
                    >
                      {hhmm}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {form.errors.starts_at && <p className="mt-2 text-xs text-rose-600">{form.errors.starts_at}</p>}
        </div>

        <Field label={t('notes')} className="sm:col-span-2" error={form.errors.notes}>
          <Textarea className="min-h-[70px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

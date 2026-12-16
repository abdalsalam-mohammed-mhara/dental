import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { shiftDay, useOrg } from '../../lib/org';
import { Button, ErrorState, Field, Input, LoadingBlock, Modal, Select, useToast } from '../../components/ui';
import { SlotPicker } from '../../components/SlotPicker';

const EMPTY = { doctor_id: '', service_id: '', date: '', starts_at: '', notes: '' };

/** The patient picks a doctor, a day and one of the free times the clinic offers. */
export default function BookingModal({ open, onClose, onDone }) {
  const { t } = useI18n();
  const { time, dayLabel } = useOrg();
  const toast = useToast();
  const options = useResource(open ? '/portal/booking' : null);
  const [v, setV] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const o = options.data?.data;
  const doctor = v.doctor_id || (o?.doctors.length === 1 ? String(o.doctors[0].id) : '');
  const date = v.date || (o ? shiftDay(o.from, 1) : '');
  const slots = useResource(open && doctor && date ? '/portal/booking/slots' : null, { doctor_id: doctor, service_id: v.service_id, date });
  const set = (patch) => setV((x) => ({ ...x, starts_at: '', ...patch }));

  const book = async () => {
    setBusy(true);
    try {
      await api.post('/portal/appointments', { doctor_id: Number(doctor), service_id: Number(v.service_id) || null, starts_at: v.starts_at, notes: v.notes || null });
      toast.success(t('ptb_done'));
      setV(EMPTY);
      onDone();
    } catch (e) {
      toast.error(e.field?.('starts_at') || e.message);
      set({});
      slots.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('ptb_book')} footer={<><Button variant="secondary" onClick={onClose}>{t('close')}</Button><Button icon={CalendarCheck} loading={busy} disabled={!v.starts_at} onClick={book}>{t('ptb_confirm')}</Button></>}>
      {options.error ? <ErrorState error={options.error} onRetry={options.reload} /> : !o ? <LoadingBlock /> : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('ptb_doctor')}><Select value={doctor} onChange={(e) => set({ doctor_id: e.target.value })}><option value="">—</option>{o.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label={t('ptb_service')}><Select value={v.service_id} onChange={(e) => set({ service_id: e.target.value })}><option value="">{t('ptb_service_any')}</option>{o.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label={t('ptb_day')} hint={date && dayLabel(date)}><Input type="date" dir="ltr" min={o.from} max={o.to} value={date} onChange={(e) => e.target.value && set({ date: e.target.value })} /></Field>
            <Field label={t('ptb_notes')} hint={t('optional')}><Input maxLength={300} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
          </div>
          {doctor && (slots.error ? <ErrorState error={slots.error} onRetry={slots.reload} /> : <SlotPicker slots={slots.data?.data} loading={slots.loading} value={v.starts_at} onPick={(s) => setV({ ...v, starts_at: s })} time={time} />)}
        </>
      )}
    </Modal>
  );
}

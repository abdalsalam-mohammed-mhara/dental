import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CalendarPlus, UserPlus, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { patientName, useOrg } from '../../lib/org';
import { PatientPicker } from '../../components/tenant';
import { SlotPicker } from '../../components/SlotPicker';
import { Badge, Button, Card, Checkbox, DataTable, EmptyState, Field, Input, Modal, PageHeader, Pagination, Select, Tabs, Textarea, useToast } from '../../components/ui';

export default function Waitlist() {
  const { t } = useI18n();
  const [tab, setTab] = useState('waitlist');
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0);
  return (
    <>
      <PageHeader title={t('tnav_waitlist')} actions={<Button icon={UserPlus} onClick={() => setAdding(true)}>{t('wl_add')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'waitlist', label: t('wl_title') }, { value: 'reminders', label: t('rm_title') }]} />
      {tab === 'waitlist' ? <Entries key={version} /> : <Reminders />}
      <AddModal open={adding} onClose={() => setAdding(false)} onDone={() => { setAdding(false); setVersion((v) => v + 1); }} />
    </>
  );
}

const TONES = { waiting: 'amber', booked: 'green', cancelled: 'slate', sent: 'green', failed: 'red', sending: 'blue' };

function Entries() {
  const { t } = useI18n();
  const { day, date } = useOrg();
  const toast = useToast();
  const list = useList('/waitlist', { 'filter.status': 'waiting' });
  const doctors = useResource('/doctors');
  const [booking, setBooking] = useState(null);

  const remove = async (e) => {
    if (!(await toast.confirm(t('wl_remove_confirm'), { danger: true, confirmLabel: t('wl_remove') }))) return;
    try {
      await api.post(`/waitlist/${e.id}/cancel`);
      list.reload();
    } catch (err) {
      toast.apiError(err);
    }
  };
  return (
    <Card>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Select className="sm:w-52" aria-label={t('doctor')} value={list.params.doctor || ''} onChange={(e) => list.setParam('doctor', e.target.value)}>
          <option value="">{t('doctor')}: {t('all')}</option>
          {doctors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
        <Select className="sm:w-44" aria-label={t('status')} value={list.params['filter.status']} onChange={(e) => list.setParam('filter.status', e.target.value)}>
          {['waiting', 'booked', 'cancelled'].map((s) => <option key={s} value={s}>{t(`wl_st_${s}`)}</option>)}
        </Select>
      </div>
      <DataTable
        rows={list.rows}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        empty={<EmptyState title={t('wl_empty')} hint="" />}
        columns={[
          { key: 'patient', label: t('patient'), render: (e) => <div><Link to={`/app/patients/${e.patient?.id}`} className="font-medium text-slate-900 hover:text-brand-700">{patientName(e.patient)}</Link>{e.is_urgent && <Badge tone="red" className="ms-2">{t('wl_urgent')}</Badge>}{e.patient?.phone && <a href={`tel:${e.patient.phone}`} className="num block text-start text-xs text-slate-500">{e.patient.phone}</a>}</div> },
          { key: 'doctor', label: t('doctor'), render: (e) => e.doctor?.name || t('wl_any_doctor') },
          { key: 'range', label: t('wl_range'), render: (e) => <span>{e.from_date || e.to_date ? <span className="num">{day(e.from_date)} → {day(e.to_date)}</span> : t('wl_p_any')}{e.period !== 'any' && ` · ${t(`wl_p_${e.period}`)}`}</span> },
          { key: 'notes', label: t('notes'), className: 'max-w-xs', render: (e) => <span className="block truncate text-slate-600">{[e.service?.name, e.notes].filter(Boolean).join(' · ') || '—'}</span> },
          { key: 'created_at', label: t('wl_since'), render: (e) => <span className="num text-slate-500">{date(e.created_at)}</span> },
          { key: 'actions', label: '', render: (e) => (e.status === 'waiting' ? <div className="flex gap-1.5"><Button size="sm" icon={CalendarPlus} onClick={() => setBooking(e)}>{t('wl_book')}</Button><Button size="sm" variant="danger-ghost" icon={X} onClick={() => remove(e)}>{t('wl_remove')}</Button></div> : <Badge tone={TONES[e.status]}>{t(`wl_st_${e.status}`)}</Badge>) },
        ]}
      />
      <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      <BookModal entry={booking} doctors={doctors.data?.data || []} onClose={() => setBooking(null)} onDone={() => { setBooking(null); list.reload(); }} />
    </Card>
  );
}

function BookModal({ entry, doctors, onClose, onDone }) {
  const { t } = useI18n();
  const { ymd, time } = useOrg();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (!entry) return;
    form.setErrors({});
    const today = ymd();
    form.setValues({ doctor_id: entry.doctor_id ? String(entry.doctor_id) : '', date: entry.from_date > today ? entry.from_date : today, starts_at: '' });
  }, [entry]); // eslint-disable-line react-hooks/exhaustive-deps
  const free = useResource(entry && v.doctor_id && v.date ? '/appointments/availability' : null, { doctor_id: v.doctor_id, date: v.date, slot_minutes: 30 });
  const book = async () => {
    try {
      await form.submit(() => api.post(`/waitlist/${entry.id}/book`, { doctor_id: Number(v.doctor_id), starts_at: v.starts_at }));
      toast.success(t('wl_booked'));
      onDone();
    } catch (e) {
      toast.apiError(e);
      free.reload();
    }
  };
  return (
    <Modal open={!!entry} onClose={onClose} title={entry && `${t('wl_book')} — ${patientName(entry.patient)}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button icon={CalendarPlus} loading={form.submitting} disabled={!v.starts_at} onClick={book}>{t('wl_book')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('doctor')}><Select value={v.doctor_id} onChange={(e) => form.setValues({ ...v, doctor_id: e.target.value, starts_at: '' })}><option value="">—</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label={t('wl_day')}><Input type="date" dir="ltr" min={ymd()} value={v.date || ''} onChange={(e) => form.setValues({ ...v, date: e.target.value, starts_at: '' })} /></Field>
      </div>
      {v.doctor_id && <SlotPicker slots={free.data?.free_slots?.map((s) => s.starts_at)} loading={free.loading} value={v.starts_at} onPick={(s) => form.set('starts_at', s)} time={time} />}
    </Modal>
  );
}

function AddModal({ open, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const doctors = useResource(open ? '/doctors' : null);
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ patient: null, doctor_id: '', from_date: '', to_date: '', period: 'any', is_urgent: false, notes: '' });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    try {
      await form.submit(() => api.post('/waitlist', { patient_id: v.patient?.id, doctor_id: Number(v.doctor_id) || null, from_date: v.from_date || null, to_date: v.to_date || null, period: v.period, is_urgent: v.is_urgent, notes: v.notes || null }));
      toast.success(t('wl_added'));
      onDone();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('wl_add')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} disabled={!v.patient} onClick={save}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('patient')} required className="sm:col-span-2" error={form.errors.patient_id}><PatientPicker value={v.patient} onChange={(p) => form.set('patient', p)} /></Field>
        <Field label={t('doctor')}><Select value={v.doctor_id} onChange={(e) => form.set('doctor_id', e.target.value)}><option value="">{t('wl_any_doctor')}</option>{doctors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label={t('wl_period')}><Select value={v.period} onChange={(e) => form.set('period', e.target.value)}>{['any', 'morning', 'evening'].map((p) => <option key={p} value={p}>{t(`wl_p_${p}`)}</option>)}</Select></Field>
        <Field label={t('from')} error={form.errors.from_date}><Input type="date" dir="ltr" value={v.from_date} onChange={(e) => form.set('from_date', e.target.value)} /></Field>
        <Field label={t('to')} error={form.errors.to_date}><Input type="date" dir="ltr" value={v.to_date} onChange={(e) => form.set('to_date', e.target.value)} /></Field>
        <Field label={t('notes')} className="sm:col-span-2" error={form.errors.notes}><Textarea className="min-h-[60px]" maxLength={500} value={v.notes} onChange={(e) => form.set('notes', e.target.value)} /></Field>
        <Checkbox checked={!!v.is_urgent} onChange={(x) => form.set('is_urgent', x)} label={t('wl_urgent')} />
      </div>
    </Modal>
  );
}

function Reminders() {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const [page, setPage] = useState(1);
  const res = useResource('/reminders', { page });
  return (
    <Card>
      <DataTable
        rows={res.data?.data}
        loading={res.loading}
        error={res.error}
        onRetry={res.reload}
        empty={<EmptyState title={t('rm_empty')} hint="" />}
        columns={[
          { key: 'patient', label: t('patient'), render: (r) => <span className="font-medium">{patientName(r.appointment?.patient)}</span> },
          { key: 'at', label: t('tnav_appointments'), render: (r) => <span className="num">{dateTime(r.appointment_at)}</span> },
          { key: 'channel', label: t('rm_channel'), render: (r) => t(`rm_ch_${r.channel}`) },
          { key: 'hours', label: t('rm_before'), render: (r) => t('rm_hours', { n: r.hours_before }) },
          { key: 'status', label: t('status'), render: (r) => <span><Badge tone={TONES[r.status]}>{t(`rm_st_${r.status}`)}</Badge>{r.error && <span className="num ms-2 text-xs text-slate-500">{r.error}</span>}</span> },
          { key: 'sent_at', label: t('date'), render: (r) => <span className="num text-slate-500">{dateTime(r.sent_at || r.created_at)}</span> },
        ]}
      />
      <Pagination meta={res.data} onPage={setPage} />
    </Card>
  );
}

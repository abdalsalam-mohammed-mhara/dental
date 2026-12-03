import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeftRight, ArrowRight, BedDouble, Ban, FilePlus2, HeartPulse, LogOut, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { PatientPicker } from '../../components/tenant';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, SearchInput, Select, Tabs, Textarea, cx, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

const TONES = { admitted: 'blue', discharged: 'green', cancelled: 'slate' };
const DISCHARGE_TYPES = ['home', 'transfer', 'against_advice', 'deceased'];

export function AdmissionStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={TONES[status]}>{t(`adm_st_${status}`)}</Badge>;
}

const freeBeds = (wards) => wards.flatMap((w) => w.beds.filter((b) => b.is_active && !b.current_admission).map((b) => ({ ...b, ward: w })));

// ---------------------------------------------------------------- bed board + admissions

export default function Inpatient() {
  const { t } = useI18n();
  const { can } = useAuth();
  const [tab, setTab] = useState('board');
  const [v, setV] = useState(0);
  const board = useResource('/wards', { _v: v });
  const [admitting, setAdmitting] = useState(null);
  const [wardModal, setWardModal] = useState(false);
  const manage = can('inpatient.manage');
  const wards = board.data?.data || [];

  return (
    <>
      <PageHeader title={t('tnav_inpatient')} actions={manage && <>
        <Button variant="secondary" icon={Plus} onClick={() => setWardModal(true)}>{t('ward_new')}</Button>
        <Button icon={BedDouble} onClick={() => setAdmitting({})} disabled={!freeBeds(wards).length}>{t('adm_new')}</Button>
      </>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'board', label: t('adm_board') }, { value: 'list', label: t('adm_list') }]} />
      <div className="mt-4">
        {tab === 'board' ? (
          board.error ? <ErrorState error={board.error} onRetry={board.reload} /> : !board.data ? <LoadingBlock /> : !wards.length ? (
            <Card><EmptyState title={t('ward_empty')} hint={manage ? t('ward_empty_hint') : ''} /></Card>
          ) : (
            <div className="space-y-4">
              {wards.map((w) => <WardCard key={w.id} ward={w} manage={manage} onAdmit={(bed) => setAdmitting({ bed })} onChanged={() => setV((x) => x + 1)} />)}
            </div>
          )
        ) : <AdmissionsList />}
      </div>
      <AdmitModal open={!!admitting} bed={admitting?.bed} wards={wards} onClose={() => setAdmitting(null)} onSaved={() => { setAdmitting(null); setV((x) => x + 1); }} />
      <WardModal open={wardModal} onClose={() => setWardModal(false)} onSaved={() => { setWardModal(false); setV((x) => x + 1); }} />
    </>
  );
}

function WardCard({ ward, manage, onAdmit, onChanged }) {
  const { t } = useI18n();
  const { money, date } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const occupied = ward.beds.filter((b) => b.current_admission).length;
  const addBed = async () => {
    try {
      await api.post(`/wards/${ward.id}/beds`, { code });
      setCode('');
      onChanged();
    } catch (e) {
      toast.apiError(e);
    }
  };
  return (
    <Card title={<span className="inline-flex flex-wrap items-center gap-2">{ward.name}{ward.type && <Badge tone="slate">{ward.type}</Badge>}<span className="num text-sm font-normal text-slate-500">{occupied}/{ward.beds.length} · {money(ward.daily_rate)}/{t('day')}</span></span>}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {ward.beds.map((b) => {
          const a = b.current_admission;
          return (
            <button key={b.id} type="button" disabled={!a && (!manage || !b.is_active)}
              onClick={() => (a ? navigate(`/app/inpatient/admissions/${a.id}`) : onAdmit(b))}
              className={cx('rounded-xl border p-3 text-start transition', a ? 'border-blue-200 bg-blue-50 hover:border-blue-400' : b.is_active ? 'border-dashed border-slate-300 hover:border-brand-400 hover:bg-brand-50' : 'border-slate-200 bg-slate-100 opacity-60')}>
              <p className="flex items-center gap-1 text-sm font-semibold text-slate-800"><BedDouble className="h-4 w-4" /><span className="num">{b.code}</span></p>
              {a ? (
                <>
                  <p className="mt-1 truncate text-sm font-medium text-slate-900">{patientName(a.patient)}</p>
                  <p className="num text-xs text-slate-500">{date(a.admitted_at)}{a.doctor && ` · ${a.doctor.name}`}</p>
                </>
              ) : <p className="mt-1 text-xs text-slate-500">{b.is_active ? t('bed_free') : t('inactive')}</p>}
            </button>
          );
        })}
        {manage && (
          <div className="flex items-center gap-1 rounded-xl border border-dashed border-slate-300 p-2">
            <Input className="h-9" dir="ltr" placeholder={t('bed_code')} value={code} onChange={(e) => setCode(e.target.value)} aria-label={t('bed_code')} />
            <Button size="icon" variant="ghost" icon={Plus} disabled={!code.trim()} onClick={addBed} aria-label={t('bed_add')} title={t('bed_add')} />
          </div>
        )}
      </div>
    </Card>
  );
}

function AdmissionsList() {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const navigate = useNavigate();
  const list = useList('/admissions', { sort: '-admitted_at' });
  const columns = [
    { key: 'number', label: t('number'), render: (x) => <span className="num whitespace-nowrap font-medium">{x.number}</span> },
    { key: 'patient', label: t('patient'), render: (x) => <div><p className="font-medium text-slate-900">{patientName(x.patient)}</p><p className="num text-xs text-slate-500">{x.patient?.file_number}</p></div> },
    { key: 'bed', label: t('adm_bed'), render: (x) => <span className="text-slate-600">{x.bed ? `${x.bed.ward?.name} · ${x.bed.code}` : '—'}</span> },
    { key: 'admitted_at', label: t('adm_admitted_at'), sortable: true, render: (x) => <span className="num whitespace-nowrap text-slate-600">{dateTime(x.admitted_at)}</span> },
    { key: 'discharged_at', label: t('adm_discharged_at'), sortable: true, render: (x) => <span className="num whitespace-nowrap text-slate-600">{x.discharged_at ? dateTime(x.discharged_at) : '—'}</span> },
    { key: 'doctor', label: t('doctor'), render: (x) => <span className="text-slate-600">{x.doctor?.name || '—'}</span> },
    { key: 'status', label: t('status'), render: (x) => <AdmissionStatusBadge status={x.status} /> },
  ];
  return (
    <Card>
      <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <SearchInput placeholder={t('rx_search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
        <Select className="sm:w-40" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
          <option value="">{t('status')}: {t('all')}</option>
          {Object.keys(TONES).map((s) => <option key={s} value={s}>{t(`adm_st_${s}`)}</option>)}
        </Select>
      </div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(x) => navigate(`/app/inpatient/admissions/${x.id}`)} />
      <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
    </Card>
  );
}

function WardModal({ open, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  useEffect(() => { if (open) { form.setErrors({}); form.setValues({ name: '', type: '', daily_rate: '', beds: '' }); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    const beds = (v.beds || '').split(/[,،\s]+/).map((x) => x.trim()).filter(Boolean);
    try {
      await form.submit(() => api.post('/wards', { name: v.name, type: v.type || null, daily_rate: v.daily_rate || 0, beds }));
      toast.success(t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('ward_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required error={form.errors.name}><Input autoFocus value={v.name || ''} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('ward_type')} hint={t('optional')} error={form.errors.type}><Input value={v.type || ''} onChange={(e) => form.set('type', e.target.value)} /></Field>
        <Field label={t('ward_rate')} required error={form.errors.daily_rate}><Input type="number" min="0" step="0.01" dir="ltr" value={v.daily_rate || ''} onChange={(e) => form.set('daily_rate', e.target.value)} /></Field>
        <Field label={t('ward_beds')} hint={t('ward_beds_hint')} error={form.errors.beds || form.errors['beds.0']}><Input dir="ltr" placeholder="1, 2, 3" value={v.beds || ''} onChange={(e) => form.set('beds', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function AdmitModal({ open, bed, patient, wards: given, onClose, onSaved }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  const board = useResource(open && !given ? '/wards' : null);
  const wards = given || board.data?.data || [];
  const doctors = useResource(open && can('appointments.view') ? '/doctors' : null);
  useEffect(() => {
    if (open) { form.setErrors({}); form.setValues({ patient: patient || null, bed_id: bed ? String(bed.id) : '', doctor_id: '', reason: '', diagnosis: '' }); }
  }, [open, bed, patient]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    if (!v.patient) return form.setErrors({ patient_id: t('lab_pick_patient') });
    try {
      const res = await form.submit(() => api.post(`/patients/${v.patient.id}/admissions`, { bed_id: Number(v.bed_id) || null, doctor_id: v.doctor_id ? Number(v.doctor_id) : null, reason: v.reason || null, diagnosis: v.diagnosis || null }));
      toast.success(t('adm_saved', { number: res.data.number }));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('adm_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('patient')} required error={form.errors.patient_id}><PatientPicker value={v.patient} onChange={(p) => form.set('patient', p)} disabled={!!patient} /></Field>
        <Field label={t('adm_bed')} required error={form.errors.bed_id}>
          <Select value={v.bed_id || ''} onChange={(e) => form.set('bed_id', e.target.value)}>
            <option value="">—</option>
            {freeBeds(wards).map((b) => <option key={b.id} value={b.id}>{b.ward.name} · {b.code}</option>)}
          </Select>
        </Field>
        {doctors.data && (
          <Field label={t('adm_doctor')} error={form.errors.doctor_id}>
            <Select value={v.doctor_id || ''} onChange={(e) => form.set('doctor_id', e.target.value)}>
              <option value="">—</option>
              {(doctors.data?.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('adm_reason')} error={form.errors.reason}><Input value={v.reason || ''} onChange={(e) => form.set('reason', e.target.value)} /></Field>
        <Field label={t('tc_diagnosis')} error={form.errors.diagnosis}><Textarea className="min-h-[60px]" value={v.diagnosis || ''} onChange={(e) => form.set('diagnosis', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- admission page

export function AdmissionPage() {
  const { id } = useParams();
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { money, dateTime, date } = useOrg();
  const res = useResource(`/admissions/${id}`);
  const a = res.data?.data;
  const [modal, setModal] = useState(null);
  const [billing, setBilling] = useState(false);

  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!a) return <LoadingBlock />;
  const stayTotal = a.segments.reduce((s, x) => s + Number(x.total), 0);
  const bill = async () => {
    setBilling(true);
    try {
      const inv = await api.post(`/admissions/${a.id}/bill`);
      navigate(`/app/invoices/${inv.data.id}`);
    } catch (e) {
      toast.apiError(e);
      setBilling(false);
    }
  };
  const done = (out) => { res.setData(out); setModal(null); };

  return (
    <>
      <PageHeader
        back={<Link to="/app/inpatient" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_inpatient')}</Link>}
        title={<span className="inline-flex flex-wrap items-center gap-2"><span className="num">{a.number}</span><span>{patientName(a.patient)}</span><AdmissionStatusBadge status={a.status} /></span>}
        actions={<div className="flex flex-wrap gap-2">
          {a.can.note && <Button icon={HeartPulse} onClick={() => setModal('note')}>{t('adm_add_note')}</Button>}
          {a.can.manage && <Button variant="secondary" icon={ArrowLeftRight} onClick={() => setModal('transfer')}>{t('adm_transfer')}</Button>}
          {a.can.manage && <Button variant="secondary" icon={LogOut} onClick={() => setModal('discharge')}>{t('adm_discharge')}</Button>}
          {a.can.bill && <Button variant="secondary" icon={FilePlus2} loading={billing} onClick={bill}>{t('adm_bill')}</Button>}
          {a.invoice && a.invoice.status !== 'void' && <Link to={`/app/invoices/${a.invoice.id}`} className="inline-flex h-10 items-center rounded-lg px-3 text-sm text-brand-700 hover:bg-brand-50"><span className="num">{a.invoice.number}</span></Link>}
          {a.can.manage && !a.notes.length && <Button variant="danger-ghost" icon={Ban} onClick={() => setModal('cancel')}>{t('adm_cancel')}</Button>}
        </div>}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title={t('details')}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-slate-500">{t('patient')}</dt><dd><Link to={`/app/patients/${a.patient.id}`} className="font-medium hover:text-brand-700">{patientName(a.patient)}</Link> <span className="num text-slate-500">{a.patient.file_number}</span></dd>
            {a.patient.date_of_birth && <><dt className="text-slate-500">{t('pf_date_of_birth')}</dt><dd><span className="num">{date(a.patient.date_of_birth)}</span></dd></>}
            <dt className="text-slate-500">{t('adm_bed')}</dt><dd>{a.bed ? `${a.bed.ward?.name} · ${a.bed.code}` : '—'}</dd>
            <dt className="text-slate-500">{t('adm_doctor')}</dt><dd>{a.doctor?.name || '—'}</dd>
            <dt className="text-slate-500">{t('adm_admitted_at')}</dt><dd><span className="num">{dateTime(a.admitted_at)}</span></dd>
            {a.discharged_at && <><dt className="text-slate-500">{t('adm_discharged_at')}</dt><dd><span className="num">{dateTime(a.discharged_at)}</span> · {t(`adm_dt_${a.discharge_type || 'home'}`)}</dd></>}
          </dl>
          {a.can.clinical && ['reason', 'diagnosis', 'discharge_summary'].filter((k) => a[k]).map((k) => (
            <div key={k} className="mt-3"><p className="text-xs font-semibold text-slate-500">{t(`adm_${k}`)}</p><p className="whitespace-pre-line text-sm text-slate-800">{a[k]}</p></div>
          ))}
          {!a.can.clinical && <p className="mt-3 text-xs text-slate-500">{t('lab_results_hidden')}</p>}
        </Card>

        <Card title={t('adm_stay')} className="lg:col-span-2">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 text-start">{t('adm_ward')}</th><th className="py-2 text-start">{t('from')}</th><th className="py-2 text-start">{t('to')}</th><th className="py-2 text-end">{t('adm_days')}</th><th className="py-2 text-end">{t('total')}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {a.segments.map((s, k) => (
                <tr key={k}><td className="py-2">{s.ward} · <span className="num">{s.bed}</span></td><td className="py-2 pe-3 text-slate-600"><span className="num whitespace-nowrap">{dateTime(s.from)}</span></td><td className="py-2 pe-3 text-slate-600">{a.status === 'admitted' && k === a.segments.length - 1 ? t('adm_now') : <span className="num whitespace-nowrap">{dateTime(s.to)}</span>}</td><td className="py-2 pe-3 text-end"><span className="num">{s.days}</span></td><td className="py-2 text-end"><span className="num whitespace-nowrap">{money(s.total)}</span></td></tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t border-slate-200 font-semibold"><td colSpan={4} className="py-2">{a.status === 'admitted' ? t('adm_running_total') : t('total')}</td><td className="num py-2 text-end">{money(stayTotal)}</td></tr></tfoot>
          </table>
          <div className="mt-4">
            <p className="mb-2 text-sm font-semibold text-slate-700">{t('adm_events')}</p>
            <ul className="space-y-1 text-sm text-slate-600">
              {a.events.map((e) => <li key={e.id}><span className="num">{dateTime(e.occurred_at)}</span> · {t(`adm_ev_${e.type}`)}{e.from_bed && ` ${e.from_bed.code}`}{e.to_bed && ` → ${e.to_bed.code}`}{e.note && ` — ${e.note}`} · <span className="text-slate-400">{e.user?.name}</span></li>)}
            </ul>
          </div>
        </Card>
      </div>

      {a.can.clinical && (
        <Card title={t('adm_nursing')} className="mt-4">
          {!a.notes.length ? <EmptyState title={t('adm_no_notes')} hint="" /> : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 text-start">{t('date')}</th><th className="py-2">T °C</th><th className="py-2">{t('adm_pulse')}</th><th className="py-2">BP</th><th className="py-2">{t('adm_resp')}</th><th className="py-2">SpO₂</th><th className="py-2 text-start">{t('notes')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {a.notes.map((n) => (
                    <tr key={n.id} className="align-top">
                      <td className="num whitespace-nowrap py-2 text-slate-600">{dateTime(n.recorded_at)}<p className="text-xs text-slate-400">{n.user?.name}</p></td>
                      <td className={cx('num py-2 text-center', Number(n.temperature) >= 38 && 'font-semibold text-rose-700')}>{n.temperature ?? '—'}</td>
                      <td className="num py-2 text-center">{n.pulse ?? '—'}</td>
                      <td className="num py-2 text-center">{n.bp_systolic ? `${n.bp_systolic}/${n.bp_diastolic ?? '—'}` : '—'}</td>
                      <td className="num py-2 text-center">{n.resp_rate ?? '—'}</td>
                      <td className={cx('num py-2 text-center', n.spo2 && n.spo2 < 92 && 'font-semibold text-rose-700')}>{n.spo2 ?? '—'}</td>
                      <td className="whitespace-pre-line py-2 text-slate-700">{n.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <NoteModal open={modal === 'note'} admission={a} onClose={() => setModal(null)} onSaved={done} />
      <TransferModal open={modal === 'transfer'} admission={a} onClose={() => setModal(null)} onSaved={done} />
      <DischargeModal open={modal === 'discharge'} admission={a} onClose={() => setModal(null)} onSaved={done} />
      <VoidModal open={modal === 'cancel'} title={t('adm_cancel')} hint={t('adm_cancel_hint')} onClose={() => setModal(null)} onConfirm={async (reason) => done(await api.post(`/admissions/${a.id}/cancel`, { reason }))} />
    </>
  );
}

function FormModal({ open, title, initial, onClose, onSubmit, children }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(initial);
  useEffect(() => { if (open) { form.setErrors({}); form.setValues(initial); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    try {
      await form.submit(() => onSubmit(form.values));
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      {children(form)}
    </Modal>
  );
}

const VITALS = [['temperature', 'T °C', '0.1'], ['pulse', 'adm_pulse', '1'], ['bp_systolic', 'adm_bp_sys', '1'], ['bp_diastolic', 'adm_bp_dia', '1'], ['resp_rate', 'adm_resp', '1'], ['spo2', 'SpO₂ %', '1']];

function NoteModal({ open, admission, onClose, onSaved }) {
  const { t } = useI18n();
  const init = Object.fromEntries([...VITALS.map(([k]) => [k, '']), ['note', '']]);
  return (
    <FormModal open={open} title={t('adm_add_note')} initial={init} onClose={onClose}
      onSubmit={async (v) => onSaved(await api.post(`/admissions/${admission.id}/notes`, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' ? null : x]))))}>
      {(f) => (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {VITALS.map(([k, label, step]) => (
            <Field key={k} label={label.startsWith('adm_') ? t(label) : label} error={f.errors[k]}><Input type="number" step={step} dir="ltr" value={f.values[k] ?? ''} onChange={(e) => f.set(k, e.target.value)} /></Field>
          ))}
          <Field label={t('notes')} className="col-span-2 sm:col-span-3" error={f.errors.note}><Textarea className="min-h-[80px]" value={f.values.note || ''} onChange={(e) => f.set('note', e.target.value)} /></Field>
        </div>
      )}
    </FormModal>
  );
}

function TransferModal({ open, admission, onClose, onSaved }) {
  const { t } = useI18n();
  const board = useResource(open ? '/wards' : null);
  return (
    <FormModal open={open} title={t('adm_transfer')} initial={{ bed_id: '', note: '' }} onClose={onClose}
      onSubmit={async (v) => onSaved(await api.post(`/admissions/${admission.id}/transfer`, { bed_id: Number(v.bed_id) || null, note: v.note || null }))}>
      {(f) => (
        <div className="space-y-4">
          <Field label={t('adm_new_bed')} required error={f.errors.bed_id}>
            <Select value={f.values.bed_id || ''} onChange={(e) => f.set('bed_id', e.target.value)}>
              <option value="">—</option>
              {freeBeds(board.data?.data || []).map((b) => <option key={b.id} value={b.id}>{b.ward.name} · {b.code}</option>)}
            </Select>
          </Field>
          <Field label={t('notes')} error={f.errors.note}><Input value={f.values.note || ''} onChange={(e) => f.set('note', e.target.value)} /></Field>
        </div>
      )}
    </FormModal>
  );
}

function DischargeModal({ open, admission, onClose, onSaved }) {
  const { t } = useI18n();
  return (
    <FormModal open={open} title={t('adm_discharge')} initial={{ discharge_type: 'home', discharge_summary: '' }} onClose={onClose}
      onSubmit={async (v) => onSaved(await api.post(`/admissions/${admission.id}/discharge`, { discharge_type: v.discharge_type, discharge_summary: v.discharge_summary || null }))}>
      {(f) => (
        <div className="space-y-4">
          <Field label={t('adm_discharge_type')} error={f.errors.discharge_type}>
            <Select value={f.values.discharge_type} onChange={(e) => f.set('discharge_type', e.target.value)}>{DISCHARGE_TYPES.map((d) => <option key={d} value={d}>{t(`adm_dt_${d}`)}</option>)}</Select>
          </Field>
          <Field label={t('adm_discharge_summary')} error={f.errors.discharge_summary}><Textarea className="min-h-[120px]" value={f.values.discharge_summary || ''} onChange={(e) => f.set('discharge_summary', e.target.value)} /></Field>
        </div>
      )}
    </FormModal>
  );
}

// ---------------------------------------------------------------- patient tab

export function PatientAdmissionsTab({ patient }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { dateTime } = useOrg();
  const navigate = useNavigate();
  const [v, setV] = useState(0);
  const [admitting, setAdmitting] = useState(false);
  const res = useResource(`/patients/${patient.id}/admissions`, { _v: v });
  const list = res.data?.data || [];
  const open = list.some((a) => a.status === 'admitted');
  return (
    <Card title={t('tab_admissions')} actions={can('inpatient.manage') && !open && <Button size="sm" icon={BedDouble} onClick={() => setAdmitting(true)}>{t('adm_new')}</Button>}>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : !list.length ? <EmptyState title={t('adm_patient_empty')} hint="" /> : (
        <div className="space-y-2">
          {list.map((a) => (
            <button key={a.id} type="button" onClick={() => navigate(`/app/inpatient/admissions/${a.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-start text-sm hover:border-brand-300 hover:bg-slate-50">
              <span className="inline-flex flex-wrap items-center gap-2"><span className="num font-medium">{a.number}</span><AdmissionStatusBadge status={a.status} />{a.bed && <span className="text-slate-600">{a.bed.ward?.name} · {a.bed.code}</span>}</span>
              <span className="num text-xs text-slate-500">{dateTime(a.admitted_at)}{a.discharged_at && ` → ${dateTime(a.discharged_at)}`}</span>
            </button>
          ))}
        </div>
      )}
      <AdmitModal open={admitting} patient={patient} onClose={() => setAdmitting(false)} onSaved={() => { setAdmitting(false); setV((x) => x + 1); }} />
    </Card>
  );
}

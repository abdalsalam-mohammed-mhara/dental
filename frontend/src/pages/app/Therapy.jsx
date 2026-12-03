import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowRight, Ban, FilePlus2, Plus, Undo2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { PatientPicker } from '../../components/tenant';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, SearchInput, Select, Textarea, cx, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

/** Physiotherapy and aesthetics share this UI; `kind` picks the API, labels and session fields. */
export const KINDS = {
  physio: { api: 'physio-courses', path: '/app/physio', perm: 'physio.manage', module: 'physiotherapy', nav: 'tnav_physio' },
  aesthetic: { api: 'aesthetic-courses', path: '/app/aesthetics', perm: 'aesthetics.manage', module: 'aesthetics', nav: 'tnav_aesthetics' },
};
const TONES = { active: 'blue', completed: 'green', cancelled: 'slate' };

function Progress({ done, total }) {
  const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
      <span className="num text-xs text-slate-600">{done}/{total}</span>
    </div>
  );
}

export function CourseStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={TONES[status]}>{t(`tc_st_${status}`)}</Badge>;
}

// ---------------------------------------------------------------- list

export function TherapyCourses({ kind }) {
  const K = KINDS[kind];
  const { t } = useI18n();
  const { date, money } = useOrg();
  const navigate = useNavigate();
  const list = useList(`/${K.api}`, { sort: '-created_at' });
  const [creating, setCreating] = useState(false);

  const columns = [
    { key: 'number', label: t('number'), render: (x) => <span className="num whitespace-nowrap font-medium text-slate-800">{x.number}</span> },
    { key: 'created_at', label: t('date'), sortable: true, render: (x) => <span className="num whitespace-nowrap text-slate-600">{date(x.created_at)}</span> },
    { key: 'patient', label: t('patient'), render: (x) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{patientName(x.patient)}</p><p className="num text-xs text-slate-500">{x.patient?.file_number}</p></div> },
    { key: 'title', label: t('tc_title'), render: (x) => <span className="text-slate-700">{x.title}{x.area && <span className="text-slate-500"> · {x.area}</span>}</span> },
    { key: 'therapist', label: t(`tc_therapist_${kind}`), render: (x) => <span className="text-slate-600">{x.therapist?.name || '—'}</span> },
    { key: 'progress', label: t('tc_sessions'), render: (x) => <Progress done={x.done_sessions} total={x.total_sessions} /> },
    { key: 'price', label: t('tc_price'), className: 'text-end', render: (x) => <span className="num">{money(x.price)}</span> },
    { key: 'status', label: t('status'), render: (x) => <CourseStatusBadge status={x.status} /> },
  ];

  return (
    <>
      <PageHeader title={t(K.nav)} subtitle={t(`tc_hint_${kind}`)} actions={<Button icon={Plus} onClick={() => setCreating(true)}>{t(`tc_new_${kind}`)}</Button>} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <SearchInput placeholder={t('tc_search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-40" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            {Object.keys(TONES).map((s) => <option key={s} value={s}>{t(`tc_st_${s}`)}</option>)}
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(x) => navigate(`${K.path}/${x.id}`)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <NewCourseModal kind={kind} open={creating} onClose={() => setCreating(false)} onSaved={(c) => navigate(`${K.path}/${c.id}`)} />
    </>
  );
}

export const PhysioCourses = () => <TherapyCourses kind="physio" />;
export const AestheticCourses = () => <TherapyCourses kind="aesthetic" />;

// ---------------------------------------------------------------- new course

function NewCourseModal({ kind, open, patient, onClose, onSaved }) {
  const K = KINDS[kind];
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  const staff = useResource(open && can('appointments.view') ? '/doctors' : null);
  const services = useResource(open && can('services.manage') ? '/services' : null, { per_page: 100 });

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ patient: patient || null, title: '', area: '', diagnosis: '', goals: '', total_sessions: '6', price: '', therapist_id: '', service_id: '', starts_on: '' });
  }, [open, patient]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!v.patient) return form.setErrors({ patient_id: t('lab_pick_patient') });
    const { patient: p, ...rest } = v;
    const body = Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, x === '' ? null : x]));
    try {
      const res = await form.submit(() => api.post(`/patients/${p.id}/${K.api}`, body));
      toast.success(t('saved'));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={t(`tc_new_${kind}`)} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('patient')} required className="sm:col-span-2" error={form.errors.patient_id}><PatientPicker value={v.patient} onChange={(p) => form.set('patient', p)} disabled={!!patient} /></Field>
        <Field label={t('tc_title')} required error={form.errors.title}><Input autoFocus value={v.title || ''} onChange={(e) => form.set('title', e.target.value)} placeholder={t(`tc_title_ph_${kind}`)} /></Field>
        <Field label={t('tc_area')} error={form.errors.area}><Input value={v.area || ''} onChange={(e) => form.set('area', e.target.value)} /></Field>
        <Field label={t('tc_total_sessions')} required error={form.errors.total_sessions}><Input type="number" min="1" max="200" dir="ltr" value={v.total_sessions || ''} onChange={(e) => form.set('total_sessions', e.target.value)} /></Field>
        <Field label={t('tc_price')} hint={t('tc_price_hint')} error={form.errors.price}><Input type="number" min="0" step="0.01" dir="ltr" value={v.price || ''} onChange={(e) => form.set('price', e.target.value)} /></Field>
        {staff.data && (
          <Field label={t(`tc_therapist_${kind}`)} hint={t('tc_therapist_hint')} error={form.errors.therapist_id}>
            <Select value={v.therapist_id || ''} onChange={(e) => form.set('therapist_id', e.target.value)}>
              <option value="">{t('tc_me')}</option>
              {(staff.data?.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
        )}
        {services.data && (
          <Field label={t('tc_service')} hint={t('optional')} error={form.errors.service_id}>
            <Select value={v.service_id || ''} onChange={(e) => form.set('service_id', e.target.value)}>
              <option value="">—</option>
              {(services.data?.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('tc_starts_on')} error={form.errors.starts_on}><Input type="date" dir="ltr" value={v.starts_on || ''} onChange={(e) => form.set('starts_on', e.target.value)} /></Field>
        {kind === 'physio' && <Field label={t('tc_diagnosis')} className="sm:col-span-2" error={form.errors.diagnosis}><Textarea className="min-h-[60px]" value={v.diagnosis || ''} onChange={(e) => form.set('diagnosis', e.target.value)} /></Field>}
        <Field label={t('tc_goals')} className="sm:col-span-2" error={form.errors.goals}><Textarea className="min-h-[60px]" value={v.goals || ''} onChange={(e) => form.set('goals', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- course page

const DETAIL_FIELDS = { physio: ['technique', 'exercises'], aesthetic: ['product', 'units', 'settings'] };

export function TherapyCoursePage({ kind }) {
  const K = KINDS[kind];
  const { id } = useParams();
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { money, dateTime, day } = useOrg();
  const res = useResource(`/${K.api}/${id}`);
  const c = res.data?.data;
  const [recording, setRecording] = useState(false);
  const [voiding, setVoiding] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [billing, setBilling] = useState(false);

  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!c) return <LoadingBlock />;
  const bill = async () => {
    setBilling(true);
    try {
      const inv = await api.post(`/${K.api}/${c.id}/bill`);
      navigate(`/app/invoices/${inv.data.id}`);
    } catch (e) {
      toast.apiError(e);
      setBilling(false);
    }
  };

  return (
    <>
      <PageHeader
        back={<Link to={K.path} className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t(K.nav)}</Link>}
        title={<span className="inline-flex flex-wrap items-center gap-2"><span className="num">{c.number}</span><span>{c.title}</span><CourseStatusBadge status={c.status} /></span>}
        actions={<div className="flex flex-wrap gap-2">
          {c.can.record && <Button icon={Plus} onClick={() => setRecording(true)}>{t('tc_record')}</Button>}
          {c.can.bill && <Button variant="secondary" icon={FilePlus2} loading={billing} onClick={bill}>{t('lab_bill')}</Button>}
          {c.invoice && c.invoice.status !== 'void' && <Link to={`/app/invoices/${c.invoice.id}`} className="inline-flex h-10 items-center rounded-lg px-3 text-sm text-brand-700 hover:bg-brand-50"><span className="num">{c.invoice.number}</span></Link>}
          {c.can.cancel && <Button variant="danger-ghost" icon={Ban} onClick={() => setCancelling(true)}>{t('tc_cancel')}</Button>}
        </div>}
      />
      {c.status === 'cancelled' && <div className="mb-4 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700"><b>{t('tc_st_cancelled')}</b> — {c.cancel_reason}</div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title={t('details')}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-slate-500">{t('patient')}</dt><dd><Link to={`/app/patients/${c.patient.id}`} className="font-medium hover:text-brand-700">{patientName(c.patient)}</Link> <span className="num text-slate-500">{c.patient.file_number}</span></dd>
            <dt className="text-slate-500">{t(`tc_therapist_${kind}`)}</dt><dd>{c.therapist?.name || '—'}</dd>
            {c.area && <><dt className="text-slate-500">{t('tc_area')}</dt><dd>{c.area}</dd></>}
            {c.starts_on && <><dt className="text-slate-500">{t('tc_starts_on')}</dt><dd className="num">{day(c.starts_on)}</dd></>}
            <dt className="text-slate-500">{t('tc_sessions')}</dt><dd><Progress done={c.done_sessions} total={c.total_sessions} /></dd>
            <dt className="text-slate-500">{t('tc_price')}</dt><dd className="num font-semibold">{money(c.price)}</dd>
            {c.service && <><dt className="text-slate-500">{t('tc_service')}</dt><dd>{c.service.name}</dd></>}
          </dl>
          {c.diagnosis && <div className="mt-3"><p className="text-xs font-semibold text-slate-500">{t('tc_diagnosis')}</p><p className="whitespace-pre-line text-sm text-slate-800">{c.diagnosis}</p></div>}
          {c.goals && <div className="mt-3"><p className="text-xs font-semibold text-slate-500">{t('tc_goals')}</p><p className="whitespace-pre-line text-sm text-slate-800">{c.goals}</p></div>}
        </Card>
        <Card title={t('tc_session_log')} className="lg:col-span-2">
          {!c.sessions.length ? <EmptyState title={t('tc_no_sessions')} hint="" /> : (
            <ol className="space-y-2">
              {c.sessions.map((s) => (
                <li key={s.id} className={cx('rounded-lg border p-3 text-sm', s.status === 'void' ? 'border-slate-200 bg-slate-50 text-slate-400' : 'border-slate-200')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2">
                      <span className="num font-semibold text-slate-900">#{s.session_no}</span>
                      <span className="num text-slate-500">{dateTime(s.performed_at)}</span>
                      <span className="text-slate-500">· {s.performer?.name}</span>
                      {s.status === 'void' && <Badge tone="slate">{t('void')}</Badge>}
                    </span>
                    {s.status === 'done' && c.status !== 'cancelled' && <Button size="icon" variant="ghost" icon={Undo2} onClick={() => setVoiding(s)} aria-label={t('tc_void_session')} title={t('tc_void_session')} />}
                  </div>
                  {(s.pain_before != null || s.pain_after != null) && <p className="mt-1 text-slate-700">{t('tc_pain')}: <span className="num">{s.pain_before ?? '—'}/10 → {s.pain_after ?? '—'}/10</span></p>}
                  {s.details && Object.entries(s.details).filter(([, x]) => x).map(([k, x]) => <p key={k} className="text-slate-700"><span className="text-slate-500">{t(`tc_d_${k}`)}: </span>{x}</p>)}
                  {s.notes && <p className="mt-1 whitespace-pre-line text-slate-700">{s.notes}</p>}
                  {s.status === 'void' && <p className="mt-1 text-xs">{t('void')}: {s.void_reason}</p>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      <SessionModal kind={kind} open={recording} course={c} onClose={() => setRecording(false)} onSaved={(out) => { res.setData(out); setRecording(false); }} />
      <VoidModal open={!!voiding} title={t('tc_void_session')} hint={t('tc_void_hint')} onClose={() => setVoiding(null)}
        onConfirm={async (reason) => { res.setData(await api.post(`/${K.api}/${c.id}/sessions/${voiding.id}/void`, { reason })); setVoiding(null); }} />
      <VoidModal open={cancelling} title={t('tc_cancel')} hint={t('tc_cancel_hint')} onClose={() => setCancelling(false)}
        onConfirm={async (reason) => { res.setData(await api.post(`/${K.api}/${c.id}/cancel`, { reason })); setCancelling(false); }} />
    </>
  );
}

export const PhysioCoursePage = () => <TherapyCoursePage kind="physio" />;
export const AestheticCoursePage = () => <TherapyCoursePage kind="aesthetic" />;

function SessionModal({ kind, open, course, onClose, onSaved }) {
  const K = KINDS[kind];
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (open) { form.setErrors({}); form.setValues({ pain_before: '', pain_after: '', notes: '', details: {} }); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    const details = Object.fromEntries(Object.entries(v.details || {}).filter(([, x]) => x));
    const body = { notes: v.notes || null, details: Object.keys(details).length ? details : null, pain_before: v.pain_before === '' ? null : Number(v.pain_before), pain_after: v.pain_after === '' ? null : Number(v.pain_after) };
    try {
      const out = await form.submit(() => api.post(`/${K.api}/${course.id}/sessions`, body));
      toast.success(t('saved'));
      onSaved(out);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={`${t('tc_record')} #${(course?.sessions?.length || 0) + 1}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {kind === 'physio' && (
          <>
            <Field label={t('tc_pain_before')} error={form.errors.pain_before}><Input type="number" min="0" max="10" dir="ltr" value={v.pain_before ?? ''} onChange={(e) => form.set('pain_before', e.target.value)} /></Field>
            <Field label={t('tc_pain_after')} error={form.errors.pain_after}><Input type="number" min="0" max="10" dir="ltr" value={v.pain_after ?? ''} onChange={(e) => form.set('pain_after', e.target.value)} /></Field>
          </>
        )}
        {DETAIL_FIELDS[kind].map((k) => (
          <Field key={k} label={t(`tc_d_${k}`)} error={form.errors[`details.${k}`]}><Input value={v.details?.[k] || ''} onChange={(e) => form.set('details', { ...v.details, [k]: e.target.value })} /></Field>
        ))}
        <Field label={t('notes')} className="sm:col-span-2" error={form.errors.notes}><Textarea className="min-h-[80px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- patient tab

export function PatientTherapyTab({ kind, patient }) {
  const K = KINDS[kind];
  const { t } = useI18n();
  const navigate = useNavigate();
  const [v, setV] = useState(0);
  const [creating, setCreating] = useState(false);
  const res = useResource(`/patients/${patient.id}/${K.api}`, { _v: v });
  const list = res.data?.data || [];
  return (
    <Card title={t(K.nav)} actions={<Button size="sm" icon={Plus} onClick={() => setCreating(true)}>{t(`tc_new_${kind}`)}</Button>}>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : !list.length ? <EmptyState title={t('tc_patient_empty')} hint="" /> : (
        <div className="space-y-2">
          {list.map((c) => (
            <button key={c.id} type="button" onClick={() => navigate(`${K.path}/${c.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-start hover:border-brand-300 hover:bg-slate-50">
              <span className="inline-flex flex-wrap items-center gap-2 text-sm"><span className="num font-medium">{c.number}</span><span>{c.title}</span><CourseStatusBadge status={c.status} /></span>
              <Progress done={c.done_sessions} total={c.total_sessions} />
            </button>
          ))}
        </div>
      )}
      <NewCourseModal kind={kind} open={creating} patient={patient} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setV((x) => x + 1); }} />
    </Card>
  );
}

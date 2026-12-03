import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowRight, Ban, CheckCheck, FilePlus2, FlaskConical, History, Pencil, Plus, Printer, Save, TestTube } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { ActiveBadge } from '../../components/status';
import { OrgFooter, OrgLetterhead, PatientPicker } from '../../components/tenant';
import { Badge, Button, Card, Checkbox, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, SearchInput, Select, Spinner, Textarea, cx, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

const STATUS_TONES = { ordered: 'amber', collected: 'blue', completed: 'green', cancelled: 'slate' };
const FLAG_TONES = { normal: 'green', low: 'blue', high: 'amber', abnormal: 'amber', critical: 'red' };
const FLAGS = ['normal', 'low', 'high', 'abnormal', 'critical'];

export function LabStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={STATUS_TONES[status]}>{t(`lab_st_${status}`)}</Badge>;
}

function FlagBadge({ flag }) {
  const { t } = useI18n();
  return flag ? <Badge tone={FLAG_TONES[flag]}>{t(`lab_flag_${flag}`)}</Badge> : null;
}

/** Who may open the "new order" form: lab staff, or clinicians who write medical records. */
export function useCanOrderLab() {
  const { can } = useAuth();
  return can('lab.manage') || (can('lab.view') && can('medical_records.write'));
}

// ---------------------------------------------------------------- orders list

export default function LabOrders() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { dateTime } = useOrg();
  const navigate = useNavigate();
  const list = useList('/lab-orders', { sort: '-ordered_at' });
  const [creating, setCreating] = useState(false);
  const canOrder = useCanOrderLab();

  const columns = [
    { key: 'number', label: t('number'), render: (x) => (
      <span className="inline-flex items-center gap-1.5"><span className="num whitespace-nowrap font-medium text-slate-800">{x.number}</span>{x.priority === 'urgent' && <Badge tone="red">{t('lab_urgent')}</Badge>}</span>
    ) },
    { key: 'ordered_at', label: t('lab_ordered_at'), sortable: true, render: (x) => <span className="num text-slate-600">{dateTime(x.ordered_at)}</span> },
    { key: 'patient', label: t('patient'), render: (x) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{patientName(x.patient)}</p><p className="num text-xs text-slate-500">{x.patient?.file_number}</p></div> },
    { key: 'tests', label: t('lab_tests'), className: 'max-w-xs', render: (x) => <p className="truncate text-slate-700" title={x.tests.join('، ')}>{x.tests.join('، ')}</p> },
    { key: 'doctor', label: t('doctor'), render: (x) => <span className="text-slate-600">{x.doctor?.name || '—'}</span> },
    { key: 'progress', label: t('lab_results'), render: (x) => <span className="num text-slate-600">{x.resulted_count}/{x.items_count}</span> },
    { key: 'status', label: t('status'), render: (x) => <LabStatusBadge status={x.status} /> },
  ];

  return (
    <>
      <PageHeader
        title={t('tnav_lab')}
        actions={
          <>
            {can('lab.manage') && <Button variant="secondary" icon={TestTube} onClick={() => navigate('/app/lab/tests')}>{t('lab_catalog')}</Button>}
            {canOrder && <Button icon={Plus} onClick={() => setCreating(true)}>{t('lab_new_order')}</Button>}
          </>
        }
      />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput placeholder={t('lab_search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-40" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            {['ordered', 'collected', 'completed', 'cancelled'].map((s) => <option key={s} value={s}>{t(`lab_st_${s}`)}</option>)}
          </Select>
          <Select className="sm:w-36" value={list.params['filter.priority'] || ''} onChange={(e) => list.setParam('filter.priority', e.target.value)} aria-label={t('lab_priority')}>
            <option value="">{t('lab_priority')}: {t('all')}</option>
            <option value="urgent">{t('lab_urgent')}</option>
            <option value="routine">{t('lab_routine')}</option>
          </Select>
          <Field label={t('from')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('to')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value)} /></Field>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(x) => navigate(`/app/lab/${x.id}`)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <NewLabOrderModal open={creating} onClose={() => setCreating(false)} onSaved={(o) => navigate(`/app/lab/${o.id}`)} />
    </>
  );
}

// ---------------------------------------------------------------- new order

export function NewLabOrderModal({ open, patient, onClose, onSaved }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { money } = useOrg();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  const [q, setQ] = useState('');
  const tests = useResource(open ? '/lab-tests' : null, { per_page: 200 });
  const pickDoctor = can('lab.manage') && can('appointments.view');
  const doctors = useResource(open && pickDoctor ? '/doctors' : null);

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ patient: patient || null, test_ids: [], doctor_id: '', priority: 'routine', clinical_notes: '' });
    setQ('');
  }, [open, patient]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => tests.data?.data || [], [tests.data]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? all.filter((x) => [x.name, x.code, x.category].some((f) => f?.toLowerCase().includes(s))) : all;
  }, [all, q]);
  const ids = v.test_ids || [];
  const total = all.filter((x) => ids.includes(x.id)).reduce((s, x) => s + Number(x.price), 0);
  const toggle = (id, on) => form.set('test_ids', on ? [...ids, id] : ids.filter((x) => x !== id));

  const submit = async () => {
    if (!v.patient) return form.setErrors({ patient_id: t('lab_pick_patient') });
    const body = { test_ids: ids, priority: v.priority, clinical_notes: v.clinical_notes || null, doctor_id: v.doctor_id ? Number(v.doctor_id) : null };
    try {
      const res = await form.submit(() => api.post(`/patients/${v.patient.id}/lab-orders`, body));
      toast.success(t('lab_order_saved', { number: res.data.number }));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={t('lab_new_order')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} disabled={!ids.length} onClick={submit}>{t('lab_send_order')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('patient')} required className="sm:col-span-2" error={form.errors.patient_id}>
          <PatientPicker value={v.patient} onChange={(p) => form.set('patient', p)} disabled={!!patient} invalid={!!form.errors.patient_id} />
        </Field>
        {pickDoctor && (
          <Field label={t('lab_ordering_doctor')} hint={t('optional')} error={form.errors.doctor_id}>
            <Select value={v.doctor_id || ''} onChange={(e) => form.set('doctor_id', e.target.value)}>
              <option value="">{t('none_option')}</option>
              {(doctors.data?.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('lab_priority')} error={form.errors.priority}>
          <Select value={v.priority || 'routine'} onChange={(e) => form.set('priority', e.target.value)}>
            <option value="routine">{t('lab_routine')}</option>
            <option value="urgent">{t('lab_urgent')}</option>
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-700">{t('lab_tests')} <span className="text-rose-500">*</span></p>
            <span className="text-xs text-slate-500">{t('lab_selected', { n: ids.length })} · <span className="num">{money(total)}</span></span>
          </div>
          {form.errors.test_ids && <p className="mb-2 text-xs text-rose-600">{form.errors.test_ids}</p>}
          <Input placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} className="mb-2" />
          <div className="scroll-thin max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {tests.loading && !tests.data ? <div className="flex justify-center py-4"><Spinner /></div> : !all.length ? (
              <p className="py-4 text-center text-sm text-slate-500">{t('lab_catalog_empty')}</p>
            ) : shown.map((x) => (
              <Checkbox
                key={x.id}
                checked={ids.includes(x.id)}
                onChange={(on) => toggle(x.id, on)}
                label={<span className="flex w-full items-center justify-between gap-3"><span>{x.name}{x.code && <span className="num ms-1 text-xs text-slate-400">{x.code}</span>}</span><span className="num text-xs text-slate-500">{money(x.price)}</span></span>}
              />
            ))}
          </div>
        </div>
        <Field label={t('lab_clinical_notes')} hint={t('optional')} className="sm:col-span-2" error={form.errors.clinical_notes}>
          <Textarea className="min-h-[60px]" value={v.clinical_notes || ''} onChange={(e) => form.set('clinical_notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- order page

export function LabOrderPage() {
  const { id } = useParams();
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { context } = useAuth();
  const { money, dateTime, date } = useOrg();
  const res = useResource(`/lab-orders/${id}`);
  const o = res.data?.data;
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [amending, setAmending] = useState(null);

  useEffect(() => {
    if (!o) return;
    setDraft(Object.fromEntries(o.items.map((i) => [i.id, { value: i.result_value ?? '', flag: i.result_flag ?? '', notes: i.result_notes ?? '' }])));
  }, [o]);

  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!o) return <LoadingBlock />;
  const open = ['ordered', 'collected'].includes(o.status);
  const editable = open && o.can.manage;
  const dirty = editable && o.items.some((i) => (draft[i.id]?.value ?? '') !== (i.result_value ?? '') || (draft[i.id]?.flag ?? '') !== (i.result_flag ?? '') || (draft[i.id]?.notes ?? '') !== (i.result_notes ?? ''));

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const out = await fn();
      if (out?.data?.items) res.setData(out);
      else res.reload();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.apiError(e);
    } finally {
      setBusy(null);
    }
  };
  const saveResults = () => api.put(`/lab-orders/${o.id}/results`, { results: o.items.map((i) => ({ id: i.id, value: draft[i.id]?.value || null, flag: draft[i.id]?.flag || null, notes: draft[i.id]?.notes || null })) });
  const complete = async () => {
    if (!(await toast.confirm(t('lab_complete_confirm'), { confirmLabel: t('lab_complete') }))) return;
    run('complete', async () => { if (dirty) await saveResults(); return api.post(`/lab-orders/${o.id}/complete`); }, t('lab_completed'));
  };
  const bill = () => run('bill', async () => { const r = await api.post(`/lab-orders/${o.id}/bill`); navigate(`/app/invoices/${r.data.id}`); return null; });
  const setD = (itemId, k, val) => setDraft((d) => ({ ...d, [itemId]: { ...d[itemId], [k]: val } }));

  return (
    <>
      <PageHeader
        back={<Link to="/app/lab" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_lab')}</Link>}
        title={<span className="inline-flex flex-wrap items-center gap-2"><span className="num">{o.number}</span><LabStatusBadge status={o.status} />{o.priority === 'urgent' && <Badge tone="red">{t('lab_urgent')}</Badge>}</span>}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {o.can.manage && o.status === 'ordered' && <Button variant="secondary" icon={TestTube} loading={busy === 'collect'} onClick={() => run('collect', () => api.post(`/lab-orders/${o.id}/collect`), t('lab_collected'))}>{t('lab_collect')}</Button>}
            {editable && <Button variant="secondary" icon={Save} disabled={!dirty} loading={busy === 'save'} onClick={() => run('save', saveResults, t('saved'))}>{t('lab_save_results')}</Button>}
            {editable && <Button icon={CheckCheck} loading={busy === 'complete'} onClick={complete}>{t('lab_complete')}</Button>}
            {o.can.bill && <Button variant="secondary" icon={FilePlus2} loading={busy === 'bill'} onClick={bill}>{t('lab_bill')}</Button>}
            {o.invoice && o.invoice.status !== 'void' && <Link to={`/app/invoices/${o.invoice.id}`} className="inline-flex h-10 items-center rounded-lg px-3 text-sm text-brand-700 hover:bg-brand-50"><span className="num">{o.invoice.number}</span></Link>}
            {o.status === 'completed' && o.can.results && <Button variant="secondary" icon={Printer} onClick={() => window.print()}>{t('lab_print_report')}</Button>}
            {o.can.cancel && <Button variant="danger-ghost" icon={Ban} onClick={() => setCancelling(true)}>{t('lab_cancel')}</Button>}
          </div>
        }
      />
      {o.status === 'cancelled' && <div className="mb-4 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700"><b>{t('lab_st_cancelled')}</b> · <span className="num">{dateTime(o.cancelled_at)}</span> — {o.cancel_reason}</div>}

      <Card>
        <div className="mb-5 flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row">
          <OrgLetterhead org={context?.organization}>
            <p className="mt-1 text-sm font-semibold text-slate-700">{t('lab_report_title')}</p>
          </OrgLetterhead>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-slate-500">{t('patient')}</dt>
            <dd><Link to={`/app/patients/${o.patient.id}`} className="font-semibold text-slate-900 hover:text-brand-700">{patientName(o.patient)}</Link> <span className="num text-slate-500">{o.patient.file_number}</span></dd>
            {o.patient.date_of_birth && <><dt className="text-slate-500">{t('pf_date_of_birth')}</dt><dd className="num">{date(o.patient.date_of_birth)}</dd></>}
            <dt className="text-slate-500">{t('lab_ordering_doctor')}</dt><dd>{o.doctor?.name || '—'}</dd>
            <dt className="text-slate-500">{t('lab_ordered_at')}</dt><dd className="num">{dateTime(o.ordered_at)}</dd>
            {o.collected_at && <><dt className="text-slate-500">{t('lab_collected_at')}</dt><dd className="num">{dateTime(o.collected_at)}</dd></>}
            {o.completed_at && <><dt className="text-slate-500">{t('lab_completed_at')}</dt><dd className="num">{dateTime(o.completed_at)} · {o.completer?.name}</dd></>}
          </dl>
        </div>
        {o.clinical_notes && <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"><span className="text-slate-500">{t('lab_clinical_notes')}: </span>{o.clinical_notes}</p>}

        {!o.can.results ? (
          <>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {o.items.map((i) => <li key={i.id} className="flex justify-between px-3 py-2 text-sm"><span>{i.name}</span><span className="num text-slate-600">{money(i.price)}</span></li>)}
            </ul>
            <p className="mt-3 text-xs text-slate-500">{t('lab_results_hidden')}</p>
          </>
        ) : (
          <div className="scroll-thin -mx-4 overflow-x-auto sm:-mx-5">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="px-4 py-2 text-start sm:ps-5">{t('lab_test')}</th>
                  <th className="px-3 py-2 text-start">{t('lab_result')}</th>
                  <th className="px-3 py-2 text-start">{t('unit')}</th>
                  <th className="px-3 py-2 text-start">{t('lab_reference_range')}</th>
                  <th className="px-3 py-2 text-start">{t('lab_flag')}</th>
                  <th className="px-4 py-2 text-start sm:pe-5">{t('notes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {o.items.map((i) => (
                  <tr key={i.id} className="align-top">
                    <td className="px-4 py-2.5 font-medium text-slate-900 sm:ps-5">{i.name}</td>
                    {editable ? (
                      <>
                        <td className="px-3 py-1.5"><Input className="h-9 min-w-[8rem]" value={draft[i.id]?.value ?? ''} onChange={(e) => setD(i.id, 'value', e.target.value)} aria-label={`${t('lab_result')} ${i.name}`} /></td>
                        <td className="px-3 py-2.5 text-slate-500" dir="ltr">{i.unit || ''}</td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-slate-500">{i.reference_range || ''}</td>
                        <td className="px-3 py-1.5">
                          <Select className="h-9 min-w-[8rem]" value={draft[i.id]?.flag ?? ''} onChange={(e) => setD(i.id, 'flag', e.target.value)} aria-label={t('lab_flag')}>
                            <option value="">—</option>
                            {FLAGS.map((f) => <option key={f} value={f}>{t(`lab_flag_${f}`)}</option>)}
                          </Select>
                        </td>
                        <td className="px-4 py-1.5 sm:pe-5"><Input className="h-9 min-w-[10rem]" value={draft[i.id]?.notes ?? ''} onChange={(e) => setD(i.id, 'notes', e.target.value)} aria-label={t('notes')} /></td>
                      </>
                    ) : (
                      <>
                        <td className={cx('num px-3 py-2.5 font-semibold', ['high', 'low', 'abnormal', 'critical'].includes(i.result_flag) ? 'text-rose-700' : 'text-slate-900')}>
                          {i.result_value ?? '—'}
                          {i.history?.length > 0 && (
                            <div className="mt-1 space-y-0.5 text-xs font-normal text-slate-500">
                              {i.history.map((h, k) => <p key={k} className="flex items-center gap-1"><History className="h-3 w-3" /><s>{h.result_value}</s> · {date(h.replaced_at)} · {h.reason}</p>)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500" dir="ltr">{i.unit || ''}</td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-slate-500">{i.reference_range || ''}</td>
                        <td className="px-3 py-2.5"><FlagBadge flag={i.result_flag} /></td>
                        <td className="px-4 py-2.5 text-slate-600 sm:pe-5">
                          <span className="inline-flex items-start gap-2">
                            {i.result_notes || ''}
                            {o.status === 'completed' && o.can.manage && <Button size="icon" variant="ghost" icon={Pencil} className="print:hidden" onClick={() => setAmending(i)} aria-label={t('lab_amend')} title={t('lab_amend')} />}
                          </span>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <OrgFooter org={context?.organization} />
      </Card>

      <VoidModal
        open={cancelling}
        title={t('lab_cancel')}
        hint={t('lab_cancel_hint')}
        onClose={() => setCancelling(false)}
        onConfirm={async (reason) => { const out = await api.post(`/lab-orders/${o.id}/cancel`, { reason }); res.setData(out); setCancelling(false); }}
      />
      <AmendModal item={amending} orderId={o.id} onClose={() => setAmending(null)} onSaved={(out) => { res.setData(out); setAmending(null); }} />
    </>
  );
}

function AmendModal({ item, orderId, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (item) { form.setErrors({}); form.setValues({ value: item.result_value || '', flag: item.result_flag || '', notes: item.result_notes || '', reason: '' }); }
  }, [item]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    try {
      const out = await form.submit(() => api.post(`/lab-orders/${orderId}/items/${item.id}/amend`, { ...v, flag: v.flag || null, notes: v.notes || null }));
      toast.success(t('lab_amended'));
      onSaved(out);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={!!item} onClose={onClose} size="sm" title={`${t('lab_amend')} — ${item?.name || ''}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <p className="mb-3 text-sm leading-6 text-slate-600">{t('lab_amend_hint')}</p>
      <div className="space-y-3">
        <Field label={t('lab_result')} required error={form.errors.value}><Input autoFocus value={v.value || ''} onChange={(e) => form.set('value', e.target.value)} /></Field>
        <Field label={t('lab_flag')} error={form.errors.flag}>
          <Select value={v.flag || ''} onChange={(e) => form.set('flag', e.target.value)}><option value="">—</option>{FLAGS.map((f) => <option key={f} value={f}>{t(`lab_flag_${f}`)}</option>)}</Select>
        </Field>
        <Field label={t('notes')} error={form.errors.notes}><Input value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} /></Field>
        <Field label={t('lab_amend_reason')} required error={form.errors.reason}><Input value={v.reason || ''} onChange={(e) => form.set('reason', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- patient tab

export function PatientLabTab({ patient }) {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const navigate = useNavigate();
  const [v, setV] = useState(0);
  const [creating, setCreating] = useState(false);
  const res = useResource(`/patients/${patient.id}/lab-orders`, { _v: v });
  const canOrder = useCanOrderLab();
  const orders = res.data?.data || [];

  return (
    <Card title={t('tab_lab')} actions={canOrder && <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>{t('lab_new_order')}</Button>}>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : !orders.length ? (
        <EmptyState title={t('lab_patient_empty')} hint="" />
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <button key={o.id} type="button" onClick={() => navigate(`/app/lab/${o.id}`)} className="block w-full rounded-lg border border-slate-200 p-3 text-start hover:border-brand-300 hover:bg-slate-50">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <FlaskConical className="h-4 w-4 text-slate-400" />
                <span className="num font-medium">{o.number}</span>
                <LabStatusBadge status={o.status} />
                <span className="num text-xs text-slate-500">{dateTime(o.ordered_at)}</span>
                {o.doctor && <span className="text-xs text-slate-500">· {o.doctor.name}</span>}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {o.items.map((i) => (
                  <span key={i.id} className="text-slate-600">
                    {i.name}: <b className={cx('num', ['high', 'low', 'abnormal', 'critical'].includes(i.result_flag) ? 'text-rose-700' : 'text-slate-900')}>{o.status === 'completed' ? (i.result_value ?? '—') : t('lab_pending')}</b>
                    {o.status === 'completed' && i.unit && <span className="text-xs text-slate-400" dir="ltr"> {i.unit}</span>}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      )}
      <NewLabOrderModal open={creating} patient={patient} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setV((x) => x + 1); }} />
    </Card>
  );
}

// ---------------------------------------------------------------- catalog

const EMPTY_TEST = { code: '', name: '', category: '', sample_type: '', unit: '', reference_range: '', price: '', is_active: true };

export function LabTests() {
  const { t } = useI18n();
  const { money } = useOrg();
  const list = useList('/lab-tests', { sort: 'name', all: '1' });
  const [editing, setEditing] = useState(null);

  const columns = [
    { key: 'name', label: t('name'), sortable: true, render: (x) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{x.name}</p><p className="num text-xs text-slate-500">{x.code || ''}</p></div> },
    { key: 'category', label: t('category'), sortable: true, render: (x) => <span className="text-slate-600">{x.category || '—'}</span> },
    { key: 'sample_type', label: t('lab_sample_type'), render: (x) => <span className="text-slate-600">{x.sample_type || '—'}</span> },
    { key: 'unit', label: t('unit'), render: (x) => <span className="text-slate-600" dir="ltr">{x.unit || '—'}</span> },
    { key: 'reference_range', label: t('lab_reference_range'), render: (x) => <span className="num text-slate-600">{x.reference_range || '—'}</span> },
    { key: 'price', label: t('price'), sortable: true, className: 'text-end', render: (x) => <span className="num font-medium">{money(x.price)}</span> },
    { key: 'is_active', label: t('status'), render: (x) => <ActiveBadge active={x.is_active} /> },
  ];

  return (
    <>
      <PageHeader
        back={<Link to="/app/lab" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_lab')}</Link>}
        title={t('lab_catalog')}
        actions={<Button icon={Plus} onClick={() => setEditing({})}>{t('lab_test_new')}</Button>}
      />
      <Card>
        <div className="mb-4"><SearchInput placeholder={t('search')} value={list.params.search} onChange={(val) => list.setParam('search', val)} /></div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={setEditing}
          empty={!list.params.search ? <EmptyState title={t('lab_catalog_empty')} hint={t('lab_catalog_empty_hint')} /> : undefined} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <LabTestModal test={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
    </>
  );
}

function LabTestModal({ test, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(EMPTY_TEST);
  const v = form.values;
  const isNew = test && !test.id;
  useEffect(() => {
    if (!test) return;
    form.setErrors({});
    form.setValues(test.id ? Object.fromEntries(Object.keys(EMPTY_TEST).map((k) => [k, test[k] ?? ''])) : EMPTY_TEST);
  }, [test]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' ? null : x]));
    try {
      await form.submit(() => (isNew ? api.post('/lab-tests', body) : api.patch(`/lab-tests/${test.id}`, body)));
      toast.success(t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={!!test} onClose={onClose} title={isNew ? t('lab_test_new') : t('lab_test_edit')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required className="sm:col-span-2" error={form.errors.name}><Input autoFocus value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('code')} hint={t('optional')} error={form.errors.code}><Input dir="ltr" value={v.code} onChange={(e) => form.set('code', e.target.value)} /></Field>
        <Field label={t('price')} required error={form.errors.price}><Input type="number" min="0" step="0.01" dir="ltr" value={v.price} onChange={(e) => form.set('price', e.target.value)} /></Field>
        <Field label={t('category')} error={form.errors.category}><Input value={v.category} onChange={(e) => form.set('category', e.target.value)} /></Field>
        <Field label={t('lab_sample_type')} error={form.errors.sample_type}><Input value={v.sample_type} onChange={(e) => form.set('sample_type', e.target.value)} /></Field>
        <Field label={t('unit')} error={form.errors.unit}><Input dir="ltr" value={v.unit} onChange={(e) => form.set('unit', e.target.value)} /></Field>
        <Field label={t('lab_reference_range')} error={form.errors.reference_range}><Input dir="ltr" value={v.reference_range} onChange={(e) => form.set('reference_range', e.target.value)} /></Field>
        {!isNew && <Checkbox checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} />}
      </div>
    </Modal>
  );
}

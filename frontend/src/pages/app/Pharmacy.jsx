import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowRight, Ban, PackageCheck, Pill, Plus, Printer, Trash2 } from 'lucide-react';
import { api, openFile } from '../../lib/api';
import { AllergyBanner, AllergyConflictModal } from '../../components/PatientSafety';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { OrgFooter, OrgLetterhead } from '../../components/tenant';
import { Badge, Button, Card, Checkbox, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, SearchInput, Select, Textarea, cx, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

const TONES = { active: 'amber', partial: 'blue', dispensed: 'green', cancelled: 'slate' };
const qty = (x) => Number(x).toLocaleString('en', { maximumFractionDigits: 2 });

export function RxStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={TONES[status]}>{t(`rx_st_${status}`)}</Badge>;
}

const sig = (i) => [i.dose, i.frequency, i.duration].filter(Boolean).join(' · ');

// ---------------------------------------------------------------- list

export default function Prescriptions() {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const navigate = useNavigate();
  const list = useList('/prescriptions', { sort: '-prescribed_at' });

  const columns = [
    { key: 'number', label: t('number'), render: (x) => <span className="num whitespace-nowrap font-medium text-slate-800">{x.number}</span> },
    { key: 'prescribed_at', label: t('date'), sortable: true, render: (x) => <span className="num whitespace-nowrap text-slate-600">{dateTime(x.prescribed_at)}</span> },
    { key: 'patient', label: t('patient'), render: (x) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{patientName(x.patient)}</p><p className="num text-xs text-slate-500">{x.patient?.file_number}</p></div> },
    { key: 'items', label: t('rx_drugs'), className: 'max-w-xs', render: (x) => <p className="truncate text-slate-700" dir="auto">{x.items.map((i) => i.drug_name).join('، ')}</p> },
    { key: 'doctor', label: t('doctor'), render: (x) => <span className="text-slate-600">{x.doctor?.name || '—'}</span> },
    { key: 'status', label: t('status'), render: (x) => <RxStatusBadge status={x.status} /> },
  ];

  return (
    <>
      <PageHeader title={t('tnav_pharmacy')} subtitle={t('rx_list_hint')} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput placeholder={t('rx_search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-44" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            {Object.keys(TONES).map((s) => <option key={s} value={s}>{t(`rx_st_${s}`)}</option>)}
          </Select>
          <Field label={t('from')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('to')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value)} /></Field>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(x) => navigate(`/app/pharmacy/${x.id}`)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- prescription page

export function PrescriptionPage() {
  const { id } = useParams();
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { context } = useAuth();
  const { dateTime, date, money } = useOrg();
  const res = useResource(`/prescriptions/${id}`);
  const rx = res.data?.data;
  const [qtys, setQtys] = useState({});
  const [bill, setBill] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const left = (i) => Number(i.quantity) - Number(i.dispensed_quantity);
  useEffect(() => {
    if (rx) setQtys(Object.fromEntries(rx.items.filter((i) => i.inventory_item_id).map((i) => [i.id, String(Math.min(left(i), Math.max(0, Number(i.stock_item?.quantity ?? 0))))])));
  }, [rx]);

  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!rx) return <LoadingBlock />;
  const dispensable = rx.can.dispense && rx.items.some((i) => i.inventory_item_id && left(i) > 0);
  const total = rx.items.reduce((s, i) => s + (Number(qtys[i.id] || 0) * Number(i.stock_item?.sell_price || 0)), 0);

  const dispense = async () => {
    setBusy(true);
    try {
      const out = await api.post(`/prescriptions/${rx.id}/dispense`, { lines: Object.entries(qtys).map(([k, q]) => ({ id: Number(k), quantity: q || 0 })), bill: bill && rx.can.bill });
      toast.success(t('rx_dispensed'));
      if (out.invoice) navigate(`/app/invoices/${out.invoice.id}`);
      else res.setData({ data: out.data });
    } catch (e) {
      toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        back={<Link to="/app/pharmacy" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_pharmacy')}</Link>}
        title={<span className="inline-flex flex-wrap items-center gap-2"><span className="num">{rx.number}</span><RxStatusBadge status={rx.status} /></span>}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
          <Button variant="secondary" onClick={() => openFile(`/prescriptions/${rx.id}/pdf`).catch(toast.apiError)}>{t('pdf')}</Button>
          {rx.can.cancel && <Button variant="danger-ghost" icon={Ban} onClick={() => setCancelling(true)}>{t('rx_cancel')}</Button>}
        </div>}
      />
      <div className="print:hidden"><AllergyBanner allergies={rx.patient?.allergies} /></div>
      {rx.status === 'cancelled' && <div className="mb-4 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700"><b>{t('rx_st_cancelled')}</b> · <span className="num">{dateTime(rx.cancelled_at)}</span> — {rx.cancel_reason}</div>}

      <Card>
        <div className="mb-5 flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row">
          <OrgLetterhead org={context?.organization}><p className="mt-1 text-sm font-semibold text-slate-700">{t('rx_title')}</p></OrgLetterhead>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-slate-500">{t('patient')}</dt>
            <dd><Link to={`/app/patients/${rx.patient.id}`} className="font-semibold text-slate-900 hover:text-brand-700">{patientName(rx.patient)}</Link> <span className="num text-slate-500">{rx.patient.file_number}</span></dd>
            {rx.patient.date_of_birth && <><dt className="text-slate-500">{t('pf_date_of_birth')}</dt><dd className="num">{date(rx.patient.date_of_birth)}</dd></>}
            <dt className="text-slate-500">{t('doctor')}</dt><dd>{rx.doctor?.name || '—'}</dd>
            <dt className="text-slate-500">{t('date')}</dt><dd className="num">{dateTime(rx.prescribed_at)}</dd>
          </dl>
        </div>

        <ol className="space-y-3">
          {rx.items.map((i, k) => (
            <li key={i.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900" dir="auto"><span className="num me-1 text-slate-400">{k + 1}.</span>{i.drug_name}</p>
                {sig(i) && <p className="text-sm text-slate-700" dir="auto">{sig(i)}</p>}
                {i.instructions && <p className="text-sm text-slate-500" dir="auto">{i.instructions}</p>}
                <p className="mt-1 text-xs text-slate-500">
                  {t('rx_qty')}: <span className="num">{qty(i.quantity)}</span>
                  {i.inventory_item_id ? <> · {t('rx_dispensed_qty')}: <span className="num">{qty(i.dispensed_quantity)}</span>{rx.can.dispense && <> · {t('rx_in_stock')}: <span className="num">{qty(i.stock_item?.quantity ?? 0)}</span></>}</> : <> · <span className="text-amber-700">{t('rx_external')}</span></>}
                </p>
              </div>
              {rx.can.dispense && i.inventory_item_id && left(i) > 0 && (
                <div className="flex items-center gap-2 print:hidden">
                  <div className="w-24"><Input type="number" min="0" max={left(i)} step="1" dir="ltr" className="h-9" value={qtys[i.id] ?? ''} onChange={(e) => setQtys((q) => ({ ...q, [i.id]: e.target.value }))} aria-label={`${t('rx_dispense_qty')} ${i.drug_name}`} /></div>
                  {i.stock_item?.sell_price && <span className="num text-xs text-slate-500">× {money(i.stock_item.sell_price)}</span>}
                </div>
              )}
            </li>
          ))}
        </ol>
        {rx.notes && <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{rx.notes}</p>}

        {dispensable && (
          <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
            {rx.can.bill ? <Checkbox checked={bill} onChange={setBill} label={<span>{t('rx_bill')} <span className="num font-semibold">{money(total)}</span></span>} hint={t('rx_bill_hint')} /> : <span />}
            <Button icon={PackageCheck} loading={busy} onClick={dispense}>{t('rx_dispense')}</Button>
          </div>
        )}
        {rx.dispenses?.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4 print:hidden">
            <p className="mb-2 text-sm font-semibold text-slate-700">{t('rx_history')}</p>
            <ul className="space-y-1 text-sm text-slate-600">
              {rx.dispenses.map((d) => <li key={d.id}><span className="num">{dateTime(d.moved_at)}</span> · {d.item?.name} × <span className="num">{qty(Math.abs(d.quantity))}</span></li>)}
            </ul>
          </div>
        )}
        <OrgFooter org={context?.organization} />
      </Card>
      <VoidModal open={cancelling} title={t('rx_cancel')} hint={t('rx_cancel_hint')} onClose={() => setCancelling(false)}
        onConfirm={async (reason) => { res.setData(await api.post(`/prescriptions/${rx.id}/cancel`, { reason })); setCancelling(false); }} />
    </>
  );
}

// ---------------------------------------------------------------- patient tab + new prescription

const EMPTY_LINE = { inventory_item_id: '', drug_name: '', dose: '', frequency: '', duration: '', quantity: '1', instructions: '' };

export function PatientPrescriptionsTab({ patient }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { dateTime } = useOrg();
  const navigate = useNavigate();
  const [v, setV] = useState(0);
  const [creating, setCreating] = useState(false);
  const res = useResource(`/patients/${patient.id}/prescriptions`, { _v: v });
  const list = res.data?.data || [];

  return (
    <Card title={t('tab_prescriptions')} actions={can('prescriptions.write') && <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>{t('rx_new')}</Button>}>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : !list.length ? <EmptyState title={t('rx_patient_empty')} hint="" /> : (
        <div className="space-y-3">
          {list.map((rx) => (
            <button key={rx.id} type="button" onClick={() => navigate(`/app/pharmacy/${rx.id}`)} className="block w-full rounded-lg border border-slate-200 p-3 text-start hover:border-brand-300 hover:bg-slate-50">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
                <Pill className="h-4 w-4 text-slate-400" />
                <span className="num font-medium">{rx.number}</span>
                <RxStatusBadge status={rx.status} />
                <span className="num text-xs text-slate-500">{dateTime(rx.prescribed_at)}</span>
                {rx.doctor && <span className="text-xs text-slate-500">· {rx.doctor.name}</span>}
              </div>
              <ul className="text-sm text-slate-700">{rx.items.map((i) => <li key={i.id} dir="auto">{i.drug_name}{sig(i) && <span className="text-slate-500"> — {sig(i)}</span>}</li>)}</ul>
            </button>
          ))}
        </div>
      )}
      <NewPrescriptionModal open={creating} patient={patient} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setV((x) => x + 1); }} />
    </Card>
  );
}

function NewPrescriptionModal({ open, patient, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({});
  const [lines, setLines] = useState([{ ...EMPTY_LINE, key: 1 }]);
  const meds = useResource(open ? '/medicines' : null, { per_page: 100 });
  const medList = useMemo(() => meds.data?.data || [], [meds.data]);

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ notes: '' });
    setLines([{ ...EMPTY_LINE, key: Date.now() }]);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (key, k, val) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [k]: val } : l)));
  const pick = (key, val) => {
    const m = medList.find((x) => String(x.id) === val);
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, inventory_item_id: val, drug_name: m ? m.name : l.drug_name } : l)));
  };
  const [conflict, setConflict] = useState(null);
  const submit = async (acknowledged = false) => {
    const items = lines.map(({ key, ...l }) => Object.fromEntries(Object.entries({ ...l, inventory_item_id: l.inventory_item_id ? Number(l.inventory_item_id) : '' }).map(([k, x]) => [k, x === '' ? null : x]))); // eslint-disable-line no-unused-vars
    try {
      const res = await form.submit(() => api.post(`/patients/${patient.id}/prescriptions`, { notes: form.values.notes || null, items, acknowledge_allergies: acknowledged }));
      setConflict(null);
      toast.success(t('rx_saved', { number: res.data.number }));
      onSaved(res.data);
    } catch (e) {
      if (e.code === 'allergy_conflict') setConflict(e.body);
      else if (e.status !== 422) toast.apiError(e);
    }
  };
  const err = (i, k) => form.errors[`items.${i}.${k}`];

  return (
    <Modal open={open} onClose={onClose} size="lg" title={t('rx_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={() => submit()}>{t('save')}</Button></>}>
      <AllergyBanner allergies={patient.allergies} />
      <AllergyConflictModal conflict={conflict} busy={form.submitting} onBack={() => setConflict(null)} onSave={() => submit(true)} />
      {form.errors.items && <p className="mb-3 text-sm text-rose-600">{form.errors.items}</p>}
      <div className="space-y-4">
        {lines.map((l, i) => (
          <div key={l.key} className="rounded-lg border border-slate-200 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
              <Field label={t('rx_stocked')} className="sm:col-span-3">
                <Select value={l.inventory_item_id} onChange={(e) => pick(l.key, e.target.value)}>
                  <option value="">{t('rx_not_stocked')}</option>
                  {medList.map((m) => <option key={m.id} value={m.id}>{m.name} ({qty(m.quantity)})</option>)}
                </Select>
              </Field>
              <Field label={t('rx_drug')} required className="sm:col-span-3" error={err(i, 'drug_name')}><Input dir="auto" value={l.drug_name} onChange={(e) => set(l.key, 'drug_name', e.target.value)} /></Field>
              <Field label={t('rx_dose')} className="sm:col-span-2"><Input dir="auto" placeholder="1 tab" value={l.dose} onChange={(e) => set(l.key, 'dose', e.target.value)} /></Field>
              <Field label={t('rx_frequency')} className="sm:col-span-2"><Input dir="auto" placeholder="3x/day" value={l.frequency} onChange={(e) => set(l.key, 'frequency', e.target.value)} /></Field>
              <Field label={t('rx_duration')} className="sm:col-span-2"><Input dir="auto" placeholder="7 days" value={l.duration} onChange={(e) => set(l.key, 'duration', e.target.value)} /></Field>
              <Field label={t('rx_qty')} className="sm:col-span-2" error={err(i, 'quantity')}><Input type="number" min="0.01" step="1" dir="ltr" value={l.quantity} onChange={(e) => set(l.key, 'quantity', e.target.value)} /></Field>
              <Field label={t('rx_instructions')} className="sm:col-span-3"><Input value={l.instructions} onChange={(e) => set(l.key, 'instructions', e.target.value)} /></Field>
              <div className={cx('flex items-end sm:col-span-1', lines.length < 2 && 'invisible')}>
                <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={t('remove_line')} title={t('remove_line')} />
              </div>
            </div>
          </div>
        ))}
        <Button variant="secondary" size="sm" icon={Plus} onClick={() => setLines((ls) => [...ls, { ...EMPTY_LINE, key: Date.now() }])}>{t('rx_add_drug')}</Button>
        <Field label={t('notes')} hint={t('optional')}><Textarea className="min-h-[60px]" value={form.values.notes || ''} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

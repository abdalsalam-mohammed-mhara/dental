import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ClipboardPen, Clock, FolderOpen, Minus, Package, Pencil, Plus, Search, Send, Stethoscope, Trash2, UserRound } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { patientName, useOrg } from '../../lib/org';
import { Badge, Button, Card, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Textarea, cx, useToast } from '../../components/ui';
import { PatientPicker, VisitOrderStatusBadge } from '../../components/tenant';
import { TeethChips, ToothPicker } from '../../components/teeth';
import { SessionTimer } from '../../components/session';

const ageOf = (dob) => {
  if (!dob) return null;
  const d = new Date(dob);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a -= 1;
  return a >= 0 ? a : null;
};

/**
 * Session sheet (opened when the doctor finishes a session, or from «يومي»): the patient's file
 * at a glance, then what was done — services from the price list on one or more teeth (Palmer:
 * UR/UL/LR/LL + 1–8, or A–E for milk teeth) and materials given — with their prices. Sending it
 * notifies the desk, which imports it into the invoice in one click.
 */
export default function SessionSheet() {
  const { t } = useI18n();
  const { money, dateTime } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const appointmentId = sp.get('appointment');
  const [patientId, setPatientId] = useState(sp.get('patient') || '');

  const patient = useResource(patientId ? `/patients/${patientId}` : null);
  const appointment = useResource(appointmentId ? `/appointments/${appointmentId}` : null);
  const catalog = useResource('/visit-orders/catalog');
  const history = useResource(patientId ? '/visit-orders' : null, { per_page: 5, filter: { patient_id: patientId } });

  const [tab, setTab] = useState('services');
  const [q, setQ] = useState('');
  const [lines, setLines] = useState([]);
  const [picking, setPicking] = useState(null); // { line?, service } for the tooth modal
  const [workDone, setWorkDone] = useState('');
  const [given, setGiven] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const services = useMemo(() => catalog.data?.data.services || [], [catalog.data]);
  const products = useMemo(() => catalog.data?.data.products || [], [catalog.data]);
  const needle = q.trim().toLowerCase();
  const shown = (tab === 'services' ? services : products).filter((x) => !needle || x.name.toLowerCase().includes(needle) || (x.code || x.brand || '').toLowerCase().includes(needle));

  const qtyOf = (l) => (l.kind === 'service' ? (l.teeth.length || Number(l.qty) || 1) : Number(l.qty) || 0);
  const priceOf = (l) => Number(l.kind === 'service' ? l.ref.price : l.ref.sell_price) || 0;
  const total = lines.reduce((s, l) => s + qtyOf(l) * priceOf(l), 0);

  const addProduct = (p) => setLines((ls) => {
    const cur = ls.find((l) => l.kind === 'product' && l.ref.id === p.id);
    if (cur) return ls.map((l) => (l === cur ? { ...l, qty: Math.min(l.qty + 1, Number(p.quantity)) } : l));
    return [...ls, { key: `p${p.id}`, kind: 'product', ref: p, qty: 1 }];
  });
  const saveTeeth = (teeth) => {
    const { line, service } = picking;
    if (line) setLines((ls) => ls.map((l) => (l.key === line.key ? { ...l, teeth } : l)));
    else setLines((ls) => [...ls, { key: `s${service.id}-${Date.now()}`, kind: 'service', ref: service, teeth, qty: 1 }]);
    setPicking(null);
    setErrors({});
  };
  const step = (l, d) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: Math.max(1, Math.min(x.qty + d, x.kind === 'product' ? Number(x.ref.quantity) : 99)) } : x)));

  const send = async () => {
    if (!patientId) {
      setErrors({ patient_id: t('rc_need_patient') });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await api.post('/visit-orders', {
        patient_id: Number(patientId),
        appointment_id: appointmentId ? Number(appointmentId) : null,
        items: lines.map((l) => (l.kind === 'service'
          ? { service_id: l.ref.id, teeth: l.teeth, quantity: l.teeth.length ? null : l.qty }
          : { inventory_item_id: l.ref.id, quantity: l.qty })),
        work_done: workDone || null,
        given: given || null,
        notes: notes || null,
      });
      toast.success(t('wf_order_sent'));
      navigate('/app/my-day');
    } catch (e) {
      if (e.status === 422) {
        setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0]])));
        toast.error(e.message);
      } else toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  const p = patient.data?.data;
  const a = appointment.data?.data;

  return (
    <>
      <PageHeader icon={ClipboardPen} title={t('wf_sheet_title')} subtitle={t('wf_sheet_subtitle')}
        actions={p && <Button variant="secondary" icon={FolderOpen} onClick={() => navigate(`/app/patients/${p.id}`)}>{t('wf_open_file')}</Button>} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          {/* Patient */}
          <Card bodyClassName="p-4">
            {!patientId ? (
              <Field label={t('rc_pick_patient')} required error={errors.patient_id}>
                <PatientPicker value={null} onChange={(x) => setPatientId(String(x.id))} />
              </Field>
            ) : patient.loading && !p ? <LoadingBlock /> : patient.error ? <ErrorState error={patient.error} onRetry={patient.reload} /> : p && (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200"><UserRound className="h-6 w-6" /></span>
                  <div>
                    <p className="text-lg font-bold text-slate-900">{patientName(p)} <span className="num text-xs font-normal text-slate-500">{p.file_number}</span></p>
                    <p className="text-sm text-slate-500">
                      {[ageOf(p.date_of_birth) !== null && t('rc_age', { n: ageOf(p.date_of_birth) }), p.gender && t(`gender_${p.gender}`), p.phone, p.blood_type].filter(Boolean).join(' · ')}
                    </p>
                    {p.notes && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800 ring-1 ring-amber-200">{p.notes}</p>}
                  </div>
                </div>
                {a && (
                  <div className="text-end text-xs text-slate-500">
                    <p className="flex items-center justify-end gap-1"><Clock className="h-3.5 w-3.5" />{a.service?.name || t('wf_md_no_service')}</p>
                    <div className="mt-1"><SessionTimer appointment={a} /></div>
                    {a.started_at && <p className="num mt-1">{dateTime(a.started_at)} → {a.finished_at ? dateTime(a.finished_at) : '…'}</p>}
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Catalog */}
          <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                {[['services', t('rc_tab_services', { n: services.length })], ['products', t('rc_tab_products', { n: products.length })]].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => { setTab(k); setQ(''); }}
                    className={cx('rounded-lg px-3 py-1.5 text-sm font-medium transition', tab === k ? 'bg-brand-gradient text-white shadow' : 'text-slate-600 hover:text-brand-700')}>{label}</button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(tab === 'services' ? 'rc_search_services' : 'rc_search_products')} />
              </div>
            </div>
            {catalog.loading && !catalog.data ? <LoadingBlock /> : catalog.error ? <ErrorState error={catalog.error} onRetry={catalog.reload} /> : (
              <div className="grid max-h-[28rem] grid-cols-2 gap-2.5 overflow-y-auto p-0.5 sm:grid-cols-3 xl:grid-cols-4">
                {shown.length ? shown.map((x) => (
                  <button key={x.id} type="button" onClick={() => (tab === 'services' ? setPicking({ service: x }) : addProduct(x))}
                    className={cx('flex flex-col justify-between rounded-xl border p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md',
                      tab === 'services' ? 'border-slate-200 bg-white hover:border-brand-300' : 'border-amber-200 bg-amber-50/30')}>
                    <p className="line-clamp-2 min-h-10 text-sm font-semibold text-slate-800">{x.name}</p>
                    <p className="num mt-1 text-sm font-bold text-emerald-600">{money(tab === 'services' ? x.price : x.sell_price)}</p>
                    <span className="mt-2 inline-flex items-center justify-center gap-1 text-xs font-medium text-brand-700">
                      {tab === 'services' ? <><Stethoscope className="h-3.5 w-3.5" />{t('wf_pick_teeth')}</> : <><Package className="h-3.5 w-3.5" />{t('rc_stock', { n: Number(x.quantity) })}</>}
                    </span>
                  </button>
                )) : <p className="col-span-full py-10 text-center text-sm text-slate-500">{t(tab === 'services' ? 'rc_no_services' : 'rc_no_products')}</p>}
              </div>
            )}
          </section>

          {/* Previous orders */}
          {patientId && (history.data?.data || []).length > 0 && (
            <Card title={t('wf_previous_orders')}>
              <ul className="divide-y divide-slate-100">
                {history.data.data.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-slate-800">{o.items.map((i) => i.description).join('، ') || o.work_done || '—'}</span>
                      <span className="num text-xs text-slate-400">{dateTime(o.created_at)} · {o.doctor?.name}</span>
                    </span>
                    <VisitOrderStatusBadge status={o.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* The order */}
        <aside className="h-fit space-y-4 rounded-2xl border border-brand-200 bg-white p-4 shadow-sm lg:sticky lg:top-20">
          <h2 className="flex items-center gap-2 rounded-xl bg-brand-gradient px-3 py-2 text-sm font-semibold text-white"><ClipboardPen className="h-4 w-4" />{t('wf_order_title')}</h2>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            {lines.length ? (
              <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {lines.map((l, i) => (
                  <li key={l.key} className="space-y-1.5 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-800">
                        {l.ref.name}
                        <Badge tone={l.kind === 'service' ? 'blue' : 'amber'}>{t(l.kind === 'service' ? 'rc_service' : 'rc_material')}</Badge>
                      </p>
                      <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="rounded p-1 text-rose-500 hover:bg-rose-50" aria-label={t('remove_line')}><Trash2 className="h-4 w-4" /></button>
                    </div>
                    {l.kind === 'service' && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {l.teeth.length ? <TeethChips teeth={l.teeth} /> : <span className="text-xs text-slate-400">{t('wf_no_teeth')}</span>}
                        <button type="button" onClick={() => setPicking({ line: l, service: l.ref })} className="flex items-center gap-0.5 text-xs text-brand-700 hover:underline"><Pencil className="h-3 w-3" />{t('wf_edit_teeth')}</button>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 text-sm">
                      {l.kind === 'service' && l.teeth.length ? <span className="num text-xs text-slate-500">{l.teeth.length} × {money(priceOf(l))}</span> : (
                        <div className="flex items-center gap-1" dir="ltr">
                          <button type="button" onClick={() => step(l, -1)} className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 hover:bg-slate-200" aria-label="-"><Minus className="h-3.5 w-3.5" /></button>
                          <span className="num w-8 text-center font-semibold">{l.qty}</span>
                          <button type="button" onClick={() => step(l, 1)} className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 hover:bg-slate-200" aria-label="+"><Plus className="h-3.5 w-3.5" /></button>
                          <span className="num ms-1 text-xs text-slate-500">× {money(priceOf(l))}</span>
                        </div>
                      )}
                      <b className="num text-slate-900">{money(qtyOf(l) * priceOf(l))}</b>
                    </div>
                    {Object.entries(errors).filter(([k]) => k.startsWith(`items.${i}`)).map(([k, v]) => <p key={k} className="text-xs text-rose-600">{v}</p>)}
                  </li>
                ))}
              </ul>
            ) : <p className="px-3 py-6 text-center text-sm text-slate-500">{errors.items || t('wf_order_empty')}</p>}
            <div className="flex items-center justify-between bg-slate-50 px-3 py-2 text-sm">
              <span className="font-semibold text-slate-700">{t('wf_order_total')}</span>
              <b className="num text-base text-slate-900">{money(total)}</b>
            </div>
          </div>
          <Field label={t('wf_work_done')} error={errors.work_done}><Textarea rows={3} value={workDone} onChange={(e) => setWorkDone(e.target.value)} placeholder={t('wf_work_done_ph')} /></Field>
          <Field label={t('wf_given')} error={errors.given}><Textarea rows={2} value={given} onChange={(e) => setGiven(e.target.value)} placeholder={t('wf_given_ph')} /></Field>
          <Field label={t('wf_notes')} error={errors.notes} hint={t('wf_notes_hint')}><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          {errors.appointment_id && <p className="text-sm text-rose-600">{errors.appointment_id}</p>}
          <Button className="w-full" icon={Send} loading={saving} onClick={send} disabled={!patientId}>{t('wf_send_to_desk')}</Button>
          <p className="text-center text-xs text-slate-400">{t('wf_send_hint')}</p>
          {p && <Link to={`/app/patients/${p.id}`} className="block text-center text-xs text-brand-700 hover:underline">{t('wf_open_file')}</Link>}
        </aside>
      </div>

      <TeethModal picking={picking} onClose={() => setPicking(null)} onSave={saveTeeth} />
    </>
  );
}

function TeethModal({ picking, onClose, onSave }) {
  const { t } = useI18n();
  const { money } = useOrg();
  const [teeth, setTeeth] = useState([]);
  const [lastKey, setLastKey] = useState(null);
  const key = picking ? (picking.line?.key || `new-${picking.service.id}`) : null;
  if (key !== lastKey) {
    setLastKey(key);
    setTeeth(picking?.line?.teeth || []);
  }
  if (!picking) return null;
  const price = Number(picking.service.price) || 0;
  return (
    <Modal open onClose={onClose} size="lg" title={`${picking.service.name} — ${money(price)}`}
      footer={
        <>
          <span className="me-auto text-sm text-slate-600">{teeth.length ? t('wf_teeth_selected', { n: teeth.length, total: money(price * teeth.length) }) : t('wf_teeth_none_hint')}</span>
          <Button variant="secondary" onClick={onClose}>{t('back')}</Button>
          <Button onClick={() => onSave(teeth)}>{picking.line ? t('save') : t('rc_add')}</Button>
        </>
      }>
      <ToothPicker value={teeth} onChange={setTeeth} />
    </Modal>
  );
}

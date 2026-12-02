import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowRight, ClipboardList, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Badge, Button, Card, Checkbox, Field, Input, PageHeader, Select, Textarea, cx, useToast } from '../../components/ui';
import { PatientPicker } from '../../components/tenant';

const newLine = () => ({ key: Math.random(), service_id: '', description: '', quantity: '1', unit_price: '', discount: '', tooth_number: '' });
const cents = (v) => Math.round((Number(v) || 0) * 100);
const procedureLine = (x) => ({ key: `p${x.id}`, procedure: x });
const isBlank = (l) => !l.procedure && !l.service_id && !l.description && !l.unit_price;

/**
 * New invoice. The totals shown here are a preview: the server recomputes every line in
 * cents, applies the patient's credit and assigns the number.
 */
export default function InvoiceCreate() {
  const { t } = useI18n();
  const { can, context } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { money } = useOrg();
  const [sp] = useSearchParams();
  const priceEditable = can('services.manage');
  const dental = context?.modules?.includes('dental_chart');

  const services = useResource('/services', { filter: { is_active: 1 }, per_page: 100 });
  const doctors = useResource(can('appointments.view') ? '/doctors' : null);
  const presetPatient = useResource(sp.get('patient') ? `/patients/${sp.get('patient')}` : null);
  const presetAppt = useResource(sp.get('appointment') ? `/appointments/${sp.get('appointment')}` : null);

  const [patient, setPatient] = useState(null);
  const [doctorId, setDoctorId] = useState('');
  const [lines, setLines] = useState([newLine()]);
  const [extra, setExtra] = useState({ discount: '', tax: '', notes: '', apply_credit: true });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Completed treatment-plan procedures not billed yet (dental clinics).
  const unbilled = useResource(dental && patient ? `/patients/${patient.id}/unbilled-procedures` : null);
  const presetDone = useRef(false);

  const serviceMap = useMemo(() => Object.fromEntries((services.data?.data || []).map((s) => [String(s.id), s])), [services.data]);

  useEffect(() => { if (presetPatient.data) setPatient(presetPatient.data.data); }, [presetPatient.data]);
  useEffect(() => {
    const a = presetAppt.data?.data;
    if (!a) return;
    setDoctorId(String(a.doctor_id));
    if (a.service) setLines([{ ...newLine(), service_id: String(a.service.id), description: a.service.name, unit_price: a.service.price }]);
  }, [presetAppt.data]);

  // ?procedures=1,2 (from a treatment plan) pre-fills those procedures once.
  useEffect(() => {
    const ids = (sp.get('procedures') || '').split(',').filter(Boolean);
    const rows = unbilled.data?.data;
    if (presetDone.current || !ids.length || !rows) return;
    presetDone.current = true;
    const picked = rows.filter((x) => ids.includes(String(x.id)));
    if (!picked.length) return;
    setLines((ls) => [...ls.filter((l) => !isBlank(l)), ...picked.map(procedureLine)]);
    if (picked[0].doctor_id) setDoctorId((d) => d || String(picked[0].doctor_id));
  }, [unbilled.data, sp]);

  const changePatient = (x) => {
    setPatient(x);
    // Procedures belong to the previous patient.
    setLines((ls) => {
      const rest = ls.filter((l) => !l.procedure);
      return rest.length ? rest : [newLine()];
    });
  };
  const addProcedure = (x) => {
    setLines((ls) => [...ls.filter((l) => !isBlank(l)), procedureLine(x)]);
    if (x.doctor_id && !doctorId) setDoctorId(String(x.doctor_id));
  };
  const inInvoice = new Set(lines.filter((l) => l.procedure).map((l) => l.procedure.id));
  const available = (unbilled.data?.data || []).filter((x) => !inInvoice.has(x.id));

  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickService = (key, id) => {
    const s = serviceMap[id];
    setLine(key, { service_id: id, description: s ? s.name : '', unit_price: s ? s.price : '' });
  };

  const lineTotal = (l) => {
    if (l.procedure) return cents(l.procedure.price) - cents(l.procedure.discount);
    const unit = l.service_id && !priceEditable ? cents(serviceMap[l.service_id]?.price) : cents(l.unit_price);
    return Math.round((Number(l.quantity) || 0) * unit) - cents(l.discount);
  };
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0);
  const total = subtotal - cents(extra.discount) + cents(extra.tax);

  const submit = async () => {
    setSaving(true);
    setErrors({});
    const body = {
      patient_id: patient?.id,
      appointment_id: presetAppt.data?.data?.patient_id === patient?.id ? presetAppt.data.data.id : null,
      doctor_id: doctorId ? Number(doctorId) : null,
      discount: extra.discount || 0,
      tax: extra.tax || 0,
      notes: extra.notes || null,
      apply_credit: extra.apply_credit,
      items: lines.map((l) => {
        if (l.procedure) return { treatment_plan_item_id: l.procedure.id };
        const item = { service_id: l.service_id ? Number(l.service_id) : null, description: l.description || null, quantity: l.quantity || 1, discount: l.discount || 0, tooth_number: l.tooth_number || null };
        if (!l.service_id || priceEditable) item.unit_price = l.unit_price || 0;
        return item;
      }),
    };
    try {
      const res = await api.post('/invoices', body);
      toast.success(t('invoice_created', { number: res.data.number }));
      navigate(`/app/invoices/${res.data.id}`, { replace: true });
    } catch (e) {
      if (e.status === 422) {
        setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0]])));
        toast.error(e.message);
      } else toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        back={<Link to="/app/invoices" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_invoices')}</Link>}
        title={t('invoice_new')}
      />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={t('patient')} required error={errors.patient_id}>
                <PatientPicker value={patient} onChange={changePatient} invalid={!!errors.patient_id} autoFocus={!sp.get('patient')} />
              </Field>
              <Field label={t('doctor')} error={errors.doctor_id} hint={t('optional')}>
                <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
                  <option value="">—</option>
                  {doctors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
          </Card>

          {available.length > 0 && (
            <Card title={t('unbilled_procedures')}>
              <p className="mb-3 text-xs text-slate-500">{t('unbilled_hint')}</p>
              <ul className="divide-y divide-slate-100">
                {available.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{x.description}{x.tooth && <span className="num text-slate-500"> · {x.tooth}{x.surfaces ? ` ${x.surfaces}` : ''}</span>}</p>
                      <p className="text-xs text-slate-500">{x.plan_title} · {x.completed_by || '—'}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <b className="num">{money(x.total)}</b>
                      <Button size="sm" variant="secondary" icon={Plus} onClick={() => addProcedure(x)}>{t('add_to_invoice')}</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title={t('invoice_items')} actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setLines((ls) => [...ls, newLine()])}>{t('add_line')}</Button>}>
            {errors.items && <p className="mb-3 text-sm text-rose-600">{errors.items}</p>}
            <div className="space-y-3">
              {lines.map((l, i) => {
                if (l.procedure) {
                  const x = l.procedure;
                  return (
                    <div key={l.key} className="rounded-xl border border-brand-200 bg-brand-50/40 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                            {x.description}
                            <Badge tone="brand"><ClipboardList className="h-3 w-3" />{t('from_plan')}</Badge>
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {x.tooth && <><span>{t('tooth')}: </span><span className="num">{x.tooth}{x.surfaces ? ` ${x.surfaces}` : ''}</span> · </>}
                            <span>{t('unit_price')}: </span><span className="num">{money(x.price)}</span>
                            {Number(x.discount) > 0 && <> · <span>{t('discount')}: </span><span className="num">{money(x.discount)}</span></>}
                          </p>
                          {errors[`items.${i}.treatment_plan_item_id`] && <p className="mt-1 text-xs text-rose-600">{errors[`items.${i}.treatment_plan_item_id`]}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <b className="num">{money(lineTotal(l) / 100)}</b>
                          {lines.length > 1 && <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => setLines((ls) => ls.filter((y) => y.key !== l.key))} aria-label={t('remove_line')} title={t('remove_line')} />}
                        </div>
                      </div>
                    </div>
                  );
                }
                const locked = l.service_id && !priceEditable;
                const err = (f) => errors[`items.${i}.${f}`];
                return (
                  <div key={l.key} className="rounded-xl border border-slate-200 p-3">
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-12">
                      <Field label={t('service')} className="col-span-2 md:col-span-4" error={err('service_id')}>
                        <Select value={l.service_id} onChange={(e) => pickService(l.key, e.target.value)}>
                          <option value="">{t('custom_item')}</option>
                          {Object.values(serviceMap).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </Select>
                      </Field>
                      <Field label={t('description')} className="col-span-2 md:col-span-4" error={err('description')}>
                        <Input value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} />
                      </Field>
                      {dental && (
                        <Field label={t('tooth')} className="md:col-span-2" error={err('tooth_number')}>
                          <Input dir="ltr" maxLength={10} value={l.tooth_number} onChange={(e) => setLine(l.key, { tooth_number: e.target.value })} />
                        </Field>
                      )}
                      <Field label={t('qty')} className="md:col-span-2" error={err('quantity')}>
                        <Input type="number" min="0.01" step="1" dir="ltr" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
                      </Field>
                      <Field label={t('unit_price')} className="md:col-span-3" error={err('unit_price')} hint={locked ? t('price_locked') : null}>
                        <Input type="number" min="0" step="0.01" dir="ltr" disabled={locked} value={l.unit_price} onChange={(e) => setLine(l.key, { unit_price: e.target.value })} />
                      </Field>
                      <Field label={t('discount')} className="md:col-span-3" error={err('discount')}>
                        <Input type="number" min="0" step="0.01" dir="ltr" value={l.discount} onChange={(e) => setLine(l.key, { discount: e.target.value })} />
                      </Field>
                      <div className="col-span-2 flex items-end justify-between gap-2 md:col-span-4">
                        <div className="text-sm">
                          <span className="text-slate-500">{t('line_total')}: </span>
                          <b className={cx('num', lineTotal(l) < 0 && 'text-rose-600')}>{money(lineTotal(l) / 100)}</b>
                        </div>
                        {lines.length > 1 && <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={t('remove_line')} title={t('remove_line')} />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title={t('totals')}>
            <div className="space-y-3">
              <div className="flex justify-between text-sm"><span className="text-slate-500">{t('subtotal')}</span><b className="num">{money(subtotal / 100)}</b></div>
              <Field label={t('invoice_discount')} error={errors.discount}>
                <Input type="number" min="0" step="0.01" dir="ltr" value={extra.discount} onChange={(e) => setExtra({ ...extra, discount: e.target.value })} />
              </Field>
              <Field label={t('tax')} error={errors.tax}>
                <Input type="number" min="0" step="0.01" dir="ltr" value={extra.tax} onChange={(e) => setExtra({ ...extra, tax: e.target.value })} />
              </Field>
              <div className="flex justify-between border-t border-slate-100 pt-3 text-base"><span className="font-semibold">{t('total')}</span><b className="num">{money(total / 100)}</b></div>
              <Checkbox checked={extra.apply_credit} onChange={(x) => setExtra({ ...extra, apply_credit: x })} label={t('apply_credit')} hint={t('apply_credit_hint')} />
              <Field label={t('notes')}><Textarea className="min-h-[70px]" value={extra.notes} onChange={(e) => setExtra({ ...extra, notes: e.target.value })} /></Field>
              <Button className="w-full" loading={saving} disabled={!patient} onClick={submit}>{t('invoice_issue')}</Button>
              <p className="text-xs text-slate-500">{t('invoice_issue_hint')}</p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

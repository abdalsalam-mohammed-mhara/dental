import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  Activity, Banknote, Bell, CalendarDays, CalendarPlus, CheckCircle2, ClipboardList, Clock, CreditCard, Eraser, FileCheck2, Landmark, Minus, Package,
  Percent, Plus, Search, ShieldCheck, Stethoscope, Trash2, UserPlus, UserRound, Wallet, X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { taxOf } from '../../lib/tax';
import { useAuth } from '../../lib/auth';
import { patientName, shiftDay, useOrg } from '../../lib/org';
import { Badge, Button, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Select, Spinner, Textarea, cx, useToast } from '../../components/ui';
import { AppointmentStatusBadge, PatientPicker } from '../../components/tenant';
import { TeethChips } from '../../components/teeth';
import { SessionTimer } from '../../components/session';
import { fdiToPalmer } from '../../lib/teeth';
import PatientFormModal from './PatientForm';
import AppointmentFormModal from './AppointmentForm';
import PaymentFormModal from './PaymentForm';

const CASE_RATES = [35, 40, 45, 50, 55, 60, 65, 70];
const METHODS = [
  { code: 'cash', icon: Banknote, label: 'pm_cash' },
  { code: 'card', icon: CreditCard, label: 'pm_card' },
  { code: 'bank_transfer', icon: Landmark, label: 'rc_pm_bank_transfer' },
  { code: 'cheque', icon: FileCheck2, label: 'pm_cheque' },
  { code: 'insurance', icon: ShieldCheck, label: 'pm_insurance' },
];
const ACCOUNT_METHODS = ['card', 'bank_transfer', 'cheque'];
const cents = (v) => Math.round((Number(v) || 0) * 100);
const ageOf = (dob) => {
  if (!dob) return null;
  const d = new Date(dob);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a -= 1;
  return a >= 0 ? a : null;
};

/** Toolbar button in the colours of the reception screen. */
function ToolButton({ icon: Icon, tone, children, badge, ...props }) {
  const tones = {
    orange: 'bg-brand-gradient text-white shadow-brand-500/30',
    green: 'bg-emerald-500 text-white shadow-emerald-500/30 hover:bg-emerald-600',
    amber: 'bg-amber-400 text-amber-950 shadow-amber-400/30 hover:bg-amber-500',
    dark: 'bg-slate-700 text-white shadow-slate-700/30 hover:bg-slate-800',
    sky: 'bg-sky-500 text-white shadow-sky-500/30 hover:bg-sky-600',
    light: 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50',
    violet: 'bg-violet-500 text-white shadow-violet-500/30 hover:bg-violet-600',
  };
  return (
    <button type="button" className={cx('relative inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium shadow-sm transition active:scale-[.97] disabled:opacity-50', tones[tone])} {...props}>
      <Icon className="h-4 w-4" />{children}
      {badge > 0 && <span className="num absolute -top-2 -end-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white ring-2 ring-white">{badge}</span>}
    </button>
  );
}

function Row({ label, children, strong, className }) {
  return (
    <div className={cx('flex items-center justify-between gap-2 text-sm', className)}>
      <span className={strong ? 'font-semibold text-slate-800' : 'text-slate-500'}>{label}</span>
      <span className={cx('num', strong ? 'text-base font-bold' : 'font-medium text-slate-800')}>{children}</span>
    </div>
  );
}

/**
 * Reception desk for dental clinics: treatments/materials grid on one side, the visit on the
 * other. "Complete" sends everything to /reception/checkout, which saves the invoice, the
 * insurance claim, the payment and the follow-up in one transaction, then opens the invoice to print.
 */
export default function Reception() {
  const { t } = useI18n();
  const { can, context } = useAuth();
  const { money, ymd, date, org } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const modules = context?.modules || [];
  const canInsurance = can('insurance.manage') && modules.includes('insurance');
  const canPay = can('payments.create');
  const canBook = can('appointments.manage');

  const catalog = useResource('/reception/catalog');
  const doctors = useResource(can('appointments.view') ? '/doctors' : null);
  const [noticesV, setNoticesV] = useState(0);
  const notices = useResource('/reception/notices', { _v: noticesV });
  const board = useResource(can('appointments.view') ? '/reception/board' : null, { _v: noticesV });
  // Doctors send orders and finish sessions while the desk works: refresh both every 30 s.
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === 'visible' && setNoticesV((v) => v + 1), 30000);
    return () => clearInterval(id);
  }, []);
  const accounts = useResource(canPay && modules.includes('finance') ? '/cash-accounts' : null);

  const [tab, setTab] = useState('services');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [doctor, setDoctor] = useState(null);
  const [doctorQ, setDoctorQ] = useState('');
  const [rate, setRate] = useState('');
  const [patient, setPatient] = useState(null);
  const [appointmentId, setAppointmentId] = useState(null);
  const [visitOrderId, setVisitOrderId] = useState(null);
  const [treatedOn, setTreatedOn] = useState('');
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState('');
  const [pDiscount, setPDiscount] = useState('');
  const [coverage, setCoverage] = useState('');
  const [policyId, setPolicyId] = useState('');
  const [method, setMethod] = useState('cash');
  const [restMethod, setRestMethod] = useState('cash');
  const [paid, setPaid] = useState('');
  const [paidP, setPaidP] = useState('');
  const [accountId, setAccountId] = useState('');
  const [followDate, setFollowDate] = useState('');
  const [followTime, setFollowTime] = useState('09:00');
  const [instructions, setInstructions] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState(null);

  const policies = useResource(canInsurance && patient ? `/patients/${patient.id}/insurances` : null);
  const validPolicies = (policies.data?.data || []).filter((p) => p.is_active && p.valid_today);

  const services = useMemo(() => catalog.data?.data.services || [], [catalog.data]);
  const products = useMemo(() => catalog.data?.data.products || [], [catalog.data]);
  const categories = useMemo(() => [...new Set(services.map((s) => s.category).filter(Boolean))], [services]);
  const needle = q.trim().toLowerCase();
  const shownServices = services.filter((s) => (!category || s.category === category) && (!needle || s.name.toLowerCase().includes(needle) || (s.code || '').toLowerCase().includes(needle)));
  const shownProducts = products.filter((p) => !needle || p.name.toLowerCase().includes(needle) || [p.sku, p.barcode, p.brand].some((x) => (x || '').toLowerCase().includes(needle)));
  const doctorList = (doctors.data?.data || []).filter((d) => !doctorQ.trim() || d.name.toLowerCase().includes(doctorQ.trim().toLowerCase()));

  // ------------------------------------------------------------ cart
  const unitOf = (l) => (l.kind === 'service' ? l.ref.price : l.kind === 'product' ? l.ref.sell_price : l.ref.total);
  const lineCents = (l) => Math.round(cents(unitOf(l)) * (l.kind === 'procedure' ? 1 : Number(l.qty) || 0));
  const servicesC = lines.filter((l) => l.kind !== 'product').reduce((s, l) => s + lineCents(l), 0);
  const productsC = lines.filter((l) => l.kind === 'product').reduce((s, l) => s + lineCents(l), 0);
  const subtotalC = servicesC + productsC;
  // Treatments and materials keep their own discount and their own payment, so the reports can
  // follow services income and materials income/profit apart (one receipt each).
  const discountC = cents(discount);
  const pDiscountC = cents(pDiscount);
  const discountTooBig = discountC > servicesC;
  const pDiscountTooBig = pDiscountC > productsC;
  const servicesNetC = servicesC - Math.min(discountC, servicesC);
  const productsNetC = productsC - Math.min(pDiscountC, productsC);
  const taxC = taxOf({ services: servicesNetC, products: productsNetC }, org?.tax);
  const finalC = servicesNetC + productsNetC + taxC.services + taxC.products;
  // Insurance is a payment choice: picking it shows the policy, then how the patient pays the rest.
  const insurance = canInsurance && method === 'insurance';
  const payMethod = insurance ? restMethod : method;
  // The cash box / bank account only matters for card, transfer and cheque.
  const needsAccount = ACCOUNT_METHODS.includes(payMethod);
  // Insurance covers the treatments, not the materials.
  const coverageC = insurance && policyId ? Math.round((servicesNetC * (Number(coverage) || 0)) / 100) : 0;
  const maxPaidC = Math.max(servicesNetC + taxC.services - coverageC, 0);
  const maxPaidPC = productsNetC + taxC.products;
  const paidC = Math.min(cents(paid), maxPaidC);
  const paidPC = Math.min(cents(paidP), maxPaidPC);
  const remainingSC = maxPaidC - paidC;
  const remainingPC = maxPaidPC - paidPC;

  // Never more than what is left to pay after the discount and the insurance part.
  const capped = (v, maxC) => (v === '' || cents(v) <= maxC ? v : String(maxC / 100));
  const pickMethod = (code) => {
    setMethod(code);
    if (code !== 'insurance') {
      setPolicyId('');
      setCoverage('');
    }
    if (!ACCOUNT_METHODS.includes(code === 'insurance' ? restMethod : code)) setAccountId('');
  };
  const pickRestMethod = (code) => {
    setRestMethod(code);
    if (!ACCOUNT_METHODS.includes(code)) setAccountId('');
  };
  const clearErr = (k) => setErrors((e) => ({ ...e, [k]: undefined }));
  const addService = (s) => {
    clearErr('items');
    setLines((ls) => {
      const found = ls.find((l) => l.kind === 'service' && l.ref.id === s.id);
      return found ? ls.map((l) => (l === found ? { ...l, qty: String((Number(l.qty) || 0) + 1) } : l)) : [...ls, { key: `s${s.id}-${Date.now()}`, kind: 'service', ref: s, qty: '1', tooth: '' }];
    });
  };
  const addProduct = (p) => {
    clearErr('items');
    const found = lines.find((l) => l.kind === 'product' && l.ref.id === p.id);
    const next = (Number(found?.qty) || 0) + 1;
    if (next > Number(p.quantity)) {
      toast.error(t('rc_out_of_stock', { name: p.name, n: Number(p.quantity) }));
      return;
    }
    // Merge with the latest list (fast double clicks), never above the branch stock.
    setLines((ls) => {
      const cur = ls.find((l) => l.kind === 'product' && l.ref.id === p.id);
      if (!cur) return [...ls, { key: `i${p.id}`, kind: 'product', ref: p, qty: '1' }];
      return ls.map((l) => (l === cur ? { ...l, qty: String(Math.min((Number(l.qty) || 0) + 1, Number(p.quantity))) } : l));
    });
  };
  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const stepQty = (l, d) => {
    const n = (Number(l.qty) || 0) + d;
    if (n < 1) return;
    if (l.kind === 'product' && n > Number(l.ref.quantity)) {
      toast.error(t('rc_out_of_stock', { name: l.ref.name, n: Number(l.ref.quantity) }));
      return;
    }
    setLine(l.key, { qty: String(n) });
  };

  const pickPatient = (p) => {
    setPatient(p);
    setPolicyId('');
    setCoverage('');
    setAppointmentId(null);
    setVisitOrderId(null);
    clearErr('patient_id');
    // Plan procedures belong to the previous patient.
    setLines((ls) => ls.filter((l) => l.kind !== 'procedure'));
  };
  const pickPolicy = (id) => {
    setPolicyId(id);
    const p = validPolicies.find((x) => String(x.id) === id);
    setCoverage(p ? String(Number(p.effective_coverage)) : '');
  };

  const reset = () => {
    setLines([]);
    setDiscount('');
    setPDiscount('');
    setPaidP('');
    setCoverage('');
    setPolicyId('');
    setPaid('');
    setFollowDate('');
    setInstructions('');
    setAppointmentId(null);
    setVisitOrderId(null);
    setErrors({});
  };

  /** Bring a doctor notice (finished visit / completed procedure) into the visit. */
  const loadNotice = (n, keepPatient = false) => {
    if (!keepPatient && (!patient || patient.id !== n.patient.id)) pickPatient(n.patient);
    if (n.doctor) setDoctor((doctors.data?.data || []).find((d) => d.id === n.doctor.id) || n.doctor);
    if (n.type === 'order') {
      // The doctor's work order: one line per tooth for services, materials by quantity.
      setVisitOrderId(n.visit_order_id);
      setAppointmentId(n.appointment_id || null);
      setTreatedOn(ymd(n.at));
      const add = [];
      const missing = [];
      n.order.items.forEach((it, i) => {
        if (it.kind === 'service') {
          const s = services.find((x) => x.id === it.service_id);
          if (!s) return missing.push(it.description);
          if (it.teeth?.length) it.teeth.forEach((tooth) => add.push({ key: `o${n.visit_order_id}-${i}-${tooth}`, kind: 'service', ref: s, qty: '1', tooth }));
          else add.push({ key: `o${n.visit_order_id}-${i}`, kind: 'service', ref: s, qty: String(Number(it.quantity) || 1), tooth: '' });
        } else {
          const p = products.find((x) => x.id === it.inventory_item_id);
          if (!p) return missing.push(it.description);
          add.push({ key: `i${p.id}`, kind: 'product', ref: p, qty: String(Math.min(Number(it.quantity) || 1, Number(p.quantity))) });
        }
      });
      setLines((ls) => [...ls.filter((l) => !add.some((a) => a.key === l.key)), ...add]);
      if (missing.length) toast.error(t('wf_rc_missing', { items: missing.join('، ') }));
    } else if (n.type === 'visit') {
      setAppointmentId(n.appointment_id);
      setTreatedOn(ymd(n.at));
      const s = n.service && (services.find((x) => x.id === n.service.id) || n.service);
      if (s) addService(s);
    } else {
      setLines((ls) => (ls.some((l) => l.kind === 'procedure' && l.ref.id === n.procedure.id) ? ls : [...ls, { key: `p${n.procedure.id}`, kind: 'procedure', ref: n.procedure, qty: '1' }]));
    }
    setModal(null);
  };

  // Opened from an appointment, a patient file or a treatment plan (?patient=&appointment=&procedures=):
  // bring that visit / those procedures in once the notices and the catalog are loaded.
  const preload = useRef(params.get('patient') || params.get('order') ? Object.fromEntries(params) : null);
  useEffect(() => {
    const p = preload.current;
    if (!p || !notices.data || !catalog.data) return;
    preload.current = null;
    setParams({}, { replace: true });
    // From a notification: ?order=ID — the doctor's work order.
    if (p.order) {
      const n = notices.data.data.find((x) => String(x.visit_order_id) === p.order);
      if (n) loadNotice(n);
      else toast.error(t('wf_rc_order_gone'));
      return;
    }
    const procs = (p.procedures || '').split(',').filter(Boolean).map(Number);
    const hits = notices.data.data.filter((n) => String(n.patient.id) === p.patient
      && ((p.appointment && String(n.appointment_id) === p.appointment) || (n.procedure && procs.includes(n.procedure.id))));
    if (hits.length) {
      pickPatient(hits[0].patient);
      hits.forEach((n) => loadNotice(n, true));
    } else {
      api.get(`/patients/${p.patient}`).then((r) => pickPatient(r.data)).catch(() => {});
    }
  }, [notices.data, catalog.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const e = {};
    if (!doctor) e.doctor_id = t('rc_need_doctor');
    if (doctor && !rate) e.commission_rate = t('rc_need_rate');
    if (!patient) e.patient_id = t('rc_need_patient');
    if (!treatedOn) e.treated_on = t('rc_treated_on_required');
    if (!lines.length) e.items = t('rc_need_items');
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error(Object.values(e)[0]);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const res = await api.post('/reception/checkout', {
        doctor_id: doctor.id,
        commission_rate: Number(rate),
        patient_id: patient.id,
        appointment_id: appointmentId,
        visit_order_id: visitOrderId,
        treated_on: treatedOn,
        items: lines.map((l) => (l.kind === 'service'
          ? { service_id: l.ref.id, quantity: l.qty || 1, tooth_number: l.tooth || null }
          : l.kind === 'product' ? { inventory_item_id: l.ref.id, quantity: l.qty || 1 } : { treatment_plan_item_id: l.ref.id })),
        services_discount: discount || 0,
        products_discount: productsC ? pDiscount || 0 : 0,
        coverage_percent: insurance && policyId ? Number(coverage) || 0 : 0,
        patient_insurance_id: insurance && policyId ? Number(policyId) : null,
        method: payMethod,
        cash_account_id: needsAccount && accountId ? Number(accountId) : null,
        paid_services: canPay ? paidC / 100 : 0,
        paid_products: canPay && productsC ? paidPC / 100 : 0,
        follow_up_at: canBook && followDate ? `${followDate} ${followTime || '09:00'}` : null,
        instructions: instructions || null,
      });
      const inv = res.data.invoice;
      toast.success(t('rc_done', { number: inv.number }));
      reset();
      setNoticesV((v) => v + 1);
      catalog.reload();
      navigate(`/app/invoices/${inv.id}?print=1`);
    } catch (err) {
      if (err.status === 422) {
        setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v[0]])));
        toast.error(err.message);
      } else toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  const noticeCount = notices.data?.data.length || 0;
  const itemError = (i) => errors[`items.${i}`] || errors[`items.${i}.quantity`] || errors[`items.${i}.inventory_item_id`] || errors[`items.${i}.service_id`] || errors[`items.${i}.treatment_plan_item_id`];

  return (
    <div className="space-y-4">
      {/* ---------------------------------------------------------- header + toolbar */}
      <div className="rounded-2xl border border-brand-100 bg-gradient-to-l from-brand-50 via-white to-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-brand-500/30"><Stethoscope className="h-6 w-6" /></span>
            <div>
              <h1 className="text-xl font-bold text-brand-700 sm:text-2xl">{t('rc_title')}</h1>
              <p className="text-sm text-slate-500">{t('rc_subtitle')}</p>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {can('patients.create') && <ToolButton tone="orange" icon={UserPlus} onClick={() => setModal('patient')}>{t('rc_add_patient')}</ToolButton>}
          {canBook && <ToolButton tone="green" icon={CalendarPlus} onClick={() => setModal('book')}>{t('rc_book')}</ToolButton>}
          {can('appointments.view') && <ToolButton tone="amber" icon={CalendarDays} onClick={() => navigate('/app/appointments')}>{t('rc_view_bookings')}</ToolButton>}
          {canPay && <ToolButton tone="dark" icon={Wallet} onClick={() => setModal('pay')}>{t('rc_pay_debts')}</ToolButton>}
          {can('appointments.view') && <ToolButton tone="blue" icon={Clock} onClick={() => setModal('schedule')}>{t('rc_doctor_schedule')}</ToolButton>}
          <ToolButton tone="light" icon={Eraser} disabled={!lines.length} onClick={() => { reset(); toast.success(t('rc_cleared')); }}>{t('rc_clear')}</ToolButton>
          <ToolButton tone="violet" icon={Bell} badge={noticeCount} onClick={() => setModal('notices')}>{t('rc_notices')}</ToolButton>
        </div>
        <FloorStrip board={board.data?.data} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* ---------------------------------------------------------- catalog grid */}
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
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
          {tab === 'services' && categories.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {['', ...categories].map((c) => (
                <button key={c || 'all'} type="button" onClick={() => setCategory(c)}
                  className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1 transition', category === c ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-200 hover:ring-brand-300')}>{c || t('rc_all_categories')}</button>
              ))}
            </div>
          )}

          {catalog.loading && !catalog.data ? <LoadingBlock /> : catalog.error ? <ErrorState error={catalog.error} onRetry={catalog.reload} /> : (
            <div className="grid max-h-[calc(100dvh-16rem)] grid-cols-2 gap-3 overflow-y-auto p-0.5 sm:grid-cols-3 xl:grid-cols-4">
              {tab === 'services' && (shownServices.length ? shownServices.map((s) => (
                <div key={s.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
                  <div>
                    <p className="line-clamp-2 min-h-10 text-sm font-semibold text-slate-800">{s.name}</p>
                    <p className="num mt-1 text-sm font-bold text-emerald-600">{money(s.price)}</p>
                    <div className="mt-2 flex flex-col items-center gap-1">
                      <Badge tone="blue">{t('rc_service')}</Badge>
                      {s.duration_minutes && <span className="flex items-center gap-1 text-xs text-slate-500"><Clock className="h-3 w-3" />{t('rc_minutes', { n: s.duration_minutes })}</span>}
                    </div>
                  </div>
                  <button type="button" onClick={() => addService(s)} className="mt-3 flex h-8 items-center justify-center gap-1 rounded-lg bg-brand-gradient text-sm font-medium text-white shadow-sm transition hover:brightness-105 active:scale-[.97]">
                    <Plus className="h-4 w-4" />{t('rc_add')}
                  </button>
                </div>
              )) : <p className="col-span-full py-10 text-center text-sm text-slate-500">{t('rc_no_services')}</p>)}
              {tab === 'products' && (shownProducts.length ? shownProducts.map((p) => (
                <div key={p.id} className="flex flex-col justify-between rounded-xl border border-amber-200 bg-amber-50/30 p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <div>
                    <p className="line-clamp-2 min-h-10 text-sm font-semibold text-slate-800">{p.name}</p>
                    {p.brand && <p className="text-xs text-slate-500">{p.brand}</p>}
                    <p className="num mt-1 text-sm font-bold text-emerald-600">{money(p.sell_price)}</p>
                    <div className="mt-2 flex flex-col items-center gap-1">
                      <Badge tone="amber"><Package className="h-3 w-3" />{t('rc_material')}</Badge>
                      <span className="text-xs text-slate-500">{t('rc_stock', { n: Number(p.quantity) })}</span>
                      {p.expires_on && <span className="text-xs text-slate-500">{t('rc_expires', { d: date(p.expires_on) })}</span>}
                    </div>
                  </div>
                  <button type="button" onClick={() => addProduct(p)} className="mt-3 flex h-8 items-center justify-center gap-1 rounded-lg bg-brand-gradient text-sm font-medium text-white shadow-sm transition hover:brightness-105 active:scale-[.97]">
                    <Plus className="h-4 w-4" />{t('rc_add')}
                  </button>
                </div>
              )) : <p className="col-span-full py-10 text-center text-sm text-slate-500">{t('rc_no_products')}</p>)}
            </div>
          )}
        </section>

        {/* ---------------------------------------------------------- visit panel */}
        <aside className="h-fit space-y-4 rounded-2xl border border-brand-200 bg-white p-4 shadow-sm lg:sticky lg:top-20">
          <h2 className="flex items-center gap-2 rounded-xl bg-brand-gradient px-3 py-2 text-sm font-semibold text-white"><ClipboardList className="h-4 w-4" />{t('rc_panel_title')}</h2>

          {/* Doctor */}
          <Field label={t('rc_pick_doctor')} required error={errors.doctor_id}>
            {doctor ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900 ring-1 ring-sky-200">
                <span className="flex items-center gap-2"><Stethoscope className="h-4 w-4" />{t('rc_selected_doctor', { name: doctor.name })}</span>
                <button type="button" className="rounded p-0.5 hover:bg-sky-100" onClick={() => { setDoctor(null); setRate(''); }} aria-label={t('clear')}><X className="h-4 w-4" /></button>
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input className="ps-9" invalid={!!errors.doctor_id} value={doctorQ} onChange={(e) => setDoctorQ(e.target.value)} placeholder={t('rc_search_doctor')} />
                </div>
                <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-slate-100">
                  {doctors.loading && !doctors.data ? <div className="flex justify-center py-3"><Spinner /></div> : doctorList.length ? doctorList.map((d) => (
                    <button key={d.id} type="button" onClick={() => { setDoctor(d); setDoctorQ(''); clearErr('doctor_id'); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-sm hover:bg-brand-50">
                      <Stethoscope className="h-3.5 w-3.5 text-brand-500" />{d.name}
                    </button>
                  )) : <p className="px-3 py-2 text-xs text-slate-500">{t('rc_no_doctors')}</p>}
                </div>
              </div>
            )}
          </Field>

          {/* Case share */}
          {doctor && (
            <Field label={<span className="flex items-center gap-1"><Percent className="h-3.5 w-3.5 text-brand-600" />{t('rc_case_rate')}</span>} required error={errors.commission_rate}>
              <Select value={rate} onChange={(e) => { setRate(e.target.value); clearErr('commission_rate'); }} className={cx('num font-semibold', errors.commission_rate && 'border-rose-400')}>
                <option value="">{t('rc_case_rate_pick')}</option>
                {CASE_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
              </Select>
            </Field>
          )}

          {/* Patient */}
          <Field label={t('rc_pick_patient')} required error={errors.patient_id}>
            <PatientPicker value={patient} onChange={pickPatient} invalid={!!errors.patient_id} />
          </Field>
          {patient && (
            <div className="flex items-start gap-3 rounded-xl bg-teal-50 px-3 py-2 text-sm text-teal-900 ring-1 ring-teal-200 animate-pop">
              <UserRound className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">{patientName(patient)} <span className="num text-xs font-normal text-teal-700">{patient.file_number}</span></p>
                <p className="text-xs text-teal-800">
                  {ageOf(patient.date_of_birth) !== null && <span className="num">🎂 {t('rc_age', { n: ageOf(patient.date_of_birth) })}</span>}
                  {patient.gender && <span className="ms-3">👤 {t('rc_gender', { g: t(`gender_${patient.gender}`) })}</span>}
                </p>
              </div>
            </div>
          )}

          {/* Treatment date */}
          <Field label={t('rc_treated_on')} required error={errors.treated_on}>
            <Input type="date" dir="ltr" max={ymd()} value={treatedOn} invalid={!!errors.treated_on} onChange={(e) => { setTreatedOn(e.target.value); clearErr('treated_on'); }} />
          </Field>
          {!treatedOn && !errors.treated_on && <p className="-mt-2 text-xs font-medium text-rose-600">{t('rc_treated_on_required')}</p>}

          {/* Cart */}
          <div className={cx('overflow-hidden rounded-xl border', errors.items ? 'border-rose-300' : 'border-sky-200')}>
            <p className="bg-sky-600 px-3 py-2 text-sm font-semibold text-white">{t('rc_cart', { n: lines.length })}</p>
            {lines.length ? (
              <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {lines.map((l, i) => (
                  <li key={l.key} className="space-y-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-800">
                        <span className="num flex h-5 w-5 items-center justify-center rounded-full bg-sky-100 text-xs text-sky-700">{i + 1}</span>
                        {l.kind === 'procedure' ? l.ref.description : l.ref.name}
                        {l.kind === 'service' && <Badge tone="blue">{t('rc_service')}</Badge>}
                        {l.kind === 'product' && <Badge tone="amber">{t('rc_material')}</Badge>}
                        {l.kind === 'procedure' && <Badge tone="brand">{t('rc_from_plan')}{l.ref.tooth ? ` · ${fdiToPalmer(l.ref.tooth)}` : ''}</Badge>}
                      </p>
                      <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="rounded p-1 text-rose-500 hover:bg-rose-50" aria-label={t('remove_line')}><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      {l.kind === 'procedure' ? <span className="text-xs text-slate-500">1 ×</span> : (
                        <div className="flex items-center gap-1" dir="ltr">
                          <button type="button" onClick={() => stepQty(l, -1)} className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 hover:bg-slate-200" aria-label="-"><Minus className="h-3.5 w-3.5" /></button>
                          <span className="num w-8 text-center font-semibold">{l.qty}</span>
                          <button type="button" onClick={() => stepQty(l, 1)} className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 hover:bg-slate-200" aria-label="+"><Plus className="h-3.5 w-3.5" /></button>
                          <span className="num ms-1 text-xs text-slate-500">× {money(unitOf(l))}</span>
                        </div>
                      )}
                      <b className="num text-slate-900">{money(lineCents(l) / 100)}</b>
                    </div>
                    {l.kind === 'service' && <Input dir="ltr" maxLength={10} className="h-8 text-xs" value={l.tooth} onChange={(e) => setLine(l.key, { tooth: e.target.value })} placeholder={t('rc_tooth')} />}
                    {itemError(i) && <p className="text-xs text-rose-600">{itemError(i)}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="px-3 py-6 text-center text-sm text-slate-500">{errors.items || t('rc_cart_empty')}</p>}
          </div>

          {/* Totals: treatments and materials apart */}
          <div className="space-y-3 rounded-xl bg-slate-50 p-3">
            <div className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-sky-100">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-700"><Stethoscope className="h-3.5 w-3.5" />{t('rc_treatments')}</p>
              <Row label={t('rc_services_total')}>{money(servicesC / 100)}</Row>
              <Field label={t('rc_services_discount')} error={errors.services_discount || (discountTooBig ? t('rc_discount_too_big', { max: money(servicesC / 100) }) : null)}>
                <Input type="number" min="0" step="0.01" dir="ltr" value={discount} invalid={discountTooBig} onChange={(e) => { setDiscount(e.target.value); clearErr('services_discount'); }} placeholder="0" />
              </Field>
              <Row label={t('rc_services_net')} strong>{money(servicesNetC / 100)}</Row>
            </div>
            {productsC > 0 && (
              <div className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-amber-100 animate-pop">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700"><Package className="h-3.5 w-3.5" />{t('rc_materials')}</p>
                <Row label={t('rc_materials_total')}>{money(productsC / 100)}</Row>
                <Field label={t('rc_products_discount')} error={errors.products_discount || (pDiscountTooBig ? t('rc_discount_too_big', { max: money(productsC / 100) }) : null)}>
                  <Input type="number" min="0" step="0.01" dir="ltr" value={pDiscount} invalid={pDiscountTooBig} onChange={(e) => { setPDiscount(e.target.value); clearErr('products_discount'); }} placeholder="0" />
                </Field>
                <Row label={t('rc_products_net')} strong>{money(productsNetC / 100)}</Row>
              </div>
            )}
            <Row label={t('rc_subtotal')}>{money(subtotalC / 100)}</Row>
            {org?.tax?.enabled && <Row label={t('tax_auto', { name: org.tax.name, rate: Number(org.tax.rate) })}>{money((taxC.services + taxC.products) / 100)}</Row>}
            <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 ring-1 ring-emerald-200">
              <span className="font-semibold text-emerald-800">{t('rc_final_total')}</span>
              <b className="num text-lg text-emerald-700">{money(finalC / 100)}</b>
            </div>
          </div>

          {/* Payment: method first; insurance opens the policy, then the method of the rest */}
          {(canPay || canInsurance) && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-700">{t('rc_method')} <span className="text-rose-500">*</span></p>
              <MethodGrid methods={METHODS.filter((m) => (m.code === 'insurance' ? canInsurance : canPay))} value={method} onPick={pickMethod} />

              {insurance && (
                <div className="space-y-2 rounded-xl bg-sky-50/60 p-3 ring-1 ring-sky-200 animate-pop">
                  {!patient ? <p className="text-xs text-slate-500">{t('rc_need_patient')}</p> : validPolicies.length ? (
                    <>
                      <Field label={t('rc_policy')} required error={errors.patient_insurance_id}>
                        <Select value={policyId} onChange={(e) => pickPolicy(e.target.value)}>
                          <option value="">—</option>
                          {validPolicies.map((p) => <option key={p.id} value={p.id}>{p.company?.name} · {p.member_number}</option>)}
                        </Select>
                      </Field>
                      {policyId && (
                        <Field label={t('rc_coverage')} error={errors.coverage_percent}>
                          <div className="flex items-center gap-2">
                            <Input type="number" min="0" max="100" step="1" dir="ltr" value={coverage} onChange={(e) => setCoverage(e.target.value === '' ? '' : String(Math.min(Math.max(Number(e.target.value) || 0, 0), 100)))} />
                            <span className="text-slate-500">%</span>
                          </div>
                        </Field>
                      )}
                      {coverageC > 0 && <Row label={t('rc_insurance_part')} className="rounded-lg bg-white px-3 py-1.5">{money(coverageC / 100)}</Row>}
                      <p className="text-xs text-slate-500">{t('rc_insurance_hint')}</p>
                    </>
                  ) : <p className="text-xs text-slate-500"><ShieldCheck className="me-1 inline h-3.5 w-3.5" />{t('rc_no_policy')}</p>}
                  {canPay && (
                    <>
                      <p className="pt-1 text-sm font-medium text-slate-700">{t('rc_rest_method')}</p>
                      <MethodGrid methods={METHODS.filter((m) => m.code !== 'insurance')} value={restMethod} onPick={pickRestMethod} />
                    </>
                  )}
                </div>
              )}

              {canPay && needsAccount && (accounts.data?.data || []).length > 0 && (
                <Field label={t('rc_account')} error={errors.cash_account_id}>
                  <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    <option value="">—</option>
                    {accounts.data.data.filter((a) => a.is_active !== false).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </Select>
                </Field>
              )}
              {canPay && (
                <>
                  <Field label={t('rc_paid_services', { max: money(maxPaidC / 100) })} error={errors.paid_services}>
                    <Input type="number" min="0" max={maxPaidC / 100} step="0.01" dir="ltr" value={paid} disabled={maxPaidC <= 0} onChange={(e) => { setPaid(capped(e.target.value, maxPaidC)); clearErr('paid_services'); }} placeholder="0" />
                  </Field>
                  {productsC > 0 && (
                    <Field label={t('rc_paid_products', { max: money(maxPaidPC / 100) })} error={errors.paid_products}>
                      <Input type="number" min="0" max={maxPaidPC / 100} step="0.01" dir="ltr" value={paidP} disabled={maxPaidPC <= 0} onChange={(e) => { setPaidP(capped(e.target.value, maxPaidPC)); clearErr('paid_products'); }} placeholder="0" />
                    </Field>
                  )}
                  <div className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 ring-1 ring-amber-200">
                    {coverageC > 0 && <Row label={t('rc_insurance_part')}>{money(coverageC / 100)}</Row>}
                    {productsC > 0 && (
                      <>
                        <Row label={t('rc_remaining_services')}>{money(remainingSC / 100)}</Row>
                        <Row label={t('rc_remaining_products')}>{money(remainingPC / 100)}</Row>
                      </>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-800">{t('rc_remaining')}</span>
                      <b className="num text-lg text-amber-700">{money((remainingSC + remainingPC) / 100)}</b>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Follow-up + instructions */}
          {canBook && (
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('rc_follow_up')} error={errors.follow_up_at}>
                <Input type="date" dir="ltr" min={shiftDay(ymd(), 0)} value={followDate} onChange={(e) => { setFollowDate(e.target.value); clearErr('follow_up_at'); }} />
              </Field>
              <Field label={t('rc_time')}>
                <Input type="time" dir="ltr" value={followTime} onChange={(e) => setFollowTime(e.target.value)} />
              </Field>
            </div>
          )}
          <Field label={t('rc_instructions')} error={errors.instructions}>
            <Textarea className="min-h-[70px]" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={t('rc_instructions_ph')} />
          </Field>

          <Button className="h-11 w-full bg-emerald-600 text-base hover:bg-emerald-700" icon={CheckCircle2} loading={saving} disabled={discountTooBig || pDiscountTooBig} onClick={submit}>{t('rc_submit')}</Button>
        </aside>
      </div>

      <PatientFormModal open={modal === 'patient'} patient={null} onClose={() => setModal(null)} onSaved={(p) => { setModal(null); pickPatient(p); }} />
      <AppointmentFormModal open={modal === 'book'} patient={patient} defaults={{ doctor_id: doctor?.id }} onClose={() => setModal(null)} onSaved={() => setModal(null)} />
      <PaymentFormModal open={modal === 'pay'} patient={patient} onClose={() => setModal(null)} onSaved={() => setModal(null)} />
      <ScheduleModal open={modal === 'schedule'} onClose={() => setModal(null)} />
      <Modal open={modal === 'notices'} onClose={() => setModal(null)} title={t('rc_notices')} size="lg">
        <p className="mb-3 text-sm text-slate-500">{t('rc_notices_hint')}</p>
        {notices.loading && !notices.data ? <LoadingBlock /> : notices.error ? <ErrorState error={notices.error} onRetry={notices.reload} /> : !noticeCount ? <EmptyState title={t('rc_notices_none')} hint="" /> : (
          <ul className="divide-y divide-slate-100">
            {notices.data.data.map((n) => (
              <li key={n.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                    {patientName(n.patient)}
                    <Badge tone={{ visit: 'blue', order: 'violet' }[n.type] || 'brand'}>{t({ visit: 'rc_notice_visit', order: 'wf_rc_notice_order' }[n.type] || 'rc_notice_procedure')}</Badge>
                  </p>
                  {n.type === 'order' ? (
                    <div className="mt-1 space-y-1 text-xs text-slate-600">
                      {n.order.items.map((it, i) => (
                        <p key={i} className="flex flex-wrap items-center gap-1">
                          <span className="font-medium text-slate-700">{it.description}</span>
                          {it.kind === 'product' ? <Badge tone="amber">× {Number(it.quantity)}</Badge> : <TeethChips teeth={it.teeth} />}
                        </p>
                      ))}
                      {n.order.work_done && <p className="text-slate-500">{t('wf_work_done')}: {n.order.work_done}</p>}
                      {n.order.given && <p className="text-slate-500">{t('wf_given')}: {n.order.given}</p>}
                      <p className="text-slate-400">{n.doctor?.name || '—'} · <span className="num">{date(n.at)}</span></p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      {n.title || '—'}{n.procedure?.tooth ? ` · ${fdiToPalmer(n.procedure.tooth)}` : ''} · {n.doctor?.name || n.by || '—'} · <span className="num">{date(n.at)}</span>
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {n.procedure && <b className="num">{money(n.procedure.total)}</b>}
                  {n.order && <b className="num">{money(n.order.items.reduce((s, it) => s + Number(it.unit_price) * Number(it.quantity), 0))}</b>}
                  <Button size="sm" variant="secondary" icon={Plus} onClick={() => loadNotice(n)}>{t('rc_load')}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}

/** Patients waiting and in session right now (today, this branch), with live timers. */
function FloorStrip({ board }) {
  const { t } = useI18n();
  const { time } = useOrg();
  if (!board || (!board.in_progress.length && !board.waiting.length)) return null;
  const chip = (a, live) => (
    <li key={a.id} className={cx('flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ring-1', live ? 'bg-amber-50 ring-amber-200' : 'bg-white ring-slate-200')}>
      <span className="font-semibold text-slate-800">{patientName(a.patient)}</span>
      <span className="text-slate-500">{a.doctor?.name}</span>
      {live ? <SessionTimer appointment={a} /> : <span className="num text-slate-400">{time(a.starts_at)}</span>}
    </li>
  );
  return (
    <div className="mt-3 grid gap-2 border-t border-brand-100 pt-3 md:grid-cols-2">
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber-700"><Activity className="h-3.5 w-3.5" />{t('wf_rc_in_session', { n: board.in_progress.length })}</p>
        <ul className="flex flex-wrap gap-1.5">{board.in_progress.length ? board.in_progress.map((a) => chip(a, true)) : <li className="text-xs text-slate-400">—</li>}</ul>
      </div>
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-sky-700"><Clock className="h-3.5 w-3.5" />{t('wf_rc_waiting', { n: board.waiting.length })}</p>
        <ul className="flex flex-wrap gap-1.5">{board.waiting.length ? board.waiting.map((a) => chip(a, false)) : <li className="text-xs text-slate-400">—</li>}</ul>
      </div>
    </div>
  );
}

/** Payment method buttons (one row). */
function MethodGrid({ methods, value, onPick }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))` }}>
      {methods.map((m) => (
        <button key={m.code} type="button" onClick={() => onPick(m.code)}
          className={cx('flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-xs font-medium ring-1 transition', value === m.code ? 'bg-brand-gradient text-white ring-brand-500 shadow' : 'bg-white text-slate-600 ring-slate-200 hover:ring-brand-300')}>
          <m.icon className="h-4 w-4" />{t(m.label)}
        </button>
      ))}
    </div>
  );
}

/** Doctors' appointments of one day in the current branch, grouped by doctor. */
function ScheduleModal({ open, onClose }) {
  const { t } = useI18n();
  const { ymd, time } = useOrg();
  const [day, setDay] = useState(() => ymd());
  const list = useResource(open ? '/appointments' : null, { from: day, to: day, sort: 'starts_at', per_page: 100 });
  const groups = useMemo(() => {
    const g = new Map();
    (list.data?.data || []).forEach((a) => {
      const k = a.doctor?.name || '—';
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(a);
    });
    return [...g.entries()];
  }, [list.data]);

  return (
    <Modal open={open} onClose={onClose} title={t('rc_doctor_schedule')} size="xl">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => setDay((d) => shiftDay(d, -1))}>‹</Button>
        <Input type="date" dir="ltr" className="w-44" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <Button size="sm" variant="secondary" onClick={() => setDay((d) => shiftDay(d, 1))}>›</Button>
        <Button size="sm" variant="ghost" onClick={() => setDay(ymd())}>{t('rc_today')}</Button>
      </div>
      {list.loading && !list.data ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !groups.length ? <EmptyState title={t('rc_schedule_none')} hint="" /> : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {groups.map(([name, rows]) => (
            <div key={name} className="overflow-hidden rounded-xl border border-slate-200">
              <p className="flex items-center justify-between bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800"><span className="flex items-center gap-2"><Stethoscope className="h-4 w-4" />{name}</span><span className="num text-xs">{rows.length}</span></p>
              <ul className="divide-y divide-slate-100">
                {rows.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2"><span className="num font-semibold text-slate-700">{time(a.starts_at)}</span><span className="truncate">{patientName(a.patient)}</span></span>
                    <AppointmentStatusBadge status={a.status} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Activity, ArrowLeft, ArrowRight, Building, Check, FlaskConical, Hospital, Sparkles, Stethoscope } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Button, Card, Checkbox, ErrorState, Field, Input, LoadingBlock, PageHeader, Select, cx, useToast } from '../../components/ui';

const TYPE_ICONS = { tooth: Stethoscope, sparkles: Sparkles, stethoscope: Stethoscope, activity: Activity, flask: FlaskConical, building: Building, hospital: Hospital };

// Which step each server field belongs to, to jump back to the first step with an error.
const FIELD_STEP = { organization_type_id: 0, name: 1, email: 1, phone: 1, city: 1, address: 1, branch_name: 1, plan_id: 2, coupon_code: 2, trial: 2 };

export default function OrganizationCreate() {
  const { t, ln, dir, fmtMoney } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const catalog = useResource('/platform/catalog');
  const plans = useResource('/platform/plans');
  const [step, setStep] = useState(0);
  const form = useForm({
    organization_type_id: null,
    name: '',
    email: '',
    phone: '',
    city: '',
    address: '',
    locale: 'ar',
    currency: 'LYD',
    branch_name: '',
    plan_id: '',
    trial: false,
    coupon_code: '',
    owner: { name: '', email: '', phone: '', password: '' },
  });
  const v = form.values;
  const e = form.errors;

  const selectedType = catalog.data?.types.find((x) => x.id === v.organization_type_id);
  const selectedPlan = plans.data?.data.find((p) => String(p.id) === String(v.plan_id));
  const moduleNames = useMemo(() => Object.fromEntries((catalog.data?.modules || []).map((m) => [m.code, m])), [catalog.data]);

  // Preview exactly what the server will enable: core + (type ∩ plan).
  const enabledPreview = useMemo(() => {
    if (!selectedType || !selectedPlan || !catalog.data) return [];
    const core = catalog.data.modules.filter((m) => m.is_core).map((m) => m.code);
    return [...core, ...selectedType.modules.filter((m) => selectedPlan.modules.includes(m))];
  }, [selectedType, selectedPlan, catalog.data]);

  if (catalog.loading || plans.loading) return <LoadingBlock />;
  if (catalog.error || plans.error) return <ErrorState error={catalog.error || plans.error} onRetry={() => { catalog.reload(); plans.reload(); }} />;

  const steps = [t('org_step_type'), t('org_step_info'), t('org_step_plan'), t('org_step_owner')];
  const canNext = [!!v.organization_type_id, v.name.trim().length > 1, !!v.plan_id, true][step];
  const Back = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const Next = dir === 'rtl' ? ArrowLeft : ArrowRight;

  const onSubmit = async () => {
    try {
      const body = { ...v, coupon_code: v.coupon_code || null, email: v.email || null, branch_name: v.branch_name || null };
      const res = await form.submit((vals) => api.post('/platform/organizations', { ...vals, ...body }));
      toast.success(t('org_created_ok'));
      navigate(`/platform/organizations/${res.data.id}`, { replace: true });
    } catch (err) {
      if (err.status === 422) {
        const first = Object.keys(err.errors || {})[0] || '';
        setStep(first.startsWith('owner.') ? 3 : FIELD_STEP[first] ?? 3);
      } else {
        toast.apiError(err);
      }
    }
  };

  return (
    <>
      <PageHeader
        title={t('org_new')}
        back={<Link to="/platform/organizations" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><Back className="h-4 w-4" />{t('nav_organizations')}</Link>}
      />

      <ol className="mb-5 grid grid-cols-4 gap-2">
        {steps.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              disabled={i > step}
              onClick={() => setStep(i)}
              className={cx('flex w-full items-center gap-2 rounded-lg border px-2 py-2 text-start text-xs sm:px-3 sm:text-sm', i === step ? 'border-brand-500 bg-brand-50 text-brand-800' : i < step ? 'border-slate-200 bg-white text-slate-700' : 'border-slate-200 bg-slate-50 text-slate-400')}
            >
              <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold', i < step ? 'bg-brand-600 text-white' : i === step ? 'bg-white text-brand-700 ring-1 ring-brand-300' : 'bg-white ring-1 ring-slate-200')}>
                {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="hidden truncate sm:inline">{label}</span>
            </button>
          </li>
        ))}
      </ol>

      <Card>
        {step === 0 && (
          <>
            {e.organization_type_id && <p className="mb-3 text-sm text-rose-600">{e.organization_type_id}</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.data.types.filter((ty) => ty.is_active).map((ty) => {
                const Icon = TYPE_ICONS[ty.icon] || Building;
                const active = v.organization_type_id === ty.id;
                return (
                  <button
                    type="button"
                    key={ty.id}
                    onClick={() => form.set('organization_type_id', ty.id)}
                    className={cx('rounded-xl border p-4 text-start transition', active ? 'border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/20' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50')}
                  >
                    <div className="flex items-center gap-3">
                      <span className={cx('rounded-lg p-2', active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}><Icon className="h-5 w-5" /></span>
                      <span className="font-semibold text-slate-800">{ln(ty)}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {ty.modules.map((m) => <Badge key={m} tone={active ? 'brand' : 'slate'}>{ln(moduleNames[m])}</Badge>)}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === 1 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('org_name')} required error={e.name} className="sm:col-span-2">
              <Input value={v.name} onChange={(ev) => form.set('name', ev.target.value)} autoFocus />
            </Field>
            <Field label={t('email')} error={e.email}><Input type="email" dir="ltr" value={v.email} onChange={(ev) => form.set('email', ev.target.value)} /></Field>
            <Field label={t('phone')} error={e.phone}><Input dir="ltr" value={v.phone} onChange={(ev) => form.set('phone', ev.target.value)} /></Field>
            <Field label={t('city')} error={e.city}><Input value={v.city} onChange={(ev) => form.set('city', ev.target.value)} /></Field>
            <Field label={t('org_branch_name')} hint={t('optional')} error={e.branch_name}><Input value={v.branch_name} onChange={(ev) => form.set('branch_name', ev.target.value)} /></Field>
            <Field label={t('address')} error={e.address} className="sm:col-span-2"><Input value={v.address} onChange={(ev) => form.set('address', ev.target.value)} /></Field>
            <Field label={t('org_language')}>
              <Select value={v.locale} onChange={(ev) => form.set('locale', ev.target.value)}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </Select>
            </Field>
            <Field label={t('currency')} error={e.currency}><Input dir="ltr" maxLength={3} value={v.currency} onChange={(ev) => form.set('currency', ev.target.value.toUpperCase())} /></Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            {e.plan_id && <p className="text-sm text-rose-600">{e.plan_id}</p>}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {plans.data.data.filter((p) => p.is_active).map((p) => {
                const active = String(v.plan_id) === String(p.id);
                return (
                  <button type="button" key={p.id} onClick={() => form.set('plan_id', p.id)} className={cx('rounded-xl border p-4 text-start transition', active ? 'border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/20' : 'border-slate-200 hover:bg-slate-50')}>
                    <p className="font-semibold text-slate-800">{ln(p)}</p>
                    <p className="num mt-1 text-start text-lg font-bold text-slate-900">{Number(p.price) > 0 ? fmtMoney(p.price, p.currency) : <span className="text-sm font-normal text-amber-700">{t('plan_price_zero')}</span>}</p>
                    <p className="text-xs text-slate-500">{p.duration_days} {t('days')}</p>
                    <p className="mt-2 text-xs text-slate-600">
                      {t('plan_max_users')}: {p.max_users ?? t('unlimited')} · {t('plan_max_doctors')}: {p.max_doctors ?? t('unlimited')} · {t('plan_max_branches')}: {p.max_branches ?? t('unlimited')}
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Checkbox checked={v.trial} onChange={(x) => form.set('trial', x)} label={t('org_trial')} hint={selectedPlan ? `${selectedPlan.trial_days} ${t('days')}` : null} />
              <Field label={t('sub_coupon')} hint={t('optional')} error={e.coupon_code}><Input dir="ltr" value={v.coupon_code} onChange={(ev) => form.set('coupon_code', ev.target.value)} /></Field>
            </div>
            {enabledPreview.length > 0 && (
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="mb-2 text-sm font-medium text-slate-700">{t('org_modules_included')}</p>
                <div className="flex flex-wrap gap-1.5">{enabledPreview.map((m) => <Badge key={m} tone="brand">{ln(moduleNames[m])}</Badge>)}</div>
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('org_owner_name')} required error={e['owner.name']}><Input value={v.owner.name} onChange={(ev) => form.set('owner.name', ev.target.value)} autoFocus /></Field>
            <Field label={t('phone')} error={e['owner.phone']}><Input dir="ltr" value={v.owner.phone} onChange={(ev) => form.set('owner.phone', ev.target.value)} /></Field>
            <Field label={t('org_owner_email')} required error={e['owner.email']}><Input type="email" dir="ltr" autoComplete="off" value={v.owner.email} onChange={(ev) => form.set('owner.email', ev.target.value)} /></Field>
            <Field label={t('org_owner_password')} required error={e['owner.password']} hint={t('org_owner_password_hint')}>
              <Input type="password" dir="ltr" autoComplete="new-password" value={v.owner.password} onChange={(ev) => form.set('owner.password', ev.target.value)} />
            </Field>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <Button variant="secondary" icon={Back} disabled={step === 0} onClick={() => setStep((s) => s - 1)}>{t('back')}</Button>
          {step < 3 ? (
            <Button disabled={!canNext} onClick={() => setStep((s) => s + 1)}>{t('next')} <Next className="h-4 w-4" /></Button>
          ) : (
            <Button loading={form.submitting} icon={Check} onClick={onSubmit}>{t('create')}</Button>
          )}
        </div>
      </Card>
    </>
  );
}

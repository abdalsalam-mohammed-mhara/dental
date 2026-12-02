import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { nullable, useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Badge, Button, Checkbox, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Select, Switch, Textarea, useToast } from '../../components/ui';

const EMPTY = {
  code: '', name_ar: '', name_en: '', description: '', price: '', currency: 'LYD', billing_cycle: 'monthly', duration_days: 30, trial_days: 14,
  max_users: '', max_doctors: '', max_branches: '', max_patients: '', is_active: true, is_public: true, modules: [],
};

export default function Plans() {
  const { t, ln, fmtMoney } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const plans = useResource('/platform/plans');
  const catalog = useResource('/platform/catalog');
  const [editing, setEditing] = useState(null); // null | {} (new) | plan
  const manage = can('platform.plans.manage');

  if ((plans.loading && !plans.data) || catalog.loading) return <LoadingBlock />;
  if (plans.error) return <ErrorState error={plans.error} onRetry={plans.reload} />;

  const modules = Object.fromEntries((catalog.data?.modules || []).map((m) => [m.code, m]));

  const remove = async (plan) => {
    if (!(await toast.confirm(t('plan_delete_confirm'), { danger: true }))) return;
    try {
      const res = await api.delete(`/platform/plans/${plan.id}`);
      toast.success(res.message);
      plans.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };

  return (
    <>
      <PageHeader title={t('nav_plans')} actions={manage && <Button icon={Plus} onClick={() => setEditing({})}>{t('plan_new')}</Button>} />

      {plans.data.data.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.data.data.map((p) => (
            <article key={p.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">{ln(p)}</h3>
                  <p className="num text-start text-xs text-slate-400">{p.code}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-1">
                  {!p.is_active && <Badge tone="slate">{t('inactive')}</Badge>}
                  {p.is_active && !p.is_public && <Badge tone="amber">{t('plan_public')}: {t('no')}</Badge>}
                </div>
              </div>
              <p className="num mt-3 text-start text-2xl font-bold text-slate-900">
                {Number(p.price) > 0 ? fmtMoney(p.price, p.currency) : <span className="text-base font-medium text-amber-700">{t('plan_price_zero')}</span>}
              </p>
              <p className="text-sm text-slate-500">{t(`cycle_${p.billing_cycle}`)} · {p.duration_days} {t('days')} · {t('plan_trial_days')}: {p.trial_days}</p>

              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                {['max_users', 'max_doctors', 'max_branches', 'max_patients'].map((k) => (
                  <div key={k} className="rounded-lg bg-slate-50 px-3 py-2">
                    <dt className="text-xs text-slate-500">{t(`plan_${k}`)}</dt>
                    <dd className="num text-start font-semibold text-slate-800">{p[k] ?? t('unlimited')}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-4 flex flex-wrap gap-1">
                {p.modules.map((m) => <Badge key={m} tone="brand">{ln(modules[m])}</Badge>)}
              </div>

              <div className="mt-auto flex items-center justify-between gap-2 pt-5">
                <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Users className="h-3.5 w-3.5" />{t('plan_subscribers', { n: p.active_subscriptions_count })}</span>
                {manage && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(p)}>{t('edit')}</Button>
                    <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => remove(p)} title={t('delete')} />
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <PlanModal plan={editing} modules={catalog.data?.modules || []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); plans.reload(); }} />
    </>
  );
}

function PlanModal({ plan, modules, onClose, onSaved }) {
  const { t, ln } = useI18n();
  const toast = useToast();
  const isNew = plan && !plan.id;
  const form = useForm(EMPTY);
  const v = form.values;

  useEffect(() => {
    if (plan) form.setValues(plan.id ? { ...EMPTY, ...Object.fromEntries(Object.entries(plan).map(([k, x]) => [k, x ?? ''])), modules: plan.modules } : EMPTY);
  }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = {
      ...v,
      description: nullable(v.description),
      max_users: nullable(v.max_users),
      max_doctors: nullable(v.max_doctors),
      max_branches: nullable(v.max_branches),
      max_patients: nullable(v.max_patients),
    };
    ['id', 'created_at', 'updated_at', 'deleted_at', 'active_subscriptions_count', ...(isNew ? [] : ['code'])].forEach((k) => delete body[k]);
    try {
      await form.submit(() => (isNew ? api.post('/platform/plans', body) : api.patch(`/platform/plans/${plan.id}`, body)));
      toast.success(isNew ? t('created') : t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  const num = (key, props = {}) => (
    <Field label={t(`plan_${key}`)} error={form.errors[key]} hint={key.startsWith('max_') ? t('plan_limit_hint') : null}>
      <Input type="number" min="0" dir="ltr" value={v[key]} onChange={(e) => form.set(key, e.target.value)} {...props} />
    </Field>
  );

  return (
    <Modal open={!!plan} onClose={onClose} title={isNew ? t('plan_new') : `${t('edit')}: ${ln(plan)}`} size="xl" footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('plan_code')} required error={form.errors.code}><Input dir="ltr" disabled={!isNew} value={v.code} onChange={(e) => form.set('code', e.target.value)} /></Field>
        <Field label={t('plan_name_ar')} required error={form.errors.name_ar}><Input value={v.name_ar} onChange={(e) => form.set('name_ar', e.target.value)} /></Field>
        <Field label={t('plan_name_en')} required error={form.errors.name_en}><Input dir="ltr" value={v.name_en} onChange={(e) => form.set('name_en', e.target.value)} /></Field>
        <Field label={t('plan_price')} required error={form.errors.price}><Input type="number" min="0" step="0.01" dir="ltr" value={v.price} onChange={(e) => form.set('price', e.target.value)} /></Field>
        <Field label={t('currency')} error={form.errors.currency}><Input dir="ltr" maxLength={3} value={v.currency} onChange={(e) => form.set('currency', e.target.value.toUpperCase())} /></Field>
        <Field label={t('plan_cycle')} error={form.errors.billing_cycle}>
          <Select value={v.billing_cycle} onChange={(e) => form.set('billing_cycle', e.target.value)}>
            {['monthly', 'quarterly', 'yearly', 'custom'].map((c) => <option key={c} value={c}>{t(`cycle_${c}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('plan_duration')} required error={form.errors.duration_days}>
          <Input type="number" min="1" dir="ltr" value={v.duration_days} onChange={(e) => form.set('duration_days', e.target.value)} />
        </Field>
        {num('trial_days')}
        <div className="hidden lg:block" />
        {num('max_users')}
        {num('max_doctors')}
        {num('max_branches')}
        {num('max_patients')}
        <Field label={t('notes')} className="sm:col-span-2"><Textarea value={v.description} onChange={(e) => form.set('description', e.target.value)} /></Field>
      </div>

      <div className="mt-5">
        <p className="mb-2 text-sm font-medium text-slate-700">{t('plan_modules')}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {modules.filter((m) => !m.is_core).map((m) => (
            <Checkbox key={m.code} checked={v.modules.includes(m.code)} label={ln(m)} onChange={(on) => form.set('modules', on ? [...v.modules, m.code] : v.modules.filter((x) => x !== m.code))} />
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">{t('org_modules_hint')}</p>
      </div>

      <div className="mt-5 flex flex-wrap gap-6">
        <Switch checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('plan_active')} />
        <Switch checked={!!v.is_public} onChange={(x) => form.set('is_public', x)} label={t('plan_public')} />
      </div>
    </Modal>
  );
}

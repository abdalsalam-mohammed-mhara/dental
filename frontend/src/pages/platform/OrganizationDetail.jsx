import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ArrowRight, CalendarPlus, CalendarRange, Info, Pause, Pencil, Play, Receipt } from 'lucide-react';
import { api } from '../../lib/api';
import { nullable, useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Badge, Button, Card, Checkbox, DataTable, DefinitionList, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Select, Switch, Textarea, cx, useToast } from '../../components/ui';
import { OrgStatusBadge, SubscriptionStatusBadge } from '../../components/status';

function Stat({ label, value, limit }) {
  const { t, fmtNumber } = useI18n();
  const pct = limit ? Math.min(100, (value / limit) * 100) : null;
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="num mt-0.5 text-start text-xl font-bold text-slate-900">
        {fmtNumber(value)}
        {limit !== undefined && <span className="text-sm font-normal text-slate-400"> / {limit === null ? t('unlimited') : fmtNumber(limit)}</span>}
      </p>
      {pct !== null && (
        <div className="mt-2 h-1.5 rounded-full bg-slate-100">
          <div className={cx('h-1.5 rounded-full', pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-brand-600')} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export default function OrganizationDetail() {
  const { id } = useParams();
  const { t, ln, dir, fmtDate, fmtMoney } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const res = useResource(`/platform/organizations/${id}`);
  const catalog = useResource('/platform/catalog');
  const [modal, setModal] = useState(null); // 'suspend' | 'edit' | 'renew' | 'end' | 'payment'

  if (res.loading && !res.data) return <LoadingBlock />;
  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;

  const { data: org, stats, limits, subscriptions, payments } = res.data;
  const sub = org.subscription;
  const manage = can('platform.organizations.manage');
  const billing = can('platform.subscriptions.manage');
  const Back = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const done = (msg) => {
    toast.success(msg || t('saved'));
    setModal(null);
    res.reload();
  };

  const activate = async () => {
    try {
      await api.post(`/platform/organizations/${id}/activate`);
      done();
    } catch (e) {
      toast.apiError(e);
    }
  };

  return (
    <>
      <PageHeader
        back={<Link to="/platform/organizations" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><Back className="h-4 w-4" />{t('nav_organizations')}</Link>}
        title={<span className="flex flex-wrap items-center gap-2">{org.name} <OrgStatusBadge org={org} /></span>}
        subtitle={`${ln(org.type)} · ${t('created_at')} ${fmtDate(org.created_at)}`}
        actions={
          manage && (
            <>
              <Button variant="secondary" icon={Pencil} onClick={() => setModal('edit')}>{t('edit')}</Button>
              {org.status === 'suspended' ? (
                <Button icon={Play} onClick={activate}>{t('org_activate')}</Button>
              ) : (
                <Button variant="danger" icon={Pause} onClick={() => setModal('suspend')}>{t('org_suspend')}</Button>
              )}
            </>
          )
        }
      />

      {org.status === 'suspended' && (
        <div className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
          <strong>{t('org_suspended_reason')}:</strong> {org.suspension_reason} · {fmtDate(org.suspended_at, true)}
        </div>
      )}

      <div className="mb-4 flex items-start gap-2 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-800 ring-1 ring-sky-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" /> {t('org_privacy_note')}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card title={t('org_stats')}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Stat label={t('org_users_active')} value={stats.users_active} limit={limits ? limits.max_users : undefined} />
              <Stat label={t('org_doctors')} value={stats.doctors} limit={limits ? limits.max_doctors : undefined} />
              <Stat label={t('org_branches')} value={stats.branches_active} limit={limits ? limits.max_branches : undefined} />
              <Stat label={t('org_patients')} value={stats.patients} limit={limits ? limits.max_patients : undefined} />
              <div className="col-span-2 rounded-lg border border-slate-200 p-3 md:col-span-2">
                <DefinitionList items={[[t('org_last_login'), fmtDate(stats.last_login_at, true)], [t('org_last_activity'), fmtDate(stats.last_activity_at, true)]]} />
              </div>
            </div>
          </Card>

          <Card title={t('org_sub_history')} bodyClassName="pt-0">
            <DataTable
              rows={subscriptions}
              columns={[
                { key: 'plan', label: t('plan'), render: (s) => ln(s.plan) },
                { key: 'status', label: t('status'), render: (s) => <SubscriptionStatusBadge status={s.status} /> },
                { key: 'starts_at', label: t('sub_starts'), render: (s) => <span className="num">{fmtDate(s.starts_at)}</span> },
                { key: 'ends_at', label: t('sub_ends'), render: (s) => <span className="num">{fmtDate(s.ends_at)}</span> },
                { key: 'price', label: t('sub_price'), render: (s) => <span className="num">{fmtMoney(s.price - s.discount, s.currency)}</span> },
              ]}
            />
          </Card>

          <Card title={t('org_payments')} bodyClassName="pt-0" actions={billing && <Button size="sm" icon={Receipt} onClick={() => setModal('payment')}>{t('pay_record')}</Button>}>
            <DataTable
              rows={payments}
              columns={[
                { key: 'invoice_number', label: t('pay_invoice'), render: (p) => <span className="num font-medium">{p.invoice_number}</span> },
                { key: 'paid_at', label: t('pay_paid_at'), render: (p) => <span className="num">{fmtDate(p.paid_at)}</span> },
                { key: 'method', label: t('pay_method'), render: (p) => t(`method_${p.method}`) },
                { key: 'amount', label: t('amount'), render: (p) => <span className="num font-medium">{fmtMoney(p.amount, p.currency)}</span> },
                { key: 'status', label: t('status'), render: (p) => <Badge tone={p.status === 'paid' ? 'green' : 'slate'}>{t(`pay_status_${p.status}`)}</Badge> },
              ]}
            />
          </Card>
        </div>

        <div className="space-y-5">
          <Card title={t('org_subscription')}>
            {sub ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-lg font-semibold text-slate-900">{ln(sub.plan)}</p>
                  <SubscriptionStatusBadge status={sub.status} />
                </div>
                <div className="mt-3">
                  <DefinitionList items={[[t('sub_starts'), fmtDate(sub.starts_at)], [t('sub_ends'), fmtDate(sub.ends_at)]]} />
                </div>
                <p className={cx('mt-3 rounded-lg px-3 py-2 text-sm', sub.is_expired ? 'bg-rose-50 text-rose-700' : sub.days_left <= 14 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700')}>
                  {sub.is_expired ? t('expired') : t('org_days_left', { n: sub.days_left })}
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-500">{t('no_subscription')}</p>
            )}
            {billing && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" icon={CalendarPlus} onClick={() => setModal('renew')}>{t('sub_renew')}</Button>
                {sub && <Button size="sm" variant="secondary" icon={CalendarRange} onClick={() => setModal('end')}>{t('sub_change_end')}</Button>}
              </div>
            )}
          </Card>

          {catalog.data && <ModulesCard org={org} catalog={catalog.data} editable={manage} onSaved={() => res.reload()} />}

          <Card title={t('org_info')}>
            <DefinitionList
              items={[
                [t('email'), org.email],
                [t('phone'), <span className="num">{org.phone}</span>],
                [t('city'), org.city],
                [t('address'), org.address],
                [t('currency'), org.currency],
                [t('timezone'), org.timezone],
              ]}
            />
          </Card>
        </div>
      </div>

      <SuspendModal open={modal === 'suspend'} orgId={id} onClose={() => setModal(null)} onDone={done} />
      <EditModal open={modal === 'edit'} org={org} types={catalog.data?.types || []} onClose={() => setModal(null)} onDone={done} />
      <RenewModal open={modal === 'renew'} org={org} onClose={() => setModal(null)} onDone={done} />
      <EndDateModal open={modal === 'end'} org={org} onClose={() => setModal(null)} onDone={done} />
      <PaymentModal open={modal === 'payment'} org={org} onClose={() => setModal(null)} onDone={done} />
    </>
  );
}

function ModulesCard({ org, catalog, editable, onSaved }) {
  const { t, ln } = useI18n();
  const toast = useToast();
  const [selected, setSelected] = useState(org.modules || []);
  const [saving, setSaving] = useState(false);
  useEffect(() => setSelected(org.modules || []), [org.modules]);

  const optional = catalog.modules.filter((m) => !m.is_core);
  const dirty = JSON.stringify([...selected].sort()) !== JSON.stringify([...(org.modules || [])].sort());

  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/platform/organizations/${org.id}/modules`, { modules: selected });
      toast.success(t('saved'));
      onSaved();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={t('org_modules')} actions={editable && dirty && <Button size="sm" loading={saving} onClick={save}>{t('save')}</Button>}>
      <p className="mb-3 text-xs text-slate-500">{t('org_modules_hint')}</p>
      <div className="space-y-2.5">
        {optional.map((m) => (
          <Switch
            key={m.code}
            checked={selected.includes(m.code)}
            disabled={!editable}
            label={ln(m)}
            onChange={(on) => setSelected((s) => (on ? [...s, m.code] : s.filter((x) => x !== m.code)))}
          />
        ))}
      </div>
    </Card>
  );
}

function SuspendModal({ open, orgId, onClose, onDone }) {
  const { t } = useI18n();
  const form = useForm({ reason: '' });
  const submit = () => form.submit((v) => api.post(`/platform/organizations/${orgId}/suspend`, v)).then(() => onDone()).catch(() => {});
  return (
    <Modal open={open} onClose={onClose} title={t('org_suspend')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button variant="danger" loading={form.submitting} onClick={submit}>{t('org_suspend')}</Button></>}>
      <p className="mb-4 text-sm text-slate-600">{t('org_suspend_hint')}</p>
      <Field label={t('reason')} required error={form.errors.reason}>
        <Textarea value={form.values.reason} onChange={(e) => form.set('reason', e.target.value)} />
      </Field>
    </Modal>
  );
}

function EditModal({ open, org, types, onClose, onDone }) {
  const { t, ln } = useI18n();
  const toast = useToast();
  const initial = { name: org.name, organization_type_id: org.type?.id, email: org.email || '', phone: org.phone || '', city: org.city || '', address: org.address || '', locale: org.locale, currency: org.currency };
  const form = useForm(initial);
  useEffect(() => {
    if (open) form.setValues(initial);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = form.values;
  const submit = () =>
    form
      .submit((vals) => api.patch(`/platform/organizations/${org.id}`, { ...vals, email: nullable(vals.email) }))
      .then(() => onDone())
      .catch((e) => e.status !== 422 && toast.apiError(e));

  return (
    <Modal open={open} onClose={onClose} title={t('edit')} size="lg" footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('org_name')} error={form.errors.name} className="sm:col-span-2"><Input value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('org_type')} error={form.errors.organization_type_id} hint={t('org_type_change_hint')} className="sm:col-span-2">
          <Select value={v.organization_type_id} onChange={(e) => form.set('organization_type_id', Number(e.target.value))}>
            {types.map((ty) => <option key={ty.id} value={ty.id}>{ln(ty)}</option>)}
          </Select>
        </Field>
        <Field label={t('email')} error={form.errors.email}><Input dir="ltr" value={v.email} onChange={(e) => form.set('email', e.target.value)} /></Field>
        <Field label={t('phone')} error={form.errors.phone}><Input dir="ltr" value={v.phone} onChange={(e) => form.set('phone', e.target.value)} /></Field>
        <Field label={t('city')} error={form.errors.city}><Input value={v.city} onChange={(e) => form.set('city', e.target.value)} /></Field>
        <Field label={t('currency')} error={form.errors.currency}><Input dir="ltr" maxLength={3} value={v.currency} onChange={(e) => form.set('currency', e.target.value.toUpperCase())} /></Field>
        <Field label={t('address')} error={form.errors.address} className="sm:col-span-2"><Input value={v.address} onChange={(e) => form.set('address', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function RenewModal({ open, org, onClose, onDone }) {
  const { t, ln, fmtMoney } = useI18n();
  const toast = useToast();
  const plans = useResource(open ? '/platform/plans' : null);
  const form = useForm({ plan_id: org.subscription?.plan?.id || '', price: '', starts_at: '', ends_at: '', trial: false, coupon_code: '', notes: '' });
  const v = form.values;
  const plan = plans.data?.data.find((p) => String(p.id) === String(v.plan_id));

  const submit = () =>
    form
      .submit((vals) =>
        api.post(`/platform/organizations/${org.id}/subscriptions`, {
          ...vals,
          price: nullable(vals.price),
          starts_at: nullable(vals.starts_at),
          ends_at: nullable(vals.ends_at),
          coupon_code: nullable(vals.coupon_code),
        }),
      )
      .then(() => onDone())
      .catch((e) => e.status !== 422 && toast.apiError(e));

  return (
    <Modal open={open} onClose={onClose} title={t('sub_renew')} size="lg" footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('plan')} required error={form.errors.plan_id} className="sm:col-span-2">
          <Select value={v.plan_id} onChange={(e) => form.set('plan_id', e.target.value)}>
            <option value="">—</option>
            {plans.data?.data.filter((p) => p.is_active).map((p) => (
              <option key={p.id} value={p.id}>{ln(p)} — {fmtMoney(p.price, p.currency)} / {p.duration_days} {t('days')}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('sub_price')} hint={plan ? `${t('plan_price')}: ${fmtMoney(plan.price, plan.currency)}` : null} error={form.errors.price}>
          <Input type="number" min="0" step="0.01" dir="ltr" value={v.price} onChange={(e) => form.set('price', e.target.value)} />
        </Field>
        <Field label={t('sub_coupon')} hint={t('optional')} error={form.errors.coupon_code}><Input dir="ltr" value={v.coupon_code} onChange={(e) => form.set('coupon_code', e.target.value)} /></Field>
        <Field label={t('sub_starts')} hint={t('sub_auto')} error={form.errors.starts_at}><Input type="date" value={v.starts_at} onChange={(e) => form.set('starts_at', e.target.value)} /></Field>
        <Field label={t('sub_ends')} hint={plan ? `${plan.duration_days} ${t('days')}` : null} error={form.errors.ends_at}><Input type="date" value={v.ends_at} onChange={(e) => form.set('ends_at', e.target.value)} /></Field>
        <Checkbox checked={v.trial} onChange={(x) => form.set('trial', x)} label={t('org_trial')} />
        <Field label={t('notes')} className="sm:col-span-2"><Textarea value={v.notes} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function EndDateModal({ open, org, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({ ends_at: org.subscription?.ends_at?.slice(0, 10) || '' });
  const submit = () =>
    form
      .submit((v) => api.patch(`/platform/organizations/${org.id}/subscription`, v))
      .then(() => onDone())
      .catch((e) => e.status !== 422 && toast.apiError(e));
  return (
    <Modal open={open} onClose={onClose} title={t('sub_change_end')} size="sm" footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <Field label={t('sub_ends')} error={form.errors.ends_at}><Input type="date" value={form.values.ends_at} onChange={(e) => form.set('ends_at', e.target.value)} /></Field>
    </Modal>
  );
}

function PaymentModal({ open, org, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({ amount: '', method: 'cash', reference: '', paid_at: '', notes: '', currency: org.currency });
  const v = form.values;
  const submit = () =>
    form
      .submit((vals) => api.post(`/platform/organizations/${org.id}/payments`, { ...vals, reference: nullable(vals.reference), paid_at: nullable(vals.paid_at), notes: nullable(vals.notes) }))
      .then(() => onDone(t('created')))
      .catch((e) => e.status !== 422 && toast.apiError(e));
  return (
    <Modal open={open} onClose={onClose} title={t('pay_record')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={`${t('amount')} (${org.currency})`} required error={form.errors.amount}><Input type="number" min="0" step="0.01" dir="ltr" value={v.amount} onChange={(e) => form.set('amount', e.target.value)} /></Field>
        <Field label={t('pay_method')} error={form.errors.method}>
          <Select value={v.method} onChange={(e) => form.set('method', e.target.value)}>
            {['cash', 'bank_transfer', 'card', 'other'].map((m) => <option key={m} value={m}>{t(`method_${m}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('pay_reference')} hint={t('optional')} error={form.errors.reference}><Input dir="ltr" value={v.reference} onChange={(e) => form.set('reference', e.target.value)} /></Field>
        <Field label={t('pay_paid_at')} hint={t('optional')} error={form.errors.paid_at}><Input type="date" value={v.paid_at} onChange={(e) => form.set('paid_at', e.target.value)} /></Field>
        <Field label={t('notes')} className="sm:col-span-2"><Textarea value={v.notes} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

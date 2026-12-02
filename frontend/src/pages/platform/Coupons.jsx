import { useEffect, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { nullable, useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Button, Card, DataTable, Field, Input, Modal, PageHeader, Select, Switch, useToast } from '../../components/ui';
import { ActiveBadge } from '../../components/status';

const EMPTY = { code: '', type: 'percent', value: '', max_uses: '', valid_from: '', valid_until: '', is_active: true };

export default function Coupons() {
  const { t, fmtDate, fmtNumber } = useI18n();
  const coupons = useResource('/platform/coupons');
  const [editing, setEditing] = useState(null);

  const columns = [
    { key: 'code', label: t('coupon_code'), render: (c) => <span className="num font-semibold text-slate-900">{c.code}</span> },
    { key: 'value', label: t('coupon_value'), render: (c) => <span className="num">{c.type === 'percent' ? `${Number(c.value)}%` : Number(c.value).toFixed(2)}</span> },
    { key: 'used', label: t('coupon_used'), render: (c) => <span className="num">{fmtNumber(c.used_count)} / {c.max_uses ?? '∞'}</span> },
    { key: 'valid', label: `${t('coupon_valid_from')} → ${t('coupon_valid_until')}`, render: (c) => <span className="num text-slate-600">{fmtDate(c.valid_from)} → {fmtDate(c.valid_until)}</span> },
    { key: 'is_active', label: t('status'), render: (c) => <ActiveBadge active={c.is_active} /> },
    { key: 'actions', label: '', render: (c) => <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(c)}>{t('edit')}</Button> },
  ];

  return (
    <>
      <PageHeader title={t('nav_coupons')} actions={<Button icon={Plus} onClick={() => setEditing({})}>{t('coupon_new')}</Button>} />
      <Card>
        <DataTable columns={columns} rows={coupons.data?.data} loading={coupons.loading} error={coupons.error} onRetry={coupons.reload} />
      </Card>
      <CouponModal coupon={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); coupons.reload(); }} />
    </>
  );
}

function CouponModal({ coupon, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const isNew = coupon && !coupon.id;
  const form = useForm(EMPTY);
  const v = form.values;

  useEffect(() => {
    if (coupon)
      form.setValues(
        coupon.id
          ? { ...EMPTY, ...coupon, max_uses: coupon.max_uses ?? '', valid_from: coupon.valid_from?.slice(0, 10) || '', valid_until: coupon.valid_until?.slice(0, 10) || '' }
          : EMPTY,
      );
  }, [coupon]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = { code: v.code, type: v.type, value: v.value, max_uses: nullable(v.max_uses), valid_from: nullable(v.valid_from), valid_until: nullable(v.valid_until), is_active: v.is_active };
    try {
      await form.submit(() => (isNew ? api.post('/platform/coupons', body) : api.patch(`/platform/coupons/${coupon.id}`, body)));
      toast.success(isNew ? t('created') : t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={!!coupon} onClose={onClose} title={isNew ? t('coupon_new') : t('edit')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('coupon_code')} required error={form.errors.code}><Input dir="ltr" value={v.code} onChange={(e) => form.set('code', e.target.value.toUpperCase())} /></Field>
        <Field label={t('coupon_type')} error={form.errors.type}>
          <Select value={v.type} onChange={(e) => form.set('type', e.target.value)}>
            <option value="percent">{t('coupon_percent')}</option>
            <option value="fixed">{t('coupon_fixed')}</option>
          </Select>
        </Field>
        <Field label={t('coupon_value')} required error={form.errors.value}><Input type="number" min="0" step="0.01" dir="ltr" value={v.value} onChange={(e) => form.set('value', e.target.value)} /></Field>
        <Field label={t('coupon_max_uses')} hint={t('plan_limit_hint')} error={form.errors.max_uses}><Input type="number" min="1" dir="ltr" value={v.max_uses} onChange={(e) => form.set('max_uses', e.target.value)} /></Field>
        <Field label={t('coupon_valid_from')} error={form.errors.valid_from}><Input type="date" value={v.valid_from} onChange={(e) => form.set('valid_from', e.target.value)} /></Field>
        <Field label={t('coupon_valid_until')} error={form.errors.valid_until}><Input type="date" value={v.valid_until} onChange={(e) => form.set('valid_until', e.target.value)} /></Field>
        <Switch checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} />
      </div>
    </Modal>
  );
}

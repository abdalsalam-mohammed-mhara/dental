import { Link } from 'react-router';
import { useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Card, DataTable, PageHeader, Pagination, Select, Tabs } from '../../components/ui';
import { SubscriptionStatusBadge } from '../../components/status';

export default function Subscriptions() {
  const { t, ln, fmtDate, fmtMoney } = useI18n();
  const list = useList('/platform/subscriptions', { sort: '-ends_at' });
  const plans = useResource('/platform/plans');

  const now = Date.now();
  const columns = [
    { key: 'org', label: t('user_org'), render: (s) => <Link className="font-medium text-brand-700 hover:underline" to={`/platform/organizations/${s.organization_id}`} onClick={(e) => e.stopPropagation()}>{s.organization?.name}</Link> },
    { key: 'plan', label: t('plan'), render: (s) => ln(s.plan) },
    { key: 'status', label: t('status'), render: (s) => <SubscriptionStatusBadge status={s.status} /> },
    { key: 'starts_at', label: t('sub_starts'), sortable: true, render: (s) => <span className="num">{fmtDate(s.starts_at)}</span> },
    {
      key: 'ends_at',
      label: t('sub_ends'),
      sortable: true,
      render: (s) => (
        <span className="inline-flex items-center gap-2">
          <span className="num">{fmtDate(s.ends_at)}</span>
          {new Date(s.ends_at) < now && <Badge tone="amber">{t('expired')}</Badge>}
        </span>
      ),
    },
    { key: 'price', label: t('sub_price'), sortable: true, render: (s) => <span className="num">{fmtMoney(s.price, s.currency)}</span> },
    { key: 'discount', label: t('sub_discount'), render: (s) => (Number(s.discount) ? <span className="num text-emerald-700">−{fmtMoney(s.discount, s.currency)}</span> : '—') },
  ];

  return (
    <>
      <PageHeader title={t('nav_subscriptions')} />
      <Card>
        <Tabs
          value={list.params.state || ''}
          onChange={(v) => list.setParam('state', v)}
          tabs={[
            { value: '', label: t('all') },
            { value: 'active', label: t('sub_state_active') },
            { value: 'upcoming', label: t('sub_state_upcoming') },
            { value: 'expired', label: t('sub_state_expired') },
          ]}
        />
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <Select className="sm:w-48" value={list.params['filter.plan_id'] || ''} onChange={(e) => list.setParam('filter.plan_id', e.target.value)}>
            <option value="">{t('plan')}: {t('all')}</option>
            {plans.data?.data.map((p) => <option key={p.id} value={p.id}>{ln(p)}</option>)}
          </Select>
          <Select className="sm:w-44" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)}>
            <option value="">{t('status')}: {t('all')}</option>
            {['trial', 'active', 'cancelled'].map((s) => <option key={s} value={s}>{t(`sub_status_${s}`)}</option>)}
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
    </>
  );
}

import { useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Button, Card, DataTable, PageHeader, Pagination, SearchInput, Select } from '../../components/ui';
import { OrgStatusBadge } from '../../components/status';

export default function Organizations() {
  const { t, ln, fmtDate, fmtNumber } = useI18n();
  const { can } = useAuth();
  const navigate = useNavigate();
  const list = useList('/platform/organizations', { sort: '-created_at' });
  const catalog = useResource('/platform/catalog');

  const columns = [
    {
      key: 'name',
      label: t('org_name'),
      sortable: true,
      render: (o) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">{o.name}</p>
          <p className="truncate text-xs text-slate-500">{[o.city, o.phone].filter(Boolean).join(' · ') || o.email || '—'}</p>
        </div>
      ),
    },
    { key: 'type', label: t('type'), render: (o) => <span className="text-slate-600">{ln(o.type)}</span> },
    { key: 'plan', label: t('plan'), render: (o) => ln(o.subscription?.plan) || '—' },
    {
      key: 'ends',
      label: t('org_ends'),
      render: (o) => (o.subscription ? <span className="num text-slate-600">{fmtDate(o.subscription.ends_at)}</span> : '—'),
    },
    { key: 'counts', label: `${t('org_users')} / ${t('org_branches')}`, render: (o) => <span className="num">{fmtNumber(o.users_count)} / {fmtNumber(o.branches_count)}</span> },
    { key: 'status', label: t('status'), render: (o) => <OrgStatusBadge org={o} /> },
    { key: 'created_at', label: t('created_at'), sortable: true, render: (o) => <span className="num text-slate-500">{fmtDate(o.created_at)}</span> },
  ];

  return (
    <>
      <PageHeader
        title={t('nav_organizations')}
        actions={can('platform.organizations.manage') && <Button icon={Plus} onClick={() => navigate('/platform/organizations/new')}>{t('org_new')}</Button>}
      />
      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-48" value={list.params['filter.organization_type_id'] || ''} onChange={(e) => list.setParam('filter.organization_type_id', e.target.value)}>
            <option value="">{t('org_type')}: {t('all')}</option>
            {catalog.data?.types.map((ty) => <option key={ty.id} value={ty.id}>{ln(ty)}</option>)}
          </Select>
          <Select className="sm:w-40" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)}>
            <option value="">{t('status')}: {t('all')}</option>
            <option value="active">{t('active')}</option>
            <option value="suspended">{t('suspended')}</option>
          </Select>
          <Select className="sm:w-48" value={list.params.subscription || ''} onChange={(e) => list.setParam('subscription', e.target.value)}>
            <option value="">{t('org_subscription')}: {t('all')}</option>
            <option value="active">{t('sub_state_active')}</option>
            <option value="expiring">{t('expiring')}</option>
            <option value="expired">{t('sub_state_expired')}</option>
          </Select>
        </div>
        <DataTable
          columns={columns}
          rows={list.rows}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          sort={list.params.sort}
          onSort={(s) => list.setParam('sort', s)}
          onRowClick={(o) => navigate(`/platform/organizations/${o.id}`)}
        />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
    </>
  );
}

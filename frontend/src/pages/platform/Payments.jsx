import { Link } from 'react-router';
import { Undo2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Button, Card, DataTable, PageHeader, Pagination, SearchInput, Select, useToast } from '../../components/ui';

export default function Payments() {
  const { t, fmtDate, fmtMoney } = useI18n();
  const toast = useToast();
  const list = useList('/platform/payments', { sort: '-paid_at' });

  const refund = async (p) => {
    if (!(await toast.confirm(t('pay_refund_confirm'), { danger: true, confirmLabel: t('pay_refund') }))) return;
    try {
      await api.post(`/platform/payments/${p.id}/refund`);
      toast.success(t('saved'));
      list.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };

  const columns = [
    { key: 'invoice_number', label: t('pay_invoice'), render: (p) => <span className="num font-medium text-slate-900">{p.invoice_number}</span> },
    { key: 'org', label: t('user_org'), render: (p) => <Link className="text-brand-700 hover:underline" to={`/platform/organizations/${p.organization_id}`}>{p.organization?.name}</Link> },
    { key: 'paid_at', label: t('pay_paid_at'), sortable: true, render: (p) => <span className="num">{fmtDate(p.paid_at)}</span> },
    { key: 'method', label: t('pay_method'), render: (p) => t(`method_${p.method}`) },
    { key: 'reference', label: t('pay_reference'), render: (p) => <span className="num text-slate-500">{p.reference || '—'}</span> },
    { key: 'amount', label: t('amount'), sortable: true, render: (p) => <span className={`num font-semibold ${p.status === 'refunded' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{fmtMoney(p.amount, p.currency)}</span> },
    { key: 'status', label: t('status'), render: (p) => <Badge tone={p.status === 'paid' ? 'green' : 'slate'}>{t(`pay_status_${p.status}`)}</Badge> },
    { key: 'actions', label: '', render: (p) => p.status === 'paid' && <Button size="sm" variant="danger-ghost" icon={Undo2} onClick={() => refund(p)}>{t('pay_refund')}</Button> },
  ];

  return (
    <>
      <PageHeader title={t('nav_payments')} />
      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-44" value={list.params['filter.method'] || ''} onChange={(e) => list.setParam('filter.method', e.target.value)}>
            <option value="">{t('pay_method')}: {t('all')}</option>
            {['cash', 'bank_transfer', 'card', 'other'].map((m) => <option key={m} value={m}>{t(`method_${m}`)}</option>)}
          </Select>
          <Select className="sm:w-40" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)}>
            <option value="">{t('status')}: {t('all')}</option>
            <option value="paid">{t('pay_status_paid')}</option>
            <option value="refunded">{t('pay_status_refunded')}</option>
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
    </>
  );
}

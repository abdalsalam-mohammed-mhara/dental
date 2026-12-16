import { useNavigate } from 'react-router';
import { ClipboardPen, Eye, EyeOff } from 'lucide-react';
import { useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { patientName, useOrg } from '../../lib/org';
import { Badge, Button, Card, DataTable, EmptyState, PageHeader, Pagination, SearchInput } from '../../components/ui';

/**
 * «مرضاي»: every patient the doctor treated (visits, invoices — including ones the desk moved
 * to him —, work orders, plans, chart entries…). Opening one shows his file; whether the doctor
 * sees the whole file or only his own records follows the patient's sharing choice.
 */
export default function MyPatients() {
  const { t } = useI18n();
  const { date, dateTime } = useOrg();
  const navigate = useNavigate();
  const list = useList('/my-patients');

  const columns = [
    { key: 'name', label: t('rd_c_patient'), render: (p) => <span className="font-medium text-slate-900">{patientName(p)}</span> },
    { key: 'file_number', label: t('rd_c_file'), render: (p) => <span className="num text-slate-500">{p.file_number}</span> },
    { key: 'phone', label: t('rd_c_phone'), render: (p) => <span className="num">{p.phone || '—'}</span> },
    { key: 'visits', label: t('wf_mp_visits'), render: (p) => <span className="num">{p.visits}</span> },
    { key: 'last', label: t('rd_c_last_visit'), render: (p) => <span className="num">{p.last_visit_at ? date(p.last_visit_at) : '—'}</span> },
    { key: 'next', label: t('wf_mp_next_visit'), render: (p) => (p.next_visit_at ? <span className="num text-brand-700">{dateTime(p.next_visit_at)}</span> : '—') },
    { key: 'file', label: t('wf_mp_file'), render: (p) => (p.full_record
      ? <Badge tone="green"><Eye className="h-3 w-3" />{t('wf_mp_full')}</Badge>
      : <Badge tone="slate"><EyeOff className="h-3 w-3" />{t('wf_mp_own_only')}</Badge>) },
    { key: 'actions', label: '', render: (p) => (
      <Button size="sm" variant="ghost" icon={ClipboardPen} onClick={(e) => { e.stopPropagation(); navigate(`/app/visit-orders/new?patient=${p.id}`); }}>{t('wf_new_order')}</Button>
    ) },
  ];

  return (
    <>
      <PageHeader title={t('wf_nav_my_patients')} subtitle={t('wf_mp_subtitle')} />
      <Card bodyClassName="p-0">
        <div className="border-b border-slate-100 p-3">
          <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} placeholder={t('wf_mp_search')} />
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload}
          onRowClick={(p) => navigate(`/app/patients/${p.id}`)} empty={<EmptyState title={t('wf_mp_none')} hint={t('wf_mp_none_hint')} />} />
      </Card>
      <Pagination meta={list.meta} onPage={(n) => list.setParam('page', n)} />
    </>
  );
}

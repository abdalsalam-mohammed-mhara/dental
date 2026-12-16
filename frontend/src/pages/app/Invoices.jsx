import { useNavigate } from 'react-router';
import { FilePlus2 } from 'lucide-react';
import { useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth, useDeskBilling } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Button, Card, DataTable, Field, Input, PageHeader, Pagination, SearchInput, Select } from '../../components/ui';
import { InvoiceStatusBadge } from '../../components/tenant';

export default function Invoices() {
  const { t } = useI18n();
  // Dental clinics issue invoices from the reception desk only; here they open, print and take payments.
  const desk = useDeskBilling();
  const canCreate = useAuth().can('invoices.create') && !desk;
  const { money, date } = useOrg();
  const navigate = useNavigate();
  const list = useList('/invoices', { sort: '-issued_at' });

  const columns = [
    { key: 'number', label: t('number'), sortable: true, render: (i) => <span className="num whitespace-nowrap font-medium text-slate-800">{i.number}</span> },
    { key: 'issued_at', label: t('date'), sortable: true, render: (i) => <span className="num text-slate-600">{date(i.issued_at)}</span> },
    { key: 'patient', label: t('patient'), render: (i) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{patientName(i.patient)}</p><p className="num text-xs text-slate-500">{i.patient?.file_number}</p></div> },
    { key: 'doctor', label: t('doctor'), render: (i) => i.doctor?.name || '—' },
    { key: 'total', label: t('total'), sortable: true, render: (i) => <span className="num font-medium">{money(i.total)}</span> },
    { key: 'insurance_due', label: t('inv_insurance_part'), render: (i) => (Number(i.insurance_due) > 0 ? <span className="num text-sky-700">{money(i.insurance_due)}</span> : <span className="text-slate-300">—</span>) },
    { key: 'balance', label: t('inv_patient_remaining'), render: (i) => <span className={`num ${Number(i.patient_balance) > 0 ? 'text-rose-700' : 'text-slate-400'}`}>{money(i.patient_balance)}</span> },
    { key: 'status', label: t('status'), render: (i) => <InvoiceStatusBadge status={i.status} invoice={i} /> },
  ];

  return (
    <>
      <PageHeader title={t('tnav_invoices')} actions={canCreate && <Button icon={FilePlus2} onClick={() => navigate('/app/invoices/new')}>{t('invoice_new')}</Button>} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput placeholder={t('search_number')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-40" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            {['unpaid', 'partial', 'paid', 'void'].map((s) => <option key={s} value={s}>{t(`is_${s}`)}</option>)}
          </Select>
          <Field label={t('from')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('to')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value)} /></Field>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(i) => navigate(`/app/invoices/${i.id}`)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
    </>
  );
}

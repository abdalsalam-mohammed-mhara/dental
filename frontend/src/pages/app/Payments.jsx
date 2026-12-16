import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Ban, Banknote, Printer } from 'lucide-react';
import { api, openFile } from '../../lib/api';
import { useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Button, Card, DataTable, DefinitionList, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, SearchInput, Select, useToast } from '../../components/ui';
import { InvoiceStatusBadge, OrgFooter, OrgLetterhead, PaymentStatusBadge } from '../../components/tenant';
import PaymentFormModal, { PAYMENT_METHODS } from './PaymentForm';
import { VoidModal } from './InvoiceDetail';

export default function Payments() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { money, dateTime } = useOrg();
  const [sp, setSp] = useSearchParams();
  const list = useList('/payments', { sort: '-paid_at' });
  const openId = sp.get('open');
  const setQ = (k, v) => setSp((p) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });

  const columns = [
    { key: 'number', label: t('number'), render: (x) => <span className="num whitespace-nowrap font-medium text-slate-800">{x.number}</span> },
    { key: 'paid_at', label: t('date'), sortable: true, render: (x) => <span className="num text-slate-600">{dateTime(x.paid_at)}</span> },
    { key: 'patient', label: t('patient'), render: (x) => <span className="font-medium text-slate-900">{patientName(x.patient)}</span> },
    { key: 'method', label: t('method'), render: (x) => t(`pm_${x.method}`) },
    { key: 'amount', label: t('amount'), sortable: true, render: (x) => <span className={`num font-medium ${x.status === 'void' ? 'text-slate-400 line-through' : ''}`}>{money(x.amount)}</span> },
    { key: 'receiver', label: t('received_by'), render: (x) => x.receiver?.name || '—' },
    { key: 'status', label: t('status'), render: (x) => <PaymentStatusBadge status={x.status} /> },
  ];

  return (
    <>
      <PageHeader title={t('tnav_payments')} actions={can('payments.create') && <Button icon={Banknote} onClick={() => setQ('new', '1')}>{t('payment_new')}</Button>} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput placeholder={t('search_number')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-40" value={list.params['filter.method'] || ''} onChange={(e) => list.setParam('filter.method', e.target.value)} aria-label={t('method')}>
            <option value="">{t('method')}: {t('all')}</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`pm_${m}`)}</option>)}
          </Select>
          <Select className="sm:w-36" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            <option value="valid">{t('ps_valid')}</option>
            <option value="void">{t('ps_void')}</option>
          </Select>
          <Field label={t('from')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('to')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value)} /></Field>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(x) => setQ('open', String(x.id))} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>

      <PaymentFormModal open={sp.get('new') === '1'} onClose={() => setQ('new', '')} onSaved={(p) => { setSp({ open: String(p.id) }, { replace: true }); list.reload(); }} />
      {openId && <ReceiptModal id={openId} onClose={() => setQ('open', '')} onChanged={list.reload} />}
    </>
  );
}

function ReceiptModal({ id, onClose, onChanged }) {
  const { t } = useI18n();
  const toast = useToast();
  const { can } = useAuth();
  const { money, dateTime, org } = useOrg();
  const res = useResource(`/payments/${id}`);
  const [voiding, setVoiding] = useState(false);
  const p = res.data?.data;
  const allocated = p ? p.allocations.reduce((s, a) => s + Math.round(Number(a.amount) * 100), 0) : 0;
  const unallocated = p ? Math.round(Number(p.amount) * 100) - allocated : 0;

  return (
    <>
      <Modal
        open
        onClose={onClose}
        size="lg"
        title={p ? `${t('doc_payment')} ${p.number}` : t('loading')}
        footer={p && (
          <>
            {p.status === 'valid' && can('payments.void') && <Button variant="danger-ghost" icon={Ban} onClick={() => setVoiding(true)}>{t('payment_void')}</Button>}
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
            <Button variant="secondary" onClick={() => openFile(`/payments/${p.id}/pdf`).catch(toast.apiError)}>{t('pdf')}</Button>
            <Button variant="secondary" onClick={onClose}>{t('close')}</Button>
          </>
        )}
      >
        {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !p ? <LoadingBlock /> : (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <OrgLetterhead org={org}>
                <p className="num text-sm text-slate-500">{dateTime(p.paid_at)}</p>
              </OrgLetterhead>
              <div className="text-end">
                <p className="num text-2xl font-bold text-slate-900">{money(p.amount)}</p>
                <PaymentStatusBadge status={p.status} />
              </div>
            </div>
            {p.status === 'void' && <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{t('voided')}: {p.void_reason}</p>}
            <DefinitionList
              items={[
                [t('patient'), <Link to={`/app/patients/${p.patient?.id}`} className="text-brand-700 hover:underline">{patientName(p.patient)}</Link>],
                [t('method'), t(`pm_${p.method}`)],
                [t('reference'), p.reference && <span className="num">{p.reference}</span>],
                p.account && [t('received_into'), p.account.name],
                [t('received_by'), p.receiver?.name],
                p.notes && [t('notes'), p.notes],
              ]}
            />
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">{t('payment_allocations')}</p>
              {p.allocations.length === 0 ? <p className="text-sm text-slate-500">—</p> : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {p.allocations.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <Link to={`/app/invoices/${a.invoice?.id}`} className="num font-medium text-brand-700 hover:underline">{a.invoice?.number}</Link>
                      <InvoiceStatusBadge status={a.invoice?.status} />
                      <span className="num font-medium">{money(a.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {p.status === 'valid' && unallocated > 0 && <p className="mt-2 text-sm text-emerald-700">{t('payment_credit_left', { amount: money(unallocated / 100) })}</p>}
            </div>
            <OrgFooter org={org} />
          </div>
        )}
      </Modal>
      <VoidModal
        open={voiding}
        title={t('payment_void')}
        hint={t('payment_void_hint')}
        onClose={() => setVoiding(false)}
        onConfirm={(reason) => api.post(`/payments/${id}/void`, { reason }).then(() => { setVoiding(false); res.reload(); onChanged(); })}
      />
    </>
  );
}

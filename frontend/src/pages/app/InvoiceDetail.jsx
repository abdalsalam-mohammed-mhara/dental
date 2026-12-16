import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ArrowRight, Ban, Banknote, Printer, Repeat2 } from 'lucide-react';
import { api, openFile } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Button, Card, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Select, useToast } from '../../components/ui';
import { fdiToPalmer } from '../../lib/teeth';
import { InvoiceStatusBadge, OrgFooter, OrgLetterhead, PaymentStatusBadge } from '../../components/tenant';
import PaymentFormModal from './PaymentForm';

export default function InvoiceDetail() {
  const { id } = useParams();
  const { t } = useI18n();
  const { can } = useAuth();
  const { money, date, dateTime, org } = useOrg();
  const toast = useToast();
  const inv = useResource(`/invoices/${id}`);
  const [modal, setModal] = useState(null);
  const [sp, setSp] = useSearchParams();
  const printed = useRef(false);
  // ?print=1 (from the reception desk): print once the invoice is on screen.
  useEffect(() => {
    if (!inv.data || sp.get('print') !== '1' || printed.current) return;
    printed.current = true;
    setSp({}, { replace: true });
    setTimeout(() => window.print(), 300);
  }, [inv.data, sp, setSp]);

  if (inv.loading && !inv.data) return <LoadingBlock />;
  if (inv.error) return <ErrorState error={inv.error} onRetry={inv.reload} />;
  const i = inv.data.data;
  const isVoid = i.status === 'void';

  return (
    <>
      <PageHeader
        back={<Link to="/app/invoices" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_invoices')}</Link>}
        title={<span className="flex flex-wrap items-center gap-2">{t('doc_invoice')} <span className="num">{i.number}</span> <InvoiceStatusBadge status={i.status} invoice={i} /></span>}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {!isVoid && Number(i.patient_balance) > 0 && can('payments.create') && <Button icon={Banknote} onClick={() => setModal('pay')}>{t('payment_new')}</Button>}
            {!isVoid && ['unpaid', 'partial'].includes(i.status) && Number(i.patient_balance) > 0 && can('invoices.create') && (
              <Button variant="secondary" icon={Repeat2} onClick={() => setModal('transfer')}>{t('wf_tr_button')}</Button>
            )}
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
            <Button variant="secondary" onClick={() => openFile(`/invoices/${i.id}/pdf`).catch(toast.apiError)}>{t('pdf')}</Button>
            {!isVoid && can('invoices.void') && <Button variant="danger-ghost" icon={Ban} onClick={() => setModal('void')}>{t('invoice_void')}</Button>}
          </div>
        }
      />

      {isVoid && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700">
          <b>{t('voided')}</b> · <span className="num">{dateTime(i.voided_at)}</span> — {i.void_reason}
        </div>
      )}

      <Card>
        <div className="mb-5 flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row">
          <OrgLetterhead org={org}>
            <p className="num mt-1 text-sm text-slate-500">{t('date')}: {date(i.issued_at)}{i.due_date ? ` · ${t('due_date')}: ${date(i.due_date)}` : ''}</p>
          </OrgLetterhead>
          <div className="text-sm sm:text-end">
            <p className="text-xs text-slate-500">{t('bill_to')}</p>
            <Link to={`/app/patients/${i.patient?.id}`} className="font-semibold text-slate-900 hover:text-brand-700">{patientName(i.patient)}</Link>
            <p className="text-slate-500"><span className="num">{i.patient?.file_number}{i.patient?.phone ? ` · ${i.patient.phone}` : ''}</span></p>
            {i.doctor && <p className="text-slate-500">{t('doctor')}: {i.doctor.name}</p>}
          </div>
        </div>

        <div className="scroll-thin -mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="px-4 py-2 text-start sm:ps-5">{t('description')}</th>
                <th className="px-3 py-2 text-end">{t('qty')}</th>
                <th className="px-3 py-2 text-end">{t('unit_price')}</th>
                <th className="px-3 py-2 text-end">{t('discount')}</th>
                <th className="px-4 py-2 text-end sm:pe-5">{t('total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {i.items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-2.5 sm:ps-5">{it.description}{it.tooth_number && <span className="num ms-2 text-xs text-slate-500">({t('tooth')} {fdiToPalmer(it.tooth_number)})</span>}</td>
                  <td className="num px-3 py-2.5 text-end">{Number(it.quantity)}</td>
                  <td className="num px-3 py-2.5 text-end">{money(it.unit_price)}</td>
                  <td className="num px-3 py-2.5 text-end">{Number(it.discount) ? money(it.discount) : '—'}</td>
                  <td className="num px-4 py-2.5 text-end font-medium sm:pe-5">{money(it.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <dl className="w-full max-w-xs space-y-1.5 text-sm">
            <Line label={t('subtotal')} value={money(i.subtotal)} />
            {Number(i.discount) > 0 && <Line label={t('invoice_discount')} value={`- ${money(i.discount)}`} />}
            {Number(i.tax) > 0 && <Line label={i.tax_rate ? t('tax_auto', { name: i.tax_name, rate: Number(i.tax_rate) }) : t('tax')} value={money(i.tax)} />}
            <Line label={t('total')} value={money(i.total)} strong />
            <Line label={t('paid')} value={money(i.paid_amount)} />
            {/* The insurer's part is not the patient's debt: it is followed in insurance claims. */}
            {Number(i.insurance_due) > 0 && (
              <Line
                label={<span>{t('inv_insurance_part')}{i.active_claim && <span className="num block text-xs text-slate-400">{i.active_claim.company?.name} · {i.active_claim.number}</span>}</span>}
                value={money(i.insurance_due)}
                tone="text-sky-700"
              />
            )}
            <Line label={Number(i.insurance_due) > 0 ? t('inv_patient_remaining') : t('remaining')} value={money(i.patient_balance)} strong tone={Number(i.patient_balance) > 0 ? 'text-rose-700' : 'text-emerald-700'} />
          </dl>
        </div>
        {i.notes && <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">{i.notes}</p>}
        <OrgFooter org={org} />
      </Card>

      {i.allocations?.length > 0 && (
        <Card className="mt-5 print:hidden" title={t('invoice_payments')} bodyClassName="p-0">
          <ul className="divide-y divide-slate-100">
            {i.allocations.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <Link to={`/app/payments?open=${a.payment?.id}`} className="num font-medium text-brand-700 hover:underline">{a.payment?.number}</Link>
                <span className="num text-slate-500">{date(a.payment?.paid_at)} · {t(`pm_${a.payment?.method}`)}</span>
                <span className="num font-medium">{money(a.amount)}</span>
                <PaymentStatusBadge status={a.payment?.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {i.doctor_transfers?.length > 0 && (
        <Card title={t('wf_tr_history')} className="mt-4 print:hidden">
          <ul className="divide-y divide-slate-100 text-sm">
            {i.doctor_transfers.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{t('wf_tr_line', { from: x.from?.name || '—', to: x.to?.name })}{x.reason ? ` — ${x.reason}` : ''}</span>
                <span className="num text-xs text-slate-400">{dateTime(x.created_at)} · {x.creator?.name}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <TransferModal open={modal === 'transfer'} invoice={i} onClose={() => setModal(null)} onDone={() => { setModal(null); inv.reload(); }} />
      <PaymentFormModal open={modal === 'pay'} patient={i.patient} invoiceId={i.id} onClose={() => setModal(null)} onSaved={() => { setModal(null); inv.reload(); }} />
      <VoidModal
        open={modal === 'void'}
        title={t('invoice_void')}
        hint={t('invoice_void_hint')}
        onClose={() => setModal(null)}
        onConfirm={(reason) => api.post(`/invoices/${i.id}/void`, { reason }).then(() => { setModal(null); inv.reload(); })}
      />
    </>
  );
}

function Line({ label, value, strong, tone = 'text-slate-900' }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'border-t border-slate-100 pt-1.5' : ''}`}>
      <dt className="text-slate-500">{label}</dt>
      <dd className={`num ${strong ? 'font-bold' : 'font-medium'} ${tone}`}>{value}</dd>
    </div>
  );
}

/** Voiding never deletes: the document stays with its reason; money moves to patient credit. */
export function VoidModal({ open, title, hint, onClose, onConfirm }) {
  const { t } = useI18n();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await onConfirm(reason.trim());
      toast.success(t('voided'));
      setReason('');
    } catch (e) {
      toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      footer={<><Button variant="secondary" onClick={onClose}>{t('back')}</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={go}>{title}</Button></>}
    >
      <p className="mb-3 text-sm leading-6 text-slate-600">{hint}</p>
      <Field label={t('void_reason')} required><Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

const CASE_RATES = [35, 40, 45, 50, 55, 60, 65, 70];

/**
 * Move what the patient still owes on this invoice to another doctor: the patient becomes that
 * doctor's patient (he sees the file; the invoice counts in his share). Refused by the server
 * once a commission was paid on the invoice.
 */
function TransferModal({ open, invoice, onClose, onDone }) {
  const { t } = useI18n();
  const { money } = useOrg();
  const toast = useToast();
  const doctors = useResource(open ? '/doctors' : null);
  const [doctorId, setDoctorId] = useState('');
  const [rate, setRate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = (doctors.data?.data || []).filter((d) => d.id !== invoice.doctor_id);

  const go = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/invoices/${invoice.id}/transfer`, { doctor_id: Number(doctorId), commission_rate: rate ? Number(rate) : null, reason: reason.trim() || null });
      toast.success(t('wf_tr_done'));
      setDoctorId('');
      setRate('');
      setReason('');
      onDone();
    } catch (e) {
      if (e.status === 422) setError(e.field('doctor_id') || e.message);
      else toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('wf_tr_title')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('back')}</Button><Button icon={Repeat2} loading={busy} disabled={!doctorId} onClick={go}>{t('wf_tr_confirm')}</Button></>}>
      <p className="mb-4 rounded-lg bg-sky-50 px-3 py-2 text-sm leading-6 text-sky-900 ring-1 ring-sky-200">
        {t('wf_tr_hint', { amount: money(invoice.patient_balance), from: invoice.doctor?.name || '—' })}
      </p>
      <div className="grid gap-4">
        <Field label={t('wf_tr_to')} required error={error}>
          <Select value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setError(''); }}>
            <option value="">{t('rc_search_doctor')}</option>
            {list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </Field>
        <Field label={t('wf_tr_rate')} hint={t('wf_tr_rate_hint', { n: Number(invoice.commission_rate || 0) })}>
          <Select value={rate} onChange={(e) => setRate(e.target.value)} className="num">
            <option value="">{t('wf_tr_keep_rate')}</option>
            {CASE_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
          </Select>
        </Field>
        <Field label={t('wf_tr_reason')}><Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} /></Field>
      </div>
    </Modal>
  );
}

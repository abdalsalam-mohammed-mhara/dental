import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowRight, Ban, Banknote, Building2, CheckCircle2, MessageSquareReply, Pencil, Plus, Printer, RotateCcw, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { ActiveBadge } from '../../components/status';
import { OrgFooter, OrgLetterhead, PatientPicker } from '../../components/tenant';
import { Badge, Button, Card, Checkbox, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, SearchInput, Select, Textarea, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

const TONES = { draft: 'slate', submitted: 'blue', approved: 'green', rejected: 'red', cancelled: 'slate' };
const STATUSES = ['draft', 'submitted', 'approved', 'rejected', 'cancelled'];

export function ClaimStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={TONES[status]}>{t(`clm_st_${status}`)}</Badge>;
}

/** Paid / not paid by the insurer (draft, submitted and approved claims). */
function SettledBadge({ claim }) {
  const { t } = useI18n();
  if (claim.settled) return <Badge tone="green">{t('clm_settled')}</Badge>;
  if (['draft', 'submitted', 'approved'].includes(claim.status)) return <Badge tone="amber">{t('clm_not_settled')}</Badge>;
  return <span className="text-slate-300">—</span>;
}

const nullify = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x === '' ? null : x]));

// ---------------------------------------------------------------- claims list

export default function InsuranceClaims() {
  const { t } = useI18n();
  const { money, date, org, day } = useOrg();
  const navigate = useNavigate();
  const toast = useToast();
  const list = useList('/insurance-claims', { sort: '-created_at' });
  const companies = useResource('/insurance-companies', { all: 1, per_page: 200 });
  const [creating, setCreating] = useState(false);
  const [statement, setStatement] = useState(null); // every claim matching the filters, for printing
  const totals = list.raw?.totals;

  // The printed statement holds every claim of the filters, not only the page on screen.
  const printStatement = async () => {
    const query = {};
    const filter = {};
    Object.entries(list.params).forEach(([k, val]) => {
      if (k.startsWith('filter.')) filter[k.slice(7)] = val;
      else if (k !== 'page') query[k] = val;
    });
    try {
      let rows = [];
      let res;
      let page = 1;
      do {
        res = await api.get('/insurance-claims', { ...query, filter, per_page: 100, page });
        rows = rows.concat(res.data);
        page += 1;
      } while (res.meta && page <= res.meta.last_page && page <= 50);
      setStatement({ rows, totals: res.totals });
      setTimeout(() => window.print(), 300);
    } catch (err) {
      toast.apiError(err);
    }
  };
  const companyName = (companies.data?.data || []).find((c) => String(c.id) === list.params['filter.insurance_company_id'])?.name;

  const columns = [
    { key: 'number', label: t('number'), render: (x) => <span className="num whitespace-nowrap font-medium text-slate-800">{x.number}</span> },
    { key: 'created_at', label: t('date'), sortable: true, render: (x) => <span className="num text-slate-600">{date(x.created_at)}</span> },
    { key: 'company', label: t('ins_company'), render: (x) => <span className="text-slate-700">{x.company?.name}</span> },
    { key: 'patient', label: t('patient'), render: (x) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{patientName(x.patient)}</p><p className="num text-xs text-slate-500">{x.patient?.file_number}</p></div> },
    { key: 'invoice', label: t('invoice'), render: (x) => <span className="num whitespace-nowrap text-slate-600">{x.invoice?.number}</span> },
    { key: 'claimed_amount', label: t('clm_claimed'), sortable: true, className: 'text-end', render: (x) => <span className="num">{money(x.claimed_amount)}</span> },
    { key: 'approved_amount', label: t('clm_approved'), className: 'text-end', render: (x) => <span className="num">{x.approved_amount != null ? money(x.approved_amount) : '—'}</span> },
    { key: 'paid', label: t('clm_paid'), className: 'text-end', render: (x) => <span className="num text-emerald-700">{money(x.paid_amount || 0)}</span> },
    { key: 'status', label: t('status'), render: (x) => <ClaimStatusBadge status={x.status} /> },
    { key: 'settled', label: t('clm_pay_state'), render: (x) => <SettledBadge claim={x} /> },
  ];

  return (
    <>
      <div className="print:hidden">
      <PageHeader
        title={t('tnav_insurance')}
        actions={<>
          <Button variant="secondary" icon={Building2} onClick={() => navigate('/app/insurance/companies')}>{t('ins_companies')}</Button>
          <Button variant="secondary" icon={Printer} disabled={!list.rows.length} onClick={printStatement}>{t('clm_print_statement')}</Button>
          <Button icon={Plus} onClick={() => setCreating(true)}>{t('clm_new')}</Button>
        </>}
      />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput placeholder={t('clm_search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-40" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`clm_st_${s}`)}</option>)}
          </Select>
          <Select className="sm:w-48" value={list.params['filter.insurance_company_id'] || ''} onChange={(e) => list.setParam('filter.insurance_company_id', e.target.value)} aria-label={t('ins_company')}>
            <option value="">{t('ins_company')}: {t('all')}</option>
            {(companies.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select className="sm:w-40" value={list.params.paid ?? ''} onChange={(e) => list.setParam('paid', e.target.value)} aria-label={t('clm_pay_state')}>
            <option value="">{t('clm_pay_state')}: {t('all')}</option>
            <option value="0">{t('clm_not_settled')}</option>
            <option value="1">{t('clm_settled')}</option>
          </Select>
          <Field label={t('from')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('to')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value)} /></Field>
        </div>
        {totals && (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[t('rd_rows', { n: totals.count }), null], [t('clm_expected'), totals.expected], [t('clm_paid'), totals.paid], [t('clm_outstanding'), totals.outstanding]].map(([k, val]) => (
              <div key={k} className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
                <p className="text-xs text-slate-500">{val == null ? '' : k}</p>
                <p className="num text-base font-bold text-slate-900">{val == null ? k : money(val)}</p>
              </div>
            ))}
          </div>
        )}
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(x) => navigate(`/app/insurance/claims/${x.id}`)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      </div>
      <NewClaimModal open={creating} onClose={() => setCreating(false)} onSaved={(c) => navigate(`/app/insurance/claims/${c.id}`)} />

      {/* Printed statement: letterhead, filters, every matching claim and the totals. */}
      {statement && (
        <div className="hidden print:block">
          <OrgLetterhead org={org}>
            <p className="mt-1 text-sm font-semibold text-slate-800">{t('clm_statement_title')}{companyName ? ` — ${companyName}` : ''}</p>
            <p className="num text-xs text-slate-500">
              {list.params.from ? `${t('from')} ${day(list.params.from)} ` : ''}{list.params.to ? `${t('to')} ${day(list.params.to)}` : ''}
              {list.params.paid ? ` · ${t(list.params.paid === '1' ? 'clm_settled' : 'clm_not_settled')}` : ''}
            </p>
          </OrgLetterhead>
          <table className="mt-4 w-full border-collapse text-xs">
            <thead>
              <tr className="border-b-2 border-slate-300 text-start">
                {[t('number'), t('date'), t('ins_company'), t('patient'), t('ins_member_number'), t('invoice'), t('clm_claimed'), t('clm_approved'), t('clm_paid'), t('clm_pay_state')].map((h) => <th key={h} className="px-1.5 py-1.5 text-start">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {statement.rows.map((x) => (
                <tr key={x.id} className="border-b border-slate-200">
                  <td className="num px-1.5 py-1">{x.number}</td>
                  <td className="num px-1.5 py-1">{date(x.created_at)}</td>
                  <td className="px-1.5 py-1">{x.company?.name}</td>
                  <td className="px-1.5 py-1">{patientName(x.patient)} <span className="num text-slate-500">{x.patient?.file_number}</span></td>
                  <td className="num px-1.5 py-1">{x.policy?.member_number || ''}</td>
                  <td className="num px-1.5 py-1">{x.invoice?.number}</td>
                  <td className="num px-1.5 py-1">{money(x.claimed_amount)}</td>
                  <td className="num px-1.5 py-1">{x.approved_amount != null ? money(x.approved_amount) : '—'}</td>
                  <td className="num px-1.5 py-1">{money(x.paid_amount || 0)}</td>
                  <td className="px-1.5 py-1">{x.settled ? t('clm_settled') : ['draft', 'submitted', 'approved'].includes(x.status) ? t('clm_not_settled') : t(`clm_st_${x.status}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {statement.totals && (
            <div className="mt-3 flex flex-wrap justify-end gap-6 text-sm">
              <span>{t('clm_expected')}: <b className="num">{money(statement.totals.expected)}</b></span>
              <span>{t('clm_paid')}: <b className="num">{money(statement.totals.paid)}</b></span>
              <span>{t('clm_outstanding')}: <b className="num">{money(statement.totals.outstanding)}</b></span>
            </div>
          )}
          <OrgFooter org={org} />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- new claim

export function NewClaimModal({ open, patient, invoiceId, onClose, onSaved }) {
  const { t } = useI18n();
  const { money, date } = useOrg();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  const pid = v.patient?.id;
  const account = useResource(open && pid ? `/patients/${pid}/account` : null);
  const policies = useResource(open && pid ? `/patients/${pid}/insurances` : null);

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ patient: patient || null, invoice_id: invoiceId ? String(invoiceId) : '', patient_insurance_id: '', claimed_amount: '', notes: '' });
  }, [open, patient, invoiceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = (policies.data?.data || []).filter((p) => p.valid_today);
  useEffect(() => {
    if (valid.length === 1 && !v.patient_insurance_id) form.set('patient_insurance_id', String(valid[0].id));
  }, [policies.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const invoices = account.data?.data?.open_invoices || [];
  const submit = async () => {
    try {
      const res = await form.submit(() => api.post('/insurance-claims', nullify({ invoice_id: Number(v.invoice_id) || null, patient_insurance_id: Number(v.patient_insurance_id) || null, claimed_amount: v.claimed_amount, notes: v.notes })));
      toast.success(t('clm_saved', { number: res.data.number }));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('clm_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} disabled={!v.invoice_id || !v.patient_insurance_id} onClick={submit}>{t('save')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('patient')} required>
          <PatientPicker value={v.patient} onChange={(p) => form.setValues({ ...v, patient: p, invoice_id: '', patient_insurance_id: '' })} disabled={!!patient} />
        </Field>
        {pid && (
          <>
            <Field label={t('ins_policy')} required error={form.errors.patient_insurance_id}>
              <Select value={v.patient_insurance_id || ''} onChange={(e) => form.set('patient_insurance_id', e.target.value)}>
                <option value="">{valid.length ? '—' : t('ins_no_valid_policy')}</option>
                {valid.map((p) => <option key={p.id} value={p.id}>{p.company?.name} · {p.member_number} · {Number(p.effective_coverage)}%</option>)}
              </Select>
            </Field>
            <Field label={t('invoice')} required error={form.errors.invoice_id}>
              <Select value={v.invoice_id || ''} onChange={(e) => form.set('invoice_id', e.target.value)}>
                <option value="">{account.loading ? t('loading') : invoices.length ? '—' : t('clm_no_open_invoices')}</option>
                {invoices.map((i) => <option key={i.id} value={i.id}>{i.number} · {date(i.issued_at)} · {money(Number(i.total) - Number(i.paid_amount))}</option>)}
              </Select>
            </Field>
            <Field label={t('clm_claimed')} hint={t('clm_claimed_hint')} error={form.errors.claimed_amount}>
              <Input type="number" min="0" step="0.01" dir="ltr" value={v.claimed_amount || ''} onChange={(e) => form.set('claimed_amount', e.target.value)} />
            </Field>
            <Field label={t('notes')} hint={t('optional')} error={form.errors.notes}>
              <Textarea className="min-h-[60px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- claim page

export function ClaimPage() {
  const { id } = useParams();
  const { t } = useI18n();
  const { can, context } = useAuth();
  const { money, date, dateTime, org } = useOrg();
  const toast = useToast();
  const res = useResource(`/insurance-claims/${id}`);
  const c = res.data?.data;
  const [modal, setModal] = useState(null);

  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!c) return <LoadingBlock />;
  const done = (out) => { res.setData(out); setModal(null); };
  const canPay = c.status === 'approved' && Number(c.payable) > 0 && can('payments.create');
  // One-step "paid / not paid" for desks that do not follow every insurer step.
  const canMarkPaid = ['draft', 'submitted', 'approved'].includes(c.status) && !c.settled && can('payments.create') && c.invoice?.status !== 'void';
  const canMarkUnpaid = Number(c.paid_amount) > 0 && can('payments.void');
  const rows = [
    [t('clm_claimed'), money(c.claimed_amount)],
    [t('clm_approved'), c.approved_amount != null ? money(c.approved_amount) : '—'],
    [t('clm_paid'), money(c.paid_amount)],
    [t('clm_outstanding'), money(c.outstanding)],
    [t('clm_patient_share'), money(c.patient_share)],
  ];

  return (
    <>
      <PageHeader
        back={<Link to="/app/insurance" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_insurance')}</Link>}
        title={<span className="inline-flex flex-wrap items-center gap-2"><span className="num">{c.number}</span><ClaimStatusBadge status={c.status} /><SettledBadge claim={c} /></span>}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          {c.status === 'draft' && <Button icon={Send} onClick={() => setModal('submit')}>{t('clm_submit')}</Button>}
          {c.status === 'submitted' && <Button icon={MessageSquareReply} onClick={() => setModal('respond')}>{t('clm_respond')}</Button>}
          {canMarkPaid && <Button icon={CheckCircle2} className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setModal('settle')}>{t('clm_mark_paid')}</Button>}
          {canPay && <Button variant="secondary" icon={Banknote} onClick={() => setModal('pay')}>{t('clm_record_payment')}</Button>}
          {canMarkUnpaid && <Button variant="secondary" icon={RotateCcw} onClick={() => setModal('unsettle')}>{t('clm_mark_unpaid')}</Button>}
          <Button variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
          {['draft', 'submitted', 'approved'].includes(c.status) && Number(c.paid_amount) === 0 && <Button variant="danger-ghost" icon={Ban} onClick={() => setModal('cancel')}>{t('clm_cancel')}</Button>}
        </div>}
      />
      {c.status === 'cancelled' && <div className="mb-4 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700"><b>{t('clm_st_cancelled')}</b> · <span className="num">{dateTime(c.cancelled_at)}</span> — {c.cancel_reason}</div>}
      {c.invoice?.status === 'void' && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{t('clm_invoice_void')}</div>}

      <div className="mb-4 hidden print:block"><OrgLetterhead org={org}><p className="mt-1 text-sm font-semibold">{t('clm_statement_title')} — <span className="num">{c.number}</span></p></OrgLetterhead></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 print:grid-cols-3">
        <Card title={t('details')} className="lg:col-span-2 print:col-span-2">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">{t('ins_company')}</dt><dd className="font-medium text-slate-900">{c.company?.name}</dd>
            <dt className="text-slate-500">{t('patient')}</dt><dd><Link to={`/app/patients/${c.patient.id}`} className="font-medium text-slate-900 hover:text-brand-700">{patientName(c.patient)}</Link> <span className="num text-slate-500">{c.patient.file_number}</span></dd>
            <dt className="text-slate-500">{t('ins_member_number')}</dt><dd className="num">{c.policy?.member_number}{c.policy?.policy_number && ` · ${c.policy.policy_number}`}</dd>
            <dt className="text-slate-500">{t('invoice')}</dt><dd><Link to={`/app/invoices/${c.invoice.id}`} className="num text-brand-700 hover:underline">{c.invoice.number}</Link> · <span className="num">{date(c.invoice.issued_at)}</span> · <span className="num">{money(c.invoice.total)}</span></dd>
            {c.insurer_reference && <><dt className="text-slate-500">{t('clm_reference')}</dt><dd className="num">{c.insurer_reference}</dd></>}
            {c.submitted_at && <><dt className="text-slate-500">{t('clm_submitted_at')}</dt><dd className="num">{dateTime(c.submitted_at)}</dd></>}
            {c.responded_at && <><dt className="text-slate-500">{t('clm_responded_at')}</dt><dd className="num">{dateTime(c.responded_at)}{c.response_notes && <span className="text-slate-600"> — {c.response_notes}</span>}</dd></>}
            {c.notes && <><dt className="text-slate-500">{t('notes')}</dt><dd>{c.notes}</dd></>}
            <dt className="text-slate-500">{t('created_by')}</dt><dd>{c.creator?.name || '—'} · <span className="num">{dateTime(c.created_at)}</span></dd>
          </dl>
        </Card>
        <Card title={t('clm_amounts')}>
          <dl className="space-y-2 text-sm">
            {rows.map(([k, val]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="num font-semibold text-slate-900">{val}</dd></div>)}
          </dl>
        </Card>
      </div>

      <Card title={t('clm_payments')} className="mt-4">
        {!c.payments.length ? <EmptyState title={t('clm_no_payments')} hint="" /> : (
          <ul className="divide-y divide-slate-100">
            {c.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="num font-medium">{p.number}</span>
                <span className="num text-slate-500">{dateTime(p.paid_at)}{p.reference && ` · ${p.reference}`}</span>
                <span className={p.status === 'void' ? 'num text-slate-400 line-through' : 'num font-semibold text-emerald-700'}>{money(p.amount)}</span>
                {p.status === 'void' && <Badge tone="slate">{t('void')}</Badge>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">{t('clm_payments_hint')}</p>
      </Card>

      <div className="hidden print:block"><OrgFooter org={org} /></div>
      <SettleModal open={modal === 'settle'} claim={c} finance={context?.modules?.includes('finance')} onClose={() => setModal(null)} onDone={(out) => { toast.success(t('clm_marked_paid')); done(out); }} />
      <VoidModal open={modal === 'unsettle'} title={t('clm_mark_unpaid')} hint={t('clm_mark_unpaid_hint')} onClose={() => setModal(null)} onConfirm={async (reason) => { const out = await api.post(`/insurance-claims/${c.id}/unsettle`, { reason }); toast.success(t('clm_marked_unpaid')); done(out); }} />
      <SubmitModal open={modal === 'submit'} claim={c} onClose={() => setModal(null)} onDone={done} />
      <RespondModal open={modal === 'respond'} claim={c} onClose={() => setModal(null)} onDone={done} />
      <PayModal open={modal === 'pay'} claim={c} finance={context?.modules?.includes('finance')} onClose={() => setModal(null)} onDone={done} />
      <VoidModal open={modal === 'cancel'} title={t('clm_cancel')} hint={t('clm_cancel_hint')} onClose={() => setModal(null)} onConfirm={async (reason) => done(await api.post(`/insurance-claims/${c.id}/cancel`, { reason }))} />
    </>
  );
}

function ActionModal({ open, title, onClose, onSubmit, initial, children }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(initial);
  useEffect(() => { if (open) { form.setErrors({}); form.setValues(initial); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    try {
      await form.submit(() => onSubmit(form.values));
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} size="sm" title={title} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="space-y-3">{children(form)}</div>
    </Modal>
  );
}

function SubmitModal({ open, claim, onClose, onDone }) {
  const { t } = useI18n();
  return (
    <ActionModal open={open} title={t('clm_submit')} onClose={onClose} initial={{ insurer_reference: claim.insurer_reference || '' }}
      onSubmit={async (v) => onDone(await api.post(`/insurance-claims/${claim.id}/submit`, nullify(v)))}>
      {(f) => (
        <>
          <p className="text-sm text-slate-600">{t('clm_submit_hint')}</p>
          <Field label={t('clm_reference')} hint={t('optional')} error={f.errors.insurer_reference}><Input autoFocus dir="ltr" value={f.values.insurer_reference || ''} onChange={(e) => f.set('insurer_reference', e.target.value)} /></Field>
        </>
      )}
    </ActionModal>
  );
}

function RespondModal({ open, claim, onClose, onDone }) {
  const { t } = useI18n();
  return (
    <ActionModal open={open} title={t('clm_respond')} onClose={onClose} initial={{ approved_amount: claim.claimed_amount, insurer_reference: claim.insurer_reference || '', response_notes: '' }}
      onSubmit={async (v) => onDone(await api.post(`/insurance-claims/${claim.id}/respond`, nullify(v)))}>
      {(f) => (
        <>
          <Field label={t('clm_approved')} required hint={t('clm_approved_hint')} error={f.errors.approved_amount}><Input type="number" min="0" step="0.01" dir="ltr" value={f.values.approved_amount ?? ''} onChange={(e) => f.set('approved_amount', e.target.value)} /></Field>
          <Field label={t('clm_reference')} error={f.errors.insurer_reference}><Input dir="ltr" value={f.values.insurer_reference || ''} onChange={(e) => f.set('insurer_reference', e.target.value)} /></Field>
          <Field label={t('notes')} error={f.errors.response_notes}><Input value={f.values.response_notes || ''} onChange={(e) => f.set('response_notes', e.target.value)} /></Field>
        </>
      )}
    </ActionModal>
  );
}

/** Mark paid in one step: approve (claimed amount by default) and record the insurer's receipt. */
function SettleModal({ open, claim, finance, onClose, onDone }) {
  const { t } = useI18n();
  const { ymd } = useOrg();
  const accounts = useResource(open && finance ? '/cash-accounts' : null);
  const approved = claim.status === 'approved';
  return (
    <ActionModal open={open} title={t('clm_mark_paid')} onClose={onClose}
      initial={{ approved_amount: approved ? claim.approved_amount : claim.claimed_amount, paid_at: ymd(), reference: claim.insurer_reference || '', cash_account_id: '' }}
      onSubmit={async (v) => onDone(await api.post(`/insurance-claims/${claim.id}/settle`, nullify({
        ...v, approved_amount: approved ? '' : v.approved_amount, cash_account_id: v.cash_account_id ? Number(v.cash_account_id) : '',
      })))}>
      {(f) => (
        <>
          <p className="text-xs leading-5 text-slate-500">{t('clm_mark_paid_hint')}</p>
          {!approved && (
            <Field label={t('clm_approved')} required hint={`${t('clm_claimed')}: ${claim.claimed_amount}`} error={f.errors.approved_amount}>
              <Input type="number" min="0" max={claim.claimed_amount} step="0.01" dir="ltr" value={f.values.approved_amount ?? ''} onChange={(e) => f.set('approved_amount', e.target.value)} />
            </Field>
          )}
          <Field label={t('clm_paid_at')} error={f.errors.paid_at}><Input type="date" dir="ltr" max={ymd()} value={f.values.paid_at || ''} onChange={(e) => f.set('paid_at', e.target.value)} /></Field>
          <Field label={t('reference')} hint={t('optional')} error={f.errors.reference}><Input dir="ltr" value={f.values.reference || ''} onChange={(e) => f.set('reference', e.target.value)} /></Field>
          {finance && (
            <Field label={t('received_into')} error={f.errors.cash_account_id}>
              <Select value={f.values.cash_account_id || ''} onChange={(e) => f.set('cash_account_id', e.target.value)}>
                <option value="">{t('none_option')}</option>
                {(accounts.data?.data || []).filter((a) => a.is_active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}
          {(f.errors.status || f.errors.amount) && <p className="text-sm text-rose-600">{f.errors.status || f.errors.amount}</p>}
        </>
      )}
    </ActionModal>
  );
}

function PayModal({ open, claim, finance, onClose, onDone }) {
  const { t } = useI18n();
  const accounts = useResource(open && finance ? '/cash-accounts' : null);
  return (
    <ActionModal open={open} title={t('clm_record_payment')} onClose={onClose} initial={{ amount: claim.payable, reference: '', cash_account_id: '' }}
      onSubmit={async (v) => onDone(await api.post(`/insurance-claims/${claim.id}/payments`, nullify({ ...v, cash_account_id: v.cash_account_id ? Number(v.cash_account_id) : '' })))}>
      {(f) => (
        <>
          <Field label={t('amount')} required hint={t('clm_payable_hint', { amount: claim.payable })} error={f.errors.amount}><Input type="number" min="0" step="0.01" dir="ltr" value={f.values.amount ?? ''} onChange={(e) => f.set('amount', e.target.value)} /></Field>
          <Field label={t('reference')} hint={t('optional')} error={f.errors.reference}><Input dir="ltr" value={f.values.reference || ''} onChange={(e) => f.set('reference', e.target.value)} /></Field>
          {finance && (
            <Field label={t('received_into')} error={f.errors.cash_account_id}>
              <Select value={f.values.cash_account_id || ''} onChange={(e) => f.set('cash_account_id', e.target.value)}>
                <option value="">{t('none_option')}</option>
                {(accounts.data?.data || []).filter((a) => a.is_active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}
        </>
      )}
    </ActionModal>
  );
}

// ---------------------------------------------------------------- companies

const EMPTY_CO = { name: '', code: '', contact_name: '', phone: '', email: '', default_coverage: '100', payment_terms_days: '', notes: '', is_active: true };

export function InsuranceCompanies() {
  const { t } = useI18n();
  const { money } = useOrg();
  const list = useList('/insurance-companies', { sort: 'name', all: '1' });
  const [editing, setEditing] = useState(null);

  const columns = [
    { key: 'name', label: t('name'), sortable: true, render: (x) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{x.name}</p><p className="num text-xs text-slate-500">{x.code || ''}</p></div> },
    { key: 'phone', label: t('phone'), render: (x) => <span className="num text-slate-600">{x.phone || '—'}</span> },
    { key: 'default_coverage', label: t('ins_coverage'), render: (x) => <span className="num">{Number(x.default_coverage)}%</span> },
    { key: 'pending_claims', label: t('ins_pending_claims'), render: (x) => <span className="num">{x.pending_claims}</span> },
    { key: 'receivable', label: t('ins_receivable'), className: 'text-end', render: (x) => <span className="num font-semibold">{money(x.receivable)}</span> },
    { key: 'is_active', label: t('status'), render: (x) => <ActiveBadge active={x.is_active} /> },
  ];

  return (
    <>
      <PageHeader
        back={<Link to="/app/insurance" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_insurance')}</Link>}
        title={t('ins_companies')}
        actions={<Button icon={Plus} onClick={() => setEditing({})}>{t('ins_company_new')}</Button>}
      />
      <Card>
        <div className="mb-4"><SearchInput placeholder={t('search')} value={list.params.search} onChange={(val) => list.setParam('search', val)} /></div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={setEditing} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <CompanyModal company={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
    </>
  );
}

function CompanyModal({ company, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(EMPTY_CO);
  const v = form.values;
  const isNew = company && !company.id;
  useEffect(() => {
    if (!company) return;
    form.setErrors({});
    form.setValues(company.id ? Object.fromEntries(Object.keys(EMPTY_CO).map((k) => [k, company[k] ?? ''])) : EMPTY_CO);
  }, [company]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    try {
      await form.submit(() => (isNew ? api.post('/insurance-companies', nullify(v)) : api.patch(`/insurance-companies/${company.id}`, nullify(v))));
      toast.success(t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={!!company} onClose={onClose} title={isNew ? t('ins_company_new') : t('ins_company_edit')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required className="sm:col-span-2" error={form.errors.name}><Input autoFocus value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('code')} hint={t('optional')} error={form.errors.code}><Input dir="ltr" value={v.code} onChange={(e) => form.set('code', e.target.value)} /></Field>
        <Field label={t('ins_default_coverage')} required error={form.errors.default_coverage}><Input type="number" min="0" max="100" step="0.01" dir="ltr" value={v.default_coverage} onChange={(e) => form.set('default_coverage', e.target.value)} /></Field>
        <Field label={t('contact_person')} error={form.errors.contact_name}><Input value={v.contact_name} onChange={(e) => form.set('contact_name', e.target.value)} /></Field>
        <Field label={t('phone')} error={form.errors.phone}><Input dir="ltr" value={v.phone} onChange={(e) => form.set('phone', e.target.value)} /></Field>
        <Field label={t('email')} error={form.errors.email}><Input type="email" dir="ltr" value={v.email} onChange={(e) => form.set('email', e.target.value)} /></Field>
        <Field label={t('ins_payment_terms')} error={form.errors.payment_terms_days}><Input type="number" min="0" dir="ltr" value={v.payment_terms_days} onChange={(e) => form.set('payment_terms_days', e.target.value)} /></Field>
        <Field label={t('notes')} className="sm:col-span-2" error={form.errors.notes}><Textarea className="min-h-[60px]" value={v.notes} onChange={(e) => form.set('notes', e.target.value)} /></Field>
        {!isNew && <Checkbox checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} />}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- patient tab

const EMPTY_POL = { insurance_company_id: '', member_number: '', policy_number: '', coverage: '', annual_limit: '', valid_from: '', valid_to: '', notes: '', is_active: true };

export function PatientInsuranceTab({ patient }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { money, day } = useOrg();
  const [v, setV] = useState(0);
  const res = useResource(`/patients/${patient.id}/insurances`, { _v: v });
  const [editing, setEditing] = useState(null);
  const [claiming, setClaiming] = useState(false);
  const canEdit = can('insurance.manage') || can('patients.update');
  const policies = res.data?.data || [];

  return (
    <Card title={t('tab_insurance')} actions={<div className="flex gap-2">
      {can('insurance.manage') && policies.some((p) => p.valid_today) && <Button size="sm" variant="secondary" onClick={() => setClaiming(true)}>{t('clm_new')}</Button>}
      {canEdit && <Button size="sm" icon={Plus} onClick={() => setEditing({})}>{t('ins_policy_new')}</Button>}
    </div>}>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : !policies.length ? (
        <EmptyState title={t('ins_no_policies')} hint="" />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {policies.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{p.company?.name}</p>
                  <p className="num text-sm text-slate-600">{p.member_number}{p.policy_number && ` · ${p.policy_number}`}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Badge tone={p.valid_today ? 'green' : 'slate'}>{p.valid_today ? t('ins_valid') : t('ins_not_valid')}</Badge>
                  {canEdit && <Button size="icon" variant="ghost" icon={Pencil} onClick={() => setEditing(p)} aria-label={t('edit')} title={t('edit')} />}
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-1 text-sm">
                <dt className="text-slate-500">{t('ins_coverage')}</dt><dd className="num">{Number(p.effective_coverage)}%</dd>
                {p.annual_limit && <><dt className="text-slate-500">{t('ins_annual_limit')}</dt><dd className="num">{money(p.annual_limit)}</dd></>}
                {(p.valid_from || p.valid_to) && <><dt className="text-slate-500">{t('ins_validity')}</dt><dd className="num">{p.valid_from ? day(p.valid_from) : '…'} – {p.valid_to ? day(p.valid_to) : '…'}</dd></>}
              </dl>
            </div>
          ))}
        </div>
      )}
      <PolicyModal patientId={patient.id} policy={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setV((x) => x + 1); }} />
      <NewClaimModal open={claiming} patient={patient} onClose={() => setClaiming(false)} onSaved={() => setClaiming(false)} />
    </Card>
  );
}

function PolicyModal({ patientId, policy, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(EMPTY_POL);
  const v = form.values;
  const isNew = policy && !policy.id;
  const companies = useResource(policy ? '/insurance-companies' : null, { per_page: 200 });
  useEffect(() => {
    if (!policy) return;
    form.setErrors({});
    form.setValues(policy.id ? Object.fromEntries(Object.keys(EMPTY_POL).map((k) => [k, policy[k] ?? ''])) : EMPTY_POL);
  }, [policy]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    const body = nullify({ ...v, insurance_company_id: v.insurance_company_id ? Number(v.insurance_company_id) : '' });
    try {
      await form.submit(() => (isNew ? api.post(`/patients/${patientId}/insurances`, body) : api.patch(`/patient-insurances/${policy.id}`, body)));
      toast.success(t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={!!policy} onClose={onClose} title={isNew ? t('ins_policy_new') : t('ins_policy_edit')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('ins_company')} required className="sm:col-span-2" error={form.errors.insurance_company_id}>
          <Select value={v.insurance_company_id || ''} onChange={(e) => form.set('insurance_company_id', e.target.value)}>
            <option value="">—</option>
            {(companies.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.name} ({Number(c.default_coverage)}%)</option>)}
          </Select>
        </Field>
        <Field label={t('ins_member_number')} required error={form.errors.member_number}><Input dir="ltr" value={v.member_number} onChange={(e) => form.set('member_number', e.target.value)} /></Field>
        <Field label={t('ins_policy_number')} hint={t('optional')} error={form.errors.policy_number}><Input dir="ltr" value={v.policy_number} onChange={(e) => form.set('policy_number', e.target.value)} /></Field>
        <Field label={t('ins_coverage')} hint={t('ins_coverage_hint')} error={form.errors.coverage}><Input type="number" min="0" max="100" step="0.01" dir="ltr" value={v.coverage} onChange={(e) => form.set('coverage', e.target.value)} /></Field>
        <Field label={t('ins_annual_limit')} hint={t('optional')} error={form.errors.annual_limit}><Input type="number" min="0" step="0.01" dir="ltr" value={v.annual_limit} onChange={(e) => form.set('annual_limit', e.target.value)} /></Field>
        <Field label={t('ins_valid_from')} error={form.errors.valid_from}><Input type="date" dir="ltr" value={v.valid_from} onChange={(e) => form.set('valid_from', e.target.value)} /></Field>
        <Field label={t('ins_valid_to')} error={form.errors.valid_to}><Input type="date" dir="ltr" value={v.valid_to} onChange={(e) => form.set('valid_to', e.target.value)} /></Field>
        {!isNew && <Checkbox checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} />}
      </div>
    </Modal>
  );
}

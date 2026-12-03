import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowRight, Ban, Check, CheckCircle2, FilePlus2, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth, useDeskBilling } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Badge, Button, Card, EmptyState, ErrorState, Field, LoadingBlock, Modal, PageHeader, Select, Textarea, useToast } from '../../components/ui';
import { CONDITIONS, PlanItemStatusBadge, PlanStatusBadge, toothLabel } from '../../components/dental';
import { VoidModal } from './InvoiceDetail';
import PlanItemFormModal from './PlanItemForm';

/**
 * One treatment plan: procedures by phase, acceptance (prices freeze), recording work as
 * done, and handing completed work to billing. The server enforces every rule shown here.
 */
export default function TreatmentPlan() {
  const { id } = useParams();
  const { t } = useI18n();
  const { can } = useAuth();
  const desk = useDeskBilling();
  const toast = useToast();
  const navigate = useNavigate();
  const { money, date, dateTime } = useOrg();
  const res = useResource(`/treatment-plans/${id}`);
  const [plan, setPlan] = useState(null); // latest copy returned by an action
  const [modal, setModal] = useState(null); // { type: 'item'|'complete'|'cancelItem'|'cancelPlan', item? }
  const chartPath = res.data?.can_write ? `/patients/${res.data.data.patient_id}/dental-chart` : null;
  const chart = useResource(chartPath, { _v: plan?.updated_at });

  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <LoadingBlock />;
  const p = plan && plan.id === res.data.data.id ? plan : res.data.data;
  const canWrite = res.data.can_write;
  const open = ['accepted', 'in_progress'].includes(p.status);
  const closed = ['completed', 'cancelled'].includes(p.status);
  const findings = (chart.data?.data.entries || []).filter((e) => e.status === 'active');
  const unbilled = p.items.filter((i) => i.status === 'completed' && !i.billed);

  const act = async (fn, msg) => {
    try {
      const r = await fn();
      setPlan(r.data);
      if (msg) toast.success(msg);
    } catch (e) {
      toast.apiError(e);
    }
  };
  const accept = async () => {
    if (!(await toast.confirm(t('plan_accept_confirm'), { confirmLabel: t('plan_accept') }))) return;
    act(() => api.post(`/treatment-plans/${p.id}/accept`), t('plan_accepted_msg'));
  };
  const remove = async (item) => {
    if (!(await toast.confirm(t('item_delete_confirm'), { danger: true, confirmLabel: t('item_delete') }))) return;
    act(() => api.delete(`/treatment-plan-items/${item.id}`));
  };
  const close = () => setModal(null);

  const phases = [...new Set(p.items.map((i) => i.phase))].sort((a, b) => a - b);

  return (
    <>
      <PageHeader
        back={
          <Link to={`/app/patients/${p.patient_id}?tab=plans`} className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden">
            <ArrowRight className="h-4 w-4 ltr:rotate-180" />{patientName(p.patient)}
          </Link>
        }
        title={<span className="flex flex-wrap items-center gap-2">{p.title}<PlanStatusBadge status={p.status} /></span>}
        subtitle={<span>{t('plan')} · {patientName(p.patient)} · <span className="num">{p.patient?.file_number}</span>{p.doctor ? ` · ${p.doctor.name}` : ''}</span>}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {canWrite && !closed && <Button size="sm" icon={Plus} variant={p.status === 'draft' ? 'secondary' : 'primary'} onClick={() => setModal({ type: 'item' })}>{t('plan_item_add')}</Button>}
            {canWrite && p.status === 'draft' && <Button size="sm" icon={CheckCircle2} disabled={!p.items.length} onClick={accept}>{t('plan_accept')}</Button>}
            {can('invoices.create') && unbilled.length > 0 && (
              <Button size="sm" variant="secondary" icon={FilePlus2} onClick={() => navigate(`/app/${desk ? 'reception' : 'invoices/new'}?patient=${p.patient_id}&procedures=${unbilled.map((i) => i.id).join(',')}`)}>{t('bill_completed')}</Button>
            )}
            <Button size="sm" variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
            {canWrite && !closed && <Button size="sm" variant="danger-ghost" icon={Ban} onClick={() => setModal({ type: 'cancelPlan' })}>{t('plan_cancel')}</Button>}
          </div>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label={t('plan_total')} value={money(p.totals.total)} />
        <Stat label={t('plan_done')} value={money(p.totals.completed)} hint={t('plan_progress', { done: p.totals.completed_count, all: p.totals.planned_count + p.totals.completed_count })} />
        <Stat label={t('plan_billed')} value={money(p.totals.billed)} />
      </div>

      <p className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
        {p.status === 'draft' && t('plan_draft_hint')}
        {open && <>{t('plan_accepted_on', { date: date(p.accepted_at) })}. {t('plan_frozen_hint')}</>}
        {p.status === 'completed' && t('plan_accepted_on', { date: date(p.accepted_at) })}
        {p.status === 'cancelled' && t('plan_cancelled_on', { reason: p.cancel_reason })}
      </p>
      {p.notes && <Card className="mb-5" title={t('notes')}><p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{p.notes}</p></Card>}

      <Card title={t('procedures')} bodyClassName="p-0">
        {!p.items.length ? <div className="p-5"><EmptyState title={t('procedures_empty')} hint={canWrite && !closed ? t('procedures_empty_hint') : ''} /></div> : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="px-5 py-2.5 text-start">{t('procedure')}</th>
                  <th className="px-3 py-2.5 text-start">{t('tooth')}</th>
                  <th className="px-3 py-2.5 text-end">{t('price')}</th>
                  <th className="px-3 py-2.5 text-end">{t('discount')}</th>
                  <th className="px-3 py-2.5 text-end">{t('total')}</th>
                  <th className="px-3 py-2.5 text-start">{t('status')}</th>
                  <th className="px-5 py-2.5 text-end print:hidden"><span className="sr-only">{t('actions')}</span></th>
                </tr>
              </thead>
              {phases.map((ph) => (
                <tbody key={ph} className="divide-y divide-slate-100">
                  {phases.length > 1 && (
                    <tr className="bg-slate-50/50"><td colSpan={7} className="px-5 py-1.5 text-xs font-semibold text-slate-500">{t('phase_n', { n: ph })}</td></tr>
                  )}
                  {p.items.filter((i) => i.phase === ph).map((i) => (
                    <tr key={i.id} className={i.status === 'cancelled' ? 'text-slate-400' : ''}>
                      <td className="px-5 py-3 align-top">
                        <p className={i.status === 'cancelled' ? 'line-through' : 'font-medium text-slate-900'}>{i.description}</p>
                        {i.notes && <p className="mt-0.5 text-xs text-slate-500">{i.notes}</p>}
                        {i.status === 'completed' && <p className="mt-0.5 text-xs text-emerald-700">{t('done_by_on', { name: i.completer?.name || '—', date: dateTime(i.completed_at) })}</p>}
                        {i.cancel_reason && <p className="mt-0.5 text-xs text-rose-600">{t('void_reason')}: {i.cancel_reason}</p>}
                      </td>
                      <td className="num px-3 py-3 align-top">{toothLabel(i, t)}</td>
                      <td className="num px-3 py-3 text-end align-top">{money(i.price)}</td>
                      <td className="num px-3 py-3 text-end align-top">{Number(i.discount) ? money(i.discount) : '—'}</td>
                      <td className="num px-3 py-3 text-end align-top font-medium">{money(i.total)}</td>
                      <td className="px-3 py-3 align-top">
                        <div className="flex flex-wrap gap-1">
                          <PlanItemStatusBadge status={i.status} />
                          {i.status === 'completed' && (i.invoice
                            ? <Link to={`/app/invoices/${i.invoice.id}`} className="print:hidden"><Badge tone="green"><span className="num">{i.invoice.number}</span></Badge></Link>
                            : <Badge tone="amber">{t('unbilled')}</Badge>)}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-end align-top print:hidden">
                        {canWrite && i.status === 'planned' && (
                          <div className="flex justify-end gap-1">
                            {open && <Button size="sm" icon={Check} onClick={() => setModal({ type: 'complete', item: i })}>{t('item_complete')}</Button>}
                            {p.status === 'draft' && <Button size="icon" variant="ghost" icon={Pencil} onClick={() => setModal({ type: 'item', item: i })} aria-label={t('plan_item_edit')} title={t('plan_item_edit')} />}
                            {p.status === 'draft' && <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => remove(i)} aria-label={t('item_delete')} title={t('item_delete')} />}
                            {open && <Button size="icon" variant="danger-ghost" icon={Ban} onClick={() => setModal({ type: 'cancelItem', item: i })} aria-label={t('item_cancel')} title={t('item_cancel')} />}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <td className="px-5 py-2.5" colSpan={4}>{t('plan_total')}</td>
                  <td className="num px-3 py-2.5 text-end">{money(p.totals.total)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
      <p className="mt-3 hidden text-xs text-slate-500 print:block">{t('plan_print_note')}</p>

      <PlanItemFormModal
        open={modal?.type === 'item'}
        planId={p.id}
        item={modal?.item}
        findings={findings}
        onClose={close}
        onSaved={(data) => { close(); setPlan(data); }}
      />
      {modal?.type === 'complete' && <CompleteModal item={modal.item} patientId={p.patient_id} onClose={close} onDone={(data) => { close(); setPlan(data); }} />}
      <VoidModal
        open={modal?.type === 'cancelItem'}
        title={t('item_cancel')}
        hint={t('item_cancel_hint')}
        onClose={close}
        onConfirm={async (reason) => { const r = await api.post(`/treatment-plan-items/${modal.item.id}/cancel`, { reason }); setPlan(r.data); close(); }}
      />
      <VoidModal
        open={modal?.type === 'cancelPlan'}
        title={t('plan_cancel')}
        hint={t('plan_cancel_hint')}
        onClose={close}
        onConfirm={async (reason) => { const r = await api.post(`/treatment-plans/${p.id}/cancel`, { reason }); setPlan(r.data); close(); }}
      />
    </>
  );
}

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="num mt-1 text-lg font-bold text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function CompleteModal({ item, patientId, onClose, onDone }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const { dateTime } = useOrg();
  const appts = useResource(can('appointments.view') ? '/appointments' : null, { filter: { patient_id: patientId }, sort: '-starts_at', per_page: 20 });
  const [v, setV] = useState({ appointment_id: '', result_condition: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const live = (appts.data?.data || []).filter((a) => !['cancelled', 'no_show'].includes(a.status));

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/treatment-plan-items/${item.id}/complete`, {
        appointment_id: v.appointment_id ? Number(v.appointment_id) : null,
        result_condition: v.result_condition || null,
        notes: v.notes || null,
      });
      toast.success(t('item_completed'));
      onDone(r.data);
    } catch (e) {
      toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t('item_complete_title')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button icon={Check} loading={busy} onClick={submit}>{t('item_complete')}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-700"><b>{item.description}</b> · <span className="num">{toothLabel(item, t)}</span></p>
        {live.length > 0 && (
          <Field label={t('visit')} hint={t('optional')}>
            <Select value={v.appointment_id} onChange={(e) => setV({ ...v, appointment_id: e.target.value })}>
              <option value="">—</option>
              {live.map((a) => <option key={a.id} value={a.id}>{dateTime(a.starts_at)} · {a.doctor?.name}</option>)}
            </Select>
          </Field>
        )}
        {item.tooth && (
          <Field label={t('result_condition')} hint={t('result_condition_hint')}>
            <Select value={v.result_condition} onChange={(e) => setV({ ...v, result_condition: e.target.value })}>
              <option value="">{t('none')}</option>
              {CONDITIONS.map((c) => <option key={c} value={c}>{t(`cond_${c}`)}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('notes')} hint={t('optional')}><Textarea className="min-h-[60px]" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

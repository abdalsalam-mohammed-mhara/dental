import { useEffect } from 'react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useOrg } from '../../lib/org';
import { useAuth } from '../../lib/auth';
import { Button, Checkbox, Field, Input, Modal, Select, Spinner, useToast } from '../../components/ui';
import { PatientPicker } from '../../components/tenant';

export const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'cheque', 'insurance', 'other'];

/**
 * Receive money from a patient. With no invoice ticked the server settles the oldest
 * open invoices first; anything above the debt is kept as patient credit.
 */
export default function PaymentFormModal({ open, patient, invoiceId, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const { money, date } = useOrg();
  const { can } = useAuth();
  const form = useForm({});
  const v = form.values;
  // Hidden when the list is empty or refused (finance module off): the payment is then kept without an account.
  const cashAccounts = useResource(open && can('payments.create') ? '/cash-accounts' : null);
  const accountList = cashAccounts.data?.data || [];

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ patient: patient || null, amount: '', method: 'cash', reference: '', notes: '', cash_account_id: '', invoice_ids: invoiceId ? [invoiceId] : [] });
  }, [open, patient, invoiceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const account = useResource(open && v.patient ? `/patients/${v.patient.id}/account` : null);
  const acc = account.data?.data;
  const open_invoices = acc?.open_invoices || [];

  // Pre-fill the amount with what the ticked invoices (or the whole debt) still owe.
  useEffect(() => {
    if (!acc || v.amount !== '') return;
    const due = v.invoice_ids?.length
      ? open_invoices.filter((i) => v.invoice_ids.includes(i.id)).reduce((s, i) => s + (Number(i.total) - Number(i.paid_amount)), 0)
      : Number(acc.outstanding);
    if (due > 0) form.set('amount', due.toFixed(2));
  }, [acc]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleInvoice = (id, on) => form.set('invoice_ids', on ? [...v.invoice_ids, id] : v.invoice_ids.filter((x) => x !== id));

  const submit = async () => {
    const body = { patient_id: v.patient?.id, amount: v.amount, method: v.method, reference: v.reference || null, notes: v.notes || null, cash_account_id: v.cash_account_id ? Number(v.cash_account_id) : null };
    if (v.invoice_ids?.length) body.invoice_ids = v.invoice_ids;
    try {
      const res = await form.submit(() => api.post('/payments', body));
      toast.success(t('payment_recorded', { number: res.data.number }));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('payment_new')}
      size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('payment_save')}</Button></>}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('patient')} required className="sm:col-span-2" error={form.errors.patient_id}>
          <PatientPicker value={v.patient} onChange={(p) => { form.set('patient', p); form.set('invoice_ids', []); form.set('amount', ''); }} disabled={!!patient} invalid={!!form.errors.patient_id} />
        </Field>

        {v.patient && (
          <div className="rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2">
            {account.loading && !acc ? (
              <div className="flex justify-center"><Spinner /></div>
            ) : acc ? (
              <>
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  <span>{t('acc_outstanding')}: <b className="num">{money(acc.outstanding)}</b></span>
                  {Number(acc.available_credit) > 0 && <span className="text-emerald-700">{t('acc_credit')}: <b className="num">{money(acc.available_credit)}</b></span>}
                </div>
                {open_invoices.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
                    <p className="text-xs text-slate-500">{t('payment_pick_invoices')}</p>
                    {open_invoices.map((i) => (
                      <Checkbox
                        key={i.id}
                        checked={v.invoice_ids?.includes(i.id)}
                        onChange={(on) => toggleInvoice(i.id, on)}
                        label={<span><span className="num">{i.number}</span> · <span className="num">{date(i.issued_at)}</span> · {t('remaining')}: <span className="num">{money(Number(i.total) - Number(i.paid_amount))}</span></span>}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        <Field label={t('amount')} required error={form.errors.amount}>
          <Input type="number" min="0.01" step="0.01" dir="ltr" value={v.amount || ''} onChange={(e) => form.set('amount', e.target.value)} />
        </Field>
        <Field label={t('method')} error={form.errors.method}>
          <Select value={v.method || 'cash'} onChange={(e) => form.set('method', e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`pm_${m}`)}</option>)}
          </Select>
        </Field>
        {accountList.length > 0 && (
          <Field label={t('received_into')} hint={t('received_into_hint')} className="sm:col-span-2" error={form.errors.cash_account_id}>
            <Select value={v.cash_account_id || ''} onChange={(e) => form.set('cash_account_id', e.target.value)}>
              <option value="">{t('none_option')}</option>
              {accountList.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('reference')} error={form.errors.reference} hint={t('optional')}>
          <Input dir="ltr" value={v.reference || ''} onChange={(e) => form.set('reference', e.target.value)} />
        </Field>
        <Field label={t('notes')} error={form.errors.notes}>
          <Input value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} />
        </Field>
        {form.errors.invoice_ids && <p className="text-xs text-rose-600 sm:col-span-2">{form.errors.invoice_ids}</p>}
      </div>
    </Modal>
  );
}

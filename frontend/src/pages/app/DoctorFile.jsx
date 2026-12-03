import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, HandCoins, Info, Printer } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Select, Textarea, cx, useToast } from '../../components/ui';

const EXPENSE_METHODS = ['cash', 'card', 'bank_transfer', 'cheque', 'other'];
const ACCOUNT_METHODS = ['card', 'bank_transfer', 'cheque'];
const cents = (v) => Math.round((Number(v) || 0) * 100);

/**
 * A doctor's commission file for one year, month by month (the invoice's month). Each invoice
 * shows its total, the materials (greyed, never counted), the treatments, the case rate, the
 * doctor's share, what is earned on the money collected, paid and left. Managers pay a whole
 * month or chosen invoices; the API saves it as an expense.
 */
export default function DoctorFile({ doctorId }) {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const { money, day, ymd } = useOrg();
  const year0 = Number(ymd().slice(0, 4));
  const [year, setYear] = useState(year0);
  const [v, setV] = useState(0);
  const [open, setOpen] = useState(() => new Set());
  const [selected, setSelected] = useState({}); // month -> Set(invoice ids)
  const [paying, setPaying] = useState(null); // { month, ids, amount }
  const res = useResource(`/commissions/doctors/${doctorId}`, { year, _v: v });
  const f = res.data?.data;
  const canPay = can('expenses.manage') && can('reports.financial');

  const monthName = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return (m) => fmt.format(new Date(`${m}-01T12:00:00Z`));
  }, [lang]);

  const isOpen = (m, i) => open.has(m) || (i === 0 && !open.has(`!${m}`));
  const toggle = (m, i) => setOpen((s) => {
    const n = new Set(s);
    if (isOpen(m, i)) {
      n.delete(m);
      n.add(`!${m}`);
    } else {
      n.add(m);
      n.delete(`!${m}`);
    }
    return n;
  });
  const pick = (month, id) => setSelected((s) => {
    const set = new Set(s[month] || []);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    return { ...s, [month]: set };
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2 print:hidden">
        <Field label={t('df_year')}>
          <Select className="h-9 w-32" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[year0, year0 - 1, year0 - 2, year0 - 3].map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </Field>
        <Button variant="secondary" icon={Printer} disabled={!f} onClick={() => window.print()}>{t('print')}</Button>
      </div>

      <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900 ring-1 ring-amber-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />{t('df_products_note')}
      </p>

      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !f ? <LoadingBlock /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Stat label={t('df_treatments')} value={f.totals.treatments_total} />
            <Stat label={t('df_share')} value={f.totals.share} />
            <Stat label={t('df_clinic_share')} value={f.totals.clinic_share} />
            <Stat label={t('df_earned')} value={f.totals.earned} />
            <Stat label={t('df_paid')} value={f.totals.paid} tone="bg-emerald-50 ring-emerald-200" />
            <Stat label={t('df_payable')} value={f.totals.payable} tone="bg-brand-50 ring-brand-200" />
            <Stat label={t('df_waiting')} value={f.totals.waiting} tone="bg-slate-50 ring-slate-200" />
          </div>

          {!f.months.length ? <Card><EmptyState title={t('df_no_invoices')} hint="" /></Card> : f.months.map((m, mi) => {
            const sel = selected[m.month] || new Set();
            const selRows = m.invoices.filter((r) => sel.has(r.invoice_id) && cents(r.payable) > 0);
            const selAmount = selRows.reduce((s, r) => s + cents(r.payable), 0);
            const expanded = isOpen(m.month, mi);
            return (
              <Card key={m.month} bodyClassName="p-0">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <button type="button" onClick={() => toggle(m.month, mi)} className="flex items-center gap-2 text-start">
                    <ChevronDown className={cx('h-4 w-4 text-slate-400 transition print:hidden', !expanded && 'ltr:-rotate-90 rtl:rotate-90')} />
                    <span>
                      <span className="block font-semibold text-slate-900">{monthName(m.month)}</span>
                      <span className="num text-xs text-slate-500">{t('df_month_invoices', { n: m.invoice_count })} · {t('df_c_treatments')} {money(m.treatments_total)} · {t('df_c_share')} {money(m.share)}</span>
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <span className="text-slate-500">{t('df_c_paid')}: <b className="num text-emerald-700">{money(m.paid)}</b></span>
                    <span className="text-slate-500">{t('df_payable')}: <b className="num text-brand-700">{money(m.payable)}</b></span>
                    {canPay && cents(m.payable) > 0 && (
                      <Button size="sm" icon={HandCoins} className="print:hidden" onClick={() => setPaying({ month: m.month, ids: null, amount: cents(m.payable) })}>{t('df_pay_month')}</Button>
                    )}
                    {cents(m.payable) === 0 && cents(m.paid) > 0 && <Badge tone="green">{t('df_settled')}</Badge>}
                  </div>
                </div>
                {expanded && (
                  <>
                    <div className="scroll-thin overflow-x-auto border-t border-slate-100">
                      <table className="w-full min-w-[1100px] text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                            {canPay && <th className="w-8 px-3 py-2.5 print:hidden" />}
                            <th className="px-3 py-2.5 text-start">{t('rd_c_number')}</th>
                            <th className="px-3 py-2.5 text-start">{t('rd_c_date')}</th>
                            <th className="px-3 py-2.5 text-start">{t('rd_c_patient')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_invoice_total')}</th>
                            <th className="bg-slate-100 px-3 py-2.5 text-end text-slate-400">{t('df_c_products')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_treatments')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_rate')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_share')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_collected')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_earned')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_paid')}</th>
                            <th className="px-3 py-2.5 text-end">{t('df_c_payable')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {m.invoices.map((r) => {
                            const due = cents(r.payable) > 0;
                            return (
                              <tr key={r.invoice_id} className={cx(sel.has(r.invoice_id) && 'bg-brand-50/50')}>
                                {canPay && (
                                  <td className="px-3 py-2 print:hidden">
                                    <input type="checkbox" className="h-4 w-4 accent-brand-600" disabled={!due} checked={sel.has(r.invoice_id)} onChange={() => pick(m.month, r.invoice_id)} aria-label={r.invoice_number} />
                                  </td>
                                )}
                                <td className="whitespace-nowrap px-3 py-2">{can('invoices.view') ? <Link to={`/app/invoices/${r.invoice_id}`} className="num font-medium text-brand-700 hover:underline">{r.invoice_number}</Link> : <span className="num">{r.invoice_number}</span>}</td>
                                <td className="num whitespace-nowrap px-3 py-2 text-slate-600">{day(r.issued_at)}</td>
                                <td className="px-3 py-2 text-slate-700">{r.patient || '—'}</td>
                                <td className="num px-3 py-2 text-end">{money(r.invoice_total)}</td>
                                <td className="num bg-slate-50 px-3 py-2 text-end text-slate-400">{cents(r.products_total) ? money(r.products_total) : '—'}</td>
                                <td className="num px-3 py-2 text-end font-medium">{money(r.treatments_total)}</td>
                                <td className="num px-3 py-2 text-end">{r.rate != null ? `${Number(r.rate)}%` : '—'}</td>
                                <td className="num px-3 py-2 text-end font-semibold text-slate-900">{money(r.share)}</td>
                                <td className="num px-3 py-2 text-end text-slate-600">{money(r.collected)}</td>
                                <td className="num px-3 py-2 text-end">{money(r.earned)}</td>
                                <td className="num px-3 py-2 text-end text-emerald-700">{money(r.paid)}</td>
                                <td className={cx('num px-3 py-2 text-end font-semibold', due ? 'text-brand-700' : 'text-slate-400')}>{money(r.payable)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-slate-200 bg-slate-100 font-semibold">
                            {canPay && <td className="print:hidden" />}
                            <td className="px-3 py-2.5" colSpan={3}>{t('rd_total_row')}</td>
                            <td className="num px-3 py-2.5 text-end">{money(m.invoice_total)}</td>
                            <td className="num px-3 py-2.5 text-end text-slate-400">{money(m.products_total)}</td>
                            <td className="num px-3 py-2.5 text-end">{money(m.treatments_total)}</td>
                            <td />
                            <td className="num px-3 py-2.5 text-end">{money(m.share)}</td>
                            <td className="num px-3 py-2.5 text-end">{money(m.collected)}</td>
                            <td className="num px-3 py-2.5 text-end">{money(m.earned)}</td>
                            <td className="num px-3 py-2.5 text-end text-emerald-700">{money(m.paid)}</td>
                            <td className="num px-3 py-2.5 text-end text-brand-700">{money(m.payable)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    {canPay && selRows.length > 0 && (
                      <div className="flex justify-end border-t border-slate-100 p-3 print:hidden">
                        <Button icon={HandCoins} onClick={() => setPaying({ month: m.month, ids: selRows.map((r) => r.invoice_id), amount: selAmount })}>
                          {t('df_pay_selected', { n: selRows.length, amount: money(selAmount / 100) })}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </Card>
            );
          })}

          {f.payouts.length > 0 && (
            <Card title={t('df_payouts')} bodyClassName="p-0">
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[600px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                      <th className="px-4 py-2.5 text-start">{t('rd_c_number')}</th>
                      <th className="px-3 py-2.5 text-start">{t('df_paid_on')}</th>
                      <th className="px-3 py-2.5 text-start">{t('df_payout_month')}</th>
                      <th className="px-3 py-2.5 text-start">{t('rd_c_method')}</th>
                      <th className="px-3 py-2.5 text-end">{t('rd_c_invoice_count')}</th>
                      <th className="px-4 py-2.5 text-end">{t('rd_c_amount')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {f.payouts.map((p) => (
                      <tr key={p.expense_id} className={cx(p.status === 'void' && 'text-slate-400 line-through')}>
                        <td className="num px-4 py-2">{p.number} {p.status === 'void' && <Badge tone="slate">{t('df_void')}</Badge>}</td>
                        <td className="num px-3 py-2">{day(p.paid_on)}</td>
                        <td className="px-3 py-2">{monthName(p.month)}</td>
                        <td className="px-3 py-2">{t(`pm_${p.method}`)}</td>
                        <td className="num px-3 py-2 text-end">{p.invoice_count}</td>
                        <td className="num px-4 py-2 text-end font-semibold">{money(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      <PayModal
        paying={paying}
        doctor={f?.doctor}
        monthName={monthName}
        onClose={() => setPaying(null)}
        onPaid={() => {
          setSelected((s) => ({ ...s, [paying.month]: new Set() }));
          setPaying(null);
          setV((x) => x + 1);
        }}
      />
    </div>
  );
}

function Stat({ label, value, tone }) {
  const { money } = useOrg();
  return (
    <div className={cx('rounded-xl px-3 py-2.5 ring-1', tone || 'bg-white ring-slate-200')}>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="num mt-0.5 text-lg font-bold text-slate-900">{money(value)}</p>
    </div>
  );
}

function PayModal({ paying, doctor, monthName, onClose, onPaid }) {
  const { t } = useI18n();
  const { money, ymd } = useOrg();
  const toast = useToast();
  const accounts = useResource(paying ? '/cash-accounts' : null);
  const [form, setForm] = useState({ method: 'cash', cash_account_id: '', paid_on: '', reference: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k, val) => setForm((x) => ({ ...x, [k]: val }));
  const needsAccount = ACCOUNT_METHODS.includes(form.method);

  const submit = async () => {
    setSaving(true);
    setErrors({});
    try {
      const res = await api.post(`/commissions/doctors/${doctor.id}/payouts`, {
        month: paying.month,
        invoice_ids: paying.ids,
        method: form.method,
        cash_account_id: needsAccount && form.cash_account_id ? Number(form.cash_account_id) : null,
        paid_on: form.paid_on || ymd(),
        reference: form.reference || null,
        notes: form.notes || null,
      });
      toast.success(t('df_pay_done', { amount: money(res.data.amount) }));
      onPaid();
    } catch (err) {
      if (err.status === 422) {
        setErrors(Object.fromEntries(Object.entries(err.errors || {}).map(([k, v]) => [k, v[0]])));
        toast.error(err.message);
      } else toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!paying}
      onClose={onClose}
      title={paying && doctor ? t('df_pay_title', { name: doctor.name, month: monthName(paying.month) }) : ''}
      footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button icon={HandCoins} loading={saving} onClick={submit}>{t('df_pay_confirm')}</Button></>}
    >
      {paying && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3 ring-1 ring-brand-200">
            <span className="text-sm font-medium text-brand-800">{t('df_pay_amount')}</span>
            <b className="num text-xl text-brand-700">{money(paying.amount / 100)}</b>
          </div>
          {errors.invoice_ids && <p className="text-sm text-rose-600">{errors.invoice_ids}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('rd_c_method')} required error={errors.method}>
              <Select value={form.method} onChange={(e) => set('method', e.target.value)}>
                {EXPENSE_METHODS.map((m) => <option key={m} value={m}>{t(`pm_${m}`)}</option>)}
              </Select>
            </Field>
            <Field label={t('df_paid_on')} required error={errors.paid_on}>
              <Input type="date" dir="ltr" max={ymd()} value={form.paid_on || ymd()} onChange={(e) => set('paid_on', e.target.value)} />
            </Field>
          </div>
          {needsAccount && (accounts.data?.data || []).length > 0 && (
            <Field label={t('rd_c_account')} error={errors.cash_account_id}>
              <Select value={form.cash_account_id} onChange={(e) => set('cash_account_id', e.target.value)}>
                <option value="">—</option>
                {accounts.data.data.filter((a) => a.is_active !== false).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}
          <Field label={t('df_reference')} error={errors.reference}><Input value={form.reference} onChange={(e) => set('reference', e.target.value)} /></Field>
          <Field label={t('notes')} error={errors.notes}><Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
          <p className="text-xs text-slate-500">{t('df_pay_expense_hint')}</p>
        </div>
      )}
    </Modal>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeftRight, ArrowRight, Ban, Building2, Minus, Pencil, Plus, Printer, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { ActiveBadge } from '../../components/status';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Select, Textarea, cx, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

const cents = (v) => Math.round((Number(v) || 0) * 100);

/** Cash boxes and bank accounts with computed balances. */
export default function CashAccounts() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { money } = useOrg();
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const list = useResource('/cash-accounts', all ? { all: 1 } : {});
  const [modal, setModal] = useState(null); // { type: 'account'|'movement'|'transfer', account? }
  const canManage = can('bank_accounts.manage');
  const accounts = list.data?.data || [];
  const total = accounts.filter((a) => a.is_active).reduce((s, a) => s + cents(a.balance), 0);
  const done = () => { setModal(null); list.reload(); };

  return (
    <>
      <PageHeader
        title={t('tnav_accounts')}
        actions={canManage && (
          <>
            <Button variant="secondary" icon={ArrowLeftRight} disabled={accounts.length < 2} onClick={() => setModal({ type: 'transfer' })}>{t('transfer')}</Button>
            <Button icon={Plus} onClick={() => setModal({ type: 'account' })}>{t('account_new')}</Button>
          </>
        )}
      />
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data ? <LoadingBlock /> : !accounts.length ? (
        <Card><EmptyState title={t('accounts_empty')} hint={t('accounts_empty_hint')} /></Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">{t('accounts_total')}: <b className="num text-lg text-slate-900">{money(total / 100)}</b></p>
            <Checkbox checked={all} onChange={setAll} label={t('inactive')} />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {accounts.map((a) => {
              const Icon = a.type === 'bank' ? Building2 : Wallet;
              return (
                <div key={a.id} className={cx('rounded-xl border bg-white p-4 shadow-sm', a.is_active ? 'border-slate-200' : 'border-dashed border-slate-300 opacity-70')}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="rounded-lg bg-brand-50 p-2 text-brand-600"><Icon className="h-5 w-5" /></span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{a.name}</p>
                        <p className="truncate text-xs text-slate-500">{t(`at_${a.type}`)}{a.bank_name ? ` · ${a.bank_name}` : ''}{a.account_number ? <> · <span className="num">{a.account_number}</span></> : ''}</p>
                      </div>
                    </div>
                    {!a.is_active && <ActiveBadge active={false} />}
                  </div>
                  <p className={cx('num mt-4 text-2xl font-bold', cents(a.balance) < 0 ? 'text-rose-600' : 'text-slate-900')}>{money(a.balance)}</p>
                  <p className="text-xs text-slate-500">{t('current_balance')}</p>
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                    <Button size="sm" variant="secondary" onClick={() => navigate(`/app/accounts/${a.id}`)}>{t('account_statement')}</Button>
                    {canManage && a.is_active && <Button size="sm" variant="ghost" icon={Plus} onClick={() => setModal({ type: 'movement', account: a, kind: 'deposit' })}>{t('deposit')}</Button>}
                    {canManage && a.is_active && <Button size="sm" variant="ghost" icon={Minus} onClick={() => setModal({ type: 'movement', account: a, kind: 'withdrawal' })}>{t('withdrawal')}</Button>}
                    {canManage && <Button size="icon" variant="ghost" icon={Pencil} onClick={() => setModal({ type: 'account', account: a })} aria-label={t('account_edit')} title={t('account_edit')} />}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <AccountFormModal open={modal?.type === 'account'} account={modal?.account} onClose={() => setModal(null)} onSaved={done} />
      <MovementModal open={modal?.type === 'movement'} account={modal?.account} kind={modal?.kind} onClose={() => setModal(null)} onSaved={done} />
      <TransferModal open={modal?.type === 'transfer'} accounts={accounts.filter((a) => a.is_active)} onClose={() => setModal(null)} onSaved={done} />
    </>
  );
}

function AccountFormModal({ open, account, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues(account
      ? { name: account.name, type: account.type, bank_name: account.bank_name || '', account_number: account.account_number || '', opening_balance: account.opening_balance, is_active: account.is_active, notes: account.notes || '' }
      : { name: '', type: 'cash', bank_name: '', account_number: '', opening_balance: '0', is_active: true, notes: '' });
  }, [open, account]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = { ...v, bank_name: v.bank_name || null, account_number: v.account_number || null, notes: v.notes || null, opening_balance: v.opening_balance || 0 };
    try {
      await form.submit(() => (account ? api.patch(`/cash-accounts/${account.id}`, body) : api.post('/cash-accounts', body)));
      toast.success(t('account_saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={account ? t('account_edit') : t('account_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required error={form.errors.name}><Input autoFocus value={v.name || ''} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('type')} error={form.errors.type}>
          <Select value={v.type || 'cash'} onChange={(e) => form.set('type', e.target.value)}><option value="cash">{t('at_cash')}</option><option value="bank">{t('at_bank')}</option></Select>
        </Field>
        {v.type === 'bank' && <Field label={t('bank_name')} error={form.errors.bank_name}><Input value={v.bank_name || ''} onChange={(e) => form.set('bank_name', e.target.value)} /></Field>}
        {v.type === 'bank' && <Field label={t('account_number')} error={form.errors.account_number}><Input dir="ltr" value={v.account_number || ''} onChange={(e) => form.set('account_number', e.target.value)} /></Field>}
        <Field label={t('opening_balance')} error={form.errors.opening_balance} hint={account ? t('opening_locked_hint') : null}>
          <Input type="number" step="0.01" dir="ltr" value={v.opening_balance ?? ''} onChange={(e) => form.set('opening_balance', e.target.value)} />
        </Field>
        {account && <div className="flex items-end pb-2"><Checkbox checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} /></div>}
        <Field label={t('notes')} className="sm:col-span-2"><Textarea className="min-h-[60px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function MovementModal({ open, account, kind, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const { ymd } = useOrg();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (open) { form.setErrors({}); form.setValues({ amount: '', moved_on: ymd(), description: '', reference: '' }); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const submit = async () => {
    try {
      await form.submit(() => api.post(`/cash-accounts/${account.id}/movements`, { ...v, type: kind, reference: v.reference || null }));
      toast.success(t('movement_saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`${t(kind)} — ${account.name}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('amount')} required error={form.errors.amount}><Input autoFocus type="number" min="0.01" step="0.01" dir="ltr" value={v.amount || ''} onChange={(e) => form.set('amount', e.target.value)} /></Field>
        <Field label={t('date')} required error={form.errors.moved_on}><Input type="date" dir="ltr" value={v.moved_on || ''} onChange={(e) => form.set('moved_on', e.target.value)} /></Field>
        <Field label={t('description')} required error={form.errors.description}><Input value={v.description || ''} onChange={(e) => form.set('description', e.target.value)} /></Field>
        <Field label={t('reference')} hint={t('optional')}><Input value={v.reference || ''} onChange={(e) => form.set('reference', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function TransferModal({ open, accounts, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const { ymd } = useOrg();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (open) { form.setErrors({}); form.setValues({ from_account_id: accounts[0]?.id ? String(accounts[0].id) : '', to_account_id: accounts[1]?.id ? String(accounts[1].id) : '', amount: '', moved_on: ymd(), description: '', reference: '' }); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    try {
      await form.submit(() => api.post('/cash-transfers', { ...v, from_account_id: Number(v.from_account_id), to_account_id: Number(v.to_account_id), reference: v.reference || null }));
      toast.success(t('movement_saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  const opts = accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>);
  return (
    <Modal open={open} onClose={onClose} title={t('transfer')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('from_account')} error={form.errors.from_account_id}><Select value={v.from_account_id || ''} onChange={(e) => form.set('from_account_id', e.target.value)}>{opts}</Select></Field>
        <Field label={t('to_account')} error={form.errors.to_account_id}><Select value={v.to_account_id || ''} onChange={(e) => form.set('to_account_id', e.target.value)}>{opts}</Select></Field>
        <Field label={t('amount')} required error={form.errors.amount}><Input type="number" min="0.01" step="0.01" dir="ltr" value={v.amount || ''} onChange={(e) => form.set('amount', e.target.value)} /></Field>
        <Field label={t('date')} required error={form.errors.moved_on}><Input type="date" dir="ltr" value={v.moved_on || ''} onChange={(e) => form.set('moved_on', e.target.value)} /></Field>
        <Field label={t('description')} required className="sm:col-span-2" error={form.errors.description}><Input value={v.description || ''} onChange={(e) => form.set('description', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

const ENTRY_TONES = { receipt: 'green', expense: 'red', deposit: 'blue', withdrawal: 'amber', transfer_in: 'violet', transfer_out: 'violet' };

/** Statement of one account with running balance. */
export function AccountStatement() {
  const { id } = useParams();
  const { t } = useI18n();
  const { can } = useAuth();
  const { money, day } = useOrg();
  const navigate = useNavigate();
  const [range, setRange] = useState({ from: '', to: '' });
  const [v, setV] = useState(0);
  const [voiding, setVoiding] = useState(null);
  const res = useResource(`/cash-accounts/${id}/statement`, { ...range, _v: v });
  const d = res.data?.data;

  const open = (e) => {
    if (e.type === 'receipt') navigate(`/app/payments?open=${e.id}`);
    else if (e.type === 'expense') navigate(`/app/expenses?search=${e.number}`);
  };

  return (
    <>
      <PageHeader
        back={<Link to="/app/accounts" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_accounts')}</Link>}
        title={d ? `${t('account_statement')} — ${d.account.name}` : t('account_statement')}
        actions={
          <div className="flex flex-wrap items-end gap-2 print:hidden">
            <Field label={t('from')}><Input type="date" dir="ltr" className="h-9 w-36" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
            <Field label={t('to')}><Input type="date" dir="ltr" className="h-9 w-36" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
          </div>
        }
      />
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !d ? <LoadingBlock /> : (
        <Card bodyClassName="p-0">
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="px-5 py-2.5 text-start">{t('date')}</th>
                  <th className="px-3 py-2.5 text-start">{t('document')}</th>
                  <th className="px-3 py-2.5 text-start">{t('description')}</th>
                  <th className="px-3 py-2.5 text-end">{t('inflow')}</th>
                  <th className="px-3 py-2.5 text-end">{t('outflow')}</th>
                  <th className="px-5 py-2.5 text-end">{t('balance')}</th>
                  <th className="print:hidden" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-50/40 text-slate-600">
                  <td className="px-5 py-2" colSpan={5}>{t('opening_balance')}</td>
                  <td className="num px-5 py-2 text-end font-medium">{money(d.opening_balance)}</td>
                  <td className="print:hidden" />
                </tr>
                {d.entries.map((e) => (
                  <tr key={`${e.type}-${e.id}`} className={['receipt', 'expense'].includes(e.type) ? 'cursor-pointer hover:bg-slate-50' : ''} onClick={() => open(e)}>
                    <td className="num px-5 py-2">{day(e.date)}</td>
                    <td className="px-3 py-2"><Badge tone={ENTRY_TONES[e.type]}>{t(['receipt', 'expense'].includes(e.type) ? `mv_${e.type}` : e.type)}</Badge>{e.number && <span className="num ms-1 text-slate-600">{e.number}</span>}</td>
                    <td className="max-w-xs truncate px-3 py-2 text-slate-700">{e.description || '—'}</td>
                    <td className="num px-3 py-2 text-end text-emerald-700">{Number(e.in) ? money(e.in) : ''}</td>
                    <td className="num px-3 py-2 text-end text-rose-700">{Number(e.out) ? money(e.out) : ''}</td>
                    <td className="num px-5 py-2 text-end font-medium">{money(e.balance)}</td>
                    <td className="px-2 print:hidden">
                      {can('bank_accounts.manage') && !['receipt', 'expense'].includes(e.type) && (
                        <Button size="icon" variant="danger-ghost" icon={Ban} onClick={(ev) => { ev.stopPropagation(); setVoiding(e); }} aria-label={t('movement_void')} title={t('movement_void')} />
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="px-5 py-2.5" colSpan={5}>{t('closing_balance')}</td>
                  <td className="num px-5 py-2.5 text-end">{money(d.closing_balance)}</td>
                  <td className="print:hidden" />
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <VoidModal
        open={!!voiding}
        title={t('movement_void')}
        hint={t('movement_void_hint')}
        onClose={() => setVoiding(null)}
        onConfirm={async (reason) => { await api.post(`/cash-movements/${voiding.id}/void`, { reason }); setVoiding(null); setV((x) => x + 1); }}
      />
    </>
  );
}

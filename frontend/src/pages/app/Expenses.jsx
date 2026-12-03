import { useEffect, useState } from 'react';
import { Ban, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

export const EXPENSE_METHODS = ['cash', 'card', 'bank_transfer', 'cheque', 'other'];

/** Expenses: numbered, taken from an account's balance, voided (never deleted). */
export default function Expenses() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { money, day } = useOrg();
  const list = useList('/expenses', { sort: '-spent_on' });
  const categories = useResource('/expense-categories', { _v: list.meta?.total });
  const [creating, setCreating] = useState(false);
  const [voiding, setVoiding] = useState(null);
  const canManage = can('expenses.manage');

  const columns = [
    { key: 'number', label: t('number'), render: (x) => <span className="num whitespace-nowrap font-medium text-slate-800">{x.number}</span> },
    { key: 'spent_on', label: t('spent_on'), sortable: true, render: (x) => <span className="num text-slate-600">{day(x.spent_on)}</span> },
    { key: 'category', label: t('expense_category'), render: (x) => <Badge tone="slate">{x.category}</Badge> },
    { key: 'description', label: t('description'), className: 'max-w-xs', render: (x) => (
      <div className="min-w-0">
        <p className={`truncate ${x.status === 'void' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{x.description}</p>
        {x.void_reason && <p className="truncate text-xs text-rose-600">{t('void_reason')}: {x.void_reason}</p>}
        {x.supplier && <p className="truncate text-xs text-slate-500">{x.supplier.name}</p>}
      </div>
    ) },
    { key: 'account', label: t('paid_from'), render: (x) => <span className="text-slate-600">{x.account?.name || '—'} · {t(`pm_${x.method}`)}</span> },
    { key: 'amount', label: t('amount'), sortable: true, className: 'text-end', render: (x) => <span className={`num font-medium ${x.status === 'void' ? 'text-slate-400 line-through' : ''}`}>{money(x.amount)}</span> },
    { key: 'status', label: t('status'), render: (x) => <Badge tone={x.status === 'valid' ? 'green' : 'slate'}>{t(`ps_${x.status}`)}</Badge> },
    canManage && { key: 'act', label: <span className="sr-only">{t('actions')}</span>, render: (x) => x.status === 'valid' && (
      <Button size="icon" variant="danger-ghost" icon={Ban} onClick={(e) => { e.stopPropagation(); setVoiding(x); }} aria-label={t('expense_void')} title={t('expense_void')} />
    ) },
  ].filter(Boolean);

  const allCategories = [...new Set([...(categories.data?.data || []), ...t('expense_default_categories').split(',')])];

  return (
    <>
      <PageHeader title={t('tnav_expenses')} subtitle={t('expenses_hint')} actions={canManage && <Button icon={Plus} onClick={() => setCreating(true)}>{t('expense_new')}</Button>} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput placeholder={t('search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-44" value={list.params['filter.category'] || ''} onChange={(e) => list.setParam('filter.category', e.target.value)} aria-label={t('expense_category')}>
            <option value="">{t('expense_category')}: {t('all')}</option>
            {(categories.data?.data || []).map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select className="sm:w-36" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            <option value="valid">{t('ps_valid')}</option>
            <option value="void">{t('ps_void')}</option>
          </Select>
          <Field label={t('from')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('to')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value)} /></Field>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">{t('total_valid_expenses')}: <b className="num text-slate-900">{money(list.raw?.total_valid ?? 0)}</b></p>
          <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
        </div>
      </Card>

      <ExpenseFormModal open={creating} categories={allCategories} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); list.reload(); }} />
      <VoidModal
        open={!!voiding}
        title={t('expense_void')}
        hint={t('expense_void_hint')}
        onClose={() => setVoiding(null)}
        onConfirm={async (reason) => { await api.post(`/expenses/${voiding.id}/void`, { reason }); setVoiding(null); list.reload(); }}
      />
    </>
  );
}

function ExpenseFormModal({ open, categories, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const { ymd } = useOrg();
  const form = useForm({});
  const v = form.values;
  const accounts = useResource(open ? '/cash-accounts' : null);
  const suppliers = useResource(open ? '/suppliers' : null, { filter: { is_active: 1 }, per_page: 100 });

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ spent_on: ymd(), category: '', description: '', amount: '', method: 'cash', cash_account_id: '', supplier_id: '', reference: '', notes: '' });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = { ...v, cash_account_id: v.cash_account_id ? Number(v.cash_account_id) : null, supplier_id: v.supplier_id ? Number(v.supplier_id) : null, reference: v.reference || null, notes: v.notes || null };
    try {
      const res = await form.submit(() => api.post('/expenses', body));
      toast.success(t('expense_saved', { number: res.data.number }));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={t('expense_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('spent_on')} required error={form.errors.spent_on}><Input type="date" dir="ltr" value={v.spent_on || ''} onChange={(e) => form.set('spent_on', e.target.value)} /></Field>
        <Field label={t('amount')} required error={form.errors.amount}><Input type="number" min="0.01" step="0.01" dir="ltr" autoFocus value={v.amount || ''} onChange={(e) => form.set('amount', e.target.value)} /></Field>
        <Field label={t('expense_category')} required error={form.errors.category}>
          <Input list="expense-categories" value={v.category || ''} onChange={(e) => form.set('category', e.target.value)} />
          <datalist id="expense-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label={t('description')} required error={form.errors.description}><Input value={v.description || ''} onChange={(e) => form.set('description', e.target.value)} /></Field>
        <Field label={t('method')} error={form.errors.method}>
          <Select value={v.method || 'cash'} onChange={(e) => form.set('method', e.target.value)}>{EXPENSE_METHODS.map((m) => <option key={m} value={m}>{t(`pm_${m}`)}</option>)}</Select>
        </Field>
        <Field label={t('paid_from')} error={form.errors.cash_account_id}>
          <Select value={v.cash_account_id || ''} onChange={(e) => form.set('cash_account_id', e.target.value)}>
            <option value="">{t('none_option')}</option>
            {(accounts.data?.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label={t('supplier')} hint={t('optional')} error={form.errors.supplier_id}>
          <Select value={v.supplier_id || ''} onChange={(e) => form.set('supplier_id', e.target.value)}>
            <option value="">{t('none_option')}</option>
            {(suppliers.data?.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label={t('reference')} hint={t('optional')} error={form.errors.reference}><Input value={v.reference || ''} onChange={(e) => form.set('reference', e.target.value)} /></Field>
        <Field label={t('notes')} className="sm:col-span-2" error={form.errors.notes}><Textarea className="min-h-[60px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

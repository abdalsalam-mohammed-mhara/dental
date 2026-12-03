import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDownUp, Boxes, CalendarClock, Coins, History, Package, Pencil, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Kpi } from '../../components/charts';
import { ActiveBadge } from '../../components/status';
import { Badge, Button, Card, Checkbox, DataTable, EmptyState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Spinner, Textarea, useToast } from '../../components/ui';
import { EXPENSE_METHODS } from './Expenses';

export const UNITS = ['piece', 'box', 'pack', 'bottle', 'tube', 'ml', 'g', 'kit'];
const MOVE_TYPES = ['purchase', 'usage', 'adjustment', 'return', 'waste'];
const MOVE_TONES = { purchase: 'green', usage: 'blue', adjustment: 'violet', return: 'amber', waste: 'red', dispense: 'brand', sale: 'brand', sale_return: 'slate' };
const qty = (v) => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** expired | soon (within the warning window) | null */
function expiryState(x, days = 60) {
  if (!x.expires_on || Number(x.quantity) <= 0) return null;
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  return x.expires_on < today ? 'expired' : x.expires_on <= soon ? 'soon' : null;
}

/** Stock items. Quantities change only through recorded movements. */
export default function Inventory() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { money } = useOrg();
  const list = useList('/inventory-items', { sort: 'name' });
  const categories = useResource('/inventory-categories', { _v: list.meta?.total });
  const [modal, setModal] = useState(null); // { type: 'item'|'move'|'history', item? }
  const canManage = can('inventory.manage');
  const summary = list.raw?.summary;
  const low = list.params.low === '1';
  const expiring = list.params.expiring === '1';
  const days = summary?.expiry_warning_days || 60;
  const done = () => { setModal(null); list.reload(); };

  const columns = [
    { key: 'name', label: t('item'), sortable: true, render: (x) => (
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate font-medium text-slate-900">
          {x.is_product && <Package className="h-3.5 w-3.5 shrink-0 text-amber-600" />}{x.name}
          {x.is_product && <Badge tone="amber">{t('product')}</Badge>}
        </p>
        <p className="truncate text-xs text-slate-500">{[x.brand, x.sku, x.barcode, x.category].filter(Boolean).join(' · ') || '—'}</p>
      </div>
    ) },
    { key: 'quantity', label: t('in_stock'), sortable: true, render: (x) => {
      const isLow = x.is_active && Number(x.quantity) <= Number(x.min_quantity);
      return (
        <span className="inline-flex items-center gap-1.5">
          <span className={`num font-semibold ${isLow ? 'text-rose-600' : 'text-slate-900'}`}>{qty(x.quantity)}</span>
          <span className="text-xs text-slate-500">{t(`unit_${x.unit}`)}</span>
          {isLow && <Badge tone="red"><AlertTriangle className="h-3 w-3" />{t('low_stock')}</Badge>}
        </span>
      );
    } },
    { key: 'min_quantity', label: t('min_quantity'), render: (x) => <span className="num text-slate-600">{qty(x.min_quantity)}</span> },
    { key: 'average_cost', label: t('purchase_price'), className: 'text-end', render: (x) => (
      <div className="text-end">
        <p className="num text-slate-700">{money(x.purchase_price ?? x.average_cost)}</p>
        {x.purchase_price != null && Number(x.purchase_price) !== Number(x.average_cost) && <p className="num text-[11px] text-slate-400">{t('average_cost')}: {money(x.average_cost)}</p>}
      </div>
    ) },
    { key: 'sell_price', label: t('sell_price'), className: 'text-end', render: (x) => <span className="num font-medium text-brand-700">{x.sell_price != null ? money(x.sell_price) : '—'}</span> },
    { key: 'expires_on', label: t('expires_on'), sortable: true, render: (x) => {
      const st = expiryState(x, days);
      return x.expires_on
        ? <span className="inline-flex items-center gap-1.5"><span className={`num ${st === 'expired' ? 'font-semibold text-rose-600' : st === 'soon' ? 'font-semibold text-amber-700' : 'text-slate-600'}`}>{x.expires_on}</span>{st && <Badge tone={st === 'expired' ? 'red' : 'amber'}>{t(st === 'expired' ? 'expired' : 'expiring_soon')}</Badge>}</span>
        : <span className="text-slate-400">—</span>;
    } },
    { key: 'value', label: t('stock_value'), className: 'text-end', render: (x) => <span className="num font-medium">{money(Number(x.quantity) * Number(x.average_cost))}</span> },
    { key: 'is_active', label: t('status'), render: (x) => <ActiveBadge active={x.is_active} /> },
    { key: 'act', label: <span className="sr-only">{t('actions')}</span>, render: (x) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {canManage && x.is_active && <Button size="sm" variant="secondary" icon={ArrowDownUp} onClick={() => setModal({ type: 'move', item: x })}>{t('stock_move')}</Button>}
        <Button size="icon" variant="ghost" icon={History} onClick={() => setModal({ type: 'history', item: x })} aria-label={t('movements')} title={t('movements')} />
        {canManage && <Button size="icon" variant="ghost" icon={Pencil} onClick={() => setModal({ type: 'item', item: x })} aria-label={t('item_edit')} title={t('item_edit')} />}
      </div>
    ) },
  ];

  return (
    <>
      <PageHeader title={t('tnav_inventory')} actions={canManage && <Button icon={Plus} onClick={() => setModal({ type: 'item' })}>{t('item_new')}</Button>} />
      {summary && (
        <div className="stagger mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi icon={Boxes} label={t('items_count')} value={summary.items} sub={`${t('products_count')}: ${summary.products ?? 0}`} />
          <Kpi icon={AlertTriangle} label={t('low_stock_count')} value={summary.low_stock} tone={summary.low_stock ? 'rose' : 'brand'} />
          <Kpi icon={CalendarClock} label={t('expiring_count', { n: days })} value={summary.expiring_soon ?? 0} sub={summary.expired ? `${t('expired')}: ${summary.expired}` : null} tone={summary.expired ? 'rose' : summary.expiring_soon ? 'amber' : 'brand'} />
          <Kpi icon={Coins} label={t('stock_value')} value={money(summary.stock_value)} tone="violet" />
        </div>
      )}
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <SearchInput placeholder={t('search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-44" value={list.params['filter.category'] || ''} onChange={(e) => list.setParam('filter.category', e.target.value)} aria-label={t('category')}>
            <option value="">{t('category')}: {t('all')}</option>
            {(categories.data?.data || []).map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select className="sm:w-36" value={list.params['filter.is_active'] ?? ''} onChange={(e) => list.setParam('filter.is_active', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            <option value="1">{t('active')}</option>
            <option value="0">{t('inactive')}</option>
          </Select>
          <Select className="sm:w-40" value={list.params['filter.is_product'] ?? ''} onChange={(e) => list.setParam('filter.is_product', e.target.value)} aria-label={t('item_kind')}>
            <option value="">{t('item_kind')}: {t('all')}</option>
            <option value="1">{t('products_only')}</option>
            <option value="0">{t('supplies_only')}</option>
          </Select>
          <Checkbox checked={low} onChange={(on) => list.setParam('low', on ? '1' : '')} label={t('low_stock_only')} />
          <Checkbox checked={expiring} onChange={(on) => list.setParam('expiring', on ? '1' : '')} label={t('expiring_only')} />
        </div>
        <DataTable
          columns={columns}
          rows={list.rows}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          sort={list.params.sort}
          onSort={(s) => list.setParam('sort', s)}
          onRowClick={(x) => setModal({ type: 'history', item: x })}
          empty={!list.params.search && !low && !expiring && !list.params['filter.category'] ? <EmptyState title={t('inventory_empty')} hint={t('inventory_empty_hint')} /> : undefined}
        />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>

      <ItemFormModal open={modal?.type === 'item'} item={modal?.item} categories={categories.data?.data || []} onClose={() => setModal(null)} onSaved={done} />
      <MovementModal open={modal?.type === 'move'} item={modal?.item} onClose={() => setModal(null)} onSaved={done} />
      <HistoryModal open={modal?.type === 'history'} item={modal?.item} onClose={() => setModal(null)} />
    </>
  );
}

function ItemFormModal({ open, item, categories, onClose, onSaved }) {
  const { t } = useI18n();
  const { context } = useAuth();
  const pharmacy = context?.modules?.includes('pharmacy');
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues(item
      ? { name: item.name, sku: item.sku || '', barcode: item.barcode || '', brand: item.brand || '', category: item.category || '', unit: item.unit, min_quantity: item.min_quantity, is_active: item.is_active, notes: item.notes || '', is_medication: !!item.is_medication, is_product: !!item.is_product, sell_price: item.sell_price ?? '', expires_on: item.expires_on || '' }
      : { name: '', sku: '', barcode: '', brand: '', category: '', unit: 'piece', min_quantity: '0', is_active: true, notes: '', is_medication: false, is_product: false, sell_price: '', expires_on: '' });
  }, [open, item]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const sells = v.is_medication || v.is_product;
    const body = { ...v, sku: v.sku || null, barcode: v.barcode || null, brand: v.brand || null, category: v.category || null, notes: v.notes || null, min_quantity: v.min_quantity || 0, sell_price: sells && v.sell_price !== '' ? v.sell_price : null, expires_on: v.expires_on || null };
    try {
      await form.submit(() => (item ? api.patch(`/inventory-items/${item.id}`, body) : api.post('/inventory-items', body)));
      toast.success(t('item_saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={item ? t('item_edit') : t('item_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required className="sm:col-span-2" error={form.errors.name}><Input autoFocus value={v.name || ''} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('sku')} hint={t('optional')} error={form.errors.sku}><Input dir="ltr" value={v.sku || ''} onChange={(e) => form.set('sku', e.target.value)} /></Field>
        <Field label={t('category')} hint={t('optional')} error={form.errors.category}>
          <Input list="inventory-categories" value={v.category || ''} onChange={(e) => form.set('category', e.target.value)} />
          <datalist id="inventory-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label={t('unit')} error={form.errors.unit}>
          <Select value={v.unit || 'piece'} onChange={(e) => form.set('unit', e.target.value)}>{UNITS.map((u) => <option key={u} value={u}>{t(`unit_${u}`)}</option>)}</Select>
        </Field>
        <Field label={t('min_quantity')} error={form.errors.min_quantity}><Input type="number" min="0" step="0.01" dir="ltr" value={v.min_quantity ?? ''} onChange={(e) => form.set('min_quantity', e.target.value)} /></Field>
        {item && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600 sm:col-span-2">{t('current_qty', { q: `${qty(item.quantity)} ${t(`unit_${item.unit}`)}` })} — {t('quantity_locked_hint')}</p>}
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 sm:col-span-2">
          <Checkbox checked={!!v.is_product} onChange={(x) => form.set('is_product', x)} label={t('is_product')} hint={t('is_product_hint')} />
          {v.is_product && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('sell_price')} required error={form.errors.sell_price}><Input type="number" min="0" step="0.01" dir="ltr" value={v.sell_price ?? ''} onChange={(e) => form.set('sell_price', e.target.value)} /></Field>
              <Field label={t('brand')} hint={t('optional')} error={form.errors.brand}><Input value={v.brand || ''} onChange={(e) => form.set('brand', e.target.value)} /></Field>
              <Field label={t('barcode')} hint={t('optional')} error={form.errors.barcode}><Input dir="ltr" value={v.barcode || ''} onChange={(e) => form.set('barcode', e.target.value)} /></Field>
              <Field label={t('expires_on')} hint={t('expires_on_hint')} error={form.errors.expires_on}><Input type="date" dir="ltr" value={v.expires_on || ''} onChange={(e) => form.set('expires_on', e.target.value)} /></Field>
              {item?.purchase_price != null && <p className="text-xs text-slate-600 sm:col-span-2">{t('purchase_price')}: <b className="num">{item.purchase_price}</b> — {t('purchase_price_hint')}</p>}
            </div>
          )}
        </div>
        {pharmacy && <Checkbox checked={!!v.is_medication} onChange={(x) => form.set('is_medication', x)} label={t('is_medication')} hint={t('is_medication_hint')} />}
        {pharmacy && v.is_medication && !v.is_product && <Field label={t('sell_price')} hint={t('optional')} error={form.errors.sell_price}><Input type="number" min="0" step="0.01" dir="ltr" value={v.sell_price ?? ''} onChange={(e) => form.set('sell_price', e.target.value)} /></Field>}
        {item && <Checkbox checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} />}
        <Field label={t('notes')} className="sm:col-span-2"><Textarea className="min-h-[60px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function MovementModal({ open, item, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const { can } = useAuth();
  const { money, ymd } = useOrg();
  const form = useForm({});
  const v = form.values;
  const canSpend = can('expenses.manage');
  const suppliers = useResource(open ? '/suppliers' : null, { filter: { is_active: 1 }, per_page: 100 });
  const accounts = useResource(open && canSpend ? '/cash-accounts' : null);

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ type: 'purchase', quantity: '', counted_quantity: '', unit_cost: item?.average_cost && Number(item.average_cost) ? item.average_cost : '', supplier_id: '', expires_on: '', reference: '', notes: '', moved_on: ymd(), record_expense: false, cash_account_id: '', expense_method: 'cash', expense_category: '' });
  }, [open, item]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !item) return null;

  const type = v.type || 'purchase';
  const isPurchase = type === 'purchase';
  const submit = async () => {
    const body = { type, moved_on: v.moved_on || null, reference: v.reference || null, notes: v.notes || null };
    if (type === 'adjustment') body.counted_quantity = v.counted_quantity;
    else body.quantity = v.quantity;
    if (isPurchase) {
      Object.assign(body, { unit_cost: v.unit_cost, supplier_id: v.supplier_id ? Number(v.supplier_id) : null, expires_on: v.expires_on || null });
      if (v.record_expense) Object.assign(body, { record_expense: true, cash_account_id: v.cash_account_id ? Number(v.cash_account_id) : null, expense_method: v.expense_method, expense_category: v.expense_category || null });
    }
    if (type === 'return') body.supplier_id = v.supplier_id ? Number(v.supplier_id) : null;
    try {
      await form.submit(() => api.post(`/inventory-items/${item.id}/movements`, body));
      toast.success(t('stock_saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  const purchaseTotal = isPurchase && Number(v.quantity) > 0 && Number(v.unit_cost) >= 0 ? Number(v.quantity) * Number(v.unit_cost) : null;
  const supplierSelect = (
    <Field label={t('supplier')} hint={t('optional')} error={form.errors.supplier_id}>
      <Select value={v.supplier_id || ''} onChange={(e) => form.set('supplier_id', e.target.value)}>
        <option value="">{t('none_option')}</option>
        {(suppliers.data?.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </Select>
    </Field>
  );

  return (
    <Modal open onClose={onClose} size="lg" title={`${t('stock_move')} — ${item.name}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{t('current_qty', { q: `${qty(item.quantity)} ${t(`unit_${item.unit}`)}` })}</p>
      <div className="mb-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('type')}>
        {MOVE_TYPES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={type === m}
            onClick={() => { form.set('type', m); form.setErrors({}); }}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${type === m ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            {t(`mt_${m}`)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {type === 'adjustment' ? (
          <Field label={`${t('counted_quantity')} (${t(`unit_${item.unit}`)})`} required error={form.errors.counted_quantity || form.errors.quantity}>
            <Input autoFocus type="number" min="0" step="0.01" dir="ltr" value={v.counted_quantity ?? ''} onChange={(e) => form.set('counted_quantity', e.target.value)} />
          </Field>
        ) : (
          <Field label={`${t('qty')} (${t(`unit_${item.unit}`)})`} required error={form.errors.quantity}>
            <Input autoFocus type="number" min="0.01" step="0.01" dir="ltr" value={v.quantity ?? ''} onChange={(e) => form.set('quantity', e.target.value)} />
          </Field>
        )}
        <Field label={t('date')} error={form.errors.moved_on}><Input type="date" dir="ltr" value={v.moved_on || ''} onChange={(e) => form.set('moved_on', e.target.value)} /></Field>
        {isPurchase && (
          <Field label={t('unit_cost')} required error={form.errors.unit_cost} hint={purchaseTotal != null ? `${t('total')}: ${money(purchaseTotal)}` : null}>
            <Input type="number" min="0" step="0.01" dir="ltr" value={v.unit_cost ?? ''} onChange={(e) => form.set('unit_cost', e.target.value)} />
          </Field>
        )}
        {(isPurchase || type === 'return') && supplierSelect}
        {isPurchase && <Field label={t('expires_on')} hint={t('optional')} error={form.errors.expires_on}><Input type="date" dir="ltr" value={v.expires_on || ''} onChange={(e) => form.set('expires_on', e.target.value)} /></Field>}
        <Field label={t('reference')} hint={t('optional')} error={form.errors.reference}><Input value={v.reference || ''} onChange={(e) => form.set('reference', e.target.value)} /></Field>
        <Field label={['adjustment', 'waste'].includes(type) ? t('movement_reason') : t('notes')} required={['adjustment', 'waste'].includes(type)} className="sm:col-span-2" error={form.errors.notes}>
          <Textarea className="min-h-[60px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} />
        </Field>
        {isPurchase && canSpend && (
          <div className="space-y-3 rounded-lg border border-slate-200 p-3 sm:col-span-2">
            <Checkbox checked={!!v.record_expense} onChange={(x) => form.set('record_expense', x)} label={t('record_expense')} hint={t('record_expense_hint')} />
            {form.errors.record_expense && <p className="text-xs text-rose-600">{form.errors.record_expense}</p>}
            {v.record_expense && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t('paid_from')} error={form.errors.cash_account_id}>
                  <Select value={v.cash_account_id || ''} onChange={(e) => form.set('cash_account_id', e.target.value)}>
                    <option value="">{t('none_option')}</option>
                    {(accounts.data?.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </Select>
                </Field>
                <Field label={t('method')} error={form.errors.expense_method}>
                  <Select value={v.expense_method || 'cash'} onChange={(e) => form.set('expense_method', e.target.value)}>{EXPENSE_METHODS.map((m) => <option key={m} value={m}>{t(`pm_${m}`)}</option>)}</Select>
                </Field>
                <Field label={t('expense_category')} error={form.errors.expense_category}>
                  <Input placeholder={t('expense_default_categories').split(',')[7]} value={v.expense_category || ''} onChange={(e) => form.set('expense_category', e.target.value)} />
                </Field>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function HistoryModal({ open, item, onClose }) {
  const { t } = useI18n();
  const { money, dateTime, day } = useOrg();
  const res = useResource(open && item ? '/stock-movements' : null, { filter: { inventory_item_id: item?.id }, per_page: 50 });
  const rows = res.data?.data || [];
  return (
    <Modal open={open} onClose={onClose} size="xl" title={item ? `${t('movements')} — ${item.name}` : ''} footer={<Button variant="secondary" onClick={onClose}>{t('close')}</Button>}>
      {res.loading && !res.data ? <div className="flex justify-center py-8"><Spinner /></div> : !rows.length ? (
        <p className="py-8 text-center text-sm text-slate-500">{t('empty')}</p>
      ) : (
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2 pe-2 text-start">{t('date')}</th>
                <th className="px-2 py-2 text-start">{t('type')}</th>
                <th className="px-2 py-2 text-end">{t('qty')}</th>
                <th className="px-2 py-2 text-end">{t('unit_cost')}</th>
                <th className="px-2 py-2 text-end">{t('balance_after')}</th>
                <th className="px-2 py-2 text-start">{t('notes')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="num py-2 pe-2 text-slate-600">{dateTime(m.moved_at)}</td>
                  <td className="px-2 py-2"><Badge tone={MOVE_TONES[m.type]}>{t(`mt_${m.type}`)}</Badge></td>
                  <td className={`num px-2 py-2 text-end font-medium ${Number(m.quantity) < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{Number(m.quantity) > 0 ? '+' : ''}{qty(m.quantity)}</td>
                  <td className="num px-2 py-2 text-end text-slate-600">{m.unit_cost != null ? money(m.unit_cost) : ''}</td>
                  <td className="num px-2 py-2 text-end">{qty(m.balance_after)}</td>
                  <td className="max-w-[16rem] px-2 py-2 text-xs text-slate-600">
                    {[m.supplier?.name, m.expires_on && `${t('expires_on')}: ${day(m.expires_on)}`, m.expense && `${t('mv_expense')} ${m.expense.number}`, m.reference, m.notes, m.creator?.name].filter(Boolean).join(' · ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

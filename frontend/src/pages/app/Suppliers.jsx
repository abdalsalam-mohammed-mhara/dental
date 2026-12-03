import { useEffect, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { ActiveBadge } from '../../components/status';
import { Button, Card, Checkbox, DataTable, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea, useToast } from '../../components/ui';

const EMPTY = { name: '', contact_person: '', phone: '', email: '', address: '', supplies: '', notes: '', is_active: true };

/** Suppliers used by stock purchases and expenses. Deactivated, never deleted (they are referenced by records). */
export default function Suppliers() {
  const { t } = useI18n();
  const { can } = useAuth();
  const list = useList('/suppliers', { sort: 'name' });
  const [editing, setEditing] = useState(null);
  const canManage = can('suppliers.manage');

  const columns = [
    { key: 'name', label: t('name'), sortable: true, render: (x) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900">{x.name}</p>
        {x.supplies && <p className="truncate text-xs text-slate-500">{x.supplies}</p>}
      </div>
    ) },
    { key: 'contact_person', label: t('contact_person'), render: (x) => <span className="text-slate-700">{x.contact_person || '—'}</span> },
    { key: 'phone', label: t('phone'), render: (x) => (x.phone ? <span className="num text-slate-700">{x.phone}</span> : '—') },
    { key: 'email', label: t('email'), render: (x) => (x.email ? <span className="text-slate-700" dir="ltr">{x.email}</span> : '—') },
    { key: 'is_active', label: t('status'), render: (x) => <ActiveBadge active={x.is_active} /> },
    canManage && { key: 'act', label: <span className="sr-only">{t('actions')}</span>, render: (x) => (
      <Button size="icon" variant="ghost" icon={Pencil} onClick={(e) => { e.stopPropagation(); setEditing(x); }} aria-label={t('supplier_edit')} title={t('supplier_edit')} />
    ) },
  ].filter(Boolean);

  return (
    <>
      <PageHeader title={t('tnav_suppliers')} actions={canManage && <Button icon={Plus} onClick={() => setEditing({})}>{t('supplier_new')}</Button>} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <SearchInput placeholder={t('search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-36" value={list.params['filter.is_active'] ?? ''} onChange={(e) => list.setParam('filter.is_active', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            <option value="1">{t('active')}</option>
            <option value="0">{t('inactive')}</option>
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={canManage ? setEditing : undefined} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <SupplierModal supplier={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
    </>
  );
}

function SupplierModal({ supplier, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(EMPTY);
  const v = form.values;
  const isNew = supplier && !supplier.id;

  useEffect(() => {
    if (!supplier) return;
    form.setErrors({});
    form.setValues(supplier.id ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, supplier[k] ?? ''])) : EMPTY);
  }, [supplier]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' ? null : x]));
    try {
      await form.submit(() => (isNew ? api.post('/suppliers', body) : api.patch(`/suppliers/${supplier.id}`, body)));
      toast.success(t('supplier_saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={!!supplier} onClose={onClose} title={isNew ? t('supplier_new') : t('supplier_edit')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required error={form.errors.name}><Input autoFocus value={v.name || ''} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('contact_person')} error={form.errors.contact_person}><Input value={v.contact_person || ''} onChange={(e) => form.set('contact_person', e.target.value)} /></Field>
        <Field label={t('phone')} error={form.errors.phone}><Input dir="ltr" value={v.phone || ''} onChange={(e) => form.set('phone', e.target.value)} /></Field>
        <Field label={t('email')} error={form.errors.email}><Input type="email" dir="ltr" value={v.email || ''} onChange={(e) => form.set('email', e.target.value)} /></Field>
        <Field label={t('address')} className="sm:col-span-2" error={form.errors.address}><Input value={v.address || ''} onChange={(e) => form.set('address', e.target.value)} /></Field>
        <Field label={t('supplies')} className="sm:col-span-2" error={form.errors.supplies}><Input value={v.supplies || ''} onChange={(e) => form.set('supplies', e.target.value)} /></Field>
        {!isNew && <Checkbox checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} />}
        <Field label={t('notes')} className="sm:col-span-2"><Textarea className="min-h-[60px]" value={v.notes || ''} onChange={(e) => form.set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

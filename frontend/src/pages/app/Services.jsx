import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useOrg } from '../../lib/org';
import { Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Switch, useToast } from '../../components/ui';
import { ActiveBadge } from '../../components/status';

const EMPTY = { code: '', name: '', category: '', price: '', duration_minutes: '30', is_active: true, commission_rate: '' };

/** Price list. Changing a price never changes invoices already issued (lines keep their own price). */
export default function Services() {
  const { t } = useI18n();
  const toast = useToast();
  const { money } = useOrg();
  const list = useList('/services', { sort: 'name' });
  const [editing, setEditing] = useState(null);

  const remove = async (s) => {
    if (!(await toast.confirm(t('service_delete_confirm'), { danger: true, confirmLabel: t('delete') }))) return;
    try {
      await api.delete(`/services/${s.id}`);
      toast.success(t('deleted'));
      list.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };

  const columns = [
    { key: 'name', label: t('name'), sortable: true, render: (s) => <div><p className="font-medium text-slate-900">{s.name}</p>{s.code && <p className="num text-xs text-slate-400">{s.code}</p>}</div> },
    { key: 'category', label: t('category'), render: (s) => s.category || '—' },
    { key: 'price', label: t('price'), sortable: true, render: (s) => <span className="num font-medium">{money(s.price)}</span> },
    { key: 'duration_minutes', label: t('duration_min'), render: (s) => <span className="num">{s.duration_minutes}</span> },
    { key: 'is_active', label: t('status'), render: (s) => <ActiveBadge active={s.is_active} /> },
    {
      key: 'actions', label: '', render: (s) => (
        <div className="flex justify-end gap-0.5">
          <Button size="icon" variant="ghost" icon={Pencil} onClick={() => setEditing(s)} title={t('edit')} aria-label={t('edit')} />
          <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => remove(s)} title={t('delete')} aria-label={t('delete')} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('tnav_services')} subtitle={t('services_hint')} actions={<Button icon={Plus} onClick={() => setEditing({})}>{t('service_new')}</Button>} />
      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-40" value={list.params['filter.is_active'] ?? ''} onChange={(e) => list.setParam('filter.is_active', e.target.value)} aria-label={t('status')}>
            <option value="">{t('status')}: {t('all')}</option>
            <option value="1">{t('active')}</option>
            <option value="0">{t('inactive')}</option>
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <ServiceModal service={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
    </>
  );
}

function ServiceModal({ service, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(EMPTY);
  const v = form.values;
  const isNew = service && !service.id;

  useEffect(() => {
    if (!service) return;
    form.setErrors({});
    form.setValues(service.id ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, service[k] ?? ''])), duration_minutes: String(service.duration_minutes) } : EMPTY);
  }, [service]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = { ...v, code: v.code || null, category: v.category || null, duration_minutes: Number(v.duration_minutes) || 30, commission_rate: v.commission_rate === '' ? null : v.commission_rate };
    try {
      await form.submit(() => (isNew ? api.post('/services', body) : api.patch(`/services/${service.id}`, body)));
      toast.success(isNew ? t('created') : t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };

  return (
    <Modal open={!!service} onClose={onClose} title={isNew ? t('service_new') : t('edit')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required className="sm:col-span-2" error={form.errors.name}><Input autoFocus value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('price')} required error={form.errors.price}><Input type="number" min="0" step="0.01" dir="ltr" value={v.price} onChange={(e) => form.set('price', e.target.value)} /></Field>
        <Field label={t('duration_min')} error={form.errors.duration_minutes}><Input type="number" min="5" max="720" step="5" dir="ltr" value={v.duration_minutes} onChange={(e) => form.set('duration_minutes', e.target.value)} /></Field>
        <Field label={t('category')} error={form.errors.category}><Input value={v.category} onChange={(e) => form.set('category', e.target.value)} /></Field>
        <Field label={t('code')} error={form.errors.code} hint={t('optional')}><Input dir="ltr" value={v.code} onChange={(e) => form.set('code', e.target.value)} /></Field>
        <Field label={t('service_commission')} error={form.errors.commission_rate} hint={t('service_commission_hint')} className="sm:col-span-2">
          <Input type="number" min="0" max="100" step="0.5" dir="ltr" className="sm:w-40" value={v.commission_rate} onChange={(e) => form.set('commission_rate', e.target.value)} />
        </Field>
        <div className="sm:col-span-2"><Switch checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} /></div>
      </div>
    </Modal>
  );
}

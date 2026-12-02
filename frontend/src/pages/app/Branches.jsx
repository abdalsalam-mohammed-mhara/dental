import { useEffect, useState } from 'react';
import { Building, MapPin, Pencil, Phone, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Button, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Switch, useToast } from '../../components/ui';
import { ActiveBadge } from '../../components/status';

export default function Branches() {
  const { t } = useI18n();
  const res = useResource('/branches');
  const [editing, setEditing] = useState(null);

  if (res.loading && !res.data) return <LoadingBlock />;
  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;

  return (
    <>
      <PageHeader title={t('tnav_branches')} subtitle={t('branches_hint')} actions={<Button icon={Plus} onClick={() => setEditing({})}>{t('branch_new')}</Button>} />
      {res.data.data.length === 0 ? <EmptyState /> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {res.data.data.map((b) => (
            <article key={b.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="rounded-lg bg-brand-50 p-2 text-brand-600"><Building className="h-4 w-4" /></span>
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-slate-900">{b.name}</h3>
                    <p className="num text-start text-xs text-slate-400">{b.code}</p>
                  </div>
                </div>
                <div className="flex gap-1">{b.is_main && <Badge tone="brand">{t('branch_main')}</Badge>}<ActiveBadge active={b.is_active} /></div>
              </div>
              <div className="mt-3 space-y-1 text-sm text-slate-600">
                {(b.city || b.address) && <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-slate-400" />{[b.city, b.address].filter(Boolean).join(' · ')}</p>}
                {b.phone && <p className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-slate-400" /><span className="num">{b.phone}</span></p>}
              </div>
              <div className="mt-auto flex justify-end pt-4"><Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(b)}>{t('edit')}</Button></div>
            </article>
          ))}
        </div>
      )}
      <BranchModal branch={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); res.reload(); }} />
    </>
  );
}

const EMPTY = { name: '', code: '', phone: '', city: '', address: '', is_active: true };

function BranchModal({ branch, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(EMPTY);
  const v = form.values;
  const isNew = branch && !branch.id;

  useEffect(() => {
    if (!branch) return;
    form.setErrors({});
    form.setValues(branch.id ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, branch[k] ?? ''])) : EMPTY);
  }, [branch]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = { ...v, phone: v.phone || null, city: v.city || null, address: v.address || null };
    try {
      await form.submit(() => (isNew ? api.post('/branches', body) : api.patch(`/branches/${branch.id}`, body)));
      toast.success(isNew ? t('created') : t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422 || !Object.keys(e.errors || {}).length) toast.apiError(e);
      else if (e.errors.plan) toast.error(e.errors.plan[0]);
    }
  };

  return (
    <Modal open={!!branch} onClose={onClose} title={isNew ? t('branch_new') : `${t('edit')}: ${branch?.name}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required error={form.errors.name}><Input autoFocus value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('code')} required error={form.errors.code}><Input dir="ltr" value={v.code} onChange={(e) => form.set('code', e.target.value.toUpperCase())} /></Field>
        <Field label={t('pf_phone')} error={form.errors.phone}><Input dir="ltr" value={v.phone} onChange={(e) => form.set('phone', e.target.value)} /></Field>
        <Field label={t('city')} error={form.errors.city}><Input value={v.city} onChange={(e) => form.set('city', e.target.value)} /></Field>
        <Field label={t('pf_address')} className="sm:col-span-2" error={form.errors.address}><Input value={v.address} onChange={(e) => form.set('address', e.target.value)} /></Field>
        {!branch?.is_main && <Switch checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} />}
      </div>
    </Modal>
  );
}

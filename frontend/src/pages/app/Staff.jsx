import { useEffect, useState } from 'react';
import { Pencil, UserPlus } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { roleName, useOrg } from '../../lib/org';
import { Badge, Button, Card, Checkbox, DataTable, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Switch, useToast } from '../../components/ui';
import { ActiveBadge } from '../../components/status';

export default function Staff() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { dateTime } = useOrg();
  const list = useList('/staff', { sort: 'name' });
  const branches = useResource('/branches');
  const [editing, setEditing] = useState(null);
  const manage = can('staff.manage');
  const label = roleName(t);

  const columns = [
    { key: 'name', label: t('name'), sortable: true, render: (u) => <div className="min-w-0"><p className="truncate font-medium text-slate-900">{u.name}</p><p className="num truncate text-start text-xs text-slate-500">{u.email}</p></div> },
    { key: 'roles', label: t('user_roles'), render: (u) => <div className="flex flex-wrap gap-1">{u.roles?.map((r) => <Badge key={r.id} tone={r.code === 'doctor' ? 'brand' : 'slate'}>{label(r)}</Badge>)}</div> },
    { key: 'branch', label: t('staff_branches'), render: (u) => (u.branches?.length
      ? <div className="flex flex-wrap gap-1">{u.branches.map((b) => <Badge key={b.id} tone={b.id === u.branch?.id ? 'brand' : 'slate'}>{b.name}</Badge>)}</div>
      : u.branch?.name || '—') },
    { key: 'phone', label: t('pf_phone'), render: (u) => <span className="num">{u.phone || '—'}</span> },
    { key: 'last_login_at', label: t('user_last_login'), sortable: true, render: (u) => <span className="num text-slate-500">{dateTime(u.last_login_at)}</span> },
    { key: 'is_active', label: t('status'), render: (u) => <ActiveBadge active={u.is_active} /> },
    manage && { key: 'actions', label: '', render: (u) => <Button size="icon" variant="ghost" icon={Pencil} onClick={(e) => { e.stopPropagation(); setEditing(u); }} title={t('edit')} aria-label={t('edit')} /> },
  ].filter(Boolean);

  return (
    <>
      <PageHeader title={t('tnav_staff')} actions={manage && <Button icon={UserPlus} onClick={() => setEditing({})}>{t('staff_new')}</Button>} />
      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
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
      {manage && <StaffModal user={editing} branches={branches.data?.data || []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />}
    </>
  );
}

const EMPTY = { name: '', email: '', username: '', phone: '', password: '', branch_id: '', branch_ids: [], locale: 'ar', is_active: true, roles: [] };

function StaffModal({ user, branches, onClose, onSaved }) {
  const { t } = useI18n();
  const { user: me } = useAuth();
  const toast = useToast();
  const roles = useResource(user ? '/roles' : null);
  const form = useForm(EMPTY);
  const v = form.values;
  const isNew = user && !user.id;
  const label = roleName(t);

  useEffect(() => {
    if (!user) return;
    form.setErrors({});
    form.setValues(user.id
      ? { ...EMPTY, ...Object.fromEntries(['name', 'email', 'username', 'phone', 'locale'].map((k) => [k, user[k] ?? ''])), branch_id: user.branch?.id ? String(user.branch.id) : '', branch_ids: (user.branches || []).map((b) => String(b.id)), is_active: user.is_active, roles: user.roles.map((r) => r.code) }
      : { ...EMPTY, branch_ids: branches.length === 1 ? [String(branches[0].id)] : [], branch_id: branches.length === 1 ? String(branches[0].id) : '' });
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!v.branch_ids.length) {
      form.setErrors({ branch_ids: t('staff_branches_required') });
      return;
    }
    const home = v.branch_ids.includes(v.branch_id) ? v.branch_id : v.branch_ids[0];
    const body = { ...v, username: v.username || null, phone: v.phone || null, branch_id: Number(home), branch_ids: v.branch_ids.map(Number) }; // the doctor's share is chosen per case on the invoice
    if (!isNew && !body.password) delete body.password;
    if (isNew) delete body.is_active;
    try {
      await form.submit(() => (isNew ? api.post('/staff', body) : api.patch(`/staff/${user.id}`, body)));
      toast.success(isNew ? t('created') : t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422 || !Object.keys(e.errors || {}).length) toast.apiError(e);
      else if (e.errors.plan) toast.error(e.errors.plan[0]);
    }
  };

  return (
    <Modal open={!!user} onClose={onClose} size="lg" title={isNew ? t('staff_new') : `${t('edit')}: ${user?.name || ''}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('name')} required error={form.errors.name}><Input autoFocus value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('email')} required error={form.errors.email} hint={t('staff_email_hint')}><Input type="email" dir="ltr" autoComplete="off" value={v.email} onChange={(e) => form.set('email', e.target.value)} /></Field>
        <Field label={t('pf_phone')} error={form.errors.phone}><Input dir="ltr" value={v.phone} onChange={(e) => form.set('phone', e.target.value)} /></Field>
        <Field label={t('username')} error={form.errors.username} hint={t('optional')}><Input dir="ltr" value={v.username} onChange={(e) => form.set('username', e.target.value)} /></Field>
        <Field label={isNew ? t('password') : t('new_password')} required={isNew} error={form.errors.password} hint={isNew ? t('staff_password_hint') : t('staff_password_keep')}>
          <Input type="password" dir="ltr" autoComplete="new-password" value={v.password} onChange={(e) => form.set('password', e.target.value)} />
        </Field>
        <Field label={t('staff_home_branch')} error={form.errors.branch_id} hint={t('staff_home_branch_hint')}>
          <Select value={v.branch_ids.includes(v.branch_id) ? v.branch_id : v.branch_ids[0] || ''} onChange={(e) => form.set('branch_id', e.target.value)} disabled={!v.branch_ids.length}>
            {!v.branch_ids.length && <option value="">—</option>}
            {branches.filter((b) => v.branch_ids.includes(String(b.id))).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
        <Field label={t('ui_language')} error={form.errors.locale}>
          <Select value={v.locale || 'ar'} onChange={(e) => form.set('locale', e.target.value)}>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </Select>
        </Field>
        {!isNew && user?.id !== me.id && <div className="flex items-end pb-2"><Switch checked={!!v.is_active} onChange={(x) => form.set('is_active', x)} label={t('active')} /></div>}
      </div>
      <div className="mt-5">
        <p className="text-sm font-medium text-slate-700">{t('staff_branches')} <span className="text-rose-500">*</span></p>
        <p className="mb-2 mt-0.5 text-xs text-slate-500">{t('staff_branches_hint')}</p>
        {(form.errors.branch_ids || form.errors['branch_ids.0']) && <p className="mb-2 text-xs text-rose-600">{form.errors.branch_ids || form.errors['branch_ids.0']}</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {branches.map((b) => {
            const id = String(b.id);
            return (
              <Checkbox key={b.id} checked={v.branch_ids.includes(id)} label={b.name} hint={[b.is_main && t('branch_main'), !b.is_active && t('inactive')].filter(Boolean).join(' · ') || undefined}
                onChange={(on) => form.set('branch_ids', on ? [...v.branch_ids, id] : v.branch_ids.filter((x) => x !== id))} />
            );
          })}
        </div>
      </div>
      <div className="mt-5">
        <p className="mb-2 text-sm font-medium text-slate-700">{t('user_roles')} <span className="text-rose-500">*</span></p>
        {form.errors.roles && <p className="mb-2 text-xs text-rose-600">{form.errors.roles}</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {roles.data?.data.map((r) => (
            <Checkbox key={r.code} checked={v.roles.includes(r.code)} label={label(r)} hint={r.description} onChange={(on) => form.set('roles', on ? [...v.roles, r.code] : v.roles.filter((x) => x !== r.code))} />
          ))}
        </div>
      </div>
    </Modal>
  );
}

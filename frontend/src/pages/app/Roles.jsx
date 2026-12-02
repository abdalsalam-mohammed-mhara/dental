import { useEffect, useMemo, useState } from 'react';
import { Lock, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { roleName } from '../../lib/org';
import { Badge, Button, Checkbox, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, useToast } from '../../components/ui';

/**
 * Roles of this organization. Only permissions of the organization's enabled modules are
 * offered (the server enforces the same list). The owner role always has everything.
 */
export default function Roles() {
  const { t } = useI18n();
  const toast = useToast();
  const res = useResource('/roles');
  const [editing, setEditing] = useState(null);
  const label = roleName(t);

  if (res.loading && !res.data) return <LoadingBlock />;
  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  const { data: roles, available_permissions: perms } = res.data;

  const remove = async (r) => {
    if (!(await toast.confirm(t('role_delete_confirm'), { danger: true, confirmLabel: t('delete') }))) return;
    try {
      await api.delete(`/roles/${r.id}`);
      toast.success(t('deleted'));
      res.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };

  return (
    <>
      <PageHeader title={t('tnav_roles')} subtitle={t('roles_hint')} actions={<Button icon={Plus} onClick={() => setEditing({})}>{t('role_new')}</Button>} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => (
          <article key={r.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-slate-900">{label(r)}</h3>
                {r.description && <p className="mt-0.5 text-sm text-slate-500">{r.description}</p>}
              </div>
              {r.is_system ? <Badge tone="slate">{t('role_system')}</Badge> : <Badge tone="violet">{t('role_custom')}</Badge>}
            </div>
            <p className="mt-3 text-sm text-slate-600">
              {r.code === 'org_owner' ? t('role_all_perms') : t('role_perm_count', { n: r.permissions.length })}
            </p>
            <div className="mt-auto flex items-center justify-between gap-2 pt-4">
              <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Users className="h-3.5 w-3.5" />{t('role_users', { n: r.users_count })}</span>
              {r.code === 'org_owner' ? (
                <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Lock className="h-3.5 w-3.5" />{t('role_locked')}</span>
              ) : (
                <div className="flex gap-1">
                  <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(r)}>{t('edit')}</Button>
                  {!r.is_system && <Button size="icon" variant="danger-ghost" icon={Trash2} disabled={r.users_count > 0} title={r.users_count > 0 ? t('role_in_use') : t('delete')} aria-label={t('delete')} onClick={() => remove(r)} />}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      <RoleModal role={editing} perms={perms} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); res.reload(); }} />
    </>
  );
}

function RoleModal({ role, perms, onClose, onSaved }) {
  const { t, ln } = useI18n();
  const toast = useToast();
  const form = useForm({ code: '', name: '', description: '', permissions: [] });
  const v = form.values;
  const isNew = role && !role.id;
  const groups = useMemo(() => perms.reduce((m, p) => ({ ...m, [p.module_code]: [...(m[p.module_code] || []), p] }), {}), [perms]);

  useEffect(() => {
    if (!role) return;
    form.setErrors({});
    form.setValues(role.id ? { code: role.code, name: role.is_system ? roleName(t)(role) : role.name, description: role.description || '', permissions: [...role.permissions] } : { code: '', name: '', description: '', permissions: [] });
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (code, on) => form.set('permissions', on ? [...v.permissions, code] : v.permissions.filter((x) => x !== code));
  const toggleGroup = (codes, on) => form.set('permissions', on ? [...new Set([...v.permissions, ...codes])] : v.permissions.filter((x) => !codes.includes(x)));

  const submit = async () => {
    // Built-in roles keep their name (it is shown translated); only their permissions change.
    const body = { description: v.description || null, permissions: v.permissions };
    if (!role.is_system) body.name = v.name;
    if (isNew) body.code = v.code;
    try {
      await form.submit(() => (isNew ? api.post('/roles', body) : api.patch(`/roles/${role.id}`, body)));
      toast.success(isNew ? t('created') : t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422 || !Object.keys(e.errors || {}).length) toast.apiError(e);
    }
  };

  return (
    <Modal open={!!role} onClose={onClose} size="xl" title={isNew ? t('role_new') : `${t('edit')}: ${v.name}`} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t('name')} required error={form.errors.name}><Input autoFocus disabled={role?.is_system} value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        {isNew && <Field label={t('code')} required error={form.errors.code} hint={t('role_code_hint')}><Input dir="ltr" value={v.code} onChange={(e) => form.set('code', e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'))} /></Field>}
        <Field label={t('description')} className={isNew ? '' : 'sm:col-span-2'} error={form.errors.description}><Input value={v.description} onChange={(e) => form.set('description', e.target.value)} /></Field>
      </div>
      {form.errors.permissions && <p className="mt-3 text-xs text-rose-600">{form.errors.permissions}</p>}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        {Object.entries(groups).map(([mod, list]) => {
          const codes = list.map((p) => p.code);
          const all = codes.every((c) => v.permissions.includes(c));
          return (
            <fieldset key={mod} className="rounded-xl border border-slate-200 p-3">
              <legend className="px-1">
                <Checkbox checked={all} onChange={(on) => toggleGroup(codes, on)} label={<span className="font-semibold text-slate-800">{t(`mod_${mod}`)}</span>} />
              </legend>
              <div className="space-y-1.5">
                {list.map((p) => <Checkbox key={p.code} checked={v.permissions.includes(p.code)} onChange={(on) => toggle(p.code, on)} label={ln(p)} />)}
              </div>
            </fieldset>
          );
        })}
      </div>
    </Modal>
  );
}

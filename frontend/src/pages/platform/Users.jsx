import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { KeyRound, LogOut, Plus, ShieldOff, UserCheck, UserX } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Tabs, useToast } from '../../components/ui';
import { ActiveBadge } from '../../components/status';

function RowMenu({ user, onChanged }) {
  const { t } = useI18n();
  const { user: me } = useAuth();
  const toast = useToast();
  const run = async (fn) => {
    try {
      await fn();
      onChanged();
    } catch (e) {
      toast.apiError(e);
    }
  };

  const toggleActive = () =>
    run(async () => {
      if (user.is_active && !(await toast.confirm(t('user_disable_confirm'), { danger: true, confirmLabel: t('user_disable') }))) return;
      await api.patch(`/platform/users/${user.id}/active`, { is_active: !user.is_active });
      toast.success(t('saved'));
    });
  const reset = () =>
    run(async () => {
      const res = await api.post(`/platform/users/${user.id}/password-reset`);
      res.sent ? toast.success(t('user_reset_sent')) : toast.error(res.message);
    });
  const resetTwoFactor = () =>
    run(async () => {
      if (!(await toast.confirm(t('tfa_reset_confirm'), { danger: true, confirmLabel: t('tfa_reset') }))) return;
      await api.post(`/platform/users/${user.id}/reset-two-factor`);
      toast.success(t('saved'));
    });
  const revoke = () =>
    run(async () => {
      const res = await api.post(`/platform/users/${user.id}/revoke-sessions`);
      toast.success(t('user_revoked', { n: res.revoked }));
    });

  // Inline icon buttons (a dropdown would be clipped by the table's horizontal scroll container).
  return (
    <div className="flex items-center justify-end gap-0.5">
      {user.id !== me.id && (
        <Button
          size="icon"
          variant={user.is_active ? 'danger-ghost' : 'ghost'}
          icon={user.is_active ? UserX : UserCheck}
          title={user.is_active ? t('user_disable') : t('user_enable')}
          aria-label={user.is_active ? t('user_disable') : t('user_enable')}
          onClick={toggleActive}
        />
      )}
      {user.two_factor_enabled && user.id !== me.id && <Button size="icon" variant="danger-ghost" icon={ShieldOff} title={t('tfa_reset')} aria-label={t('tfa_reset')} onClick={resetTwoFactor} />}
      <Button size="icon" variant="ghost" icon={KeyRound} title={t('user_reset')} aria-label={t('user_reset')} onClick={reset} />
      <Button size="icon" variant="ghost" icon={LogOut} title={t('user_revoke')} aria-label={t('user_revoke')} onClick={revoke} />
    </div>
  );
}

export default function Users() {
  const { t, fmtDate } = useI18n();
  const [tab, setTab] = useState('users');
  const [creating, setCreating] = useState(false);
  const list = useList('/platform/users', { sort: '-created_at' });

  const roleLabel = (r) => (['super_admin', 'platform_support', 'platform_finance'].includes(r.code) ? t(`role_${r.code}`) : r.name);
  const columns = [
    {
      key: 'name',
      label: t('name'),
      sortable: true,
      render: (u) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">{u.name}</p>
          <p className="num truncate text-start text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    { key: 'user_type', label: t('user_type'), render: (u) => <Badge tone={u.user_type === 'platform' ? 'violet' : u.user_type === 'patient' ? 'blue' : 'slate'}>{t(`type_${u.user_type}`)}</Badge> },
    { key: 'org', label: t('user_org'), render: (u) => (u.organization ? <Link className="text-brand-700 hover:underline" to={`/platform/organizations/${u.organization.id}`}>{u.organization.name}</Link> : '—') },
    { key: 'roles', label: t('user_roles'), render: (u) => <div className="flex flex-wrap gap-1">{u.roles?.map((r) => <Badge key={r.id}>{roleLabel(r)}</Badge>)}</div> },
    { key: 'last_login_at', label: t('user_last_login'), sortable: true, render: (u) => <span className="num text-slate-500">{fmtDate(u.last_login_at, true)}</span> },
    { key: 'is_active', label: t('status'), render: (u) => <ActiveBadge active={u.is_active} /> },
    { key: 'actions', label: '', render: (u) => <RowMenu user={u} onChanged={list.reload} /> },
  ];

  return (
    <>
      <PageHeader title={t('nav_users')} actions={<Button icon={Plus} onClick={() => setCreating(true)}>{t('user_new_platform')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'users', label: t('nav_users') }, { value: 'logins', label: t('login_activity') }]} />
      {tab === 'users' ? (
        <Card>
          <div className="mb-4 flex flex-col gap-2 sm:flex-row">
            <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} />
            <Select className="sm:w-48" value={list.params['filter.user_type'] || ''} onChange={(e) => list.setParam('filter.user_type', e.target.value)}>
              <option value="">{t('user_type')}: {t('all')}</option>
              {['platform', 'staff', 'patient'].map((x) => <option key={x} value={x}>{t(`type_${x}`)}</option>)}
            </Select>
            <Select className="sm:w-40" value={list.params['filter.is_active'] ?? ''} onChange={(e) => list.setParam('filter.is_active', e.target.value)}>
              <option value="">{t('status')}: {t('all')}</option>
              <option value="1">{t('active')}</option>
              <option value="0">{t('inactive')}</option>
            </Select>
          </div>
          <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} />
          <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
        </Card>
      ) : (
        <LoginActivity />
      )}
      <CreatePlatformUser open={creating} onClose={() => setCreating(false)} onDone={() => { setCreating(false); list.reload(); }} />
    </>
  );
}

function LoginActivity() {
  const { t, fmtDate } = useI18n();
  const [params, setParams] = useState({ page: 1, search: '', successful: '' });
  const [state, setState] = useState({ rows: [], meta: null, loading: true, error: null });

  // Separate from the URL-driven list so the two tabs keep independent filters.
  const load = async (p) => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const res = await api.get('/platform/login-activity', { page: p.page, search: p.search, sort: '-created_at', filter: { successful: p.successful } });
      setState({ rows: res.data, meta: res, loading: false, error: null });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  };
  const update = (patch) => {
    const next = { ...params, page: 1, ...patch };
    setParams(next);
    load(next);
  };
  useEffect(() => {
    load(params);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Card>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchInput value={params.search} onChange={(v) => update({ search: v })} />
        <Select className="sm:w-40" value={params.successful} onChange={(e) => update({ successful: e.target.value })}>
          <option value="">{t('status')}: {t('all')}</option>
          <option value="1">{t('login_success')}</option>
          <option value="0">{t('login_failed')}</option>
        </Select>
      </div>
      <DataTable
        rows={state.rows}
        loading={state.loading}
        error={state.error}
        columns={[
          { key: 'created_at', label: t('date'), render: (r) => <span className="num">{fmtDate(r.created_at, true)}</span> },
          { key: 'email', label: t('email'), render: (r) => <span className="num">{r.email}</span> },
          { key: 'successful', label: t('status'), render: (r) => <Badge tone={r.successful ? 'green' : 'red'}>{r.successful ? t('login_success') : t('login_failed')}</Badge> },
          { key: 'ip_address', label: t('ip'), render: (r) => <span className="num text-slate-500">{r.ip_address}</span> },
          { key: 'user_agent', label: 'User agent', className: 'max-w-xs', render: (r) => <span className="block truncate text-xs text-slate-500" title={r.user_agent}>{r.user_agent}</span> },
        ]}
      />
      <Pagination meta={state.meta} onPage={(page) => update({ page })} />
    </Card>
  );
}

function CreatePlatformUser({ open, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({ name: '', email: '', password: '', role: 'platform_support' });
  const v = form.values;
  const submit = () =>
    form
      .submit((vals) => api.post('/platform/users', vals))
      .then(() => {
        toast.success(t('created'));
        form.reset();
        onDone();
      })
      .catch((e) => e.status !== 422 && toast.apiError(e));

  return (
    <Modal open={open} onClose={onClose} title={t('user_new_platform')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('create')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('name')} required error={form.errors.name}><Input value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
        <Field label={t('email')} required error={form.errors.email}><Input type="email" dir="ltr" autoComplete="off" value={v.email} onChange={(e) => form.set('email', e.target.value)} /></Field>
        <Field label={t('password')} required error={form.errors.password} hint={t('platform_password_hint')}>
          <Input type="password" dir="ltr" autoComplete="new-password" value={v.password} onChange={(e) => form.set('password', e.target.value)} />
        </Field>
        <Field label={t('user_roles')} error={form.errors.role}>
          <Select value={v.role} onChange={(e) => form.set('role', e.target.value)}>
            {['platform_support', 'platform_finance', 'super_admin'].map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

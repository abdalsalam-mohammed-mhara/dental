import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { HeartPulse, Languages } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useForm } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Button, Field, Input, LoadingBlock, errorMessage } from '../../components/ui';

/** Public page opened from the one-time link the clinic sends: the patient picks a password. */
export default function Activate() {
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const { t, toggle } = useI18n();
  const { status, context, activatePortal } = useAuth();
  const [invite, setInvite] = useState({ loading: !!token, data: null, error: null });
  const form = useForm({ password: '', password_confirmation: '' });
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!token) return;
    api.get('/auth/portal/invite', { token })
      .then((r) => setInvite({ loading: false, data: r.data, error: null }))
      .catch((e) => setInvite({ loading: false, data: null, error: e }));
  }, [token]);

  if (status === 'ready' && context?.account_type === 'patient') return <Navigate to="/portal" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await form.submit((v) => activatePortal(token, v.password, v.password_confirmation));
    } catch (err) {
      setError(err.field?.('token') || (err?.status === 422 ? null : errorMessage(err, t)));
    }
  };

  const problem = !token ? t('pt_activate_missing') : invite.error ? (invite.error.status === 404 ? t('pt_activate_invalid') : errorMessage(invite.error, t)) : null;

  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <div className="flex justify-end p-4">
        <button onClick={toggle} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"><Languages className="h-4 w-4" /> {t('language')}</button>
      </div>
      <div className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-brand-500/30 animate-glow"><HeartPulse className="h-6 w-6" /></div>
          <h1 className="text-xl font-bold text-slate-900">{t('pt_activate_title')}</h1>
          {invite.loading ? <LoadingBlock /> : problem ? (
            <>
              <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">{problem}</p>
              <Link to="/login" className="mt-4 inline-block text-sm text-brand-700 hover:underline">{t('pt_to_login')}</Link>
            </>
          ) : (
            <form onSubmit={submit}>
              <p className="mt-1 text-sm text-slate-500">{t('pt_activate_sub', { org: invite.data.organization })}</p>
              <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <p className="font-medium text-slate-800">{invite.data.name}</p>
                <p className="num text-slate-500">{invite.data.email}</p>
              </div>
              {error && <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">{error}</p>}
              <div className="mt-5 space-y-4">
                <Field label={t('pt_new_password')} error={form.errors.password} hint={t('pt_password_hint')}>
                  <Input type="password" autoComplete="new-password" minLength={8} required autoFocus value={form.values.password} onChange={(e) => form.set('password', e.target.value)} />
                </Field>
                <Field label={t('pt_confirm_password')}>
                  <Input type="password" autoComplete="new-password" minLength={8} required value={form.values.password_confirmation} onChange={(e) => form.set('password_confirmation', e.target.value)} />
                </Field>
              </div>
              <Button type="submit" className="mt-6 w-full" loading={form.submitting}>{t('pt_activate_btn')}</Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

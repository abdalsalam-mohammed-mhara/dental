import { useState } from 'react';
import { Navigate } from 'react-router';
import { Languages, ShieldCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { Button, Checkbox, Field, Input, errorMessage } from '../components/ui';

export default function Login() {
  const { status, context, login } = useAuth();
  const { t, toggle } = useI18n();
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (status === 'ready') return <Navigate to={{ platform: '/platform', patient: '/portal' }[context?.account_type] || '/app'} replace />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(form.email, form.password, form.remember);
    } catch (err) {
      setError(err.field?.('email') || errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full">
      <div className="relative hidden flex-1 overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-teal-500 lg:block">
        <div className="absolute -start-24 -top-24 h-96 w-96 rounded-full bg-white/10" />
        <div className="absolute -bottom-32 -end-16 h-[28rem] w-[28rem] rounded-full bg-white/5" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <ShieldCheck className="mb-6 h-12 w-12 opacity-90" />
          <h2 className="text-3xl font-bold leading-snug">{t('app_name')}</h2>
          <p className="mt-3 max-w-md text-white/80">{t('login_tagline')}</p>
        </div>
      </div>

      <div className="flex flex-1 flex-col">
        <div className="flex justify-end p-4">
          <button onClick={toggle} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
            <Languages className="h-4 w-4" /> {t('language')}
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <form onSubmit={onSubmit} className="w-full max-w-sm">
            <div className="mb-8 lg:hidden">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white"><ShieldCheck className="h-6 w-6" /></div>
              <p className="font-semibold text-slate-500">{t('app_name')}</p>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">{t('login_title')}</h1>
            <p className="mt-1 text-sm text-slate-500">{t('login_sub')}</p>

            {error && <div className="mt-5 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}

            <div className="mt-6 space-y-4">
              <Field label={t('email')}>
                <Input type="email" autoComplete="username" dir="ltr" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label={t('password')}>
                <Input type="password" autoComplete="current-password" dir="ltr" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </Field>
              <Checkbox checked={form.remember} onChange={(v) => setForm({ ...form, remember: v })} label={t('remember_me')} />
              <Button type="submit" className="w-full" loading={busy}>{t('sign_in')}</Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

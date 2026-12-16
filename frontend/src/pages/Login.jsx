import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { Activity, CalendarCheck, HeartPulse, Languages, Pill, Stethoscope, Syringe } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { Button, Checkbox, Field, Input, errorMessage } from '../components/ui';

export default function Login() {
  const { status, context, login, verifyCode } = useAuth();
  const { t, toggle } = useI18n();
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(null); // { challenge } once the password was right and a code is needed
  const [code, setCode] = useState('');

  if (status === 'ready') return <Navigate to={{ platform: '/platform', patient: '/portal' }[context?.account_type] || '/app'} replace />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (step) await verifyCode(step.challenge, code, form.remember);
      else {
        const res = await login(form.email, form.password, form.remember);
        if (res.two_factor) setStep({ challenge: res.challenge });
      }
    } catch (err) {
      if (err.field?.('challenge')) setStep(null); // took too long: back to the password
      setCode('');
      setError(err.field?.('challenge') || err.field?.('code') || err.field?.('email') || errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full">
      <div className="relative hidden flex-1 overflow-hidden bg-gradient-to-br from-brand-700 via-brand-500 to-amber-400 lg:block">
        <div className="absolute -start-24 -top-24 h-96 w-96 rounded-full bg-white/10" />
        <div className="absolute -bottom-32 -end-16 h-[28rem] w-[28rem] rounded-full bg-white/5" />
        {/* Decorative floating medical icons */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-white/25">
          <Stethoscope className="absolute start-[12%] top-[14%] h-16 w-16 animate-float" />
          <Pill className="absolute end-[16%] top-[22%] h-12 w-12 animate-float-slow [animation-delay:-2s]" />
          <Syringe className="absolute start-[58%] top-[42%] h-10 w-10 animate-float [animation-delay:-3s]" />
          <CalendarCheck className="absolute end-[30%] top-[8%] h-9 w-9 animate-float-slow [animation-delay:-5s]" />
          <Activity className="absolute start-[30%] top-[34%] h-11 w-11 animate-float-slow [animation-delay:-1s]" />
        </div>
        <div className="relative flex h-full flex-col justify-end p-12 text-white animate-page">
          <span className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur animate-glow">
            <HeartPulse className="h-9 w-9" />
          </span>
          <h2 className="text-3xl font-bold leading-snug">{t('app_name')}</h2>
          <p className="mt-3 max-w-md text-white/85">{t('login_tagline')}</p>
        </div>
      </div>

      <div className="flex flex-1 flex-col">
        <div className="flex justify-end p-4">
          <button onClick={toggle} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
            <Languages className="h-4 w-4" /> {t('language')}
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <form onSubmit={onSubmit} className="w-full max-w-sm animate-page">
            <div className="mb-8 lg:hidden">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-brand-500/30"><HeartPulse className="h-6 w-6" /></div>
              <p className="font-semibold text-slate-500">{t('app_name')}</p>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">{t(step ? 'tfa_login_title' : 'login_title')}</h1>
            <p className="mt-1 text-sm text-slate-500">{t(step ? 'tfa_code_hint' : 'login_sub')}</p>

            {error && <div className="mt-5 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}

            {step ? (
              <div className="mt-6 space-y-4">
                <Field label={t('tfa_code')}>
                  <Input autoFocus required dir="ltr" autoComplete="one-time-code" maxLength={20} className="text-center text-lg tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} />
                </Field>
                <Button type="submit" className="w-full" loading={busy}>{t('sign_in')}</Button>
                <button type="button" className="text-sm text-brand-700 hover:underline" onClick={() => { setStep(null); setCode(''); setError(null); }}>{t('tfa_login_back')}</button>
              </div>
            ) : (
            <div className="mt-6 space-y-4">
              <Field label={t('email')}>
                <Input type="email" autoComplete="username" dir="ltr" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label={t('password')}>
                <Input type="password" autoComplete="current-password" dir="ltr" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Checkbox checked={form.remember} onChange={(v) => setForm({ ...form, remember: v })} label={t('remember_me')} />
                <Link to="/forgot-password" className="text-sm text-brand-700 hover:underline">{t('fp_link')}</Link>
              </div>
              <Button type="submit" className="w-full" loading={busy}>{t('sign_in')}</Button>
            </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

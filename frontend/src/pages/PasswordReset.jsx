import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { HeartPulse, Languages } from 'lucide-react';
import { api } from '../lib/api';
import { useForm } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { Button, Field, Input, errorMessage } from '../components/ui';

function Frame({ title, sub, children }) {
  const { t, toggle } = useI18n();
  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <div className="flex justify-end p-4">
        <button onClick={toggle} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"><Languages className="h-4 w-4" /> {t('language')}</button>
      </div>
      <div className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-brand-500/30"><HeartPulse className="h-6 w-6" /></div>
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          {sub && <p className="mt-1 text-sm leading-6 text-slate-500">{sub}</p>}
          {children}
          <Link to="/login" className="mt-5 inline-block text-sm text-brand-700 hover:underline">{t('tfa_login_back')}</Link>
        </div>
      </div>
    </div>
  );
}

const Notice = ({ bad, children }) => <p role="status" className={`mt-4 rounded-lg px-3 py-2.5 text-sm ring-1 ${bad ? 'bg-rose-50 text-rose-700 ring-rose-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'}`}>{children}</p>;

export function ForgotPassword() {
  const { t } = useI18n();
  const form = useForm({ email: '' });
  const [result, setResult] = useState(null); // { message, bad }
  const submit = async (e) => {
    e.preventDefault();
    setResult(null);
    try {
      setResult({ message: (await form.submit((v) => api.post('/auth/forgot-password', v))).message });
    } catch (err) {
      setResult({ bad: true, message: err.field?.('email') || errorMessage(err, t) });
    }
  };
  return (
    <Frame title={t('fp_title')} sub={t('fp_sub')}>
      {result && <Notice bad={result.bad}>{result.message}</Notice>}
      {(!result || result.bad) && (
        <form onSubmit={submit} className="mt-5 space-y-4">
          <Field label={t('email')}><Input type="email" dir="ltr" autoComplete="username" required autoFocus value={form.values.email} onChange={(e) => form.set('email', e.target.value)} /></Field>
          <Button type="submit" className="w-full" loading={form.submitting}>{t('fp_send')}</Button>
        </form>
      )}
    </Frame>
  );
}

/** Opened from the link in the email: /reset-password?token=…&email=… */
export function ResetPassword() {
  const { t } = useI18n();
  const [sp] = useSearchParams();
  const form = useForm({ password: '', password_confirmation: '' });
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await form.submit((v) => api.post('/auth/reset-password', { ...v, token: sp.get('token') || '', email: sp.get('email') || '' }));
      setDone(true);
    } catch (err) {
      setError(err.field?.('email') || err.field?.('token') || (err.field?.('password') ? null : errorMessage(err, t)));
    }
  };
  return (
    <Frame title={t('rp_title')} sub={<span className="num">{sp.get('email')}</span>}>
      {error && <Notice bad>{error}</Notice>}
      {done ? <Notice>{t('rp_done')}</Notice> : (
        <form onSubmit={submit} className="mt-5 space-y-4">
          <Field label={t('acc_new')} error={form.errors.password} hint={t('acc_min_8')}><Input type="password" autoComplete="new-password" required autoFocus value={form.values.password} onChange={(e) => form.set('password', e.target.value)} /></Field>
          <Field label={t('acc_confirm')}><Input type="password" autoComplete="new-password" required value={form.values.password_confirmation} onChange={(e) => form.set('password_confirmation', e.target.value)} /></Field>
          <Button type="submit" className="w-full" loading={form.submitting}>{t('save')}</Button>
        </form>
      )}
    </Frame>
  );
}

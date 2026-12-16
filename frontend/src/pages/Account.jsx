import { useEffect, useState } from 'react';
import { Copy, LogOut, ShieldCheck, ShieldOff, UserCog } from 'lucide-react';
import QRCode from 'qrcode';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useForm, useResource } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { Badge, Button, Card, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, useToast } from '../components/ui';

/** The signed-in person's own security. Same page for the platform, clinic staff and patients. */
export default function Account() {
  const { t } = useI18n();
  const { user } = useAuth();
  return (
    <>
      <PageHeader title={t('acc_security')} icon={UserCog} subtitle={<span>{user?.name} · <span className="num">{user?.email}</span></span>} />
      <AccountSecurity />
    </>
  );
}

export function AccountSecurity() {
  const [version, setVersion] = useState(0);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <TwoFactorCard />
      <PasswordCard onChanged={() => setVersion((v) => v + 1)} />
      <SessionsCard version={version} />
    </div>
  );
}

function PasswordCard({ onChanged }) {
  const { t } = useI18n();
  const { context } = useAuth();
  const toast = useToast();
  const form = useForm({ current_password: '', password: '', password_confirmation: '' });
  const save = async (e) => {
    e.preventDefault();
    try {
      await form.submit((v) => api.post('/account/password', v));
      toast.success(t('acc_changed'));
      form.reset();
      onChanged();
    } catch (err) {
      if (err?.status !== 422) toast.apiError(err);
    }
  };
  const input = (key, label, auto, hint) => (
    <Field label={t(label)} error={form.errors[key]} hint={hint}><Input type="password" autoComplete={auto} required value={form.values[key]} onChange={(e) => form.set(key, e.target.value)} /></Field>
  );
  return (
    <Card title={t('acc_password')}>
      <form onSubmit={save} className="space-y-4">
        {input('current_password', 'acc_current', 'current-password')}
        {input('password', 'acc_new', 'new-password', t(context?.account_type === 'platform' ? 'acc_min_12' : 'acc_min_8'))}
        {input('password_confirmation', 'acc_confirm', 'new-password')}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={form.submitting}>{t('save')}</Button>
          <span className="text-xs text-slate-500">{t('acc_password_hint')}</span>
        </div>
      </form>
    </Card>
  );
}

function TwoFactorCard() {
  const { t } = useI18n();
  const toast = useToast();
  const res = useResource('/account/two-factor');
  const [ask, setAsk] = useState(null); // 'setup' | 'disable' | 'recovery-codes'
  const [setup, setSetup] = useState(null); // { secret, uri }
  const [codes, setCodes] = useState(null);
  const s = res.data?.data;

  const confirmed = async (password) => {
    const out = await api.post(`/account/two-factor/${ask}`, { password });
    if (ask === 'setup') setSetup(out.data);
    else if (ask === 'recovery-codes') setCodes(out.data.recovery_codes);
    else toast.success(out.message);
    setAsk(null);
    res.reload();
  };

  return (
    <Card title={t('tfa_title')} actions={s && <Badge tone={s.enabled ? 'green' : 'slate'}>{t(s.enabled ? 'tfa_on' : 'tfa_off')}</Badge>}>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !s ? <LoadingBlock /> : (
        <div className="space-y-4">
          <p className="text-sm leading-6 text-slate-600">{t('tfa_hint')}</p>
          {s.enabled ? (
            <>
              <p className="text-sm text-slate-600">{t('tfa_recovery')} — {t('tfa_recovery_left', { n: s.recovery_codes_left })}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setAsk('recovery-codes')}>{t('tfa_recovery_new')}</Button>
                <Button variant="danger-ghost" size="sm" icon={ShieldOff} onClick={() => setAsk('disable')}>{t('tfa_disable')}</Button>
              </div>
            </>
          ) : <Button icon={ShieldCheck} onClick={() => setAsk('setup')}>{t('tfa_enable')}</Button>}
        </div>
      )}
      <PasswordPrompt open={!!ask} danger={ask === 'disable'} onClose={() => setAsk(null)} onConfirm={confirmed} />
      <SetupModal setup={setup} onClose={() => setSetup(null)} onDone={(list) => { setSetup(null); setCodes(list); res.reload(); }} />
      <CodesModal codes={codes} onClose={() => setCodes(null)} />
    </Card>
  );
}

function PasswordPrompt({ open, danger, onClose, onConfirm }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({ password: '' });
  const go = async (e) => {
    e.preventDefault();
    try {
      await form.submit((v) => onConfirm(v.password));
      form.reset();
    } catch (err) {
      if (!err.errors?.password) toast.apiError(err);
    }
  };
  return (
    <Modal open={open} onClose={() => { form.reset(); onClose(); }} size="sm" title={t('tfa_password')}>
      <form onSubmit={go} className="space-y-4">
        <Field label={t('password')} error={form.errors.password}><Input type="password" autoFocus required autoComplete="current-password" value={form.values.password} onChange={(e) => form.set('password', e.target.value)} /></Field>
        <Button type="submit" variant={danger ? 'danger' : 'primary'} className="w-full" loading={form.submitting}>{t('confirm')}</Button>
      </form>
    </Modal>
  );
}

function SetupModal({ setup, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({ code: '' });
  const [qr, setQr] = useState(null);
  useEffect(() => {
    if (!setup) return setQr(null);
    QRCode.toDataURL(setup.uri, { width: 220, margin: 1 }).then(setQr).catch(() => setQr(null));
  }, [setup]);
  const go = async (e) => {
    e.preventDefault();
    try {
      const out = await form.submit((v) => api.post('/account/two-factor/confirm', v));
      form.reset();
      onDone(out.data.recovery_codes);
    } catch (err) {
      if (!err.errors?.code) toast.apiError(err);
    }
  };
  return (
    <Modal open={!!setup} onClose={onClose} size="sm" title={t('tfa_title')}>
      <form onSubmit={go} className="space-y-4">
        <p className="text-sm leading-6 text-slate-600">{t('tfa_scan')}</p>
        {qr && <img src={qr} alt="QR" className="mx-auto h-[220px] w-[220px] rounded-lg border border-slate-200" />}
        <div className="text-center text-xs text-slate-500">{t('tfa_manual')}<p className="num mt-1 select-all break-all text-center font-mono text-sm font-semibold text-slate-800">{setup?.secret}</p></div>
        <Field label={t('tfa_code')} error={form.errors.code}><Input dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className="text-center text-lg tracking-widest" value={form.values.code} onChange={(e) => form.set('code', e.target.value)} /></Field>
        <Button type="submit" className="w-full" loading={form.submitting}>{t('tfa_enable')}</Button>
      </form>
    </Modal>
  );
}

function CodesModal({ codes, onClose }) {
  const { t } = useI18n();
  const toast = useToast();
  const copy = () => navigator.clipboard.writeText(codes.join('\n')).then(() => toast.success(t('copied'))).catch(() => {});
  return (
    <Modal open={!!codes} onClose={onClose} size="sm" title={t('tfa_recovery')}
      footer={<><Button variant="secondary" icon={Copy} onClick={copy}>{t('copy_all')}</Button><Button onClick={onClose}>{t('tfa_saved')}</Button></>}>
      <p className="mb-3 text-sm leading-6 text-slate-600">{t('tfa_recovery_hint')}</p>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-center font-mono text-sm" dir="ltr">{codes?.map((c) => <li key={c}>{c}</li>)}</ul>
    </Modal>
  );
}

function SessionsCard({ version }) {
  const { t, fmtDate } = useI18n();
  const toast = useToast();
  const res = useResource('/account/sessions', { _v: version });
  const revoke = async (s) => {
    try {
      await api.delete(`/account/sessions/${s.id}`);
      res.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };
  return (
    <Card title={t('ses_title')} className="lg:col-span-2">
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : (
        <ul className="-my-3 divide-y divide-slate-100">
          {res.data.data.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="font-medium text-slate-800">{s.name}</span>
              {s.current && <Badge tone="green">{t('ses_current')}</Badge>}
              <span className="flex-1 text-slate-500">{t('ses_last')}: <span className="num">{fmtDate(s.last_used_at || s.created_at, true)}</span></span>
              {!s.current && <Button size="sm" variant="danger-ghost" icon={LogOut} onClick={() => revoke(s)}>{t('ses_revoke')}</Button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

import { useState } from 'react';
import { Copy, KeyRound, Send, ShieldOff } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useOrg } from '../../lib/org';
import { Badge, Button, Card, Field, Input, Spinner, useToast } from '../../components/ui';

/**
 * Staff card on the patient file: invite the patient to the patient portal with a one-time
 * activation link (shown once, only its hash is stored), see the account state, revoke access.
 */
export default function PatientPortalCard({ patient }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { dateTime } = useOrg();
  const toast = useToast();
  const res = useResource(`/patients/${patient.id}/portal`);
  const [email, setEmail] = useState(null); // null = untouched (falls back to the account / file email)
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const manage = can('patients.update');

  if (res.loading && !res.data) return <Card title={t('portal_title')}><Spinner /></Card>;
  if (res.error) return null;
  const s = res.data.data;
  const value = email ?? s.email ?? patient.email ?? '';

  const invite = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post(`/patients/${patient.id}/portal/invite`, { email: value });
      const { token, ...state } = r.data;
      setLink({ url: `${window.location.origin}/portal/activate?token=${encodeURIComponent(token)}`, expires: state.invite_expires_at });
      res.setData({ data: state });
    } catch (e) {
      if (e?.status === 422) setError(e.field?.('email'));
      else toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!(await toast.confirm(t('portal_revoke_confirm'), { danger: true, confirmLabel: t('portal_revoke') }))) return;
    try {
      const r = await api.post(`/patients/${patient.id}/portal/revoke`);
      res.setData(r);
      setLink(null);
      toast.success(t('portal_revoked'));
    } catch (e) {
      toast.apiError(e);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success(t('portal_copied'));
    } catch {
      /* clipboard may be blocked; the link stays selectable */
    }
  };

  const state = !s.has_account ? null : s.is_active ? ['green', 'portal_state_active'] : s.activated ? ['red', 'portal_state_off'] : ['amber', 'portal_state_pending'];

  return (
    <Card title={<span className="inline-flex items-center gap-2"><KeyRound className="h-4 w-4 text-brand-600" />{t('portal_title')}</span>} actions={state && <Badge tone={state[0]}>{t(state[1])}</Badge>}>
      {!s.has_account && <p className="text-sm text-slate-600">{t('portal_none')}</p>}
      {s.has_account && (
        <div className="space-y-1 text-sm text-slate-600">
          <p className="num">{s.email}</p>
          {s.last_login_at && <p>{t('portal_last_login')}: <span className="num">{dateTime(s.last_login_at)}</span></p>}
          {s.invite_expires_at && !link && <p>{t('portal_invite_expires')}: <span className="num">{dateTime(s.invite_expires_at)}</span></p>}
        </div>
      )}
      <p className="mt-2 text-xs leading-5 text-slate-500">{t('portal_hint')}</p>

      {link && (
        <div className="mt-3 rounded-lg border border-brand-200 bg-brand-50/60 p-3">
          <p className="text-xs font-medium text-brand-800">{t('portal_link_title')}</p>
          <input readOnly value={link.url} onFocus={(e) => e.target.select()} dir="ltr" className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-700" />
          <p className="mt-1.5 text-xs text-slate-600">{t('portal_link_hint', { date: dateTime(link.expires) })}</p>
          <Button size="sm" variant="secondary" icon={Copy} className="mt-2" onClick={copy}>{t('portal_copy')}</Button>
        </div>
      )}

      {manage && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <Field label={t('portal_email')} error={error}>
            <Input type="email" dir="ltr" value={value} invalid={!!error} onChange={(e) => { setEmail(e.target.value); setError(null); }} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={Send} loading={busy} disabled={!value} onClick={invite}>{s.has_account ? t('portal_reinvite') : t('portal_invite')}</Button>
            {s.has_account && s.is_active && <Button size="sm" variant="danger-ghost" icon={ShieldOff} onClick={revoke}>{t('portal_revoke')}</Button>}
          </div>
        </div>
      )}
    </Card>
  );
}

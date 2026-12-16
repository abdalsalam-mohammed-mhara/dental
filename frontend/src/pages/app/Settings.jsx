import { useEffect, useMemo, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Button, Card, ErrorState, Field, Input, LoadingBlock, PageHeader, Select, Textarea, useToast } from '../../components/ui';
import SettingsExtras from './SettingsExtras';

const FIELDS = ['name', 'email', 'phone', 'city', 'address', 'locale', 'timezone', 'currency', 'invoice_footer', 'tax_number'];

/** The organization's own identity and preferences. Plan, modules and subscription stay with the platform. */
export default function Settings() {
  const { t } = useI18n();
  const toast = useToast();
  const { reload } = useAuth();
  const res = useResource('/settings');
  const form = useForm({});
  const v = form.values;
  const s = res.data?.data;
  const fileRef = useRef(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const zones = useMemo(() => (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []), []);

  useEffect(() => {
    if (!s || v.name !== undefined) return; // first load only: saving another card keeps what is being typed here
    form.setValues({ ...Object.fromEntries(FIELDS.map((k) => [k, s[k] ?? ''])), wh_start: s.working_hours.start, wh_end: s.working_hours.end });
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = Object.fromEntries(FIELDS.map((k) => [k, v[k] === '' ? null : v[k]]));
    body.name = v.name;
    body.working_hours = { start: v.wh_start, end: v.wh_end };
    try {
      const out = await form.submit(() => api.patch('/settings', body));
      res.setData(out);
      toast.success(t('saved'));
      reload(); // dates, money and the printed letterhead follow the new settings at once
    } catch (e) {
      if (e.status !== 422 || !Object.keys(e.errors || {}).length) toast.apiError(e);
    }
  };

  const uploadLogo = async (file) => {
    if (!file) return;
    setLogoBusy(true);
    try {
      res.setData(await api.upload('/settings/logo', { logo: file }));
      reload();
    } catch (e) {
      toast.error(e.field?.('logo') || e.message);
    } finally {
      setLogoBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const removeLogo = async () => {
    setLogoBusy(true);
    try {
      res.setData(await api.delete('/settings/logo'));
      reload();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setLogoBusy(false);
    }
  };

  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!s || v.name === undefined) return <LoadingBlock />;
  const whError = form.errors['working_hours.end'] || form.errors['working_hours.start'] || form.errors.working_hours;

  return (
    <>
      <PageHeader title={t('tnav_settings')} subtitle={t('settings_hint')} actions={<Button loading={form.submitting} onClick={submit}>{t('save')}</Button>} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title={t('settings_identity')}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={t('org_name')} required className="sm:col-span-2" error={form.errors.name}><Input value={v.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
              <Field label={t('pf_phone')} error={form.errors.phone}><Input dir="ltr" value={v.phone} onChange={(e) => form.set('phone', e.target.value)} /></Field>
              <Field label={t('email')} error={form.errors.email}><Input type="email" dir="ltr" value={v.email} onChange={(e) => form.set('email', e.target.value)} /></Field>
              <Field label={t('city')} error={form.errors.city}><Input value={v.city} onChange={(e) => form.set('city', e.target.value)} /></Field>
              <Field label={t('address')} error={form.errors.address}><Input value={v.address} onChange={(e) => form.set('address', e.target.value)} /></Field>
              <Field label={t('tax_number')} hint={t('optional')} error={form.errors.tax_number}><Input dir="ltr" value={v.tax_number} onChange={(e) => form.set('tax_number', e.target.value)} /></Field>
            </div>
          </Card>
          <Card title={t('settings_preferences')}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={t('timezone')} error={form.errors.timezone} hint={t('timezone_hint')}>
                <Select dir="ltr" value={v.timezone} onChange={(e) => form.set('timezone', e.target.value)}>
                  {(zones.includes(v.timezone) ? zones : [v.timezone, ...zones]).map((z) => <option key={z} value={z}>{z}</option>)}
                </Select>
              </Field>
              <Field label={t('currency')} error={form.errors.currency} hint={s.currency_locked ? t('currency_locked_hint') : t('currency_hint')}>
                <Input dir="ltr" maxLength={3} className="uppercase" disabled={s.currency_locked} value={v.currency} onChange={(e) => form.set('currency', e.target.value.toUpperCase())} />
              </Field>
              <Field label={t('default_language')} error={form.errors.locale}>
                <Select value={v.locale || 'ar'} onChange={(e) => form.set('locale', e.target.value)}>
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                </Select>
              </Field>
              <Field label={t('working_hours')} error={whError} hint={t('working_hours_hint')}>
                <div className="flex items-center gap-2" dir="ltr">
                  <Input type="time" value={v.wh_start} onChange={(e) => form.set('wh_start', e.target.value)} aria-label={t('from')} />
                  <span className="text-slate-400">–</span>
                  <Input type="time" value={v.wh_end} onChange={(e) => form.set('wh_end', e.target.value)} aria-label={t('to')} />
                </div>
              </Field>
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title={t('logo')}>
            <div className="flex flex-col items-center gap-3">
              <div className="flex h-28 w-full items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50">
                {s.logo_url ? <img src={s.logo_url} alt={t('logo')} className="max-h-24 max-w-[80%] object-contain" /> : <ImageUp className="h-8 w-8 text-slate-300" />}
              </div>
              <p className="text-center text-xs text-slate-500">{t('logo_hint')}</p>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} />
              <div className="flex gap-2">
                <Button variant="secondary" icon={ImageUp} loading={logoBusy} onClick={() => fileRef.current?.click()}>{s.logo_url ? t('logo_change') : t('logo_upload')}</Button>
                {s.logo_url && <Button variant="danger-ghost" icon={Trash2} disabled={logoBusy} onClick={removeLogo}>{t('delete')}</Button>}
              </div>
            </div>
          </Card>
          <Card title={t('invoice_footer')}>
            <Field error={form.errors.invoice_footer} hint={t('invoice_footer_hint')}>
              <Textarea className="min-h-[110px]" maxLength={500} value={v.invoice_footer} onChange={(e) => form.set('invoice_footer', e.target.value)} />
            </Field>
          </Card>
        </div>
      </div>
      <SettingsExtras settings={s} onSaved={(out) => { res.setData(out); reload(); }} />
    </>
  );
}

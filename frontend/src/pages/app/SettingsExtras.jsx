import { useState } from 'react';
import { BookDown, Pencil, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Select, Switch, Textarea, useToast } from '../../components/ui';

const HOURS = [2, 4, 12, 24, 48];

/** One settings group with its own save button: other groups being edited are not touched. */
function Group({ name, title, initial, hint, onSaved, children }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(initial);
  const save = async () => {
    try {
      const out = await form.submit((v) => api.patch('/settings', name ? { [name]: v } : v));
      toast.success(t('saved'));
      onSaved(out);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
      else toast.error(Object.values(e.errors || {})[0]?.[0] || e.message);
    }
  };
  return (
    <Card title={title} actions={<Button size="sm" loading={form.submitting} onClick={save}>{t('save')}</Button>}>
      <div className="space-y-4">{children(form.values, form.set, (k) => form.errors[name ? `${name}.${k}` : k])}{hint && <p className="text-xs leading-5 text-slate-500">{hint}</p>}</div>
    </Card>
  );
}

const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

export default function SettingsExtras({ settings: s, onSaved }) {
  const { t } = useI18n();
  return (
    <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <Group name="reminders" title={t('set_reminders')} initial={{ ...s.reminders, template: s.reminders.template || '' }} onSaved={onSaved} hint={t('set_rm_template_hint')}>
        {(v, set, err) => (
          <>
            <Switch checked={v.enabled} onChange={(x) => set('enabled', x)} label={t('set_rm_enable')} />
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">{t('set_rm_channels')}</p>
              <div className="space-y-2">{Object.entries(s.reminder_channels_ready).map(([c, ready]) => <Checkbox key={c} checked={v.channels.includes(c)} disabled={!ready && !v.channels.includes(c)} onChange={() => set('channels', toggle(v.channels, c))} label={t(`rm_ch_${c}`)} hint={ready ? null : t('set_rm_not_ready')} />)}</div>
              {err('channels') && <p className="mt-1 text-xs text-rose-600">{err('channels')}</p>}
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">{t('set_rm_hours')}</p>
              <div className="flex flex-wrap gap-4">{HOURS.map((h) => <Checkbox key={h} checked={v.hours_before.includes(h)} disabled={!v.hours_before.includes(h) && v.hours_before.length >= 3} onChange={() => set('hours_before', toggle(v.hours_before, h))} label={t('rm_hours', { n: h })} />)}</div>
              {err('hours_before') && <p className="mt-1 text-xs text-rose-600">{err('hours_before')}</p>}
            </div>
            <Field label={t('set_rm_template')} error={err('template')}><Textarea maxLength={500} placeholder={s.reminder_default_template} value={v.template} onChange={(e) => set('template', e.target.value)} /></Field>
          </>
        )}
      </Group>

      <div className="space-y-4">
        <Group name="online_booking" title={t('set_booking')} initial={s.online_booking} onSaved={onSaved}>
          {(v, set, err) => (
            <>
              <Switch checked={v.enabled} onChange={(x) => set('enabled', x)} label={t('set_bk_enable')} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[['min_notice_hours', 'set_bk_notice'], ['max_days_ahead', 'set_bk_ahead'], ['max_open', 'set_bk_open']].map(([k, label]) => <Field key={k} label={t(label)} error={err(k)}><Input type="number" min="0" dir="ltr" value={v[k]} onChange={(e) => set(k, e.target.value)} /></Field>)}
              </div>
            </>
          )}
        </Group>
        <Group name="tax" title={t('set_tax')} initial={s.tax} onSaved={onSaved} hint={t('set_tax_hint')}>
          {(v, set, err) => (
            <>
              <Switch checked={v.enabled} onChange={(x) => set('enabled', x)} label={t('set_tax_enable')} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t('set_tax_name')} error={err('name')}><Input maxLength={50} value={v.name} onChange={(e) => set('name', e.target.value)} /></Field>
                <Field label={t('set_tax_rate')} error={err('rate')}><Input type="number" min="0" max="100" step="0.01" dir="ltr" value={v.rate} onChange={(e) => set('rate', e.target.value)} /></Field>
                <Field label={t('set_tax_scope')}><Select value={v.applies_to} onChange={(e) => set('applies_to', e.target.value)}>{['all', 'services', 'products'].map((x) => <option key={x} value={x}>{t(`set_tax_${x}`)}</option>)}</Select></Field>
              </div>
            </>
          )}
        </Group>
        <Group title={t('set_country')} initial={{ phone_country_code: s.phone_country_code }} onSaved={onSaved}>
          {(v, set, err) => <Field hint={t('set_country_hint')} error={err('phone_country_code')}><Input dir="ltr" className="max-w-32" maxLength={4} aria-label={t('set_country')} value={v.phone_country_code} onChange={(e) => set('phone_country_code', e.target.value)} /></Field>}
        </Group>
      </div>
      <ConsentTemplates />
    </div>
  );
}

function ConsentTemplates() {
  const { t } = useI18n();
  const toast = useToast();
  const res = useResource('/consent-templates');
  const [editing, setEditing] = useState(null); // {} = new
  const [busy, setBusy] = useState(false);
  const starters = async () => {
    setBusy(true);
    try {
      res.setData(await api.post('/consent-templates/starters'));
    } catch (e) {
      toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="xl:col-span-2" title={t('set_consents')} actions={<><Button size="sm" variant="secondary" icon={BookDown} loading={busy} onClick={starters}>{t('set_cns_starters')}</Button><Button size="sm" icon={Plus} onClick={() => setEditing({})}>{t('set_cns_add')}</Button></>}>
      <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t('set_cns_warn')}</p>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : !res.data.data.length ? <EmptyState title={t('cns_no_templates')} hint="" /> : (
        <ul className="divide-y divide-slate-100">
          {res.data.data.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{x.title}</span>
              <Badge tone={x.is_active ? 'green' : 'slate'}>{t(x.is_active ? 'active' : 'inactive')}</Badge>
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(x)}>{t('edit')}</Button>
            </li>
          ))}
        </ul>
      )}
      {editing && <TemplateModal template={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); res.reload(); }} />}
    </Card>
  );
}

function TemplateModal({ template, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({ title: template.title || '', body: template.body || '', is_active: template.is_active ?? true });
  const v = form.values;
  const save = async () => {
    try {
      await form.submit(() => (template.id ? api.patch(`/consent-templates/${template.id}`, v) : api.post('/consent-templates', v)));
      toast.success(t('saved'));
      onSaved();
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={template.id ? template.title : t('set_cns_add')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={save}>{t('save')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('att_title')} required error={form.errors.title}><Input maxLength={150} value={v.title} onChange={(e) => form.set('title', e.target.value)} /></Field>
        <Field label={t('set_cns_body')} required error={form.errors.body} hint={t('set_cns_vars')}><Textarea className="min-h-[240px] leading-7" maxLength={10000} value={v.body} onChange={(e) => form.set('body', e.target.value)} /></Field>
        <Switch checked={v.is_active} onChange={(x) => form.set('is_active', x)} label={t('set_cns_active')} />
      </div>
    </Modal>
  );
}

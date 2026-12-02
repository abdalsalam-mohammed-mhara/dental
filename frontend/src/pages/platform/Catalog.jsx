import { useState } from 'react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { Badge, Button, Card, Checkbox, ErrorState, LoadingBlock, PageHeader, Switch, useToast } from '../../components/ui';

/** Organization types and the modules each one gets by default. */
export default function Catalog() {
  const { t, ln } = useI18n();
  const { can } = useAuth();
  const catalog = useResource('/platform/catalog');

  if (catalog.loading && !catalog.data) return <LoadingBlock />;
  if (catalog.error) return <ErrorState error={catalog.error} onRetry={catalog.reload} />;

  const { types, modules } = catalog.data;
  const editable = can('platform.plans.manage');

  return (
    <>
      <PageHeader title={t('nav_catalog')} subtitle={t('catalog_hint')} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {modules.filter((m) => m.is_core).map((m) => <Badge key={m.code} tone="slate">{t('core_module')}: {ln(m)}</Badge>)}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {types.map((type) => <TypeCard key={type.id} type={type} modules={modules.filter((m) => !m.is_core)} editable={editable} onSaved={catalog.reload} />)}
      </div>
    </>
  );
}

function TypeCard({ type, modules, editable, onSaved }) {
  const { t, ln } = useI18n();
  const toast = useToast();
  const [selected, setSelected] = useState(type.modules);
  const [active, setActive] = useState(type.is_active);
  const [saving, setSaving] = useState(false);
  const dirty = active !== type.is_active || JSON.stringify([...selected].sort()) !== JSON.stringify([...type.modules].sort());

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/platform/organization-types/${type.id}`, { modules: selected, is_active: active });
      toast.success(t('saved'));
      onSaved();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title={<span className="flex items-center gap-2">{ln(type)} {!type.is_active && <Badge>{t('inactive')}</Badge>}</span>}
      actions={editable && dirty && <Button size="sm" loading={saving} onClick={save}>{t('save')}</Button>}
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {modules.map((m) => (
          <Checkbox key={m.code} disabled={!editable} checked={selected.includes(m.code)} label={ln(m)} onChange={(on) => setSelected((s) => (on ? [...s, m.code] : s.filter((x) => x !== m.code)))} />
        ))}
      </div>
      <div className="mt-4 border-t border-slate-100 pt-3">
        <Switch checked={active} disabled={!editable} onChange={setActive} label={t('plan_active')} />
      </div>
    </Card>
  );
}

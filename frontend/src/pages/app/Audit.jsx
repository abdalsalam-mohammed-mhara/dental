import { useState } from 'react';
import { useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { auditLabel, auditTone } from '../../lib/audit';
import ChangesView from '../../components/ChangesView';
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Tabs } from '../../components/ui';

/** Who did what in the organization, and (second tab) who opened which patient file. */
export default function Audit() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { dateTime } = useOrg();
  const list = useList('/audit-logs', { sort: '-created_at' });
  const staff = useResource(can('staff.view') ? '/staff' : null, { per_page: 100 });
  const [selected, setSelected] = useState(null);
  const kind = list.params.kind || '';

  const columns = [
    { key: 'action', label: t('audit_action'), render: (l) => <Badge tone={auditTone(l.action)}>{auditLabel(t, l.action)}</Badge> },
    { key: 'created_at', label: t('date'), sortable: true, render: (l) => <span className="num whitespace-nowrap text-slate-600">{dateTime(l.created_at)}</span> },
    { key: 'user', label: t('audit_actor'), render: (l) => l.user?.name || '—' },
    { key: 'description', label: t('details'), className: 'max-w-xs', render: (l) => <span className="block truncate text-slate-600">{l.description || '—'}</span> },
    { key: 'ip', label: t('ip'), render: (l) => <span className="num text-xs text-slate-500">{l.ip_address}</span> },
  ];

  return (
    <>
      <PageHeader title={t('tnav_audit')} subtitle={t('aud_hint')} />
      <Tabs value={kind} onChange={(v) => list.setParam('kind', v)} tabs={[{ value: '', label: t('aud_changes') }, { value: 'access', label: t('aud_access') }]} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Field label={t('audit_from')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('audit_to')} className="sm:w-40"><Input type="date" dir="ltr" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value)} /></Field>
          {staff.data?.data && (
            <Field label={t('audit_actor')} className="sm:w-52">
              <Select value={list.params['filter.user_id'] || ''} onChange={(e) => list.setParam('filter.user_id', e.target.value)}>
                <option value="">{t('all')}</option>
                {staff.data.data.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
          )}
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={setSelected} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <Modal open={!!selected} onClose={() => setSelected(null)} size="lg" title={selected && auditLabel(t, selected.action)} footer={<Button variant="secondary" onClick={() => setSelected(null)}>{t('close')}</Button>}>
        {selected && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{selected.user?.name} · <span className="num">{dateTime(selected.created_at)}</span>{selected.description ? ` — ${selected.description}` : ''}</p>
            <p className="text-sm font-medium text-slate-700">{t('audit_changes')}</p>
            <ChangesView log={selected} />
          </div>
        )}
      </Modal>
    </>
  );
}

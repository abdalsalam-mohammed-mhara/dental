import { useState } from 'react';
import { Link } from 'react-router';
import { useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, SearchInput } from '../../components/ui';

function ChangesView({ log }) {
  const keys = [...new Set([...Object.keys(log.old_values || {}), ...Object.keys(log.new_values || {})])];
  if (!keys.length) return <p className="text-sm text-slate-500">—</p>;
  const show = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100">
          {keys.map((k) => (
            <tr key={k}>
              <td className="py-2 pe-4 align-top font-mono text-xs text-slate-500">{k}</td>
              <td className="py-2 pe-4 align-top"><span className="num break-all rounded bg-rose-50 px-1 text-rose-700">{show(log.old_values?.[k])}</span></td>
              <td className="py-2 align-top"><span className="num break-all rounded bg-emerald-50 px-1 text-emerald-700">{show(log.new_values?.[k])}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AuditLog() {
  const { t, fmtDate } = useI18n();
  const list = useList('/platform/audit-logs', { sort: '-created_at' });
  const [selected, setSelected] = useState(null);

  const columns = [
    { key: 'created_at', label: t('date'), sortable: true, render: (l) => <span className="num text-slate-600">{fmtDate(l.created_at, true)}</span> },
    { key: 'action', label: t('audit_action'), render: (l) => <Badge tone={l.action.includes('suspend') || l.action.includes('disabled') || l.action.includes('void') || l.action.includes('refund') ? 'red' : 'brand'}>{l.action}</Badge> },
    {
      key: 'user',
      label: t('audit_actor'),
      render: (l) => (l.user ? <div className="min-w-0"><p className="truncate">{l.user.name}</p><p className="num truncate text-start text-xs text-slate-500">{l.user.email}</p></div> : '—'),
    },
    { key: 'org', label: t('user_org'), render: (l) => (l.organization ? <Link className="text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()} to={`/platform/organizations/${l.organization.id}`}>{l.organization.name}</Link> : '—') },
    { key: 'target', label: t('audit_target'), render: (l) => (l.auditable_type ? <span className="num text-xs text-slate-500">{l.auditable_type.split('\\').pop()} #{l.auditable_id}</span> : '—') },
    { key: 'description', label: t('details'), className: 'max-w-xs', render: (l) => <span className="block truncate text-slate-600">{l.description || '—'}</span> },
    { key: 'ip', label: t('ip'), render: (l) => <span className="num text-xs text-slate-400">{l.ip_address}</span> },
  ];

  return (
    <>
      <PageHeader title={t('nav_audit')} />
      <Card>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Field label={t('audit_from')} className="sm:w-44"><Input type="date" value={list.params.from || ''} onChange={(e) => list.setParam('from', e.target.value)} /></Field>
          <Field label={t('audit_to')} className="sm:w-44"><Input type="date" value={list.params.to || ''} onChange={(e) => list.setParam('to', e.target.value ? `${e.target.value} 23:59:59` : '')} /></Field>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={setSelected} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.action} size="lg" footer={<Button variant="secondary" onClick={() => setSelected(null)}>{t('close')}</Button>}>
        {selected && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{selected.description}</p>
            <p className="text-sm font-medium text-slate-700">{t('audit_changes')}</p>
            <ChangesView log={selected} />
            <p className="num border-t border-slate-100 pt-3 text-start text-xs text-slate-400">{selected.user_agent}</p>
          </div>
        )}
      </Modal>
    </>
  );
}

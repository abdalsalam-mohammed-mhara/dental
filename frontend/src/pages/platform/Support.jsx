import { useState } from 'react';
import { Lock, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { useList, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Button, Card, Checkbox, DataTable, ErrorState, Field, LoadingBlock, Modal, PageHeader, Pagination, SearchInput, Select, Textarea, cx, useToast } from '../../components/ui';
import { PriorityBadge, TicketStatusBadge } from '../../components/status';

const STATUSES = ['open', 'in_progress', 'waiting', 'resolved', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

export default function Support() {
  const { t, fmtDate } = useI18n();
  const list = useList('/platform/support-tickets', { sort: '-updated_at' });
  const [openId, setOpenId] = useState(null);

  const columns = [
    { key: 'number', label: t('ticket_number'), render: (x) => <span className="num font-medium">{x.number}</span> },
    {
      key: 'subject',
      label: t('ticket_subject'),
      render: (x) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">{x.subject}</p>
          <p className="truncate text-xs text-slate-500">{x.organization?.name} · {x.opener?.name}</p>
        </div>
      ),
    },
    { key: 'category', label: t('ticket_category'), render: (x) => t(`cat_${x.category}`) },
    { key: 'priority', label: t('ticket_priority'), sortable: true, render: (x) => <PriorityBadge priority={x.priority} /> },
    { key: 'status', label: t('status'), render: (x) => <TicketStatusBadge status={x.status} /> },
    { key: 'assignee', label: t('ticket_assignee'), render: (x) => x.assignee?.name || <span className="text-slate-400">{t('ticket_unassigned')}</span> },
    { key: 'updated_at', label: t('date'), sortable: true, render: (x) => <span className="num text-slate-500">{fmtDate(x.updated_at, true)}</span> },
  ];

  return (
    <>
      <PageHeader title={t('nav_support')} />
      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <SearchInput value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-44" value={list.params['filter.status'] || ''} onChange={(e) => list.setParam('filter.status', e.target.value)}>
            <option value="">{t('status')}: {t('all')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`ts_${s}`)}</option>)}
          </Select>
          <Select className="sm:w-40" value={list.params['filter.priority'] || ''} onChange={(e) => list.setParam('filter.priority', e.target.value)}>
            <option value="">{t('ticket_priority')}: {t('all')}</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{t(`prio_${p}`)}</option>)}
          </Select>
          <Select className="sm:w-40" value={list.params['filter.category'] || ''} onChange={(e) => list.setParam('filter.category', e.target.value)}>
            <option value="">{t('ticket_category')}: {t('all')}</option>
            {['technical', 'billing', 'complaint', 'feedback'].map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(x) => setOpenId(x.id)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      {openId && <TicketModal id={openId} onClose={() => { setOpenId(null); list.reload(); }} />}
    </>
  );
}

function TicketModal({ id, onClose }) {
  const { t, fmtDate } = useI18n();
  const toast = useToast();
  const ticket = useResource(`/platform/support-tickets/${id}`);
  const staff = useResource('/platform/users', { filter: { user_type: 'platform', is_active: 1 }, per_page: 100 });
  const [reply, setReply] = useState({ body: '', is_internal: false });
  const [sending, setSending] = useState(false);

  const update = async (patch) => {
    try {
      await api.patch(`/platform/support-tickets/${id}`, patch);
      ticket.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };

  const send = async () => {
    if (!reply.body.trim()) return;
    setSending(true);
    try {
      await api.post(`/platform/support-tickets/${id}/replies`, reply);
      setReply({ body: '', is_internal: false });
      ticket.reload();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setSending(false);
    }
  };

  const x = ticket.data?.data;
  return (
    <Modal open onClose={onClose} size="xl" title={x ? `${x.number} — ${x.subject}` : t('loading')}>
      {ticket.error ? (
        <ErrorState error={ticket.error} onRetry={ticket.reload} />
      ) : !x ? (
        <LoadingBlock />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <p className="text-sm font-medium text-slate-700">{t('ticket_replies')}</p>
            <ul className="space-y-3">
              {x.replies.map((r) => {
                const fromPlatform = r.user?.user_type === 'platform';
                return (
                  <li key={r.id} className={cx('rounded-xl px-4 py-3 text-sm', r.is_internal ? 'bg-amber-50 ring-1 ring-amber-200' : fromPlatform ? 'bg-brand-50' : 'bg-slate-100')}>
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{r.user?.name}</span>
                      <span className="num">{fmtDate(r.created_at, true)}</span>
                      {r.is_internal && <Badge tone="amber"><Lock className="h-3 w-3" />{t('internal')}</Badge>}
                    </div>
                    <p className="whitespace-pre-wrap leading-6 text-slate-800">{r.body}</p>
                  </li>
                );
              })}
            </ul>
            <div className="rounded-xl border border-slate-200 p-3">
              <Textarea placeholder={t('ticket_reply')} value={reply.body} onChange={(e) => setReply({ ...reply, body: e.target.value })} />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <Checkbox checked={reply.is_internal} onChange={(v) => setReply({ ...reply, is_internal: v })} label={t('ticket_internal')} />
                <Button size="sm" icon={Send} loading={sending} disabled={!reply.body.trim()} onClick={send}>{t('ticket_send')}</Button>
              </div>
            </div>
          </div>
          <div className="space-y-4 rounded-xl bg-slate-50 p-4">
            <Field label={t('status')}>
              <Select value={x.status} onChange={(e) => update({ status: e.target.value })}>
                {STATUSES.map((s) => <option key={s} value={s}>{t(`ts_${s}`)}</option>)}
              </Select>
            </Field>
            <Field label={t('ticket_priority')}>
              <Select value={x.priority} onChange={(e) => update({ priority: e.target.value })}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{t(`prio_${p}`)}</option>)}
              </Select>
            </Field>
            <Field label={t('ticket_assignee')}>
              <Select value={x.assigned_to || ''} onChange={(e) => update({ assigned_to: e.target.value || null })}>
                <option value="">{t('ticket_unassigned')}</option>
                {staff.data?.data.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select>
            </Field>
            <dl className="space-y-2 border-t border-slate-200 pt-3 text-sm">
              <div><dt className="text-xs text-slate-500">{t('user_org')}</dt><dd className="font-medium">{x.organization?.name || '—'}</dd></div>
              <div><dt className="text-xs text-slate-500">{t('ticket_category')}</dt><dd>{t(`cat_${x.category}`)}</dd></div>
              <div><dt className="text-xs text-slate-500">{t('created_at')}</dt><dd className="num">{fmtDate(x.created_at, true)}</dd></div>
              <div><dt className="text-xs text-slate-500">{x.opener?.name}</dt><dd className="num text-xs">{x.opener?.email}</dd></div>
            </dl>
          </div>
        </div>
      )}
    </Modal>
  );
}

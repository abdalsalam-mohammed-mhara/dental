import { useState } from 'react';
import { Plus, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useOrg } from '../../lib/org';
import { Button, Card, DataTable, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Select, Textarea, cx, useToast } from '../../components/ui';
import { PriorityBadge, TicketStatusBadge } from '../../components/status';

const CATEGORIES = ['technical', 'billing', 'complaint', 'feedback'];

/** Tickets to the platform team. Internal notes of the platform staff are never returned here. */
export default function Support() {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const list = useResource('/support-tickets');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState(null);

  return (
    <>
      <PageHeader title={t('tnav_support')} subtitle={t('support_hint')} actions={<Button icon={Plus} onClick={() => setCreating(true)}>{t('ticket_new')}</Button>} />
      <Card>
        <DataTable
          rows={list.data?.data}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          onRowClick={(x) => setOpenId(x.id)}
          columns={[
            { key: 'number', label: t('ticket_number'), render: (x) => <span className="num whitespace-nowrap font-medium">{x.number}</span> },
            { key: 'subject', label: t('ticket_subject'), render: (x) => <span className="font-medium text-slate-900">{x.subject}</span> },
            { key: 'category', label: t('ticket_category'), render: (x) => t(`cat_${x.category}`) },
            { key: 'priority', label: t('ticket_priority'), render: (x) => <PriorityBadge priority={x.priority} /> },
            { key: 'status', label: t('status'), render: (x) => <TicketStatusBadge status={x.status} /> },
            { key: 'updated_at', label: t('date'), render: (x) => <span className="num text-slate-500">{dateTime(x.updated_at)}</span> },
          ]}
        />
      </Card>
      <NewTicket open={creating} onClose={() => setCreating(false)} onDone={(x) => { setCreating(false); list.reload(); setOpenId(x.id); }} />
      {openId && <TicketModal id={openId} onClose={() => { setOpenId(null); list.reload(); }} />}
    </>
  );
}

function NewTicket({ open, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm({ subject: '', category: 'technical', priority: 'normal', body: '' });
  const v = form.values;
  const submit = async () => {
    try {
      const res = await form.submit(() => api.post('/support-tickets', v));
      toast.success(t('ticket_sent'));
      form.reset();
      onDone(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title={t('ticket_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button icon={Send} loading={form.submitting} onClick={submit}>{t('ticket_send')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('ticket_subject')} required className="sm:col-span-2" error={form.errors.subject}><Input autoFocus value={v.subject} onChange={(e) => form.set('subject', e.target.value)} /></Field>
        <Field label={t('ticket_category')} error={form.errors.category}>
          <Select value={v.category} onChange={(e) => form.set('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}</Select>
        </Field>
        <Field label={t('ticket_priority')} error={form.errors.priority}>
          <Select value={v.priority} onChange={(e) => form.set('priority', e.target.value)}>{['low', 'normal', 'high', 'urgent'].map((p) => <option key={p} value={p}>{t(`prio_${p}`)}</option>)}</Select>
        </Field>
        <Field label={t('ticket_body')} required className="sm:col-span-2" error={form.errors.body}><Textarea className="min-h-[140px]" value={v.body} onChange={(e) => form.set('body', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function TicketModal({ id, onClose }) {
  const { t } = useI18n();
  const toast = useToast();
  const { dateTime } = useOrg();
  const ticket = useResource(`/support-tickets/${id}`);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const x = ticket.data?.data;

  const send = async () => {
    setSending(true);
    try {
      await api.post(`/support-tickets/${id}/replies`, { body });
      setBody('');
      ticket.reload();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="lg" title={x ? `${x.number} — ${x.subject}` : t('loading')}>
      {ticket.error ? <ErrorState error={ticket.error} onRetry={ticket.reload} /> : !x ? <LoadingBlock /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><TicketStatusBadge status={x.status} /><PriorityBadge priority={x.priority} /></div>
          <ul className="space-y-3">
            {x.replies.map((r) => {
              const fromPlatform = r.user?.user_type === 'platform';
              return (
                <li key={r.id} className={cx('rounded-xl px-4 py-3 text-sm', fromPlatform ? 'bg-brand-50' : 'bg-slate-100')}>
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">{fromPlatform ? t('support_team') : r.user?.name}</span>
                    <span className="num">{dateTime(r.created_at)}</span>
                  </div>
                  <p className="whitespace-pre-wrap leading-6 text-slate-800">{r.body}</p>
                </li>
              );
            })}
          </ul>
          <div className="rounded-xl border border-slate-200 p-3">
            <Textarea placeholder={t('ticket_reply')} value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="mt-2 flex justify-end"><Button size="sm" icon={Send} loading={sending} disabled={!body.trim()} onClick={send}>{t('ticket_send')}</Button></div>
          </div>
        </div>
      )}
    </Modal>
  );
}

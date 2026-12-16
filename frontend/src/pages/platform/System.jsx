import { AlertTriangle, Check, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, LoadingBlock, PageHeader, useToast } from '../../components/ui';

function State({ ok, children }) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return <p className="flex items-start gap-2 text-sm text-slate-700"><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ok ? 'text-emerald-600' : 'text-rose-500'}`} /><span>{children}</span></p>;
}

/** Backups, scheduled tasks, messaging and the errors that happened on the server and in people's browsers. */
export default function System() {
  const { t, fmtDate } = useI18n();
  const toast = useToast();
  const res = useResource('/platform/system');
  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  if (!res.data) return <LoadingBlock />;
  const { backup, scheduler, messaging, errors, debug } = res.data.data;
  const last = backup.latest;
  const fresh = last && Date.now() - new Date(last.at) < 36 * 3600 * 1000;

  const resolve = async (e) => {
    try {
      await api.post(`/platform/system/errors/${e.id}/resolve`);
      res.reload();
    } catch (err) {
      toast.apiError(err);
    }
  };

  return (
    <>
      <PageHeader title={t('nav_system')} />
      {debug && <p className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"><AlertTriangle className="h-4 w-4 shrink-0" />{t('sys_debug')}</p>}
      <div className="mb-5 grid grid-cols-1 gap-5 md:grid-cols-3">
        <Card title={t('sys_backup')}>
          {!backup.configured ? <State>{t('sys_backup_off')}</State> : !last ? <State>{t('sys_backup_none')}</State> : (
            <State ok={fresh}>{t('sys_backup_last')}: <span className="num">{fmtDate(last.at, true)}</span> · <span className="num">{(last.size / 1048576).toFixed(1)} MB</span></State>
          )}
        </Card>
        <Card title={t('sys_scheduler')}><State ok={scheduler.running}>{t(scheduler.running ? 'sys_scheduler_on' : 'sys_scheduler_off')}</State></Card>
        <Card title={t('sys_messaging')}>
          <div className="space-y-2">{Object.entries(messaging).map(([k, ok]) => <State key={k} ok={ok}>{t(`rm_ch_${k}`)}: {t(ok ? 'sys_ready' : 'sys_not_ready')}</State>)}</div>
        </Card>
      </div>
      <Card title={t('sys_errors')}>
        <DataTable
          rows={errors}
          empty={<EmptyState title={t('sys_errors_none')} hint="" />}
          columns={[
            { key: 'message', label: t('details'), className: 'max-w-md', render: (e) => <div><p className="break-words font-medium text-slate-800" dir="ltr">{e.message || e.type}</p><p className="num break-all text-start text-xs text-slate-500">{e.type.split('\\').pop()}</p></div> },
            { key: 'source', label: t('sys_source'), render: (e) => <Badge tone={e.source === 'server' ? 'red' : 'amber'}>{t(`sys_src_${e.source}`)}</Badge> },
            { key: 'location', label: t('sys_where'), className: 'max-w-xs', render: (e) => <span className="num break-all text-xs text-slate-500">{e.location || e.path}</span> },
            { key: 'occurrences', label: t('sys_times'), render: (e) => <span className="num">{e.occurrences}</span> },
            { key: 'last_seen_at', label: t('ses_last'), render: (e) => <span className="num text-slate-500">{fmtDate(e.last_seen_at, true)}</span> },
            { key: 'actions', label: '', render: (e) => <Button size="sm" variant="secondary" icon={Check} onClick={() => resolve(e)}>{t('sys_resolve')}</Button> },
          ]}
        />
      </Card>
    </>
  );
}

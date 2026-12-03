import { Link } from 'react-router';
import { Banknote, CalendarCheck, CalendarPlus, FileWarning, UserPlus, UsersRound, Wallet } from 'lucide-react';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth, useDeskBilling } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Card, ErrorState, LoadingBlock, PageHeader } from '../../components/ui';
import { Kpi, TrendChart } from '../../components/charts';
import { AppointmentStatusBadge } from '../../components/tenant';

/** Blocks appear only when the server included them (they follow the user's permissions). */
export default function Home() {
  const { t, fmtNumber, lang } = useI18n();
  const { user, can } = useAuth();
  const desk = useDeskBilling();
  const { money, time, dayLabel } = useOrg();
  const { data, loading, error, reload } = useResource('/dashboard');

  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const appts = data.appointments_today;
  const fin = data.finance;
  const dayFmt = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  const quick = [
    can('appointments.manage') && { to: '/app/appointments?new=1', icon: CalendarPlus, label: t('quick_book') },
    can('patients.create') && { to: '/app/patients?new=1', icon: UserPlus, label: t('quick_patient') },
    can('invoices.create') && (desk ? { to: '/app/reception', icon: Wallet, label: t('tnav_reception') } : { to: '/app/invoices/new', icon: Wallet, label: t('quick_invoice') }),
    can('payments.create') && { to: '/app/payments?new=1', icon: Banknote, label: t('quick_payment') },
  ].filter(Boolean);

  return (
    <>
      <PageHeader title={t('home_hello', { name: user?.name?.split(' ')[0] || '' })} subtitle={dayLabel(data.date)} />

      {quick.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {quick.map((q) => (
            <Link key={q.to} to={q.to} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm hover:border-brand-300 hover:text-brand-700">
              <q.icon className="h-4 w-4 text-brand-600" />
              {q.label}
            </Link>
          ))}
        </div>
      )}

      <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {appts && <Kpi icon={CalendarCheck} label={appts.scope === 'own' ? t('kpi_my_appts_today') : t('kpi_appts_today')} value={fmtNumber(appts.total)} sub={t('kpi_appts_done', { n: fmtNumber(appts.by_status?.completed || 0) })} />}
        {data.patients && <Kpi icon={UsersRound} label={t('kpi_patients_total')} value={fmtNumber(data.patients.total)} sub={t('kpi_patients_new', { n: fmtNumber(data.patients.new_this_month) })} tone="sky" />}
        {fin && <Kpi icon={Banknote} label={t('kpi_collected_today')} value={money(fin.collected_today)} sub={`${t('kpi_this_month')}: ${money(fin.collected_this_month)}`} tone="violet" />}
        {fin && <Kpi icon={FileWarning} label={t('kpi_outstanding')} value={money(fin.outstanding)} sub={t('kpi_open_invoices', { n: fmtNumber(fin.open_invoices) })} tone="amber" />}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-5">
        {appts && (
          <Card
            className="xl:col-span-3"
            title={appts.scope === 'own' ? t('my_next_appts') : t('next_appts')}
            actions={<Link to="/app/appointments" className="text-sm font-medium text-brand-700 hover:underline">{t('view_all')}</Link>}
            bodyClassName="p-0"
          >
            {appts.next.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">{t('no_more_appts_today')}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {appts.next.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <span className="num w-12 shrink-0 text-sm font-semibold text-slate-900">{time(a.starts_at)}</span>
                    <div className="min-w-0 flex-1">
                      <Link to={`/app/patients/${a.patient?.id}`} className="block truncate font-medium text-slate-800 hover:text-brand-700">{patientName(a.patient)}</Link>
                      <p className="truncate text-xs text-slate-500">{[a.doctor?.name, a.service?.name].filter(Boolean).join(' · ')}</p>
                    </div>
                    <AppointmentStatusBadge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {fin && (
          <Card className="xl:col-span-2" title={t('chart_collections_30d')}>
            <TrendChart
              kind="bar"
              height="h-64"
              format={money}
              rows={fin.daily.map((d) => ({ label: dayFmt.format(new Date(`${d.date}T00:00:00Z`)), tip: dayLabel(d.date), total: Number(d.total) }))}
            />
          </Card>
        )}
      </div>

      {!appts && !fin && !data.patients && <Card><p className="py-6 text-center text-sm text-slate-500">{t('home_no_blocks')}</p></Card>}
    </>
  );
}

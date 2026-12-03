import { Link } from 'react-router';
import { Activity, AlertTriangle, Building2, CalendarClock, HeartPulse, Stethoscope, Users, Wallet } from 'lucide-react';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Badge, Card, ErrorState, LoadingBlock, PageHeader } from '../../components/ui';
import { CategoryBars, Kpi, TrendChart } from '../../components/charts';

/** Month keys "2026-01" become short month labels for the axis. */
function monthRows(data, lang) {
  const fmt = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB', { month: 'short', year: 'numeric' });
  const short = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB', { month: 'short' });
  return data.map((d) => {
    const date = new Date(`${d.month}-01T00:00:00`);
    return { label: short.format(date), tip: fmt.format(date), total: d.total };
  });
}

export default function Dashboard() {
  const { t, ln, lang, fmtNumber, fmtMoney, fmtDate } = useI18n();
  const { data, loading, error, reload } = useResource('/platform/dashboard');

  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const k = data.kpis;
  const money = (v) => fmtMoney(v);

  return (
    <>
      <PageHeader title={t('nav_dashboard')} subtitle={t('app_name')} />

      <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Building2} label={t('kpi_orgs')} value={fmtNumber(k.organizations_total)} trend={k.growth_rate} sub={`${fmtNumber(k.organizations_new_this_month)} ${t('kpi_orgs_new')}`} />
        <Kpi icon={HeartPulse} label={t('kpi_orgs_active')} value={fmtNumber(k.organizations_active)} sub={`${fmtNumber(k.organizations_suspended)} ${t('kpi_suspended')}`} tone="sky" />
        <Kpi icon={Wallet} label={t('kpi_revenue_month')} value={money(k.revenue_this_month)} trend={k.revenue_growth_rate} sub={t('vs_last_month')} tone="violet" />
        <Kpi icon={Wallet} label={t('kpi_revenue_total')} value={money(k.revenue_total)} tone="violet" />
        <Kpi icon={CalendarClock} label={t('kpi_subs_active')} value={fmtNumber(k.subscriptions_active)} sub={`${fmtNumber(k.subscriptions_expiring_14d)} ${t('kpi_subs_expiring')}`} />
        <Kpi icon={AlertTriangle} label={t('kpi_subs_expired')} value={fmtNumber(k.subscriptions_expired)} tone="amber" />
        <Kpi icon={Users} label={t('kpi_users')} value={fmtNumber(k.users_total)} sub={`${fmtNumber(k.users_active_30d)} ${t('kpi_users_active')}`} tone="sky" />
        <Kpi icon={Stethoscope} label={`${t('kpi_doctors')} · ${t('kpi_patients')}`} value={`${fmtNumber(k.doctors_total)} · ${fmtNumber(k.patients_total)}`} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title={t('chart_orgs_growth')}><TrendChart rows={monthRows(data.series.organizations, lang)} format={fmtNumber} /></Card>
        <Card title={t('chart_revenue')}><TrendChart rows={monthRows(data.series.revenue, lang)} format={money} kind="bar" /></Card>
        <Card title={t('chart_by_type')}>
          <CategoryBars rows={data.by_type.map((x) => ({ key: x.code, label: ln(x), value: x.total }))} format={fmtNumber} />
        </Card>
        <Card title={t('chart_by_plan')}>
          <CategoryBars rows={data.by_plan.map((x) => ({ key: x.code, label: ln(x), value: x.active }))} format={fmtNumber} />
        </Card>
        <Card title={t('chart_users')}><TrendChart rows={monthRows(data.series.users, lang)} format={fmtNumber} kind="bar" /></Card>
        <Card title={t('chart_logins')} actions={<Activity className="h-4 w-4 text-slate-400" />}><TrendChart rows={monthRows(data.series.logins, lang)} format={fmtNumber} /></Card>
      </div>

      <Card className="mt-5" title={t('recent_orgs')} bodyClassName="p-0">
        <ul className="divide-y divide-slate-100">
          {data.recent_organizations.length === 0 && <li className="px-5 py-6 text-center text-sm text-slate-500">{t('empty')}</li>}
          {data.recent_organizations.map((o) => (
            <li key={o.id}>
              <Link to={`/platform/organizations/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-800">{o.name}</p>
                  <p className="text-xs text-slate-500">{ln(o.type)} · {fmtDate(o.created_at)}</p>
                </div>
                {o.status === 'suspended' ? <Badge tone="red">{t('suspended')}</Badge> : <Badge tone="green">{t('active')}</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

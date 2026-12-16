import { Activity, Armchair, Banknote, CalendarCheck2, HeartHandshake, BarChart3, BedDouble, Boxes, Building, CalendarDays, FileText, FlaskConical, Gauge, History, KeyRound, ListTodo, Landmark, LifeBuoy, Lock, Percent, Pill, ReceiptText, Settings, ShieldCheck, Sparkles, Stethoscope, Truck, Users, UsersRound } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { roleName, useOrg } from '../lib/org';
import AppShell from './AppShell';
import NotificationBell from './Notifications';
import { Button } from './ui';

// Each item needs a permission; the server only grants permissions of enabled modules,
// so a disabled module disappears from the menu (and its API answers 403).
const NAV = [
  { group: 'nav_group_main', items: [
    { to: '/app', end: true, icon: Gauge, label: 'tnav_home' },
    { to: '/app/reception', icon: Armchair, label: 'tnav_reception', perm: 'invoices.create', module: 'dental_chart' },
    { to: '/app/my-day', icon: CalendarCheck2, label: 'wf_nav_my_day', perm: 'medical_records.write', module: 'appointments' },
    { to: '/app/appointments', icon: CalendarDays, label: 'tnav_appointments', perm: 'appointments.view' },
    { to: '/app/waitlist', icon: ListTodo, label: 'tnav_waitlist', perm: 'appointments.manage' },
    { to: '/app/my-patients', icon: HeartHandshake, label: 'wf_nav_my_patients', perm: 'medical_records.view_own' },
    { to: '/app/patients', icon: UsersRound, label: 'tnav_patients', perm: 'patients.view' },
    { to: '/app/pharmacy', icon: Pill, label: 'tnav_pharmacy', perm: ['pharmacy.manage', 'prescriptions.write'] },
    { to: '/app/inpatient', icon: BedDouble, label: 'tnav_inpatient', perm: 'inpatient.view' },
    { to: '/app/physio', icon: Activity, label: 'tnav_physio', perm: 'physio.manage' },
    { to: '/app/aesthetics', icon: Sparkles, label: 'tnav_aesthetics', perm: 'aesthetics.manage' },
    { to: '/app/lab', icon: FlaskConical, label: 'tnav_lab', perm: ['lab.view', 'lab.manage'] },
  ] },
  { group: 'tnav_group_finance', items: [
    { to: '/app/invoices', icon: FileText, label: 'tnav_invoices', perm: 'invoices.view' },
    { to: '/app/payments', icon: Banknote, label: 'tnav_payments', perm: 'invoices.view' },
    { to: '/app/expenses', icon: ReceiptText, label: 'tnav_expenses', perm: 'expenses.manage' },
    { to: '/app/accounts', icon: Landmark, label: 'tnav_accounts', perm: 'bank_accounts.manage' },
    { to: '/app/reports', icon: BarChart3, label: 'tnav_reports', perm: 'reports.financial' },
    { to: '/app/insurance', icon: ShieldCheck, label: 'tnav_insurance', perm: 'insurance.manage' },
    { to: '/app/commissions', icon: Percent, label: 'tnav_commissions', perm: ['reports.financial', 'commissions.view_own'] },
    { to: '/app/services', icon: Stethoscope, label: 'tnav_services', perm: 'services.manage' },
  ] },
  { group: 'tnav_group_inventory', items: [
    { to: '/app/inventory', icon: Boxes, label: 'tnav_inventory', perm: 'inventory.view' },
    { to: '/app/suppliers', icon: Truck, label: 'tnav_suppliers', perm: 'suppliers.manage' },
  ] },
  { group: 'tnav_group_admin', items: [
    { to: '/app/staff', icon: Users, label: 'tnav_staff', perm: 'staff.view' },
    { to: '/app/roles', icon: KeyRound, label: 'tnav_roles', perm: 'roles.manage' },
    { to: '/app/branches', icon: Building, label: 'tnav_branches', perm: 'branches.manage' },
    { to: '/app/audit', icon: History, label: 'tnav_audit', perm: 'audit.view' },
    { to: '/app/settings', icon: Settings, label: 'tnav_settings', perm: 'settings.manage' },
    { to: '/app/support', icon: LifeBuoy, label: 'tnav_support', perm: 'support.create' },
  ] },
];

/** Shown instead of the app when the platform suspended the organization or the subscription ended (the API refuses too). */
function Blocked({ reason }) {
  const { t } = useI18n();
  const { logout, reload } = useAuth();
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600"><Lock className="h-6 w-6" /></div>
        <h1 className="text-lg font-semibold text-slate-900">{t(`blocked_${reason}`)}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{t(`blocked_${reason}_hint`)}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="secondary" onClick={reload}>{t('retry')}</Button>
          <Button variant="ghost" onClick={logout}>{t('logout')}</Button>
        </div>
      </div>
    </div>
  );
}

export default function TenantLayout() {
  const { can, context } = useAuth();
  const modules = context?.modules || [];
  const { t } = useI18n();
  const { org, date } = useOrg();

  if (org?.status === 'suspended') return <Blocked reason="suspended" />;
  if (org && !org.subscription_valid) return <Blocked reason="expired" />;

  const nav = NAV.map((s) => ({ ...s, items: s.items.filter((i) => (!i.perm || [].concat(i.perm).some(can)) && (!i.module || modules.includes(i.module))) }));
  const endsAt = org?.subscription_ends_at ? new Date(org.subscription_ends_at) : null;
  const daysLeft = endsAt ? Math.ceil((endsAt - Date.now()) / 86400000) : null;
  const banner = daysLeft !== null && daysLeft <= 7 && (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-800 sm:px-6 print:hidden">
      {t('sub_ending_banner', { date: date(org.subscription_ends_at), days: Math.max(daysLeft, 0) })}
    </div>
  );

  return <AppShell accountPath="/app/account" nav={nav} title={org?.name || t('app_short')} subtitle={t(`otype_${org?.type}`)} roleLabel={roleName(t)} banner={banner} headerExtra={<NotificationBell />} />;
}

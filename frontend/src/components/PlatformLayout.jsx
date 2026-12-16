import { Activity, Building2, CreditCard, FileClock, Gauge, LayoutGrid, LifeBuoy, Package, Receipt, Ticket, Users } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import AppShell from './AppShell';

const NAV = [
  { group: 'nav_group_main', items: [
    { to: '/platform', end: true, icon: Gauge, label: 'nav_dashboard', perm: 'platform.dashboard.view' },
    { to: '/platform/organizations', icon: Building2, label: 'nav_organizations', perm: 'platform.organizations.view' },
    { to: '/platform/catalog', icon: LayoutGrid, label: 'nav_catalog', perm: 'platform.organizations.view' },
  ] },
  { group: 'nav_group_billing', items: [
    { to: '/platform/plans', icon: Package, label: 'nav_plans', perm: 'platform.organizations.view' },
    { to: '/platform/subscriptions', icon: CreditCard, label: 'nav_subscriptions', perm: 'platform.subscriptions.manage' },
    { to: '/platform/payments', icon: Receipt, label: 'nav_payments', perm: 'platform.subscriptions.manage' },
    { to: '/platform/coupons', icon: Ticket, label: 'nav_coupons', perm: 'platform.subscriptions.manage' },
  ] },
  { group: 'nav_group_ops', items: [
    { to: '/platform/users', icon: Users, label: 'nav_users', perm: 'platform.users.manage' },
    { to: '/platform/support', icon: LifeBuoy, label: 'nav_support', perm: 'platform.support.manage' },
    { to: '/platform/audit', icon: FileClock, label: 'nav_audit', perm: 'platform.audit.view' },
    { to: '/platform/system', icon: Activity, label: 'nav_system', perm: 'platform.audit.view' },
  ] },
];

export default function PlatformLayout() {
  const { can } = useAuth();
  const { t } = useI18n();
  const nav = NAV.map((s) => ({ ...s, items: s.items.filter((i) => can(i.perm)) }));
  return <AppShell accountPath="/platform/account" nav={nav} title={t('app_short')} subtitle={t('platform_admin')} roleLabel={(r) => t(`role_${r.code}`)} />;
}

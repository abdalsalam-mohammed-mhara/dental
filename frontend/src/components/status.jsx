import { useI18n } from '../lib/i18n';
import { Badge } from './ui';

/** Organization state = status (active/suspended) combined with its subscription validity. */
export function OrgStatusBadge({ org }) {
  const { t } = useI18n();
  if (org.status === 'suspended') return <Badge tone="red">{t('suspended')}</Badge>;
  const sub = org.subscription;
  if (!sub) return <Badge tone="slate">{t('no_subscription')}</Badge>;
  if (sub.is_expired) return <Badge tone="amber">{t('expired')}</Badge>;
  if (sub.days_left <= 14) return <Badge tone="amber">{t('expiring')}</Badge>;
  return <Badge tone="green">{t('active')}</Badge>;
}

export function SubscriptionStatusBadge({ status }) {
  const { t } = useI18n();
  const tone = { trial: 'blue', active: 'green', cancelled: 'slate' }[status] || 'slate';
  return <Badge tone={tone}>{t(`sub_status_${status}`)}</Badge>;
}

export function TicketStatusBadge({ status }) {
  const { t } = useI18n();
  const tone = { open: 'blue', in_progress: 'brand', waiting: 'amber', resolved: 'green', closed: 'slate' }[status];
  return <Badge tone={tone}>{t(`ts_${status}`)}</Badge>;
}

export function PriorityBadge({ priority }) {
  const { t } = useI18n();
  const tone = { low: 'slate', normal: 'blue', high: 'amber', urgent: 'red' }[priority];
  return <Badge tone={tone}>{t(`prio_${priority}`)}</Badge>;
}

export function ActiveBadge({ active }) {
  const { t } = useI18n();
  return <Badge tone={active ? 'green' : 'slate'}>{active ? t('active') : t('inactive')}</Badge>;
}

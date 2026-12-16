import { Link } from 'react-router';
import { AlertTriangle } from 'lucide-react';
import { useResource } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { useOrg } from '../lib/org';
import { auditLabel } from '../lib/audit';
import { Button, Card, DefinitionList, Modal } from './ui';

/** Always on top of the patient's file and prescriptions when an allergy is recorded. */
export function AllergyBanner({ allergies }) {
  const { t } = useI18n();
  if (!allergies) return null;
  return (
    <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{t('med_allergy_banner', { x: allergies })}</span>
    </p>
  );
}

const KEYS = [['allergies', 'med_allergies'], ['chronic_diseases', 'med_chronic'], ['current_medications', 'med_current'], ['medical_history', 'med_history']];

/** Rendered only when the server sent the medical fields (clinical staff). */
export function MedicalCard({ patient }) {
  const { t } = useI18n();
  if (!('allergies' in patient)) return null;
  const filled = KEYS.filter(([k]) => patient[k]);
  return (
    <Card title={t('med_title')}>
      {filled.length ? (
        <dl className="space-y-3">
          {filled.map(([k, label]) => (
            <div key={k}><dt className="text-xs text-slate-500">{t(label)}</dt><dd className={`mt-0.5 whitespace-pre-wrap text-sm ${k === 'allergies' ? 'font-semibold text-rose-700' : 'text-slate-800'}`}>{patient[k]}</dd></div>
          ))}
        </dl>
      ) : <p className="text-sm text-slate-500">{t('med_none')}</p>}
    </Card>
  );
}

export function EmergencyContact({ patient }) {
  const { t } = useI18n();
  if (!patient.emergency_contact_name && !patient.emergency_contact_phone) return null;
  return <Card title={t('med_emergency_name')}><DefinitionList items={[[t('name'), patient.emergency_contact_name], [t('pf_phone'), patient.emergency_contact_phone && <a className="num text-brand-700" href={`tel:${patient.emergency_contact_phone}`}>{patient.emergency_contact_phone}</a>]]} /></Card>;
}

/** Managers only: who opened or changed this file lately. */
export function AccessLogCard({ patientId }) {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const res = useResource(`/patients/${patientId}/access-log`, { per_page: 8 });
  if (!res.data?.data?.length) return null;
  return (
    <Card title={t('aud_patient')} actions={<Link to="/app/audit?kind=access" className="text-sm text-brand-700 hover:underline">{t('aud_all')}</Link>}>
      <ul className="space-y-2 text-sm">
        {res.data.data.map((l) => (
          <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span><b className="font-medium text-slate-800">{l.user?.name || '—'}</b> <span className="text-slate-500">{auditLabel(t, l.action)}</span></span>
            <span className="num text-xs text-slate-500">{dateTime(l.created_at)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** conflict: the body of the server's 409 answer ({ conflicts: [{ drug, allergy }] }). */
export function AllergyConflictModal({ conflict, busy, onBack, onSave }) {
  const { t } = useI18n();
  return (
    <Modal open={!!conflict} onClose={onBack} size="sm" title={<span className="flex items-center gap-2 text-rose-700"><AlertTriangle className="h-5 w-5" />{t('rx_allergy_title')}</span>}
      footer={<><Button variant="danger-ghost" loading={busy} onClick={onSave}>{t('rx_allergy_save')}</Button><Button onClick={onBack}>{t('rx_allergy_back')}</Button></>}>
      <p className="text-sm text-slate-700">{t('rx_allergy_text')}</p>
      <ul className="my-3 space-y-1.5">
        {conflict?.conflicts.map((c, i) => <li key={i} className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900 ring-1 ring-rose-200"><bdi className="font-semibold">{c.drug}</bdi> ← {t('med_allergies')}: <bdi>{c.allergy}</bdi></li>)}
      </ul>
      <p className="text-xs leading-5 text-slate-500">{t('rx_allergy_note')}</p>
    </Modal>
  );
}

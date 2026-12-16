import { useState } from 'react';
import { Eye, EyeOff, UserCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useResource } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { Button, Card, Checkbox, ErrorState, LoadingBlock, cx, useToast } from './ui';

const MODES = [
  { code: 'all', icon: Eye },
  { code: 'separate', icon: EyeOff },
  { code: 'selected', icon: UserCheck },
];

/**
 * Who sees the patient's whole medical file. Used by the desk on the patient's behalf
 * (path = /patients/{id}/record-sharing) and by the patient in his app (/portal/record-sharing).
 * Only doctors who treated the patient can be chosen; the server enforces it.
 */
export default function RecordSharingCard({ path, canEdit = true, patientView = false }) {
  const { t } = useI18n();
  const toast = useToast();
  const res = useResource(path);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const data = res.data?.data;
  const v = draft || (data && { mode: data.mode, doctor_ids: data.doctor_ids });

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.put(path, v);
      res.setData({ data: r.data });
      setDraft(null);
      toast.success(t('wf_sh_saved'));
    } catch (e) {
      if (e.status === 422) setError(e.field('doctor_ids') || e.message);
      else toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };
  const toggleDoctor = (id) => setDraft({ ...v, doctor_ids: v.doctor_ids.includes(id) ? v.doctor_ids.filter((x) => x !== id) : [...v.doctor_ids, id] });

  return (
    <Card title={t(patientView ? 'wf_sh_title_patient' : 'wf_sh_title')}>
      {res.loading && !data ? <LoadingBlock /> : res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : v && (
        <div className="space-y-3">
          <p className="text-sm leading-6 text-slate-600">{t(patientView ? 'wf_sh_intro_patient' : 'wf_sh_intro')}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {MODES.map((m) => (
              <button key={m.code} type="button" disabled={!canEdit} onClick={() => { setDraft({ ...v, mode: m.code }); setError(''); }}
                className={cx('flex flex-col items-start gap-1 rounded-xl p-3 text-start ring-1 transition disabled:cursor-default',
                  v.mode === m.code ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white ring-slate-200 hover:ring-brand-300')}>
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><m.icon className="h-4 w-4 text-brand-600" />{t(`wf_sh_${m.code}`)}</span>
                <span className="text-xs leading-5 text-slate-500">{t(`wf_sh_${m.code}_hint`)}</span>
              </button>
            ))}
          </div>
          {v.mode === 'selected' && (
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="mb-2 text-xs font-semibold text-slate-500">{t('wf_sh_pick')}</p>
              {data.doctors.length ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {data.doctors.map((d) => <Checkbox key={d.id} label={d.name} checked={v.doctor_ids.includes(d.id)} disabled={!canEdit} onChange={() => toggleDoctor(d.id)} />)}
                </div>
              ) : <p className="text-sm text-slate-500">{t('wf_sh_no_doctors')}</p>}
            </div>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
          {canEdit && draft && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => { setDraft(null); setError(''); }}>{t('cancel')}</Button>
              <Button loading={busy} onClick={save}>{t('save')}</Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

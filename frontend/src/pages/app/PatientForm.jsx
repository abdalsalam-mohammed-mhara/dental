import { useEffect } from 'react';
import { api } from '../../lib/api';
import { nullable, useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { Button, Field, Input, Modal, Select, Textarea, useToast } from '../../components/ui';

const EMPTY = { first_name: '', last_name: '', gender: '', date_of_birth: '', phone: '', email: '', national_id: '', blood_type: '', address: '', notes: '', branch_id: '', file_number: '' };
const MEDICAL = { allergies: '', chronic_diseases: '', current_medications: '', medical_history: '' };
const EMERGENCY = { emergency_contact_name: '', emergency_contact_phone: '' };
const ALL = { ...EMPTY, ...EMERGENCY, ...MEDICAL };
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** Create (patient = null) or edit a patient's administrative data. */
export default function PatientFormModal({ open, patient, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const form = useForm(ALL);
  // The server leaves the medical fields out for those who may not see them: never overwrite what is hidden.
  const medical = !patient || 'allergies' in patient;
  const branches = useResource(open ? '/branches' : null);
  const v = form.values;

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues(patient ? { ...ALL, ...Object.fromEntries(Object.keys(ALL).map((k) => [k, patient[k] ?? ''])), date_of_birth: patient.date_of_birth?.slice(0, 10) || '' } : ALL);
  }, [open, patient]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, nullable(x)]));
    if (patient && !body.file_number) delete body.file_number;
    if (!medical) Object.keys(MEDICAL).forEach((k) => delete body[k]);
    try {
      const res = await form.submit(() => (patient ? api.patch(`/patients/${patient.id}`, body) : api.post('/patients', body)));
      toast.success(patient ? t('saved') : t('patient_created', { file: res.data.file_number }));
      onSaved(res.data);
    } catch (e) {
      if (e.status !== 422) toast.apiError(e);
      else if (e.errors?.plan) toast.error(e.errors.plan[0]);
    }
  };

  const text = (key, props = {}) => (
    <Field label={t(`pf_${key}`)} error={form.errors[key]} required={key === 'first_name'}>
      <Input value={v[key]} onChange={(e) => form.set(key, e.target.value)} {...props} />
    </Field>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={patient ? t('patient_edit') : t('patient_new')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} onClick={submit}>{t('save')}</Button></>}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {text('first_name', { autoFocus: true })}
        {text('last_name')}
        {text('phone', { dir: 'ltr', inputMode: 'tel' })}
        <Field label={t('pf_gender')} error={form.errors.gender}>
          <Select value={v.gender} onChange={(e) => form.set('gender', e.target.value)}>
            <option value="">—</option>
            <option value="male">{t('gender_male')}</option>
            <option value="female">{t('gender_female')}</option>
          </Select>
        </Field>
        {text('date_of_birth', { type: 'date', dir: 'ltr' })}
        <Field label={t('pf_blood_type')} error={form.errors.blood_type}>
          <Select value={v.blood_type} onChange={(e) => form.set('blood_type', e.target.value)} dir="ltr">
            <option value="">—</option>
            {BLOOD.map((b) => <option key={b} value={b}>{b}</option>)}
          </Select>
        </Field>
        {text('national_id', { dir: 'ltr' })}
        {text('email', { type: 'email', dir: 'ltr' })}
        <Field label={t('pf_file_number')} error={form.errors.file_number} hint={patient ? null : t('pf_file_number_hint')}>
          <Input dir="ltr" value={v.file_number} onChange={(e) => form.set('file_number', e.target.value)} />
        </Field>
        {branches.data?.data?.length > 1 && (
          <Field label={t('branch')} error={form.errors.branch_id}>
            <Select value={v.branch_id} onChange={(e) => form.set('branch_id', e.target.value)}>
              <option value="">{t('my_branch')}</option>
              {branches.data.data.filter((b) => b.is_active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('pf_address')} className="sm:col-span-2" error={form.errors.address}><Input value={v.address} onChange={(e) => form.set('address', e.target.value)} /></Field>
        <Field label={t('pf_notes')} className="sm:col-span-2" error={form.errors.notes} hint={t('pf_notes_hint')}><Textarea value={v.notes} onChange={(e) => form.set('notes', e.target.value)} /></Field>
        <Field label={t('med_emergency_name')} error={form.errors.emergency_contact_name}><Input value={v.emergency_contact_name} onChange={(e) => form.set('emergency_contact_name', e.target.value)} /></Field>
        <Field label={t('med_emergency_phone')} error={form.errors.emergency_contact_phone}><Input dir="ltr" inputMode="tel" value={v.emergency_contact_phone} onChange={(e) => form.set('emergency_contact_phone', e.target.value)} /></Field>
        {medical && (
          <fieldset className="grid grid-cols-1 gap-4 rounded-xl border border-rose-100 bg-rose-50/40 p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold text-rose-800">{t('med_title')}</legend>
            <p className="text-xs text-slate-500 sm:col-span-2">{t('med_hint')}</p>
            <Field label={t('med_allergies')} className="sm:col-span-2" error={form.errors.allergies} hint={t('med_allergies_hint')}><Input value={v.allergies} onChange={(e) => form.set('allergies', e.target.value)} /></Field>
            <Field label={t('med_chronic')} error={form.errors.chronic_diseases}><Textarea className="min-h-[64px]" value={v.chronic_diseases} onChange={(e) => form.set('chronic_diseases', e.target.value)} /></Field>
            <Field label={t('med_current')} error={form.errors.current_medications}><Textarea className="min-h-[64px]" value={v.current_medications} onChange={(e) => form.set('current_medications', e.target.value)} /></Field>
            <Field label={t('med_history')} className="sm:col-span-2" error={form.errors.medical_history}><Textarea className="min-h-[64px]" value={v.medical_history} onChange={(e) => form.set('medical_history', e.target.value)} /></Field>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}

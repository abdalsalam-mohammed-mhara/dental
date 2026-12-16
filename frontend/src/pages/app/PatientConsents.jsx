import { useEffect, useState } from 'react';
import { Ban, Eraser, FileSignature, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api, openFile } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { patientName, useOrg } from '../../lib/org';
import SignaturePad from '../../components/SignaturePad';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Select, useToast } from '../../components/ui';
import { VoidModal } from './InvoiceDetail';

const StatusBadge = ({ status }) => {
  const { t } = useI18n();
  return <Badge tone={status === 'signed' ? 'green' : 'red'}>{t(`cns_st_${status}`)}</Badge>;
};

export function PatientConsentsTab({ patient }) {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const res = useResource(`/patients/${patient.id}/consents`);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(null);
  return (
    <Card title={t('tab_consents')} actions={<Button size="sm" icon={FileSignature} onClick={() => setCreating(true)}>{t('cns_new')}</Button>}>
      <DataTable
        rows={res.data?.data}
        loading={res.loading}
        error={res.error}
        onRetry={res.reload}
        onRowClick={(c) => setOpen(c.id)}
        empty={<EmptyState title={t('cns_empty')} hint="" />}
        columns={[
          { key: 'title', label: t('cns_template'), render: (c) => <span className="font-medium text-slate-800">{c.title}</span> },
          { key: 'number', label: t('number'), render: (c) => <span className="num">{c.number}</span> },
          { key: 'procedure', label: t('cns_procedure') },
          { key: 'doctor', label: t('doctor'), render: (c) => c.doctor?.name || '—' },
          { key: 'signed_at', label: t('date'), render: (c) => <span className="num">{dateTime(c.signed_at)}</span> },
          { key: 'status', label: t('status'), render: (c) => <StatusBadge status={c.status} /> },
        ]}
      />
      <NewConsent open={creating} patient={patient} onClose={() => setCreating(false)} onDone={() => { setCreating(false); res.reload(); }} />
      <ConsentModal id={open} onClose={() => setOpen(null)} onChanged={res.reload} />
    </Card>
  );
}

function ConsentModal({ id, onClose, onChanged }) {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const toast = useToast();
  const res = useResource(id ? `/consents/${id}` : null);
  const [revoking, setRevoking] = useState(false);
  const c = res.data?.data?.id === id ? res.data.data : null;
  return (
    <>
      <Modal open={!!id && !revoking} onClose={onClose} size="lg" title={c ? <span>{c.title} <span className="num text-sm font-normal text-slate-500">{c.number}</span></span> : t('loading')}
        footer={c && <>{c.status === 'signed' && <Button variant="danger-ghost" icon={Ban} onClick={() => setRevoking(true)}>{t('cns_revoke')}</Button>}<Button variant="secondary" onClick={() => openFile(`/consents/${c.id}/pdf`).catch(toast.apiError)}>{t('pdf')}</Button></>}>
        {res.error ? <ErrorState error={res.error} /> : !c ? <LoadingBlock /> : (
          <div className="space-y-4">
            {c.status === 'revoked' && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{t('cns_st_revoked')} · <span className="num">{dateTime(c.revoked_at)}</span> — {c.revoke_reason}</p>}
            <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-7 text-slate-800">{c.body}</p>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="text-sm text-slate-600">
                <p>{t('cns_signer')}: <b className="text-slate-900">{c.signer_name}</b> ({t(`cns_${c.signer_relation}`)})</p>
                <p className="num text-start">{dateTime(c.signed_at)}</p>
                <p>{c.collector?.name}</p>
              </div>
              {c.signature && <img src={c.signature} alt={t('cns_signer')} className="max-h-28 max-w-[60%] border-b border-slate-300" />}
            </div>
            <p className={`flex items-center gap-1.5 text-xs ${c.intact ? 'text-emerald-700' : 'font-semibold text-rose-700'}`}>{c.intact ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}{t(c.intact ? 'cns_intact' : 'cns_tampered')}</p>
          </div>
        )}
      </Modal>
      <VoidModal open={revoking} title={t('cns_revoke')} hint={t('cns_revoke_hint')} onClose={() => setRevoking(false)}
        onConfirm={async (reason) => { await api.post(`/consents/${id}/revoke`, { reason }); setRevoking(false); onClose(); onChanged(); }} />
    </>
  );
}

/** Two steps: choose the form, then the patient reads the exact text and signs it. */
function NewConsent({ open, patient, onClose, onDone }) {
  const { t } = useI18n();
  const toast = useToast();
  const templates = useResource(open ? '/consent-templates' : null);
  const doctors = useResource(open ? '/doctors' : null);
  const form = useForm({});
  const v = form.values;
  const [text, setText] = useState(null);
  const [pad, setPad] = useState(0); // a new key clears the drawing

  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    setText(null);
    form.setValues({ template_id: '', doctor_id: '', procedure: '', signer_name: patientName(patient), signer_relation: 'self', signature: null });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = (templates.data?.data || []).filter((x) => x.is_active);
  const body = () => ({ template_id: Number(v.template_id) || null, doctor_id: Number(v.doctor_id) || null, procedure: v.procedure || null });
  const fail = (e) => e.status !== 422 && toast.apiError(e);
  const preview = () => form.submit(() => api.post(`/patients/${patient.id}/consents/preview`, body())).then((r) => setText(r.data)).catch(fail);
  const save = () => form.submit(() => api.post(`/patients/${patient.id}/consents`, { ...body(), signer_name: v.signer_name, signer_relation: v.signer_relation, signature: v.signature }))
    .then((r) => { toast.success(t('cns_signed', { number: r.data.number })); onDone(); }).catch(fail);
  const clear = () => { form.set('signature', null); setPad((x) => x + 1); };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={text ? text.title : t('cns_new')}
      footer={text
        ? <><Button variant="secondary" onClick={() => setText(null)}>{t('back')}</Button><Button icon={FileSignature} loading={form.submitting} disabled={!v.signature || !v.signer_name?.trim()} onClick={save}>{t('cns_save')}</Button></>
        : <><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={form.submitting} disabled={!v.template_id} onClick={preview}>{t('cns_next')}</Button></>}>
      {!text ? (
        templates.error ? <ErrorState error={templates.error} /> : !templates.data ? <LoadingBlock /> : !list.length ? <EmptyState title={t('cns_no_templates')} hint="" /> : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('cns_template')} required className="sm:col-span-2" error={form.errors.template_id}>
              <Select value={v.template_id} onChange={(e) => form.set('template_id', e.target.value)}><option value="">—</option>{list.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select>
            </Field>
            <Field label={t('doctor')} error={form.errors.doctor_id}><Select value={v.doctor_id} onChange={(e) => form.set('doctor_id', e.target.value)}><option value="">—</option>{doctors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label={t('cns_procedure')} error={form.errors.procedure}><Input maxLength={150} value={v.procedure} onChange={(e) => form.set('procedure', e.target.value)} /></Field>
          </div>
        )
      ) : (
        <div className="space-y-4">
          <p className="text-xs font-medium text-slate-500">{t('cns_read')}</p>
          <p className="scroll-thin max-h-[35dvh] overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-base leading-8 text-slate-900">{text.body}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('cns_signer')} required error={form.errors.signer_name}><Input maxLength={120} value={v.signer_name} onChange={(e) => form.set('signer_name', e.target.value)} /></Field>
            <Field label={t('cns_relation')}><Select value={v.signer_relation} onChange={(e) => form.set('signer_relation', e.target.value)}><option value="self">{t('cns_self')}</option><option value="guardian">{t('cns_guardian')}</option></Select></Field>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between"><span className="text-sm font-medium text-slate-700">{t('cns_sign_here')} <span className="text-rose-500">*</span></span><Button size="sm" variant="ghost" icon={Eraser} onClick={clear}>{t('cns_clear')}</Button></div>
            <SignaturePad key={pad} label={t('cns_sign_here')} onChange={(png) => form.set('signature', png)} />
            {form.errors.signature && <p className="mt-1 text-xs text-rose-600">{form.errors.signature}</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Columns2, FileText, ImageOff, Trash2, Upload } from 'lucide-react';
import { api, openFile } from '../../lib/api';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { fdiToPalmer } from '../../lib/teeth';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Select, Spinner, cx, useToast } from '../../components/ui';

const CATEGORIES = ['xray', 'photo_before', 'photo_after', 'photo', 'report', 'document'];
const TONES = { xray: 'blue', photo_before: 'amber', photo_after: 'green', photo: 'slate', report: 'violet', document: 'slate' };
const MAX_MB = 15;

/** Images need the sign-in token, so they are fetched like any other data and shown from memory. */
function ProtectedImage({ id, thumb, alt, className }) {
  const [state, setState] = useState({ url: null, failed: false });
  const ref = useRef(null);
  useEffect(() => {
    let url = null;
    let gone = false;
    const load = () => api.blob(`/attachments/${id}/file`, thumb ? { thumb: 1 } : undefined).then((b) => {
      if (gone) return;
      url = URL.createObjectURL(b);
      setState({ url, failed: false });
    }).catch(() => !gone && setState({ url: null, failed: true }));
    // Only what is on the screen is downloaded.
    const seen = new IntersectionObserver(([e]) => e.isIntersecting && (seen.disconnect(), load()), { rootMargin: '200px' });
    if (ref.current) seen.observe(ref.current);
    return () => {
      gone = true;
      seen.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, thumb]);
  return (
    <div ref={ref} className={cx('flex items-center justify-center', className)}>
      {state.url ? <img src={state.url} alt={alt} className="h-full w-full object-contain" /> : state.failed ? <ImageOff className="h-6 w-6 text-slate-400" /> : <Spinner />}
    </div>
  );
}

export function PatientFilesTab({ patient }) {
  const { t } = useI18n();
  const { user, can } = useAuth();
  const { day } = useOrg();
  const toast = useToast();
  const res = useResource(`/patients/${patient.id}/attachments`);
  const [filter, setFilter] = useState('');
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [comparing, setComparing] = useState(false);
  const all = res.data?.data || [];
  const rows = filter ? all.filter((a) => a.category === filter) : all;
  const before = all.filter((a) => a.category === 'photo_before' && a.mime.startsWith('image/'));
  const after = all.filter((a) => a.category === 'photo_after' && a.mime.startsWith('image/'));

  const open = (a) => (a.mime.startsWith('image/') ? setViewing(a) : openFile(`/attachments/${a.id}/file`).catch(toast.apiError));
  const remove = async (a) => {
    if (!(await toast.confirm(t('att_delete_confirm'), { danger: true, confirmLabel: t('delete') }))) return;
    try {
      await api.delete(`/attachments/${a.id}`);
      res.reload();
    } catch (e) {
      toast.apiError(e);
    }
  };

  return (
    <Card title={t('tab_files')} actions={
      <>
        {before.length > 0 && after.length > 0 && <Button size="sm" variant="secondary" icon={Columns2} onClick={() => setComparing(true)}>{t('att_compare')}</Button>}
        {res.data?.can.upload && <Button size="sm" icon={Upload} onClick={() => setUploading(true)}>{t('att_upload')}</Button>}
      </>
    }>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !res.data ? <LoadingBlock /> : (
        <>
          {!res.data.can.clinical && <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t('att_clinical_hidden')}</p>}
          {all.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {['', ...CATEGORIES.filter((c) => all.some((a) => a.category === c))].map((c) => (
                <button key={c} type="button" onClick={() => setFilter(c)} aria-pressed={filter === c} className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset', filter === c ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>{c ? t(`att_cat_${c}`) : t('all')}</button>
              ))}
            </div>
          )}
          {!rows.length ? <EmptyState title={t('att_empty')} hint="" /> : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {rows.map((a) => (
                <li key={a.id} className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <button type="button" onClick={() => open(a)} className="block w-full text-start">
                    {a.mime.startsWith('image/') ? <ProtectedImage id={a.id} thumb alt={a.title || a.original_name} className="h-32 w-full bg-slate-900/95" /> : <span className="flex h-32 items-center justify-center bg-slate-50"><FileText className="h-10 w-10 text-slate-400" /></span>}
                    <span className="block space-y-1 p-2.5">
                      <Badge tone={TONES[a.category]}>{t(`att_cat_${a.category}`)}{a.tooth_number ? ` · ${fdiToPalmer(a.tooth_number)}` : ''}</Badge>
                      <span className="block truncate text-sm font-medium text-slate-800">{a.title || a.original_name}</span>
                      <span className="block truncate text-xs text-slate-500"><span className="num">{day(a.taken_on)}</span> · {a.uploader?.name}</span>
                    </span>
                  </button>
                  {can('attachments.manage') && (a.uploaded_by === user?.id || can('medical_records.view_all')) && (
                    <button type="button" onClick={() => remove(a)} aria-label={t('delete')} title={t('delete')} className="absolute end-2 top-2 rounded-lg bg-white/90 p-1.5 text-rose-600 shadow hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <UploadModal open={uploading} patient={patient} onClose={() => setUploading(false)} onDone={() => { setUploading(false); res.reload(); }} />
      <Modal open={!!viewing} onClose={() => setViewing(null)} size="xl" title={viewing && (viewing.title || t(`att_cat_${viewing.category}`))}
        footer={<Button variant="secondary" onClick={() => openFile(`/attachments/${viewing.id}/file`).catch(toast.apiError)}>{t('att_open')}</Button>}>
        {viewing && <ProtectedImage id={viewing.id} alt={viewing.title || viewing.original_name} className="h-[65dvh] w-full rounded-lg bg-slate-900" />}
      </Modal>
      <CompareModal open={comparing} before={before} after={after} onClose={() => setComparing(false)} />
    </Card>
  );
}

function CompareModal({ open, before, after, onClose }) {
  const { t } = useI18n();
  const { day } = useOrg();
  const [pick, setPick] = useState({});
  const side = (key, list) => {
    const a = list.find((x) => x.id === pick[key]) || list[0];
    return (
      <div className="min-w-0 space-y-2">
        <Select value={a?.id} aria-label={t(`att_cat_${key}`)} onChange={(e) => setPick({ ...pick, [key]: Number(e.target.value) })}>
          {list.map((x) => <option key={x.id} value={x.id}>{t(`att_cat_${key}`)} — {x.title || day(x.taken_on)}</option>)}
        </Select>
        {a && <ProtectedImage key={a.id} id={a.id} alt={t(`att_cat_${key}`)} className="h-[38dvh] w-full rounded-lg bg-slate-900 sm:h-[55dvh]" />}
      </div>
    );
  };
  return <Modal open={open} onClose={onClose} size="xl" title={t('att_compare')}><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{side('photo_before', before)}{side('photo_after', after)}</div></Modal>;
}

function UploadModal({ open, patient, onClose, onDone }) {
  const { t } = useI18n();
  const { ymd } = useOrg();
  const toast = useToast();
  const form = useForm({});
  const v = form.values;
  useEffect(() => {
    if (!open) return;
    form.setErrors({});
    form.setValues({ file: null, category: 'xray', title: '', tooth_number: '', taken_on: ymd() });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (file) => {
    form.set('file', file || null);
    if (file && file.size > MAX_MB * 1048576) form.setErrors({ file: t('att_drop') });
  };
  const submit = async () => {
    try {
      await form.submit(() => api.upload(`/patients/${patient.id}/attachments`, v));
      toast.success(t('saved'));
      onDone();
    } catch (e) {
      if (e.status === 413) form.setErrors({ file: t('att_drop') });
      else if (e.status !== 422) toast.apiError(e);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('att_upload')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button icon={Upload} loading={form.submitting} disabled={!v.file || !!form.errors.file} onClick={submit}>{t('att_upload')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center focus-within:border-brand-500 hover:border-brand-400 sm:col-span-2">
          <Upload className="h-6 w-6 text-slate-400" />
          <span className="max-w-full truncate text-sm font-medium text-slate-700">{v.file ? v.file.name : t('att_drop')}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          {form.errors.file && <span className="text-xs text-rose-600">{form.errors.file}</span>}
        </label>
        <Field label={t('att_category')} error={form.errors.category}><Select value={v.category} onChange={(e) => form.set('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`att_cat_${c}`)}</option>)}</Select></Field>
        <Field label={t('att_taken')} error={form.errors.taken_on}><Input type="date" dir="ltr" max={ymd()} value={v.taken_on || ''} onChange={(e) => form.set('taken_on', e.target.value)} /></Field>
        <Field label={t('att_title')} error={form.errors.title}><Input maxLength={150} value={v.title || ''} onChange={(e) => form.set('title', e.target.value)} /></Field>
        <Field label={t('att_tooth')} hint={t('optional')} error={form.errors.tooth_number}><Input dir="ltr" maxLength={10} value={v.tooth_number || ''} onChange={(e) => form.set('tooth_number', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

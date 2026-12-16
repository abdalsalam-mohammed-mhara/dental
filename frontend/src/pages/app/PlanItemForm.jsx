import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Button, Field, Input, Modal, Select, Textarea, useToast } from '../../components/ui';
import { ALL_TEETH, SurfacePicker } from '../../components/dental';
import { fdiToPalmer } from '../../lib/teeth';

const empty = { service_id: '', description: '', tooth: '', surfaces: '', phase: '1', price: '', discount: '', notes: '', chart_entry_id: '' };

/**
 * Add or edit a treatment-plan procedure.
 * - item: the procedure to edit (draft plans only), or null to add.
 * - preset: initial values when adding (e.g. from a chart finding).
 * - findings: the patient's active findings, to link the procedure to a diagnosis.
 * The server decides the final price (catalog price unless the user manages prices).
 */
export default function PlanItemFormModal({ open, planId, item, preset, findings = [], onClose, onSaved }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const { money } = useOrg();
  const priceEditable = can('services.manage');
  const services = useResource(open ? '/services' : null, { filter: { is_active: 1 }, per_page: 100 });
  const serviceMap = useMemo(() => Object.fromEntries((services.data?.data || []).map((s) => [String(s.id), s])), [services.data]);
  const [v, setV] = useState(empty);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    const src = item || preset || {};
    setV({
      ...empty,
      ...Object.fromEntries(Object.entries(src).filter(([k]) => k in empty).map(([k, x]) => [k, x == null ? '' : String(x)])),
    });
  }, [open, item, preset]);

  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const pickService = (id) => {
    const s = serviceMap[id];
    set({ service_id: id, description: s ? s.name : v.description, price: s ? s.price : v.price });
  };
  const pickFinding = (id) => {
    const f = findings.find((x) => String(x.id) === id);
    set({ chart_entry_id: id, ...(f ? { tooth: f.tooth, surfaces: f.surfaces || '' } : {}) });
  };

  const locked = v.service_id && !priceEditable;
  const shownPrice = locked ? serviceMap[v.service_id]?.price ?? v.price : v.price;
  const total = Math.round((Number(shownPrice) || 0) * 100) - Math.round((Number(v.discount) || 0) * 100);

  const submit = async () => {
    setSaving(true);
    setErrors({});
    const body = {
      service_id: v.service_id ? Number(v.service_id) : null,
      description: v.description || null,
      tooth: v.tooth || null,
      surfaces: v.surfaces || null,
      phase: Number(v.phase) || 1,
      discount: v.discount || 0,
      notes: v.notes || null,
      chart_entry_id: v.chart_entry_id ? Number(v.chart_entry_id) : null,
    };
    if (!locked) body.price = v.price === '' ? null : v.price;
    try {
      const res = item ? await api.patch(`/treatment-plan-items/${item.id}`, body) : await api.post(`/treatment-plans/${planId}/items`, body);
      toast.success(t('plan_item_saved'));
      onSaved(res.data);
    } catch (e) {
      if (e.status === 422) {
        setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, x]) => [k, x[0]])));
        toast.error(e.message);
      } else toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={item ? t('plan_item_edit') : t('plan_item_add')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={saving} onClick={submit}>{t('save')}</Button></>}
    >
      {errors.plan && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{errors.plan}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('service')} error={errors.service_id}>
          <Select value={v.service_id} onChange={(e) => pickService(e.target.value)}>
            <option value="">{t('custom_item')}</option>
            {Object.values(serviceMap).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label={t('description')} required={!v.service_id} error={errors.description}>
          <Input value={v.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        {findings.length > 0 && (
          <Field label={t('linked_finding')} className="sm:col-span-2" hint={t('optional')} error={errors.chart_entry_id}>
            <Select value={v.chart_entry_id} onChange={(e) => pickFinding(e.target.value)}>
              <option value="">—</option>
              {findings.map((f) => (
                <option key={f.id} value={f.id}>{`${fdiToPalmer(f.tooth)}${f.surfaces ? ` ${f.surfaces}` : ''} — ${t(`cond_${f.condition}`)}`}</option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('tooth')} error={errors.tooth} hint={t('optional')}>
          <Select dir="ltr" value={v.tooth} onChange={(e) => set({ tooth: e.target.value })}>
            <option value="">{t('no_tooth')}</option>
            {ALL_TEETH.map((n) => <option key={n} value={n}>{fdiToPalmer(n)}</option>)}
          </Select>
        </Field>
        <Field label={t('surfaces')} error={errors.surfaces} hint={t('optional')}>
          <SurfacePicker value={v.surfaces} onChange={(s) => set({ surfaces: s })} disabled={!v.tooth} />
        </Field>
        <Field label={t('price')} required={!v.service_id} error={errors.price} hint={locked ? t('price_locked') : null}>
          <Input type="number" min="0" step="0.01" dir="ltr" disabled={locked} value={shownPrice} onChange={(e) => set({ price: e.target.value })} />
        </Field>
        <Field label={t('discount')} error={errors.discount}>
          <Input type="number" min="0" step="0.01" dir="ltr" value={v.discount} onChange={(e) => set({ discount: e.target.value })} />
        </Field>
        <Field label={t('phase')} error={errors.phase}>
          <Input type="number" min="1" max="20" dir="ltr" value={v.phase} onChange={(e) => set({ phase: e.target.value })} />
        </Field>
        <div className="flex items-end pb-2 text-sm">
          <span className="text-slate-500">{t('line_total')}:&nbsp;</span>
          <b className="num">{money(total / 100)}</b>
        </div>
        <Field label={t('notes')} className="sm:col-span-2" error={errors.notes}>
          <Textarea className="min-h-[60px]" value={v.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

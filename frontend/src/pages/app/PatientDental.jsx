import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, ClipboardList, Plus, Undo2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useOrg } from '../../lib/org';
import { Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Select, Textarea, cx, useToast } from '../../components/ui';
import { ChartLegend, CONDITIONS, ConditionSwatch, FindingStatusBadge, Odontogram, PlanStatusBadge, SURFACE_CONDITIONS, SurfacePicker } from '../../components/dental';
import { VoidModal } from './InvoiceDetail';
import PlanItemFormModal from './PlanItemForm';
import { fdiToPalmer } from '../../lib/teeth';

const OPEN_PLAN = ['draft', 'accepted', 'in_progress'];

// ---------------------------------------------------------------- Chart tab

export function ChartTab({ patient }) {
  const { t } = useI18n();
  const toast = useToast();
  const [v, setV] = useState(0);
  const chart = useResource(`/patients/${patient.id}/dental-chart`, { _v: v });
  const plans = useResource(`/patients/${patient.id}/treatment-plans`, { _v: v });
  const [dentition, setDentition] = useState('permanent');
  const [tooth, setTooth] = useState(null);
  const [voiding, setVoiding] = useState(null);
  const [planFor, setPlanFor] = useState(null); // finding to add to a plan

  const entries = useMemo(() => chart.data?.data.entries || [], [chart.data]);
  const active = useMemo(() => entries.filter((e) => e.status === 'active'), [entries]);
  const plannedTeeth = useMemo(
    () => new Set((plans.data?.data || []).filter((p) => OPEN_PLAN.includes(p.status)).flatMap((p) => p.items.filter((i) => i.status === 'planned' && i.tooth).map((i) => i.tooth))),
    [plans.data],
  );

  if (chart.error) return <ErrorState error={chart.error} onRetry={chart.reload} />;
  if (!chart.data) return <LoadingBlock />;
  const canWrite = chart.data.data.can_write;
  const reload = () => setV((x) => x + 1);

  const resolve = async (e) => {
    try {
      await api.post(`/dental-chart/${e.id}/resolve`);
      toast.success(t('finding_resolved'));
      reload();
    } catch (err) {
      toast.apiError(err);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
      <Card
        className="xl:col-span-3"
        title={t('tab_chart')}
        actions={
          <Select className="h-8 w-auto" value={dentition} onChange={(e) => { setDentition(e.target.value); setTooth(null); }} aria-label={t('tab_chart')}>
            <option value="permanent">{t('dentition_permanent')}</option>
            <option value="primary">{t('dentition_primary')}</option>
          </Select>
        }
      >
        <p className="mb-4 text-xs text-slate-500">{t('chart_hint')}</p>
        <Odontogram entries={active} dentition={dentition} selected={tooth} onSelect={setTooth} plannedTeeth={plannedTeeth} />
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="mb-2 text-xs font-semibold text-slate-500">{t('legend')}</p>
          <ChartLegend />
        </div>
      </Card>

      <div className="xl:col-span-2">
        {!tooth ? (
          <Card><EmptyState title={t('select_tooth')} hint={canWrite ? t('select_tooth_hint') : t('read_only_record')} /></Card>
        ) : (
          <ToothPanel
            key={tooth}
            patientId={patient.id}
            tooth={tooth}
            entries={entries.filter((e) => e.tooth === tooth)}
            canWrite={canWrite}
            onChanged={reload}
            onResolve={resolve}
            onVoid={setVoiding}
            onPlan={setPlanFor}
          />
        )}
      </div>

      <VoidModal
        open={!!voiding}
        title={t('finding_void')}
        hint={t('finding_void_hint')}
        onClose={() => setVoiding(null)}
        onConfirm={async (reason) => { await api.post(`/dental-chart/${voiding.id}/void`, { reason }); setVoiding(null); reload(); }}
      />
      <AddToPlan finding={planFor} plans={(plans.data?.data || []).filter((p) => OPEN_PLAN.includes(p.status))} findings={active} onClose={() => setPlanFor(null)} onSaved={() => { setPlanFor(null); reload(); }} />
    </div>
  );
}

function ToothPanel({ patientId, tooth, entries, canWrite, onChanged, onResolve, onVoid, onPlan }) {
  const { t } = useI18n();
  const toast = useToast();
  const { date } = useOrg();
  const [form, setForm] = useState({ condition: 'caries', surfaces: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const active = entries.filter((e) => e.status === 'active');
  const history = entries.filter((e) => e.status !== 'active');
  const needsSurface = SURFACE_CONDITIONS.includes(form.condition);

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      await api.post(`/patients/${patientId}/dental-chart`, { tooth, condition: form.condition, surfaces: needsSurface ? form.surfaces : null, notes: form.notes || null });
      toast.success(t('finding_saved'));
      setForm({ ...form, surfaces: '', notes: '' });
      onChanged();
    } catch (e) {
      if (e.status === 422) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, x]) => [k, x[0]])));
      else toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };

  const row = (e) => (
    <li key={e.id} className="py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <ConditionSwatch condition={e.condition} />
        <span className={cx('font-medium', e.status === 'void' ? 'text-slate-400 line-through' : 'text-slate-900')}>{t(`cond_${e.condition}`)}</span>
        {e.surfaces && <span className="num text-xs text-slate-500">{e.surfaces}</span>}
        <FindingStatusBadge status={e.status} />
      </div>
      <p className="mt-0.5 text-xs text-slate-500">{e.recorder?.name || '—'} · <span className="num">{date(e.recorded_at)}</span></p>
      {e.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{e.notes}</p>}
      {e.void_reason && <p className="mt-1 text-xs text-rose-600">{t('void_reason')}: {e.void_reason}</p>}
      {canWrite && e.status === 'active' && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" icon={ClipboardList} onClick={() => onPlan(e)}>{t('add_to_plan')}</Button>
          <Button size="sm" variant="ghost" icon={Check} onClick={() => onResolve(e)}>{t('finding_resolve')}</Button>
          <Button size="sm" variant="danger-ghost" icon={Undo2} onClick={() => onVoid(e)}>{t('finding_void')}</Button>
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-5">
      <Card title={<span>{t('tooth_n', { n: '' })}<span className="num">{fdiToPalmer(tooth)}</span></span>}>
        <p className="mb-1 text-xs font-semibold text-slate-500">{t('findings_active')}</p>
        {active.length ? <ul className="divide-y divide-slate-100">{active.map(row)}</ul> : <p className="py-2 text-sm text-slate-500">{t('no_findings')}</p>}
        {history.length > 0 && (
          <details className="mt-3 border-t border-slate-100 pt-3">
            <summary className="cursor-pointer text-xs font-semibold text-slate-500">{t('findings_history')} (<span className="num">{history.length}</span>)</summary>
            <ul className="divide-y divide-slate-100">{history.map(row)}</ul>
          </details>
        )}
      </Card>

      {canWrite ? (
        <Card title={t('finding_add')}>
          <div className="space-y-3">
            <Field label={t('finding')} error={errors.condition}>
              <Select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{t(`cond_${c}`)}</option>)}
              </Select>
            </Field>
            {needsSurface && (
              <Field label={t('surfaces')} hint={t('surfaces_hint')} error={errors.surfaces}>
                <SurfacePicker value={form.surfaces} onChange={(s) => setForm({ ...form, surfaces: s })} />
              </Field>
            )}
            <Field label={t('notes')} error={errors.notes}>
              <Textarea className="min-h-[60px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
            <Button className="w-full" icon={Plus} loading={saving} disabled={needsSurface && !form.surfaces} onClick={save}>{t('finding_add')}</Button>
          </div>
        </Card>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">{t('read_only_record')}</p>
      )}
    </div>
  );
}

/** Picks an open plan, then opens the procedure form pre-filled from the finding. */
function AddToPlan({ finding, plans, findings, onClose, onSaved }) {
  const { t } = useI18n();
  const [planId, setPlanId] = useState('');
  const chosen = planId || (plans.length === 1 ? String(plans[0].id) : '');
  if (!finding) return null;
  if (!plans.length) {
    return (
      <Modal open onClose={onClose} size="sm" title={t('add_to_plan')} footer={<Button variant="secondary" onClick={onClose}>{t('close')}</Button>}>
        <p className="text-sm text-slate-600">{t('no_open_plan')}</p>
      </Modal>
    );
  }
  if (!chosen) {
    return (
      <Modal open onClose={onClose} size="sm" title={t('add_to_plan')} footer={<Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>}>
        <ul className="space-y-2">
          {plans.map((p) => (
            <li key={p.id}>
              <button className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-start hover:bg-slate-50" onClick={() => setPlanId(String(p.id))}>
                <span className="font-medium text-slate-800">{p.title}</span>
                <PlanStatusBadge status={p.status} />
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    );
  }
  return (
    <PlanItemFormModal
      open
      planId={chosen}
      preset={{ chart_entry_id: finding.id, tooth: finding.tooth, surfaces: finding.surfaces }}
      findings={findings}
      onClose={() => { setPlanId(''); onClose(); }}
      onSaved={() => { setPlanId(''); onSaved(); }}
    />
  );
}

// ---------------------------------------------------------------- Plans tab

export function PlansTab({ patient }) {
  const { t } = useI18n();
  const { money, date } = useOrg();
  const navigate = useNavigate();
  const list = useResource(`/patients/${patient.id}/treatment-plans`);
  const [creating, setCreating] = useState(false);

  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingBlock />;
  const plans = list.data.data;

  return (
    <>
      <Card
        title={t('tab_plans')}
        actions={list.data.can_write && <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>{t('plan_new')}</Button>}
      >
        {!plans.length ? <EmptyState title={t('plans_empty')} hint={list.data.can_write ? t('plans_empty_hint') : ''} /> : (
          <ul className="divide-y divide-slate-100">
            {plans.map((p) => {
              const all = p.totals.planned_count + p.totals.completed_count;
              const pct = all ? Math.round((p.totals.completed_count / all) * 100) : 0;
              return (
                <li key={p.id}>
                  <button className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 py-3 text-start hover:bg-slate-50 sm:px-2" onClick={() => navigate(`/app/treatment-plans/${p.id}`)}>
                    <div className="min-w-[200px] flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{p.title}</span>
                        <PlanStatusBadge status={p.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">{p.doctor?.name || '—'} · <span className="num">{date(p.created_at)}</span></p>
                    </div>
                    <div className="w-40">
                      <p className="mb-1 text-xs text-slate-500">{t('plan_progress', { done: p.totals.completed_count, all })}</p>
                      <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${pct}%` }} /></div>
                    </div>
                    <div className="text-end">
                      <p className="text-xs text-slate-500">{t('plan_total')}</p>
                      <p className="num font-semibold text-slate-900">{money(p.totals.total)}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <NewPlanModal open={creating} patientId={patient.id} onClose={() => setCreating(false)} onSaved={(p) => navigate(`/app/treatment-plans/${p.id}`)} />
    </>
  );
}

function NewPlanModal({ open, patientId, onClose, onSaved }) {
  const { t } = useI18n();
  const toast = useToast();
  const [v, setV] = useState({ title: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    setErrors({});
    try {
      const res = await api.post(`/patients/${patientId}/treatment-plans`, { title: v.title, notes: v.notes || null });
      toast.success(t('plan_created'));
      onSaved(res.data);
    } catch (e) {
      if (e.status === 422) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, x]) => [k, x[0]])));
      else toast.apiError(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('plan_new')} footer={<><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button loading={saving} disabled={!v.title.trim()} onClick={submit}>{t('save')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('plan_title')} required error={errors.title}><Input autoFocus placeholder={t('plan_title_ph')} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label={t('notes')} error={errors.notes}><Textarea value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

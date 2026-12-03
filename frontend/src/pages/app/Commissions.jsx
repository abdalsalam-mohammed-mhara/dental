import { useState } from 'react';
import { ArrowRight, Printer } from 'lucide-react';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, PageHeader, Select } from '../../components/ui';
import { presetRange } from './Reports';
import DoctorFile from './DoctorFile';

/**
 * Doctor commissions on money collected in the period. Managers see every doctor and open the
 * doctor's yearly file (DoctorFile: months, invoices, payouts); a doctor with
 * commissions.view_own sees only their own file (the API enforces it).
 */
export default function Commissions() {
  const { t } = useI18n();
  const { can, user } = useAuth();
  const { money, ymd, day } = useOrg();
  const today = ymd();
  const all = can('reports.financial');
  const [preset, setPreset] = useState('this_month');
  const [range, setRange] = useState(() => presetRange('this_month', today));
  const [doctorId, setDoctorId] = useState(null);
  const own = !all || !!doctorId;
  // The list of doctors for the period; one doctor opens his yearly file (DoctorFile).
  const res = useResource(own ? null : '/reports/commissions', range);
  const r = res.data?.data;
  const [doctorName, setDoctorName] = useState('');

  const choose = (p) => {
    setPreset(p);
    if (p !== 'custom') setRange(presetRange(p, today));
  };

  return (
    <>
      <PageHeader
        back={all && doctorId ? <button type="button" onClick={() => setDoctorId(null)} className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('all_doctors')}</button> : null}
        title={own ? `${t('df_title')} — ${all ? doctorName : user?.name}` : t('tnav_commissions')}
        subtitle={!own && r ? `${t('from')} ${day(r.period.from)} ${t('to')} ${day(r.period.to)}` : null}
        actions={own ? null : (
          <div className="flex flex-wrap items-end gap-2 print:hidden">
            <Field label={t('report_period')}>
              <Select className="h-9 w-36" value={preset} onChange={(e) => choose(e.target.value)}>
                <option value="this_month">{t('this_month')}</option>
                <option value="last_month">{t('last_month')}</option>
                <option value="this_year">{t('this_year')}</option>
                <option value="custom">{t('custom')}</option>
              </Select>
            </Field>
            {preset === 'custom' && (
              <>
                <Field label={t('from')}><Input type="date" dir="ltr" className="h-9 w-36" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
                <Field label={t('to')}><Input type="date" dir="ltr" className="h-9 w-36" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
              </>
            )}
            <Button variant="secondary" icon={Printer} disabled={!r} onClick={() => window.print()}>{t('print')}</Button>
          </div>
        )}
      />
      {!own && <p className="mb-4 text-xs leading-5 text-slate-500">{t('commission_basis_hint')}</p>}
      {own ? <DoctorFile doctorId={all ? doctorId : user.id} /> : res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !r ? <LoadingBlock /> : (
        <Card bodyClassName="p-0">
          {!r.doctors.length ? <EmptyState title={t('no_data_period')} hint="" /> : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-2.5 text-start">{t('doctor')}</th>
                    <th className="px-3 py-2.5 text-end">{t('r_count')}</th>
                    <th className="px-3 py-2.5 text-end">{t('r_collected')}</th>
                    <th className="px-3 py-2.5 text-end">{t('commission_base')}</th>
                    <th className="px-5 py-2.5 text-end">{t('commission_due')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.doctors.map((d) => (
                    <tr key={d.doctor_id} className="cursor-pointer hover:bg-slate-50" onClick={() => { setDoctorId(d.doctor_id); setDoctorName(d.name); }}>
                      <td className="px-5 py-2.5 font-medium text-brand-700">{d.name}</td>
                      <td className="num px-3 py-2.5 text-end text-slate-600">{d.invoice_count}</td>
                      <td className="num px-3 py-2.5 text-end">{money(d.collected)}</td>
                      <td className="num px-3 py-2.5 text-end text-slate-600">{money(d.base)}</td>
                      <td className="num px-5 py-2.5 text-end font-semibold">{money(d.commission)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-semibold">
                    <td className="px-5 py-2.5" colSpan={5}>{t('total')}</td>
                    <td className="num px-5 py-2.5 text-end">{money(r.total_commission)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  );
}

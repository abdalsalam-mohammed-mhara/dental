import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Printer } from 'lucide-react';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, PageHeader, Select } from '../../components/ui';
import { presetRange } from './Reports';

/**
 * Doctor commissions on money collected in the period. Managers see every doctor and open one;
 * a doctor with commissions.view_own sees only their own lines (the API enforces it).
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
  const res = useResource('/reports/commissions', { ...range, doctor_id: all ? doctorId : null });
  const r = res.data?.data;
  const own = !all || doctorId;
  const doctor = own ? (r?.doctors?.[0] ?? null) : null;

  const choose = (p) => {
    setPreset(p);
    if (p !== 'custom') setRange(presetRange(p, today));
  };

  return (
    <>
      <PageHeader
        back={all && doctorId ? <button type="button" onClick={() => setDoctorId(null)} className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('all_doctors')}</button> : null}
        title={own ? `${t('tnav_commissions')} — ${doctor?.name || (all ? '' : user?.name)}` : t('tnav_commissions')}
        subtitle={r ? `${t('from')} ${day(r.period.from)} ${t('to')} ${day(r.period.to)}` : null}
        actions={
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
        }
      />
      <p className="mb-4 text-xs leading-5 text-slate-500">{t('commission_basis_hint')}</p>
      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !r ? <LoadingBlock /> : own ? (
        <Card bodyClassName="p-0">
          {doctor && (
            <div className="grid grid-cols-2 gap-4 border-b border-slate-100 p-4 sm:grid-cols-4 sm:p-5">
              <Stat label={t('commission_rate')} value={doctor.rate != null ? `${Number(doctor.rate)}%` : '—'} />
              <Stat label={t('r_collected')} value={money(doctor.collected)} />
              <Stat label={t('commission_base')} value={money(doctor.base)} />
              <Stat label={t('commission_due')} value={money(doctor.commission)} strong />
            </div>
          )}
          {!r.lines?.length ? <EmptyState title={t('no_data_period')} hint="" /> : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-2.5 text-start">{t('date')}</th>
                    <th className="px-3 py-2.5 text-start">{t('invoice')}</th>
                    <th className="px-3 py-2.5 text-start">{t('patient')}</th>
                    <th className="px-3 py-2.5 text-end">{t('r_collected')}</th>
                    <th className="px-3 py-2.5 text-end">{t('commission_base')}</th>
                    <th className="px-5 py-2.5 text-end">{t('commission_due')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.lines.map((l, i) => (
                    <tr key={i}>
                      <td className="num px-5 py-2 text-slate-600">{day(l.date)}</td>
                      <td className="px-3 py-2">
                        {can('invoices.view') ? <Link to={`/app/invoices/${l.invoice_id}`} className="num font-medium text-brand-700 hover:underline">{l.invoice_number}</Link> : <span className="num">{l.invoice_number}</span>}
                        <span className="num ms-1 text-xs text-slate-400">{l.receipt_number}</span>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{l.patient || '—'}</td>
                      <td className="num px-3 py-2 text-end">{money(l.collected)}</td>
                      <td className="num px-3 py-2 text-end text-slate-600">{money(l.base)}</td>
                      <td className="num px-5 py-2 text-end font-medium">{money(l.commission)}</td>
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
      ) : (
        <Card bodyClassName="p-0">
          {!r.doctors.length ? <EmptyState title={t('no_data_period')} hint="" /> : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-2.5 text-start">{t('doctor')}</th>
                    <th className="px-3 py-2.5 text-end">{t('commission_rate')}</th>
                    <th className="px-3 py-2.5 text-end">{t('r_count')}</th>
                    <th className="px-3 py-2.5 text-end">{t('r_collected')}</th>
                    <th className="px-3 py-2.5 text-end">{t('commission_base')}</th>
                    <th className="px-5 py-2.5 text-end">{t('commission_due')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.doctors.map((d) => (
                    <tr key={d.doctor_id} className="cursor-pointer hover:bg-slate-50" onClick={() => setDoctorId(d.doctor_id)}>
                      <td className="px-5 py-2.5 font-medium text-brand-700">{d.name}</td>
                      <td className="num px-3 py-2.5 text-end text-slate-600">{d.rate != null ? `${Number(d.rate)}%` : '—'}</td>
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

function Stat({ label, value, strong }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`num mt-0.5 text-start ${strong ? 'text-xl font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>{value}</p>
    </div>
  );
}

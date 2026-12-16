import { useMemo, useState } from 'react';
import { Banknote, Download, FileText, Package, Percent, Printer, Receipt, Scale, Stethoscope, TrendingUp, Wallet } from 'lucide-react';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useOrg } from '../../lib/org';
import { Kpi, TrendChart, CategoryBars } from '../../components/charts';
import { Button, Card, ErrorState, Field, Input, LoadingBlock, PageHeader, Select, Tabs } from '../../components/ui';
import ReportDetails from './ReportDetails';

const pad = (n) => String(n).padStart(2, '0');

/** Period presets computed from the clinic's "today" (YYYY-MM-DD). */
export function presetRange(preset, today) {
  const [y, m] = today.split('-').map(Number);
  const lastDay = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  if (preset === 'last_month') {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(lastDay(py, pm))}` };
  }
  if (preset === 'this_year') return { from: `${y}-01-01`, to: today };
  return { from: `${y}-${pad(m)}-01`, to: today };
}

function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Financial report: one period, clinic calendar days. Figures come from the server; nothing is computed here but shares. */
export default function Reports() {
  const { t } = useI18n();
  const { money, ymd, dayLabel, day } = useOrg();
  const today = ymd();
  const [preset, setPreset] = useState('this_month');
  const [range, setRange] = useState(() => presetRange('this_month', today));
  const [view, setView] = useState('summary');
  const res = useResource(view === 'summary' ? '/reports/financial' : null, range);
  const r = res.data?.data;

  const choose = (p) => {
    setPreset(p);
    if (p !== 'custom') setRange(presetRange(p, today));
  };

  const shortDay = useMemo(() => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }), []);
  const daily = (key) => (r?.daily || []).map((d) => ({ label: shortDay.format(new Date(`${d.date}T12:00:00Z`)), tip: dayLabel(d.date), total: Number(d[key]) }));

  const exportCsv = () => {
    const rows = [
      [t('report_period'), r.period.from, r.period.to],
      [],
      [t('r_invoiced'), r.summary.invoiced, t('r_invoices_n', { n: r.summary.invoice_count })],
      [t('r_discounts'), r.summary.discounts],
      [t('r_collected'), r.summary.collected, t('r_receipts_n', { n: r.summary.receipt_count })],
      [t('r_expenses'), r.summary.expenses],
      [t('r_net'), r.summary.net],
      [t('r_services_revenue'), r.summary.services_revenue],
      [t('r_products_revenue'), r.summary.products_revenue],
      [t('r_products_cost'), r.summary.products_cost],
      [t('r_services_discounts'), r.summary.services_discounts],
      ...(Number(r.summary.tax) > 0 ? [[t('rep_tax'), r.summary.tax]] : []),
      [t('r_services_collected'), r.summary.services_collected],
      [t('r_products_discounts'), r.summary.products_discounts],
      [t('r_products_collected'), r.summary.products_collected],
      [t('r_products_profit'), r.summary.products_profit],
      [t('r_outstanding'), r.outstanding.total, t('r_invoices_n', { n: r.outstanding.invoice_count })],
      [],
      [t('r_by_method'), t('r_count'), t('amount')],
      ...r.collections_by_method.map((x) => [t(`pm_${x.method}`), x.count, x.total]),
      [],
      [t('r_by_category'), t('r_count'), t('amount')],
      ...r.expenses_by_category.map((x) => [x.category, x.count, x.total]),
      [],
      [t('r_by_doctor'), t('r_count'), t('r_invoiced'), t('r_paid')],
      ...r.by_doctor.map((x) => [x.name || t('no_doctor'), x.invoice_count, x.invoiced, x.paid]),
      [],
      [t('r_by_service'), t('qty'), t('amount')],
      ...r.by_service.map((x) => [x.name, x.quantity, x.total]),
      [],
      [t('r_by_product'), t('qty'), t('amount')],
      ...(r.by_product || []).map((x) => [x.name, x.quantity, x.total]),
      [],
      [t('r_aging'), t('amount')],
      ...Object.entries(r.outstanding.buckets).map(([k, v]) => [t(`aging_${k}`), v]),
      [],
      [t('date'), t('r_collected'), t('r_expenses')],
      ...r.daily.map((d) => [d.date, d.collected, d.expenses]),
    ];
    // BOM so Excel opens Arabic text correctly.
    const blob = new Blob(['﻿', rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `financial-report_${r.period.from}_${r.period.to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const share = (v, total) => (Number(total) > 0 ? `${Math.round((Number(v) / Number(total)) * 100)}%` : '—');

  return (
    <>
      <PageHeader
        title={t('tnav_reports')}
        subtitle={view === 'details' ? `${t('from')} ${day(range.from)} ${t('to')} ${day(range.to)}` : r ? `${t('from')} ${day(r.period.from)} ${t('to')} ${day(r.period.to)}` : null}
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
            {view === 'summary' && <Button variant="secondary" icon={Download} disabled={!r} onClick={exportCsv}>{t('export_csv')}</Button>}
            <Button variant="secondary" icon={Printer} disabled={view === 'summary' && !r} onClick={() => window.print()}>{t('print')}</Button>
          </div>
        }
      />
      <div className="print:hidden">
        <Tabs value={view} onChange={setView} tabs={[{ value: 'summary', label: t('rd_summary_tab') }, { value: 'details', label: t('rd_details_tab') }]} />
      </div>
      {view === 'details' ? <ReportDetails range={range} /> : res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !r ? <LoadingBlock /> : (
        <div className={res.loading ? 'opacity-60 transition-opacity' : ''}>
          <div className="stagger mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={FileText} label={t('r_invoiced')} value={money(r.summary.invoiced)} sub={`${t('r_invoices_n', { n: r.summary.invoice_count })} · ${t('r_discounts')}: ${money(r.summary.discounts)}`} />
            <Kpi icon={Banknote} label={t('r_collected')} value={money(r.summary.collected)} sub={t('r_receipts_n', { n: r.summary.receipt_count })} tone="sky" />
            <Kpi icon={Wallet} label={t('r_expenses')} value={money(r.summary.expenses)} tone="rose" />
            <Kpi icon={Scale} label={t('r_net')} value={money(r.summary.net)} sub={t('r_net_hint')} tone="violet" />
          </div>
          <p className="mb-4 text-xs leading-5 text-slate-500">{t('r_basis_hint')}</p>

          {/* Services and retail products are never mixed: products pay no doctor share. */}
          <div className="stagger mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Kpi icon={Stethoscope} label={t('r_services_revenue')} value={money(r.summary.services_revenue)} sub={t('r_services_revenue_hint')} />
            <Kpi icon={Percent} label={t('r_services_discounts')} value={money(r.summary.services_discounts)} sub={t('r_kind_discounts_hint')} tone="rose" />
            <Kpi icon={Banknote} label={t('r_services_collected')} value={money(r.summary.services_collected)} sub={t('r_kind_collected_hint')} tone="sky" />
          </div>
          <div className="stagger mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi icon={Package} label={t('r_products_revenue')} value={money(r.summary.products_revenue)} sub={`${t('r_products_cost')}: ${money(r.summary.products_cost)}`} tone="amber" />
            <Kpi icon={Percent} label={t('r_products_discounts')} value={money(r.summary.products_discounts)} sub={t('r_kind_discounts_hint')} tone="rose" />
            <Kpi icon={Banknote} label={t('r_products_collected')} value={money(r.summary.products_collected)} sub={t('r_kind_collected_hint')} tone="amber" />
            <Kpi icon={TrendingUp} label={t('r_products_profit')} value={money(r.summary.products_profit)} sub={t('r_products_profit_hint')} tone="sky" />
          </div>

          <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card title={t('r_daily_collected')}><TrendChart kind="bar" format={money} rows={daily('collected')} /></Card>
            <Card title={t('r_daily_expenses')}><TrendChart kind="bar" format={money} rows={daily('expenses')} /></Card>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card title={t('r_by_method')}>
              <BreakdownTable
                empty={t('no_data_period')}
                head={[t('method'), t('r_count'), t('amount'), t('r_share')]}
                rows={r.collections_by_method.map((x) => [t(`pm_${x.method}`), x.count, money(x.total), share(x.total, r.summary.collected)])}
              />
            </Card>
            <Card title={t('r_by_category')}>
              {r.expenses_by_category.length ? (
                <CategoryBars format={money} rows={r.expenses_by_category.map((x) => ({ key: x.category, label: `${x.category} (${x.count})`, value: Number(x.total) }))} />
              ) : <p className="py-6 text-center text-sm text-slate-500">{t('no_data_period')}</p>}
            </Card>
            <Card title={t('r_by_doctor')}>
              <BreakdownTable
                empty={t('no_data_period')}
                head={[t('doctor'), t('r_count'), t('r_invoiced'), t('r_paid')]}
                rows={r.by_doctor.map((x) => [x.name || t('no_doctor'), x.invoice_count, money(x.invoiced), money(x.paid)])}
              />
            </Card>
            <Card title={t('r_by_service')}>
              <BreakdownTable
                empty={t('no_data_period')}
                head={[t('service'), t('qty'), t('amount'), t('r_share')]}
                rows={r.by_service.map((x) => [x.name, x.quantity, money(x.total), share(x.total, r.summary.services_revenue)])}
              />
            </Card>
            <Card title={t('r_by_product')}>
              <BreakdownTable
                empty={t('no_data_period')}
                head={[t('product'), t('qty'), t('amount'), t('r_share')]}
                rows={(r.by_product || []).map((x) => [x.name, x.quantity, money(x.total), share(x.total, r.summary.products_revenue)])}
              />
            </Card>
          </div>

          <Card title={<span className="inline-flex items-center gap-2"><Receipt className="h-4 w-4 text-slate-400" />{t('r_aging')}</span>}>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3 text-sm text-slate-600">
              <span>{t('r_outstanding')}: <b className="num text-lg text-slate-900">{money(r.outstanding.total)}</b></span>
              <span>{t('r_invoices_n', { n: r.outstanding.invoice_count })}</span>
            </div>
            <BreakdownTable
              head={[t('r_aging'), t('amount'), t('r_share')]}
              rows={Object.entries(r.outstanding.buckets).map(([k, v]) => [t(`aging_${k}`), money(v), share(v, r.outstanding.total)])}
            />
          </Card>
        </div>
      )}
    </>
  );
}

/** Plain table: first column text, the rest numeric (end-aligned). */
function BreakdownTable({ head, rows, empty }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
            {head.map((h, i) => <th key={i} className={`py-2 ${i ? 'px-2 text-end' : 'pe-2 text-start'}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((c, i) => <td key={i} className={`py-2 ${i ? 'num px-2 text-end text-slate-700' : 'max-w-[14rem] truncate pe-2 text-slate-900'}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

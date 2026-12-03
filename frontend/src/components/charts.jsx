import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { cx } from './ui';

// Single-series charts: one brand hue, no legend (the card title names the series).
const SERIES = '#e2570b'; // brand-600
const GRID = '#e2e8f0';
const AXIS = '#64748b';

export function Kpi({ icon: Icon, label, value, sub, trend, tone = 'brand' }) {
  const tones = { brand: 'bg-brand-50 text-brand-600', amber: 'bg-amber-50 text-amber-600', rose: 'bg-rose-50 text-rose-600', sky: 'bg-sky-50 text-sky-600', violet: 'bg-violet-50 text-violet-600' };
  return (
    <div className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md hover:shadow-brand-100/60">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-slate-500">{label}</p>
        <span className={cx('rounded-lg p-2 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6', tones[tone])}><Icon className="h-4 w-4" /></span>
      </div>
      <p className="num mt-1 text-start text-2xl font-bold text-slate-900">{value}</p>
      {(sub || trend != null) && (
        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
          {trend != null && (
            <span className={cx('inline-flex items-center gap-0.5 font-medium', trend >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
              {trend >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
              <span className="num">{trend > 0 ? '+' : ''}{trend}%</span>
            </span>
          )}
          {sub}
        </div>
      )}
    </div>
  );
}

function ChartTooltip({ active, payload, format }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="text-slate-500">{payload[0].payload.tip ?? payload[0].payload.label}</p>
      <p className="num mt-0.5 text-sm font-semibold text-slate-900">{format(payload[0].value)}</p>
    </div>
  );
}

/**
 * rows: [{ label, total, tip? }] — label is the axis tick, tip (optional) the tooltip heading.
 */
export function TrendChart({ rows, format, kind = 'area', height = 'h-56' }) {
  const { dir } = useI18n();
  const common = { data: rows, margin: { top: 8, right: 8, left: 0, bottom: 0 } };
  const axes = (
    <>
      <CartesianGrid stroke={GRID} vertical={false} />
      <XAxis dataKey="label" reversed={dir === 'rtl'} tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={12} />
      <YAxis orientation={dir === 'rtl' ? 'right' : 'left'} tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} width={48} allowDecimals={false} />
      <Tooltip content={<ChartTooltip format={format} />} cursor={kind === 'bar' ? { fill: '#f1f5f9' } : { stroke: '#94a3b8', strokeDasharray: '3 3' }} />
    </>
  );
  return (
    <div className={cx(height, 'w-full')} dir="ltr">
      <ResponsiveContainer>
        {kind === 'bar' ? (
          <BarChart {...common}>
            {axes}
            <Bar dataKey="total" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        ) : (
          <AreaChart {...common}>
            <defs>
              <linearGradient id="fillSeries" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES} stopOpacity={0.18} />
                <stop offset="100%" stopColor={SERIES} stopOpacity={0} />
              </linearGradient>
            </defs>
            {axes}
            <Area type="monotone" dataKey="total" stroke={SERIES} strokeWidth={2} fill="url(#fillSeries)" dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal bars for category magnitudes, labelled directly (no legend, no color coding). */
export function CategoryBars({ rows, format }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1 flex items-center justify-between gap-2 text-sm">
            <span className="truncate text-slate-700">{r.label}</span>
            <span className="num font-semibold text-slate-900">{format(r.value)}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full bg-brand-600 transition-all" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 6 : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

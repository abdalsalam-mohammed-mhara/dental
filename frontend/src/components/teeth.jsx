import { useState } from 'react';
import { useI18n } from '../lib/i18n';
import { QUADRANTS, isPrimary, quadrantRow, sortTeeth } from '../lib/teeth';
import { cx } from './ui';

/**
 * Multi-tooth picker in Palmer notation. Four quadrants laid out as the dentist sees the mouth
 * (UR | UL over LR | LL), with a permanent / primary (milk teeth) switch. value: ['UR6', 'LLD', …].
 */
export function ToothPicker({ value = [], onChange, className }) {
  const { t } = useI18n();
  const [dentition, setDentition] = useState(() => (value.length && value.every(isPrimary) ? 'primary' : 'permanent'));
  const selected = new Set(value);
  const toggle = (code) => onChange(sortTeeth(selected.has(code) ? value.filter((c) => c !== code) : [...value, code]));
  const quadrant = (q) => (
    <div className={cx('flex flex-col gap-1', q === 'UR' || q === 'LR' ? 'items-end border-e-2 border-slate-300 pe-2' : 'items-start ps-2')}>
      {(q === 'UR' || q === 'UL') && <span className="text-[10px] font-bold text-slate-400">{q}</span>}
      <div className="flex gap-1">
        {quadrantRow(q, dentition).map((n) => {
          const code = q + n;
          const on = selected.has(code);
          return (
            <button key={code} type="button" onClick={() => toggle(code)} aria-pressed={on} title={code}
              className={cx('num flex h-8 w-7 items-center justify-center rounded-md text-xs font-semibold ring-1 transition sm:w-8',
                on ? 'bg-brand-gradient text-white ring-brand-500 shadow' : 'bg-white text-slate-600 ring-slate-200 hover:ring-brand-300')}>
              {n}
            </button>
          );
        })}
      </div>
      {(q === 'LR' || q === 'LL') && <span className="text-[10px] font-bold text-slate-400">{q}</span>}
    </div>
  );

  return (
    <div className={cx('space-y-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
          {['permanent', 'primary'].map((d) => (
            <button key={d} type="button" onClick={() => setDentition(d)}
              className={cx('rounded-md px-2.5 py-1 font-medium transition', dentition === d ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-brand-700')}>
              {t(d === 'permanent' ? 'wf_teeth_permanent' : 'wf_teeth_primary')}
            </button>
          ))}
        </div>
        {value.length > 0 && (
          <button type="button" className="text-xs text-rose-600 hover:underline" onClick={() => onChange([])}>{t('wf_teeth_clear')}</button>
        )}
      </div>
      <div dir="ltr" className="scroll-thin overflow-x-auto pb-1">
        <div className="mx-auto w-max space-y-1">
          <div className="flex">{quadrant('UR')}{quadrant('UL')}</div>
          <div className="h-px bg-slate-300" />
          <div className="flex">{quadrant('LR')}{quadrant('LL')}</div>
        </div>
      </div>
      {value.length > 0 && <div className="flex justify-center"><TeethChips teeth={value} /></div>}
      <p className="text-center text-[11px] text-slate-400">{t('wf_teeth_hint')}</p>
    </div>
  );
}

/** Small chips listing teeth: UR6 · LL7. */
export function TeethChips({ teeth }) {
  if (!teeth?.length) return null;
  return (
    <span dir="ltr" className="inline-flex flex-wrap gap-1">
      {teeth.map((c) => <span key={c} className="num rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-100">{c}</span>)}
    </span>
  );
}

export { QUADRANTS };

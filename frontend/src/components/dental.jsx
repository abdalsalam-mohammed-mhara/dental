import { useI18n } from '../lib/i18n';
import { fdiToPalmer } from '../lib/teeth';
import { Badge, cx } from './ui';

/**
 * Teeth are stored in FDI numbering (11…48, 51…85) and SHOWN in Palmer notation (UR1…LL8,
 * URA…LLE), drawn from the dentist's view: the patient's right side is on the left.
 */
export const DENTITION = {
  permanent: {
    upper: [['18', '17', '16', '15', '14', '13', '12', '11'], ['21', '22', '23', '24', '25', '26', '27', '28']],
    lower: [['48', '47', '46', '45', '44', '43', '42', '41'], ['31', '32', '33', '34', '35', '36', '37', '38']],
  },
  primary: {
    upper: [['55', '54', '53', '52', '51'], ['61', '62', '63', '64', '65']],
    lower: [['85', '84', '83', '82', '81'], ['71', '72', '73', '74', '75']],
  },
};

export const SURFACES = ['M', 'O', 'D', 'B', 'L'];
export const SURFACE_CONDITIONS = ['caries', 'filling', 'sealant', 'fracture'];
export const CONDITIONS = ['caries', 'fracture', 'filling', 'sealant', 'crown', 'root_canal', 'implant', 'bridge', 'veneer', 'missing', 'needs_extraction'];
export const ALL_TEETH = [...Object.values(DENTITION.permanent), ...Object.values(DENTITION.primary)].flat(2);

/** Each condition has a color AND a shape/label, so the chart never relies on color alone. */
export const COND = {
  caries: { color: '#e11d48', code: 'C' },
  fracture: { color: '#d97706', code: 'FR' },
  filling: { color: '#0284c7', code: 'F' },
  sealant: { color: '#059669', code: 'S' },
  crown: { color: '#ca8a04', code: 'CR' },
  root_canal: { color: '#7c3aed', code: 'RC' },
  implant: { color: '#475569', code: 'IM' },
  bridge: { color: '#4f46e5', code: 'BR' },
  veneer: { color: '#0d9488', code: 'VN' },
  missing: { color: '#94a3b8', code: 'X' },
  needs_extraction: { color: '#e11d48', code: 'EX' },
};
// When two findings share a surface, the one that needs attention is drawn.
const SURFACE_PRIORITY = ['caries', 'fracture', 'filling', 'sealant'];

/** Screen side of each surface for a tooth (quadrant decides where mesial and buccal are). */
function surfaceSides(tooth) {
  const q = ((Number(tooth[0]) - 1) % 4) + 1;
  const upper = q === 1 || q === 2;
  const viewerLeft = q === 1 || q === 4;
  return { top: upper ? 'B' : 'L', bottom: upper ? 'L' : 'B', left: viewerLeft ? 'D' : 'M', right: viewerLeft ? 'M' : 'D', center: 'O' };
}

const POLY = {
  top: '2,2 38,2 27,13 13,13',
  bottom: '13,27 27,27 38,38 2,38',
  left: '2,2 13,13 13,27 2,38',
  right: '38,2 38,38 27,27 27,13',
};

/** One tooth: five clickable-looking surfaces plus whole-tooth markers. */
function Tooth({ tooth, findings, selected, planned, onSelect, numberBelow }) {
  const { t } = useI18n();
  const sides = surfaceSides(tooth);
  const surfaceColor = {};
  for (const cond of [...SURFACE_PRIORITY].reverse()) {
    findings.filter((f) => f.condition === cond).forEach((f) => (f.surfaces || '').split('').forEach((s) => (surfaceColor[s] = COND[cond].color)));
  }
  const whole = findings.filter((f) => !SURFACE_CONDITIONS.includes(f.condition)).map((f) => f.condition);
  const has = (c) => whole.includes(c);
  const codes = whole.filter((c) => !['missing', 'needs_extraction', 'crown'].includes(c));
  const label = [
    t('tooth_n', { n: fdiToPalmer(tooth) }),
    ...findings.map((f) => `${t(`cond_${f.condition}`)}${f.surfaces ? ` (${f.surfaces})` : ''}`),
    planned ? t('planned_marker') : null,
  ].filter(Boolean).join('، ');

  const number = (
    <span className={cx('num flex items-center gap-0.5 text-[11px] leading-none', selected ? 'font-bold text-brand-700' : 'text-slate-500')}>
      {fdiToPalmer(tooth)}
      {planned && <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden />}
    </span>
  );

  return (
    <button
      type="button"
      onClick={() => onSelect(tooth)}
      aria-pressed={selected}
      aria-label={label}
      title={label}
      className={cx('flex flex-col items-center gap-1 rounded-lg p-0.5 transition', selected ? 'bg-brand-50 ring-2 ring-brand-500' : 'hover:bg-slate-100')}
    >
      {!numberBelow && number}
      <svg viewBox="0 0 40 40" className="h-7 w-7 md:h-8 md:w-8" aria-hidden>
        <g opacity={has('missing') ? 0.35 : 1}>
          {['top', 'bottom', 'left', 'right'].map((side) => (
            <polygon key={side} points={POLY[side]} fill={surfaceColor[sides[side]] || '#fff'} stroke="#94a3b8" strokeWidth="1" />
          ))}
          <rect x="13" y="13" width="14" height="14" fill={surfaceColor.O || '#fff'} stroke="#94a3b8" strokeWidth="1" />
        </g>
        {has('crown') && <rect x="1.5" y="1.5" width="37" height="37" rx="3" fill="none" stroke={COND.crown.color} strokeWidth="3" />}
        {(has('missing') || has('needs_extraction')) && (
          <g stroke={has('needs_extraction') ? COND.needs_extraction.color : '#64748b'} strokeWidth="3" strokeLinecap="round">
            <line x1="6" y1="6" x2="34" y2="34" />
            <line x1="34" y1="6" x2="6" y2="34" />
          </g>
        )}
      </svg>
      <span className="flex h-3 items-center gap-0.5" aria-hidden>
        {codes.slice(0, 2).map((c) => <span key={c} className="text-[9px] font-bold leading-none" style={{ color: COND[c].color }}>{COND[c].code}</span>)}
      </span>
      {numberBelow && number}
    </button>
  );
}

/**
 * Odontogram. entries: active findings. plannedTeeth: Set of tooth numbers with planned work.
 * Always laid out left-to-right (a clinical convention), whatever the page direction.
 */
export function Odontogram({ entries, dentition = 'permanent', selected, onSelect, plannedTeeth }) {
  const { t } = useI18n();
  const byTooth = {};
  entries.forEach((e) => (byTooth[e.tooth] ||= []).push(e));
  const jaw = (rows, below) => (
    <div dir="ltr" className="flex justify-center">
      {rows.map((half, i) => (
        <div key={i} className={cx('flex', i === 0 ? 'border-e-2 border-slate-300 pe-1 sm:pe-2' : 'ps-1 sm:ps-2')}>
          {half.map((tooth) => (
            <Tooth key={tooth} tooth={tooth} findings={byTooth[tooth] || []} selected={selected === tooth} planned={plannedTeeth?.has(tooth)} onSelect={onSelect} numberBelow={below} />
          ))}
        </div>
      ))}
    </div>
  );
  const d = DENTITION[dentition];
  return (
    // dir="ltr" on the scroller too, so on a narrow screen it starts at tooth 18, not 28.
    <div dir="ltr" className="scroll-thin overflow-x-auto pb-1">
      <div className="mx-auto w-max space-y-1">
        <p className="text-center text-[11px] text-slate-400">{t('jaw_upper')}</p>
        {jaw(d.upper, false)}
        <div className="mx-auto h-px w-full bg-slate-300" />
        {jaw(d.lower, true)}
        <p className="text-center text-[11px] text-slate-400">{t('jaw_lower')}</p>
      </div>
    </div>
  );
}

export function ChartLegend() {
  const { t } = useI18n();
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
      {CONDITIONS.map((c) => (
        <li key={c} className="flex items-center gap-1.5">
          <ConditionSwatch condition={c} />
          {t(`cond_${c}`)}
        </li>
      ))}
      <li className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-brand-500" />{t('planned_marker')}</li>
    </ul>
  );
}

export function ConditionSwatch({ condition }) {
  const c = COND[condition];
  if (SURFACE_CONDITIONS.includes(condition)) return <span className="inline-block h-3 w-3 rounded-sm" style={{ background: c.color }} aria-hidden />;
  return <span className="text-[10px] font-bold" style={{ color: c.color }} aria-hidden>{c.code}</span>;
}

/** Toggle buttons for tooth surfaces; value is a string like "MO". */
export function SurfacePicker({ value = '', onChange, disabled }) {
  const { t } = useI18n();
  const set = new Set((value || '').split(''));
  return (
    <div className="flex flex-wrap gap-1.5" dir="ltr">
      {SURFACES.map((s) => {
        const on = set.has(s);
        return (
          <button
            key={s}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            title={t(`surf_${s}`)}
            onClick={() => {
              const next = new Set(set);
              on ? next.delete(s) : next.add(s);
              onChange(SURFACES.filter((x) => next.has(x)).join(''));
            }}
            className={cx('h-9 min-w-9 rounded-lg border px-2 text-sm font-semibold transition disabled:opacity-50', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}
          >
            {s}
          </button>
        );
      })}
    </div>
  );
}

export function FindingStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={{ active: 'red', resolved: 'green', void: 'slate' }[status]}>{t(`fs_${status}`)}</Badge>;
}

export function PlanStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={{ draft: 'slate', accepted: 'blue', in_progress: 'amber', completed: 'green', cancelled: 'slate' }[status]}>{t(`tp_${status}`)}</Badge>;
}

export function PlanItemStatusBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={{ planned: 'blue', completed: 'green', cancelled: 'slate' }[status]}>{t(`ti_${status}`)}</Badge>;
}

export const toothLabel = (item, t) => (item.tooth ? `${fdiToPalmer(item.tooth)}${item.surfaces ? ` ${item.surfaces}` : ''}` : t('no_tooth'));

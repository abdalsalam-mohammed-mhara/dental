import { useI18n } from '../lib/i18n';
import { LoadingBlock, cx } from './ui';

/** Free start times (ISO) as buttons: waiting list and patient portal. */
export function SlotPicker({ slots, loading, value, onPick, time }) {
  const { t } = useI18n();
  return (
    <div className="mt-4">
      <p className="mb-2 text-sm font-medium text-slate-700">{t('wl_slots')}</p>
      {loading ? <LoadingBlock /> : !slots?.length ? <p className="text-sm text-slate-500">{t('wl_no_slots')}</p> : (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {slots.map((s) => <button key={s} type="button" aria-pressed={value === s} onClick={() => onPick(s)} className={cx('num rounded-lg border px-2 py-2 text-sm font-medium', value === s ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-400')}>{time(s)}</button>)}
        </div>
      )}
    </div>
  );
}

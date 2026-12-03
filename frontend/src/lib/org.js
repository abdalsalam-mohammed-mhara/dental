import { useMemo } from 'react';
import { useAuth } from './auth';
import { useI18n } from './i18n';

// Arabic dates from Intl contain invisible direction marks (RLM/ALM). Inside the LTR
// ".num" spans they reorder digits ("10/05/1990" shows as "101990/05/"), so drop them.
// Money keeps its marks: they are what keeps "100,00 د.ل." in the right order.
const BIDI = /[\u200e\u200f\u061c]/g;
const clean = (s) => s.replace(BIDI, '');

/**
 * Organization-aware formatting. Times are stored in UTC and always shown in the
 * organization's timezone (not the browser's), so a receptionist abroad sees clinic time.
 */
export function useOrg() {
  const { context } = useAuth();
  const { lang } = useI18n();
  const org = context?.organization;
  const tz = org?.timezone || 'UTC';
  const currency = org?.currency || 'LYD';

  return useMemo(() => {
    const locale = lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB';
    const f = (opts) => new Intl.DateTimeFormat(locale, { timeZone: tz, ...opts });
    const timeFmt = f({ hour: '2-digit', minute: '2-digit', hour12: false });
    const dayFmt = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const dateFmt = f({ dateStyle: 'medium' });
    // 24-hour clock: the Arabic AM/PM word ("م/ص") would land inside the LTR ".num" span.
    const dateTimeFmt = f({ dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' });
    const isoDate = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    const moneyFmt = new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 });

    return {
      org,
      tz,
      currency,
      money: (v) => moneyFmt.format(Number(v || 0)), // keeps its marks: they place the Arabic currency correctly
      time: (iso) => (iso ? clean(timeFmt.format(new Date(iso))) : '—'),
      date: (iso) => (iso ? clean(dateFmt.format(new Date(iso))) : '—'),
      dateTime: (iso) => (iso ? clean(dateTimeFmt.format(new Date(iso))) : '—'),
      /** Calendar-day columns ("2026-12-02" or its midnight ISO form): formatted without a timezone shift. */
      day: (ymd) => (ymd ? clean(dateFmt.format(new Date(`${String(ymd).slice(0, 10)}T12:00:00Z`))) : '—'),
      /** "2026-12-02" → long weekday label (the date string is a clinic calendar day). */
      dayLabel: (ymd) => dayFmt.format(new Date(`${ymd}T12:00:00Z`)),
      /** Clinic calendar day (YYYY-MM-DD) of an instant; defaults to now. */
      ymd: (iso) => isoDate.format(iso ? new Date(iso) : new Date()),
    };
  }, [org, tz, currency, lang]);
}

/** YYYY-MM-DD ± n days (pure calendar arithmetic, timezone-free). */
export function shiftDay(ymd, n) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const patientName = (p) => (p ? [p.first_name, p.last_name].filter(Boolean).join(' ') : '—');

/** Role label: system roles are translated, custom roles show the name the organization gave them. */
export const roleName = (t) => (r) => {
  const key = `trole_${r.code}`;
  const label = t(key);
  return r.is_system !== false && label !== key ? label : r.name;
};

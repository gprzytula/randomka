import type { Place } from '../types';

/** Allowed "break after a visit" lengths, in months. */
export const REVISIT_MONTHS = [1, 3, 6, 12, 24] as const;

/** Latest visit as a local date (max, not visits[0]); null when there is none or it is malformed. */
export function lastVisitDate(p: Pick<Place, 'visits'>): Date | null {
  const last = p.visits.reduce((m, v) => (v > m ? v : m), '');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(last);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d.getTime()) ? null : d;
}

/** Local midnight when `d` + `months` calendar months is reached; the day is clamped to the end of that month. */
function addMonths(d: Date, months: number): Date {
  const first = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), lastDay));
}

/** When a place on a break (`revisitMonths`) becomes drawable again; null when it is not resting. Drawable ON that date. */
export function restingUntil(p: Place, now: Date = new Date()): Date | null {
  if (!p.revisitMonths) return null;
  const last = lastVisitDate(p);
  if (!last) return null;
  const back = addMonths(last, p.revisitMonths);
  return now.getTime() < back.getTime() ? back : null;
}

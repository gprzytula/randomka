import type { Place } from '../types';

/** The 18 Warsaw dzielnice (names as in public/data/districts.json). */
export const DISTRICTS = [
  'Bemowo', 'Białołęka', 'Bielany', 'Mokotów', 'Ochota', 'Praga-Południe', 'Praga-Północ', 'Rembertów', 'Śródmieście',
  'Targówek', 'Ursus', 'Ursynów', 'Wawer', 'Wesoła', 'Wilanów', 'Włochy', 'Wola', 'Żoliborz',
];

export interface Stamp { place: Place; date: string; y: number; m: number; d: number } // m is 0-based

/** 'YYYY-MM-DD' as a local calendar date; null when malformed or not a real day. */
function parseDay(s: string): { y: number; m: number; d: number } | null {
  const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!x) return null;
  const y = +x[1], m = +x[2] - 1, d = +x[3];
  const t = new Date(y, m, d);
  return t.getFullYear() === y && t.getMonth() === m && t.getDate() === d ? { y, m, d } : null;
}

/** One stamp per visit, newest first. */
export function stamps(places: Place[]): Stamp[] {
  const out: Stamp[] = [];
  for (const place of places) for (const date of place.visits) {
    const p = parseDay(date);
    if (p) out.push({ place, date, ...p });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.place.name.localeCompare(b.place.name));
}

export interface Anniversary extends Stamp { years: number }
const DAY = 86400000;

/** Visits from 1+ years ago whose calendar day is within ±7 days of today, closest first. */
export function anniversaries(places: Place[], now: Date): Anniversary[] {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const out: (Anniversary & { gap: number })[] = [];
  for (const s of stamps(places)) {
    let best: { years: number; gap: number } | null = null;
    // the year boundary: Dec 30 vs Jan 2 is the same week, so also try the neighbouring years
    for (let y = now.getFullYear() - 1; y <= now.getFullYear() + 1; y++) {
      if (y <= s.y) continue;
      const last = new Date(y, s.m + 1, 0).getDate(); // Feb 29 falls back to Feb 28 in a common year
      const gap = Math.abs(Date.UTC(y, s.m, Math.min(s.d, last)) - today) / DAY;
      if (gap <= 7 && (!best || gap < best.gap)) best = { years: y - s.y, gap };
    }
    if (best) out.push({ ...s, ...best });
  }
  return out.sort((a, b) => a.gap - b.gap || a.years - b.years);
}

export interface DistrictBadges { list: { name: string; n: number }[]; outside: number; visited: number }

/** Visits per district; places with a district outside the 18 add up to `outside`. */
export function districtBadges(places: Place[]): DistrictBadges {
  const n = new Map<string, number>(DISTRICTS.map((d) => [d, 0]));
  let outside = 0;
  for (const p of places) {
    const c = p.visits.filter((v) => parseDay(v)).length;
    if (!c || !p.district) continue;
    if (n.has(p.district)) n.set(p.district, n.get(p.district)! + c);
    else outside += c;
  }
  const list = DISTRICTS.map((name) => ({ name, n: n.get(name)! }));
  return { list, outside, visited: list.filter((x) => x.n > 0).length };
}

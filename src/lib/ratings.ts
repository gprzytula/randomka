import type { PersonRating, Place, Settings } from '../types';

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
/** Names that must never be used as a ratings key. */
export const isBadName = (n: string) => !n.trim() || FORBIDDEN.has(n.trim().toLowerCase());

/** Who is rating: the display name from Settings ('' when unset or unusable as a key). */
export function raterName(s: Pick<Settings, 'name'>): string {
  const n = (s.name || '').trim();
  return isBadName(n) ? '' : n;
}

export function ratingEntries(p: Place): [string, PersonRating][] {
  return Object.entries(p.ratings ?? {}).filter(([, r]) => r && r.rating >= 1 && r.rating <= 5);
}

export function averageRating(p: Place): { avg: number; n: number } | null {
  const e = ratingEntries(p);
  if (!e.length) return null;
  return { avg: e.reduce((s, [, r]) => s + r.rating, 0) / e.length, n: e.length };
}

/** The place's one rating for compact display: the rounded average, or undefined without ratings. */
export function roundedRating(p: Place): number | undefined {
  const a = averageRating(p);
  return a ? Math.round(a.avg) : undefined;
}

/** New `ratings` map with `who`'s entry set (or removed when `r` is null). Returns undefined when empty. */
export function withRating(p: Place, who: string, r: PersonRating | null): Place['ratings'] {
  if (isBadName(who)) return p.ratings;
  const next = Object.fromEntries(Object.entries(p.ratings ?? {}).filter(([k]) => k !== who));
  if (r) Object.defineProperty(next, who, { value: r.note ? { rating: r.rating, note: r.note } : { rating: r.rating }, enumerable: true, writable: true, configurable: true });
  return Object.keys(next).length ? next : undefined;
}

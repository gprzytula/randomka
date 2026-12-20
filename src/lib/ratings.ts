import type { PersonRating, Place, Settings } from '../types';

/** Who is rating: GitHub login when connected, otherwise the free name from Settings. */
export function raterName(s: Pick<Settings, 'login' | 'name'>): string {
  return (s.login || s.name || '').trim();
}

export function ratingEntries(p: Place): [string, PersonRating][] {
  return Object.entries(p.ratings ?? {}).filter(([, r]) => r && r.rating >= 1 && r.rating <= 5);
}

export function averageRating(p: Place): { avg: number; n: number } | null {
  const e = ratingEntries(p);
  if (!e.length) return null;
  return { avg: e.reduce((s, [, r]) => s + r.rating, 0) / e.length, n: e.length };
}

/** New `ratings` map with `who`'s entry set (or removed when `r` is null). Returns undefined when empty. */
export function withRating(p: Place, who: string, r: PersonRating | null): Place['ratings'] {
  const next = { ...(p.ratings ?? {}) };
  if (r) next[who] = r.note ? r : { rating: r.rating };
  else delete next[who];
  return Object.keys(next).length ? next : undefined;
}

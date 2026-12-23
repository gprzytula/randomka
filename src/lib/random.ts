import type { Category, Place, UserLocation } from '../types';
import { haversineKm } from './geo';
import { averageRating } from './ratings';
import { contextMultiplier, type PickContext } from './weather';

function daysSince(iso: string): number {
  return (Date.now() - new Date(iso + 'T12:00:00').getTime()) / 86400000;
}

export function weightOf(p: Place, loc: UserLocation | null, ctx?: PickContext): number {
  const avg = averageRating(p);
  const ratingW = avg ? 0.6 + 0.2 * avg.avg : 1;
  const distanceW = loc ? 1 / (1 + haversineKm(loc, p) / 3) : 1;
  const last = (ctx?.visitsOf?.(p) ?? p.visits)[0];
  const recencyW = last && daysSince(last) < 14 ? 0.2 : 1;
  return ratingW * distanceW * recencyW * (ctx ? contextMultiplier(p, ctx) : 1);
}

export function weightedPick(
  places: Place[],
  loc: UserLocation | null,
  excludeIds: Iterable<string> = [],
  ctx?: PickContext,
): Place | null {
  const ex = new Set(excludeIds);
  const cands = places.filter((p) => !ex.has(p.id));
  if (!cands.length) return null;
  const weights = cands.map((p) => weightOf(p, loc, ctx));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return cands[Math.floor(Math.random() * cands.length)];
  let r = Math.random() * total;
  for (let i = 0; i < cands.length; i++) {
    r -= weights[i];
    if (r <= 0) return cands[i];
  }
  return cands[cands.length - 1];
}

export function kindOf(p: Place, categories: Category[]): 'food' | 'activity' {
  const k = categories.find((c) => c.id === p.category)?.kind;
  if (k) return k;
  return p.tags.includes('food') ? 'food' : 'activity';
}

export const THIRD_CATEGORIES = ['cafes', 'bars'];

/**
 * The optional third stop: a cafe or bar within maxKm of the activity (pair[1]), never the pair or its groups.
 * Sources in order, first non-empty wins: pool minus excluded, all minus excluded, pool, all.
 */
export function pickThird(
  pair: [Place, Place],
  pool: Place[],
  allPlaces: Place[],
  loc: UserLocation | null,
  maxKm = 1.5,
  excludeIds: Iterable<string> = [],
  ctx?: PickContext,
  keyOf: (p: Place) => string = (p) => p.id,
): Place | null {
  const ex = new Set(excludeIds);
  const used = new Set(pair.map(keyOf));
  const ok = (p: Place) =>
    THIRD_CATEGORIES.includes(p.category) && !used.has(keyOf(p)) && haversineKm(pair[1], p) <= maxKm && weightOf(p, loc, ctx) > 0;
  const sources = [pool.filter((p) => !ex.has(p.id)), allPlaces.filter((p) => !ex.has(p.id)), pool, allPlaces];
  for (const src of sources) {
    const best = new Map<string, { p: Place; w: number }>();
    for (const p of src) {
      if (!ok(p)) continue;
      const w = weightOf(p, loc, ctx);
      const k = keyOf(p);
      if (!best.has(k) || w > best.get(k)!.w) best.set(k, { p, w });
    }
    if (best.size) return weightedPick([...best.values()].map((x) => x.p), loc, [], ctx);
  }
  return null;
}

/**
 * Pick a food place and an activity within maxKm of each other.
 * Each side comes from the pool when the pool has places of that kind, otherwise from all live places.
 */
export function pickCombo(
  pool: Place[],
  allPlaces: Place[],
  categories: Category[],
  loc: UserLocation | null,
  maxKm = 1.5,
  excludeIds: Iterable<string> = [],
  ctx?: PickContext,
  keyOf: (p: Place) => string = (p) => p.id,
): [Place, Place] | null {
  const ex = new Set(excludeIds);
  const live = (xs: Place[]) => xs.filter((p) => !ex.has(p.id));
  const side = (kind: 'food' | 'activity') => {
    const inPool = live(pool).filter((p) => kindOf(p, categories) === kind);
    return inPool.length ? inPool : live(allPlaces).filter((p) => kindOf(p, categories) === kind);
  };
  if (!live(pool).length) return null;
  const food = side('food');
  const acts = side('activity');
  // one pair per (food key, activity key): a group is not over-represented, its best pair stands for it
  const best = new Map<string, { pair: [Place, Place]; w: number }>();
  for (const f of food)
    for (const a of acts) {
      const kf = keyOf(f), ka = keyOf(a);
      if (kf === ka || haversineKm(f, a) > maxKm) continue;
      const w = weightOf(f, loc, ctx) * weightOf(a, loc, ctx);
      const k = kf + '\n' + ka;
      if (!best.has(k) || w > best.get(k)!.w) best.set(k, { pair: [f, a], w });
    }
  const pairs = [...best.values()];
  if (!pairs.length) return null;
  const usable = pairs.filter((x) => x.w > 0);
  const opts = usable.length ? usable : pairs;
  let r = Math.random() * opts.reduce((s, x) => s + x.w, 0);
  for (const x of opts) {
    r -= x.w;
    if (r <= 0) return x.pair;
  }
  return opts[opts.length - 1].pair;
}

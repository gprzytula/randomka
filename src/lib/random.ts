import type { Category, Place, UserLocation } from '../types';
import { haversineKm } from './geo';
import { contextMultiplier, type PickContext } from './weather';

const STATUS_W = { want: 3, favorite: 2, visited: 1, nope: 0 } as const;

function daysSince(iso: string): number {
  return (Date.now() - new Date(iso + 'T12:00:00').getTime()) / 86400000;
}

export function weightOf(p: Place, loc: UserLocation | null, ctx?: PickContext): number {
  const statusW = STATUS_W[p.status];
  const ratingW = p.rating ? 0.6 + 0.2 * p.rating : 1;
  const distanceW = loc ? 1 / (1 + haversineKm(loc, p) / 3) : 1;
  const recencyW = p.visits[0] && daysSince(p.visits[0]) < 14 ? 0.2 : 1;
  return statusW * ratingW * distanceW * recencyW * (ctx ? contextMultiplier(p, ctx) : 1);
}

export function weightedPick(
  places: Place[],
  loc: UserLocation | null,
  excludeIds: Iterable<string> = [],
  ctx?: PickContext,
): Place | null {
  const ex = new Set(excludeIds);
  const cands = places.filter((p) => p.status !== 'nope' && !ex.has(p.id));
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
): [Place, Place] | null {
  const ex = new Set(excludeIds);
  const live = (xs: Place[]) => xs.filter((p) => p.status !== 'nope' && !ex.has(p.id));
  const side = (kind: 'food' | 'activity') => {
    const inPool = live(pool).filter((p) => kindOf(p, categories) === kind);
    return inPool.length ? inPool : live(allPlaces).filter((p) => kindOf(p, categories) === kind);
  };
  if (!live(pool).length) return null;
  const food = side('food');
  const acts = side('activity');
  const pairs: { pair: [Place, Place]; w: number }[] = [];
  for (const f of food)
    for (const a of acts)
      if (f.id !== a.id && haversineKm(f, a) <= maxKm) pairs.push({ pair: [f, a], w: weightOf(f, loc, ctx) * weightOf(a, loc, ctx) });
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

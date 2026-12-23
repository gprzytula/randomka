import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { walkMinutes } from '../src/lib/geo';
import { kindOf, pickCombo, pickThird, weightOf, weightedPick } from '../src/lib/random';
import type { PickContext } from '../src/lib/weather';
import { CATEGORIES, kmNorth, mkPlace } from './helpers';

const rng = (v: number) => vi.spyOn(Math, 'random').mockReturnValue(v);
const BASE = { lat: 52.2, lng: 21.0 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0)); // 15 June 2026, local noon
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('weightOf', () => {
  it('is 1 for a plain place', () => {
    expect(weightOf(mkPlace(), null)).toBe(1);
  });
  it('rises with the average rating: 0.6 + 0.2 × avg', () => {
    const rated = (a: number, b: number) => mkPlace({ ratings: { x: { rating: a as 1 }, y: { rating: b as 1 } } });
    expect(weightOf(rated(5, 5), null)).toBeCloseTo(1.6);
    expect(weightOf(rated(2, 4), null)).toBeCloseTo(1.2); // avg 3
    expect(weightOf(rated(1, 1), null)).toBeCloseTo(0.8);
  });
  it('falls with distance: 1 / (1 + km / 3)', () => {
    const p = mkPlace({ lat: BASE.lat + kmNorth(3), lng: BASE.lng });
    expect(weightOf(p, BASE)).toBeCloseTo(0.5, 2);
    expect(weightOf(mkPlace(BASE), BASE)).toBeCloseTo(1, 5);
  });
  it('is cut to 0.2 for a visit in the last 14 days', () => {
    expect(weightOf(mkPlace({ visits: ['2026-06-05'] }), null)).toBe(0.2); // 10 days ago
    expect(weightOf(mkPlace({ visits: ['2026-06-02'] }), null)).toBe(0.2); // 13 days ago
    expect(weightOf(mkPlace({ visits: ['2026-06-01'] }), null)).toBe(1); // exactly 14 days
    expect(weightOf(mkPlace({ visits: ['2026-05-20'] }), null)).toBe(1);
  });
  it('can judge recency by other visits (a group\'s)', () => {
    const ctx: PickContext = { categories: CATEGORIES, visitsOf: () => ['2026-06-14'] };
    expect(weightOf(mkPlace(), null, ctx)).toBe(0.2);
  });
  it('multiplies in the weather context', () => {
    const ctx: PickContext = { categories: CATEGORIES, weather: 'warm' };
    expect(weightOf(mkPlace({ setting: 'outdoor' }), null, ctx)).toBe(3);
    expect(weightOf(mkPlace({ category: 'polish' }), null, ctx)).toBe(1);
  });
});

describe('weightedPick', () => {
  const a = mkPlace({ id: 'a-aaaa' });
  const b = mkPlace({ id: 'b-bbbb' });
  const c = mkPlace({ id: 'c-cccc', ratings: { x: { rating: 5 } } }); // weight 1.6

  it('returns null for an empty list or when everything is excluded', () => {
    expect(weightedPick([], null)).toBeNull();
    expect(weightedPick([a, b], null, ['a-aaaa', 'b-bbbb'])).toBeNull();
  });
  it('never returns an excluded place', () => {
    for (const v of [0.01, 0.5, 0.99]) {
      rng(v);
      expect(weightedPick([a, b], null, ['a-aaaa'])).toBe(b);
    }
  });
  it('walks the cumulative weights', () => {
    // weights 1, 1, 1.6 → total 3.6
    rng(0.1); // 0.36
    expect(weightedPick([a, b, c], null)).toBe(a);
    rng(0.4); // 1.44
    expect(weightedPick([a, b, c], null)).toBe(b);
    rng(0.9); // 3.24
    expect(weightedPick([a, b, c], null)).toBe(c);
  });
  it('never picks a place the weather excludes', () => {
    const wet = mkPlace({ setting: 'outdoor' });
    const ctx: PickContext = { categories: CATEGORIES, weather: 'rain' };
    for (const v of [0.01, 0.5, 0.99]) {
      rng(v);
      expect(weightedPick([wet, a], null, [], ctx)).toBe(a);
    }
  });
  it('falls back to a uniform pick when every weight is 0', () => {
    const w1 = mkPlace({ setting: 'outdoor' });
    const w2 = mkPlace({ setting: 'outdoor' });
    const ctx: PickContext = { categories: CATEGORIES, weather: 'rain' };
    rng(0.2);
    expect(weightedPick([w1, w2], null, [], ctx)).toBe(w1);
    rng(0.9);
    expect(weightedPick([w1, w2], null, [], ctx)).toBe(w2);
  });
});

describe('kindOf', () => {
  it('uses the category kind', () => {
    expect(kindOf(mkPlace({ category: 'italian' }), CATEGORIES)).toBe('food');
    expect(kindOf(mkPlace({ category: 'outdoor' }), CATEGORIES)).toBe('activity');
  });
  it('falls back to the food tag for an unknown category', () => {
    expect(kindOf(mkPlace({ category: 'ghost', tags: ['food'] }), CATEGORIES)).toBe('food');
    expect(kindOf(mkPlace({ category: 'ghost', tags: ['vegan'] }), CATEGORIES)).toBe('activity');
  });
});

describe('pickCombo', () => {
  const act = mkPlace({ id: 'act-aaaa', category: 'games', ...BASE });
  const near = mkPlace({ id: 'near-aaaa', category: 'italian', lat: BASE.lat + kmNorth(0.8), lng: BASE.lng });
  const far = mkPlace({ id: 'far-aaaa', category: 'italian', lat: BASE.lat + kmNorth(2.5), lng: BASE.lng });
  const pick = (pool = [act, near, far], all = pool, ex: string[] = [], ctx?: PickContext, keyOf?: (p: typeof act) => string) =>
    pickCombo(pool, all, CATEGORIES, null, 1.5, ex, ctx, keyOf);

  it('pairs a food place with an activity within 1.5 km', () => {
    rng(0.5);
    expect(pick()).toEqual([near, act]);
  });
  it('respects maxKm', () => {
    rng(0.5);
    expect(pickCombo([act, near, far], [act, near, far], CATEGORIES, null, 3)).not.toBeNull();
    expect(pickCombo([act, far], [act, far], CATEGORIES, null, 1.5)).toBeNull();
  });
  it('returns null for an empty pool or when the only fitting place is excluded', () => {
    expect(pick([], [act, near])).toBeNull();
    expect(pick([act, near, far], [act, near, far], ['near-aaaa'])).toBeNull(); // far is out of range
  });
  it('takes the missing side from all places', () => {
    rng(0.5);
    expect(pick([act], [act, near, far])).toEqual([near, act]);
  });
  it('picks among pairs by weight', () => {
    const near2 = mkPlace({ id: 'near2-aaaa', category: 'italian', lat: BASE.lat + kmNorth(0.5), lng: BASE.lng });
    rng(0.1);
    expect(pick([act, near, near2])).toEqual([near, act]);
    rng(0.9);
    expect(pick([act, near, near2])).toEqual([near2, act]);
  });
  it('does not pair places that count as one', () => {
    const sibling = mkPlace({ id: 'sib-aaaa', category: 'italian', lat: BASE.lat + kmNorth(0.3), lng: BASE.lng });
    rng(0.5);
    const keyOf = (p: { id: string }) => (p.id === 'act-aaaa' || p.id === 'sib-aaaa' ? 'same' : p.id);
    expect(pick([act, sibling, near], undefined, [], undefined, keyOf)).toEqual([near, act]);
  });
  it('lets a group stand for its best pair only', () => {
    const better = mkPlace({ id: 'better-aaaa', category: 'italian', lat: BASE.lat + kmNorth(0.4), lng: BASE.lng, ratings: { x: { rating: 5 } } });
    const keyOf = (p: { id: string }) => (p.id === 'near-aaaa' || p.id === 'better-aaaa' ? 'chain' : p.id);
    for (const v of [0.01, 0.99]) {
      rng(v);
      expect(pick([act, near, better], undefined, [], undefined, keyOf)).toEqual([better, act]);
    }
  });
  it('avoids rain-excluded outdoor places', () => {
    const park = mkPlace({ id: 'park-aaaa', category: 'outdoor', setting: 'outdoor', lat: BASE.lat + kmNorth(0.2), lng: BASE.lng });
    const ctx: PickContext = { categories: CATEGORIES, weather: 'rain' };
    for (const v of [0.01, 0.5, 0.99]) {
      rng(v);
      expect(pick([act, park, near], undefined, [], ctx)).toEqual([near, act]);
    }
  });
});

describe('pickThird', () => {
  const food = mkPlace({ id: 'food-aaaa', category: 'italian', ...BASE });
  const act = mkPlace({ id: 'act-aaaa', category: 'games', lat: BASE.lat + kmNorth(1.2), lng: BASE.lng });
  const pair: [typeof food, typeof act] = [food, act];
  const at = (km: number, over: Partial<typeof food> = {}) => mkPlace({ category: 'cafes', lat: act.lat + kmNorth(km), lng: act.lng, ...over });
  const third = (pool: typeof food[], all = pool, ex: string[] = [], ctx?: PickContext, keyOf?: (p: typeof food) => string) =>
    pickThird(pair, pool, all, null, 1.5, ex, ctx, keyOf);

  it('measures the range from the activity, not the food place', () => {
    const nearAct = at(1); // 1 km from the activity, 2.2 km from the food place
    const nearFood = mkPlace({ category: 'bars', lat: food.lat, lng: food.lng }); // 1.2 km from the activity
    const out = at(2); // 2 km from the activity
    const farFromAct = mkPlace({ category: 'cafes', lat: food.lat - kmNorth(1), lng: food.lng }); // 2.2 km from the activity
    rng(0.5);
    expect(third([nearAct, out, farFromAct])).toBe(nearAct);
    expect(third([out, farFromAct])).toBeNull();
    expect(third([nearFood])).toBe(nearFood);
  });
  it('takes only cafes and bars', () => {
    const bar = at(0.3, { category: 'bars' });
    const other = mkPlace({ category: 'italian', lat: act.lat, lng: act.lng });
    rng(0.5);
    expect(third([other, bar])).toBe(bar);
    expect(third([other])).toBeNull();
  });
  it('never takes the pair or its groups', () => {
    const sib = at(0.2, { id: 'sib-aaaa' });
    const ok = at(0.4);
    const keyOf = (p: { id: string }) => (p.id === 'act-aaaa' || p.id === 'sib-aaaa' ? 'same' : p.id);
    rng(0.5);
    expect(third([sib, ok], undefined, [], undefined, keyOf)).toBe(ok);
    expect(third([sib], undefined, [], undefined, keyOf)).toBeNull();
    expect(third([act, food])).toBeNull();
  });
  it('prefers the pool, then falls back to all places', () => {
    const inPool = at(0.5);
    const outPool = at(0.2);
    rng(0.5);
    expect(third([inPool], [inPool, outPool])).toBe(inPool);
    expect(third([], [outPool])).toBe(outPool);
  });
  it('falls back to an already shown one', () => {
    const shown = at(0.5);
    rng(0.5);
    expect(third([shown], [shown], [shown.id])).toBe(shown);
    const fresh = at(0.6);
    expect(third([shown, fresh], [shown, fresh], [shown.id])).toBe(fresh);
  });
  it('skips rain-excluded outdoor ones', () => {
    const wet = at(0.3, { setting: 'outdoor' });
    const dry = at(0.4);
    const ctx: PickContext = { categories: CATEGORIES, weather: 'rain' };
    for (const v of [0.01, 0.99]) {
      rng(v);
      expect(third([wet, dry], undefined, [], ctx)).toBe(dry);
    }
    expect(third([wet], undefined, [], ctx)).toBeNull();
  });
  it('lets a group stand for its best location', () => {
    const a = at(0.3, { id: 'ga-aaaa' });
    const b = at(0.4, { id: 'gb-aaaa', ratings: { x: { rating: 5 } } });
    const keyOf = (p: { id: string }) => (p.id.startsWith('g') ? 'chain' : p.id);
    for (const v of [0.01, 0.99]) {
      rng(v);
      expect(third([a, b], undefined, [], undefined, keyOf)).toBe(b);
    }
  });
  it('is null when nothing fits', () => {
    expect(third([])).toBeNull();
  });
});

describe('walkMinutes', () => {
  it('is straight line x 1.3 at 4.8 km/h, whole minutes', () => {
    expect(walkMinutes(1)).toBe(16); // 16.25
    expect(walkMinutes(0.5)).toBe(8);
    expect(walkMinutes(1.5)).toBe(24);
  });
  it('is at least 1 minute', () => {
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(0.01)).toBe(1);
  });
});

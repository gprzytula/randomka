import { describe, expect, it } from 'vitest';
import {
  contextMultiplier,
  contextReasons,
  contextualPool,
  isRain,
  isSnow,
  seasonOf,
  settingOf,
  weatherKind,
  type PickContext,
  type WeatherInfo,
} from '../src/lib/weather';
import type { Category } from '../src/types';
import { CATEGORIES, mkPlace } from './helpers';

const w = (over: Partial<WeatherInfo> = {}): WeatherInfo => ({ tempC: 10, code: 0, precipMm: 0, ...over });

describe('weather classification', () => {
  it('recognises rain by WMO code or by precipitation', () => {
    expect(isRain(w({ code: 61 }))).toBe(true);
    expect(isRain(w({ code: 81 }))).toBe(true);
    expect(isRain(w({ code: 95 }))).toBe(true);
    expect(isRain(w({ code: 3 }))).toBe(false);
    expect(isRain(w({ precipMm: 0.2 }))).toBe(true);
    expect(isRain(w({ precipMm: 0.1 }))).toBe(false);
  });
  it('snow is not rain even with precipitation', () => {
    expect(isSnow(w({ code: 73 }))).toBe(true);
    expect(isSnow(w({ code: 86 }))).toBe(true);
    expect(isRain(w({ code: 73, precipMm: 2 }))).toBe(false);
  });
  it('weatherKind: no data, snow, rain, warm evening', () => {
    expect(weatherKind(null, 20)).toBeNull();
    expect(weatherKind(w({ code: 71 }), 20)).toBe('snow');
    expect(weatherKind(w({ code: 61, tempC: 25 }), 20)).toBe('rain'); // rain beats warm
    expect(weatherKind(w({ tempC: 18 }), 17)).toBe('warm');
    expect(weatherKind(w({ tempC: 18 }), 16)).toBeNull(); // too early
    expect(weatherKind(w({ tempC: 17.9 }), 20)).toBeNull(); // too cold
  });
  it('seasonOf: May-Sep summer, Nov-Mar winter, April and October neutral', () => {
    expect([0, 1, 2, 3, 4, 8, 9, 10, 11].map(seasonOf)).toEqual([
      'winter', 'winter', 'winter', null, 'summer', 'summer', null, 'winter', 'winter',
    ]);
  });
});

describe('settingOf', () => {
  const food = (id: string): Category => ({ id, name: id, emoji: '🍽', color: '#000000', kind: 'food' });
  const activity = (id: string): Category => ({ id, name: id, emoji: '🎯', color: '#000000', kind: 'activity' });

  it('place setting wins over everything', () => {
    const cats = [{ ...food('polish'), setting: 'outdoor' as const }];
    expect(settingOf(mkPlace({ category: 'polish', setting: 'both' }), cats)).toBe('both');
  });
  it('category setting beats the built-in default', () => {
    expect(settingOf(mkPlace({ category: 'outdoor' }), [{ ...activity('outdoor'), setting: 'indoor' }])).toBe('indoor');
  });
  it('built-in default per category id', () => {
    const cats = ['asian', 'cafes', 'polish', 'seafood', 'world', 'outdoor', 'dates'].map((id) => (id === 'outdoor' || id === 'dates' ? activity(id) : food(id)));
    const of = (id: string) => settingOf(mkPlace({ category: id }), cats);
    expect(['asian', 'cafes', 'polish', 'seafood', 'world'].map(of)).toEqual(Array(5).fill('indoor'));
    expect(of('outdoor')).toBe('outdoor');
    expect(of('dates')).toBe('both');
  });
  it('an unknown food category is indoor', () => {
    expect(settingOf(mkPlace({ category: 'ramen-bars' }), [food('ramen-bars')])).toBe('indoor');
  });
  it('an unknown activity category is both', () => {
    expect(settingOf(mkPlace({ category: 'climbing' }), [activity('climbing')])).toBe('both');
  });
  it('a category missing from the list is both', () => {
    expect(settingOf(mkPlace({ category: 'ghost' }), CATEGORIES)).toBe('both');
  });
});

describe('contextMultiplier', () => {
  const ctx = (over: Partial<PickContext> = {}): PickContext => ({ categories: CATEGORIES, ...over });
  const outdoor = mkPlace({ category: 'outdoor', setting: 'outdoor' });
  const indoor = mkPlace({ category: 'games' });
  const both = mkPlace({ category: 'outdoor', setting: 'both' });

  it('is 1 with no weather and no season', () => {
    expect(contextMultiplier(outdoor, ctx())).toBe(1);
  });
  it('rain excludes outdoor places only', () => {
    expect(contextMultiplier(outdoor, ctx({ weather: 'rain' }))).toBe(0);
    expect(contextMultiplier(both, ctx({ weather: 'rain' }))).toBe(1);
    expect(contextMultiplier(indoor, ctx({ weather: 'rain' }))).toBe(1);
  });
  it('warm evening: outdoor ×3, both ×1.5, indoor ×1', () => {
    expect(contextMultiplier(outdoor, ctx({ weather: 'warm' }))).toBe(3);
    expect(contextMultiplier(both, ctx({ weather: 'warm' }))).toBe(1.5);
    expect(contextMultiplier(indoor, ctx({ weather: 'warm' }))).toBe(1);
  });
  it('a Polish restaurant gets no warm-evening boost', () => {
    const polish = mkPlace({ category: 'polish' });
    expect(contextMultiplier(polish, ctx({ weather: 'warm' }))).toBe(1);
  });
  it('a food place with its own setting keeps it', () => {
    const terrace = mkPlace({ category: 'polish', setting: 'outdoor' });
    expect(contextMultiplier(terrace, ctx({ weather: 'warm' }))).toBe(3);
    expect(contextMultiplier(terrace, ctx({ weather: 'rain' }))).toBe(0);
  });
  it('snow triples winter places', () => {
    expect(contextMultiplier(mkPlace({ seasons: ['winter'] }), ctx({ weather: 'snow' }))).toBe(3);
    expect(contextMultiplier(mkPlace({ seasons: ['summer'] }), ctx({ weather: 'snow' }))).toBe(1);
  });
  it('season: matching ×2.5, other ×0.1, no preference unaffected', () => {
    expect(contextMultiplier(mkPlace({ seasons: ['summer'] }), ctx({ season: 'summer' }))).toBe(2.5);
    expect(contextMultiplier(mkPlace({ seasons: ['summer'] }), ctx({ season: 'winter' }))).toBeCloseTo(0.1);
    expect(contextMultiplier(mkPlace({ seasons: ['summer', 'winter'] }), ctx({ season: 'winter' }))).toBe(2.5);
    expect(contextMultiplier(mkPlace({ seasons: [] }), ctx({ season: 'winter' }))).toBe(1);
    expect(contextMultiplier(mkPlace(), ctx({ season: 'winter' }))).toBe(1);
  });
  it('weather and season multiply', () => {
    const p = mkPlace({ category: 'outdoor', setting: 'outdoor', seasons: ['summer'] });
    expect(contextMultiplier(p, ctx({ weather: 'warm', season: 'summer' }))).toBe(7.5);
  });
});

describe('contextualPool and contextReasons', () => {
  const out1 = mkPlace({ setting: 'outdoor' });
  const out2 = mkPlace({ setting: 'outdoor' });
  const inn = mkPlace({ setting: 'indoor' });
  it('drops excluded places', () => {
    expect(contextualPool([out1, inn, out2], { categories: CATEGORIES, weather: 'rain' })).toEqual([inn]);
  });
  it('keeps the whole pool when everything would be excluded', () => {
    expect(contextualPool([out1, out2], { categories: CATEGORIES, weather: 'rain' })).toEqual([out1, out2]);
  });
  it('lists reasons weather first', () => {
    expect(contextReasons({ weather: 'warm', season: 'summer' })).toEqual(['warm', 'summer']);
    expect(contextReasons({})).toEqual([]);
    expect(contextReasons({ season: 'winter' })).toEqual(['winter']);
  });
});

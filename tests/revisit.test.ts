import { describe, expect, it } from 'vitest';
import { lastVisitDate, restingUntil } from '../src/lib/revisit';
import type { Place } from '../src/types';
import { mkPlace } from './helpers';

const ymd = (d: Date | null) => (d ? [d.getFullYear(), d.getMonth() + 1, d.getDate()] : null);
/** Local-time date, so the test does not depend on the machine's timezone. */
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const until = (visit: string, months: Place['revisitMonths']) => ymd(restingUntil(mkPlace({ visits: [visit], revisitMonths: months }), day(2020, 1, 1)));

describe('lastVisitDate', () => {
  it('takes the latest date, not the first entry', () => {
    expect(ymd(lastVisitDate({ visits: ['2025-12-01', '2026-02-10', '2026-01-05'] }))).toEqual([2026, 2, 10]);
  });
  it('is null without visits or with an unreadable date', () => {
    expect(lastVisitDate({ visits: [] })).toBeNull();
    expect(lastVisitDate({ visits: ['yesterday'] })).toBeNull();
  });
});

describe('restingUntil', () => {
  it('is null without a break setting or without visits', () => {
    expect(restingUntil(mkPlace({ visits: ['2026-01-01'] }), day(2026, 1, 2))).toBeNull();
    expect(restingUntil(mkPlace({ revisitMonths: 6 }), day(2026, 1, 2))).toBeNull();
  });
  it('adds calendar months', () => {
    expect(until('2026-01-15', 1)).toEqual([2026, 2, 15]);
    expect(until('2026-12-15', 3)).toEqual([2027, 3, 15]); // year rollover
    expect(until('2026-03-10', 12)).toEqual([2027, 3, 10]);
    expect(until('2026-03-10', 24)).toEqual([2028, 3, 10]);
  });
  it('clamps to the end of a shorter month', () => {
    expect(until('2026-08-31', 6)).toEqual([2027, 2, 28]); // 31 Aug + 6 months
    expect(until('2026-08-31', 1)).toEqual([2026, 9, 30]);
    expect(until('2026-11-30', 3)).toEqual([2027, 2, 28]);
    expect(until('2026-10-31', 3)).toEqual([2027, 1, 31]); // no clamp needed
    expect(until('2026-05-31', 1)).toEqual([2026, 6, 30]);
  });
  it('knows leap years', () => {
    expect(until('2027-01-31', 1)).toEqual([2027, 2, 28]);
    expect(until('2028-01-31', 1)).toEqual([2028, 2, 29]);
    expect(until('2027-08-31', 6)).toEqual([2028, 2, 29]);
    expect(until('2028-02-29', 12)).toEqual([2029, 2, 28]); // 29 Feb + 1 year
    expect(until('2028-02-29', 24)).toEqual([2030, 2, 28]);
    expect(until('2024-02-29', 12)).toEqual([2025, 2, 28]);
    expect(until('2026-08-29', 6)).toEqual([2027, 2, 28]);
  });
  it('is drawable ON the end day, resting the day before', () => {
    const p = mkPlace({ visits: ['2026-01-31'], revisitMonths: 1 }); // ends 28 Feb 2026
    expect(ymd(restingUntil(p, new Date(2026, 1, 27, 23, 59)))).toEqual([2026, 2, 28]);
    expect(restingUntil(p, new Date(2026, 1, 28, 0, 0))).toBeNull();
    expect(restingUntil(p, new Date(2026, 1, 28, 15, 0))).toBeNull();
  });
  it('uses the latest visit', () => {
    const p = mkPlace({ visits: ['2025-01-01', '2026-06-30'], revisitMonths: 3 });
    expect(ymd(restingUntil(p, day(2026, 7, 1)))).toEqual([2026, 9, 30]);
  });
});

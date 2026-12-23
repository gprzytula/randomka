import { describe, expect, it, vi } from 'vitest';
import { checkHours, isHolidayWindow, nameMatch, overpass } from '../scripts/fetch-hours.mjs';

describe('checkHours', () => {
  it('accepts a complete week', () => {
    expect(checkHours('Mo-Fr 12:00-22:00; Sa,Su off')).toEqual({ ok: true });
    expect(checkHours('Mo-Su 10:00-20:00')).toEqual({ ok: true });
    expect(checkHours('24/7')).toEqual({ ok: true });
    expect(checkHours('10:00-20:00')).toEqual({ ok: true });
    expect(checkHours('Mo-Fr 10:00-20:00, Sa,Su 12:00-18:00')).toEqual({ ok: true });
  });
  it('wraps day ranges', () => {
    expect(checkHours('Fr-Mo 10:00-20:00; Tu-Th 12:00-18:00')).toEqual({ ok: true });
    expect(checkHours('Fr-Mo 10:00-20:00')).toEqual({ ok: false, reason: 'incomplete' });
  });
  it('rejects a week with days left out', () => {
    expect(checkHours('Mo-Fr 12:00-22:00')).toEqual({ ok: false, reason: 'incomplete' });
    expect(checkHours('Mo-Sa 12:00-22:00')).toEqual({ ok: false, reason: 'incomplete' });
  });
  it('does not count PH/SH as covering a weekday', () => {
    expect(checkHours('Mo-Sa 12:00-22:00; PH off')).toEqual({ ok: false, reason: 'incomplete' });
    expect(checkHours('Mo-Su 12:00-22:00; PH off')).toEqual({ ok: true });
  });
  it('rejects unreadable strings', () => {
    expect(checkHours('Mo-Fr 12:00-22:00 "by appointment"')).toEqual({ ok: false, reason: 'unreadable' });
    expect(checkHours('Apr-Oct Mo-Su 10:00-20:00')).toEqual({ ok: false, reason: 'unreadable' });
    expect(checkHours('')).toEqual({ ok: false, reason: 'unreadable' });
  });
  it('rejects a week that is closed every day', () => {
    expect(checkHours('Mo-Su off')).toEqual({ ok: false, reason: 'closed' });
    expect(checkHours('off')).toEqual({ ok: false, reason: 'closed' });
  });
});

describe('isHolidayWindow (Warsaw date)', () => {
  const at = (iso: string) => isHolidayWindow(new Date(iso));
  it('edges', () => {
    expect(at('2026-12-19T12:00:00+01:00')).toBe(false);
    expect(at('2026-12-20T12:00:00+01:00')).toBe(true);
    expect(at('2027-01-06T12:00:00+01:00')).toBe(true);
    expect(at('2027-01-07T12:00:00+01:00')).toBe(false);
  });
  it('uses Warsaw time, not UTC', () => {
    expect(at('2026-12-19T23:30:00Z')).toBe(true); // 00:30 on 20 Dec in Warsaw
    expect(at('2027-01-06T23:30:00Z')).toBe(false); // 00:30 on 7 Jan in Warsaw
    expect(at('2027-01-06T22:30:00Z')).toBe(true); // 23:30 on 6 Jan in Warsaw
  });
  it('summer is outside', () => {
    expect(at('2026-06-15T10:00:00Z')).toBe(false);
  });
});

describe('overpass: one attempt, then fail', () => {
  const resp = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  it('returns clean JSON', async () => {
    const f = vi.fn(async () => resp(200, { elements: [] }));
    await expect(overpass('q', { fetch: f as any })).resolves.toEqual({ elements: [] });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('429 is not retried', async () => {
    const f = vi.fn(async () => resp(429, 'slow down'));
    await expect(overpass('q', { fetch: f as any })).rejects.toThrow(/429/);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('network error is not retried', async () => {
    const f = vi.fn(async () => { throw new Error('ECONNRESET'); });
    await expect(overpass('q', { fetch: f as any })).rejects.toThrow(/ECONNRESET/);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('a remark about errors or timeouts is a failure', async () => {
    const f = vi.fn(async () => resp(200, { elements: [], remark: 'runtime error: Query timed out in "query" at line 3' }));
    await expect(overpass('q', { fetch: f as any })).rejects.toThrow(/partial/);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('invalid JSON is a failure', async () => {
    const f = vi.fn(async () => resp(200, '<html>busy</html>'));
    await expect(overpass('q', { fetch: f as any })).rejects.toThrow(/failed/);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('times out', async () => {
    const f = vi.fn((_u: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(init.signal.reason))));
    await expect(overpass('q', { fetch: f as any, timeoutMs: 20 })).rejects.toThrow(/timed out/);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('nameMatch', () => {
  it('ignores case, diacritics and punctuation', () => {
    expect(nameMatch('Żurek & Spółka', 'zurek spolka')).toBe(true);
  });
  it('matches when one name contains the other', () => {
    expect(nameMatch('Pizzeria Roma', 'Roma')).toBe(true);
  });
  it('matches on enough shared words', () => {
    expect(nameMatch('Café Bristol Warszawa', 'Bristol Cafe')).toBe(true);
  });
  it('rejects unrelated and empty names', () => {
    expect(nameMatch('Pizzeria Roma', 'Sushi Tokyo')).toBe(false);
    expect(nameMatch('', 'Roma')).toBe(false);
  });
});

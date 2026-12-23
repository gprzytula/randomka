import { describe, expect, it } from 'vitest';
import { isOpenNow, parseOpeningHours, todayHours, warsawClock } from '../src/lib/openingHours';

// Fixed UTC instants. Warsaw is UTC+1 in winter (CET) and UTC+2 in summer (CEST).
// 2026-01-05 is a Monday; 2026-07-06 is a Monday.
const utc = (iso: string) => new Date(iso + 'Z');

describe('warsawClock', () => {
  it('converts a winter instant (UTC+1)', () => {
    expect(warsawClock(utc('2026-01-05T11:30:00'))).toEqual({ day: 0, min: 12 * 60 + 30 });
  });
  it('converts a summer instant (UTC+2)', () => {
    expect(warsawClock(utc('2026-07-06T10:30:00'))).toEqual({ day: 0, min: 12 * 60 + 30 });
  });
  it('rolls over to the next Warsaw day', () => {
    expect(warsawClock(utc('2026-01-05T23:30:00'))).toEqual({ day: 1, min: 30 }); // Tue 00:30
    expect(warsawClock(utc('2026-07-05T22:30:00'))).toEqual({ day: 0, min: 30 }); // Sun 22:30Z = Mon 00:30
  });
});

describe('isOpenNow', () => {
  const week = 'Mo-Fr 12:00-22:00; Sa,Su off';

  it('is open from the opening minute and closed from the closing minute (winter)', () => {
    expect(isOpenNow(week, utc('2026-01-05T10:59:00'))).toBe(false); // 11:59
    expect(isOpenNow(week, utc('2026-01-05T11:00:00'))).toBe(true); // 12:00
    expect(isOpenNow(week, utc('2026-01-05T20:59:00'))).toBe(true); // 21:59
    expect(isOpenNow(week, utc('2026-01-05T21:00:00'))).toBe(false); // 22:00
  });
  it('uses Warsaw summer time, not UTC', () => {
    expect(isOpenNow(week, utc('2026-07-06T09:59:00'))).toBe(false); // 11:59
    expect(isOpenNow(week, utc('2026-07-06T10:00:00'))).toBe(true); // 12:00
    expect(isOpenNow(week, utc('2026-07-06T19:59:00'))).toBe(true); // 21:59
    expect(isOpenNow(week, utc('2026-07-06T20:00:00'))).toBe(false); // 22:00
  });
  it('honours day ranges and `off`', () => {
    expect(isOpenNow(week, utc('2026-01-09T15:00:00'))).toBe(true); // Friday
    expect(isOpenNow(week, utc('2026-01-10T15:00:00'))).toBe(false); // Saturday
    expect(isOpenNow(week, utc('2026-01-11T15:00:00'))).toBe(false); // Sunday
  });
  it('treats a day that is not named as closed', () => {
    expect(isOpenNow('Mo-Fr 09:00-17:00', utc('2026-01-10T10:00:00'))).toBe(false);
  });
  it('supports several intervals in one day', () => {
    const h = 'Mo-Sa 10:00-14:00,17:00-22:00';
    expect(isOpenNow(h, utc('2026-01-05T12:00:00'))).toBe(true); // 13:00
    expect(isOpenNow(h, utc('2026-01-05T14:00:00'))).toBe(false); // 15:00, the break
    expect(isOpenNow(h, utc('2026-01-05T16:00:00'))).toBe(true); // 17:00
  });
  it('supports comma-separated day groups with different times', () => {
    const h = 'Mo-Fr 08:00-16:00, Sa 10:00-14:00';
    expect(isOpenNow(h, utc('2026-01-10T11:00:00'))).toBe(true); // Sat 12:00
    expect(isOpenNow(h, utc('2026-01-10T14:00:00'))).toBe(false); // Sat 15:00
  });
  it('lets a later rule override an earlier one', () => {
    const h = 'Mo-Su 10:00-20:00; We off';
    expect(isOpenNow(h, utc('2026-01-05T12:00:00'))).toBe(true); // Mon
    expect(isOpenNow(h, utc('2026-01-07T12:00:00'))).toBe(false); // Wed
  });
  it('handles 24/7', () => {
    expect(isOpenNow('24/7', utc('2026-01-10T02:00:00'))).toBe(true);
  });
  it('skips public-holiday rules instead of failing', () => {
    expect(isOpenNow('Mo-Fr 10:00-18:00; PH off', utc('2026-01-05T12:00:00'))).toBe(true);
  });

  describe('past midnight', () => {
    const h = 'Fr,Sa 18:00-02:00';
    it('is open late in the evening of the opening day', () => {
      expect(isOpenNow(h, utc('2026-01-09T22:30:00'))).toBe(true); // Fri 23:30
    });
    it('is still open after midnight on the following day', () => {
      expect(isOpenNow(h, utc('2026-01-09T23:30:00'))).toBe(true); // Sat 00:30
      expect(isOpenNow(h, utc('2026-01-10T23:30:00'))).toBe(true); // Sun 00:30, from Saturday's span
    });
    it('closes at the end of the span', () => {
      expect(isOpenNow(h, utc('2026-01-10T00:59:00'))).toBe(true); // Sat 01:59
      expect(isOpenNow(h, utc('2026-01-10T01:00:00'))).toBe(false); // Sat 02:00
    });
    it('does not spill after a day that has no late span', () => {
      expect(isOpenNow(h, utc('2026-01-08T23:30:00'))).toBe(false); // Fri 00:30, Thursday is not listed
      expect(isOpenNow(h, utc('2026-01-11T23:30:00'))).toBe(false); // Mon 00:30, Sunday is not listed
    });
    it('also reads the 18:00-26:00 notation', () => {
      expect(isOpenNow('Fr 18:00-26:00', utc('2026-01-10T00:30:00'))).toBe(true); // Sat 01:30
      expect(isOpenNow('Fr 18:00-26:00', utc('2026-01-10T01:30:00'))).toBe(false); // Sat 02:30
    });
    it('spills from Sunday into Monday (week wrap)', () => {
      expect(isOpenNow('Su 20:00-03:00', utc('2026-01-11T23:30:00'))).toBe(true); // Mon 00:30
    });
  });

  describe('unparseable text', () => {
    it.each(['', '   ', 'by appointment', 'Jan-Mar Mo 10:00-12:00', 'Mo-Fr sunrise-sunset', 'Mo-Fr 10:00-18:00 "call first"', 'Mo-Fr 25:00-99:00', 'Mo 10-12'])(
      'returns undefined for %j',
      (text) => {
        expect(isOpenNow(text, utc('2026-01-05T12:00:00'))).toBeUndefined();
      },
    );
  });
});

describe('parseOpeningHours', () => {
  it('returns one list of [start, end] minutes per weekday, Monday first', () => {
    const s = parseOpeningHours('Mo-Fr 12:00-22:00; Sa,Su off')!;
    expect(s).toHaveLength(7);
    expect(s[0]).toEqual([[720, 1320]]);
    expect(s[4]).toEqual([[720, 1320]]);
    expect(s[5]).toEqual([]);
    expect(s[6]).toEqual([]);
  });
  it('stores an after-midnight end above 1440', () => {
    expect(parseOpeningHours('Sa 22:00-02:00')![5]).toEqual([[1320, 1560]]);
  });
  it('accepts day ranges that wrap the week', () => {
    const s = parseOpeningHours('Fr-Mo 10:00-12:00')!;
    expect([0, 4, 5, 6].map((d) => s[d].length)).toEqual([1, 1, 1, 1]);
    expect([1, 2, 3].map((d) => s[d].length)).toEqual([0, 0, 0]);
  });
});

describe('todayHours', () => {
  const s = parseOpeningHours('Mo-Fr 10:00-14:00,17:00-22:00; Sa 20:00-02:00; Su off')!;
  it('lists today\'s spans', () => {
    expect(todayHours(s, utc('2026-01-05T08:00:00'))).toEqual({ kind: 'spans', text: '10:00–14:00, 17:00–22:00' });
  });
  it('is closed on an off day', () => {
    expect(todayHours(s, utc('2026-01-11T12:00:00'))).toEqual({ kind: 'closed', text: '' });
  });
  it('shows the span that ends after midnight, and yesterday\'s tail while it lasts', () => {
    expect(todayHours(s, utc('2026-01-10T12:00:00'))).toEqual({ kind: 'spans', text: '20:00–02:00' }); // Sat
    // Sunday 00:30: Saturday's span still runs until 02:00
    expect(todayHours(s, utc('2026-01-10T23:30:00'))).toEqual({ kind: 'spans', text: '00:00–02:00' });
  });
  it('reports all-day opening', () => {
    expect(todayHours(parseOpeningHours('24/7')!, utc('2026-01-05T08:00:00')).kind).toBe('allDay');
  });
});

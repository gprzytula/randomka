/**
 * Small OSM `opening_hours` parser. Supported:
 *   "24/7", day lists/ranges (Mo-Fr, Sa,Su, Fr-Mo), several intervals per day (10:00-14:00,17:00-22:00),
 *   `off` / `closed`, `;` rules (later rules override earlier ones for the days they name),
 *   `,` between day+time groups (additive), spans past midnight (22:00-02:00, 18:00-26:00).
 * Public/school holiday rules (PH, SH) are skipped. Anything else (months, weeks, sunrise, comments…)
 * makes the whole string unparseable → `undefined`.
 */

/** Minutes since Monday 00:00 of the day; interval end may exceed 1440 for after-midnight spans. */
export type Interval = [number, number];
/** Index 0 = Monday … 6 = Sunday. */
export type Schedule = Interval[][];

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_RE = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)';
const TIME_RE = '\\d{1,2}:\\d{2}';

function toMin(s: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return undefined;
  const h = +m[1], mi = +m[2];
  if (mi > 59 || h > 48) return undefined;
  return h * 60 + mi;
}

/** Parse "Mo-Fr,Su" into day indexes. `skip` = the selector only names holidays. */
function parseDays(sel: string): { days: number[]; skip: boolean } | undefined {
  const days = new Set<number>();
  let named = 0;
  let holiday = 0;
  for (const part of sel.split(',')) {
    const p = part.trim();
    if (!p) return undefined;
    named++;
    if (p === 'PH' || p === 'SH') { holiday++; continue; }
    const m = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(p);
    if (!m) return undefined;
    const a = DAYS.indexOf(m[1]);
    const b = m[2] ? DAYS.indexOf(m[2]) : a;
    for (let i = a; ; i = (i + 1) % 7) {
      days.add(i);
      if (i === b) break;
    }
  }
  return { days: [...days], skip: named > 0 && holiday === named };
}

function parseTimes(s: string): Interval[] | 'off' | undefined {
  const t = s.trim();
  if (/^(off|closed)$/i.test(t)) return 'off';
  if (/^open$/i.test(t)) return [[0, 1440]];
  const out: Interval[] = [];
  for (const part of t.split(',')) {
    const m = /^\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/.exec(part);
    if (!m) return undefined;
    const a = toMin(m[1]);
    let b = toMin(m[2]);
    if (a === undefined || b === undefined || a >= 1440) return undefined;
    if (b <= a) b += 1440; // after-midnight span (00:00-00:00 is a full day below)
    if (a === 0 && toMin(m[2]) === 0) b = 1440;
    out.push([a, b]);
  }
  return out.length ? out : undefined;
}

export function parseOpeningHours(src: string): Schedule | undefined {
  const text = src.trim();
  if (!text) return undefined;
  if (text === '24/7') return DAYS.map(() => [[0, 1440]] as Interval[]);
  const sched: Schedule = DAYS.map(() => []);
  let any = false;
  for (const rule of text.split(';')) {
    const r = rule.trim();
    if (!r) continue;
    // split on commas that start a new "days times" group; a leading day-only segment ("Mo,We 10-12") stays whole
    const segs: string[] = [];
    for (const piece of r.split(new RegExp(`,\\s*(?=${DAY_RE}\\b)`))) {
      if (segs.length && !/\d|off|closed|open/i.test(segs[segs.length - 1])) segs[segs.length - 1] += ',' + piece;
      else segs.push(piece);
    }
    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si].trim();
      const m = new RegExp(`^((?:${DAY_RE}(?:\\s*-\\s*${DAY_RE})?(?:\\s*,\\s*)?)*)\\s*(.*)$`).exec(seg);
      if (!m) return undefined;
      const sel = m[1].replace(/,\s*$/, '').trim();
      const rest = m[2].trim();
      if (!rest) return undefined;
      if (/^24\/7$/.test(rest) && !sel) {
        for (let d = 0; d < 7; d++) sched[d] = [[0, 1440]];
        any = true;
        continue;
      }
      const sd = sel ? parseDays(sel) : { days: [0, 1, 2, 3, 4, 5, 6], skip: false };
      const times = parseTimes(rest);
      if (!sd || !times) return undefined;
      if (sd.skip) continue;
      for (const d of sd.days) {
        if (times === 'off') sched[d] = [];
        else sched[d] = si > 0 ? [...sched[d], ...times] : times.slice();
      }
      any = true;
    }
  }
  return any ? sched : undefined;
}

/** Weekday (0 = Mo) and minutes since midnight in Warsaw time for an instant. */
export function warsawClock(date: Date): { day: number; min: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'));
  return { day: day < 0 ? 0 : day, min: (+get('hour') % 24) * 60 + +get('minute') };
}

export function isOpenAtSchedule(s: Schedule, date: Date): boolean {
  const { day, min } = warsawClock(date);
  if (s[day].some(([a, b]) => min >= a && min < b)) return true;
  const prev = s[(day + 6) % 7];
  return prev.some(([, b]) => b > 1440 && min < b - 1440);
}

/** true/false when `hours` parses, undefined when unparseable. */
export function isOpenNow(hours: string, date: Date = new Date()): boolean | undefined {
  const s = parseOpeningHours(hours);
  return s ? isOpenAtSchedule(s, date) : undefined;
}

const hm = (m: number) => {
  const x = m % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

/** Today's (Warsaw weekday) opening spans: today's own intervals, plus yesterday's after-midnight end while it still lasts. */
export function todayHours(s: Schedule, date: Date = new Date()): { kind: 'closed' | 'allDay' | 'spans'; text: string } {
  const { day, min } = warsawClock(date);
  const spill = s[(day + 6) % 7].filter(([, b]) => min < b - 1440).map(([, b]): Interval => [0, b - 1440]);
  const spans = [...spill, ...s[day]].sort((x, y) => x[0] - y[0]);
  if (!spans.length) return { kind: 'closed', text: '' };
  if (spans.some(([a, b]) => a === 0 && b === 1440)) return { kind: 'allDay', text: '' };
  return { kind: 'spans', text: spans.map(([a, b]) => `${hm(a)}–${hm(b)}`).join(', ') };
}

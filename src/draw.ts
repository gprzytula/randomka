import { computed, effect, signal } from '@preact/signals';
import type { Place } from './types';
import { allPlaces, categories, groupIdx, drawablePlaces, filters, homeLocation, leaveOverlay, navigate, recordPick, route, showToast, userLocation, weatherDefault, hasSeasons } from './state';
import { defaultFilters, distanceTo } from './lib/filter';
import { pickCombo, pickThird, weightedPick, weightOf, kindOf } from './lib/random';
import { contextReasons, contextualPool, fetchWeather, seasonOf, weatherKind, type PickContext, type WeatherInfo } from './lib/weather';
import { CENTER, haversineKm } from './lib/geo';
import { lastVisitDate } from './lib/revisit';
import { expandIds, groupKey, groupRestingUntil, groupVisits, membersOf } from './lib/groups';
import { t } from './i18n';

export type DrawKind = 'food' | 'activity' | 'date';
export const DRAW_ROUTE = '#/random/draw';
const ROLL_MS = 1100;
const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const localDate = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD, local tz

/** Bumped when the app comes back to the foreground so the time-based context (hour, month, day) is re-read. */
const nowTick = signal(0);
document.addEventListener('visibilitychange', () => { if (!document.hidden) nowTick.value++; });

// ---------------------------------------------------------------- kind / distance / context

const KIND_KEY = 'randomka.drawKind';
function loadKind(): DrawKind {
  try {
    const v = localStorage.getItem(KIND_KEY);
    if (v === 'food' || v === 'activity' || v === 'date') return v;
  } catch { /* storage unavailable */ }
  return 'food';
}
export const drawKind = signal<DrawKind>(loadKind());
effect(() => {
  try { localStorage.setItem(KIND_KEY, drawKind.value); } catch { /* storage unavailable */ }
});

const THIRD_KEY = 'randomka.dateThird';
/** Date draw with an optional third stop (a cafe or bar). */
export const dateThird = signal<boolean>((() => {
  try { return localStorage.getItem(THIRD_KEY) === '1'; } catch { return false; }
})());
effect(() => {
  try { localStorage.setItem(THIRD_KEY, dateThird.value ? '1' : '0'); } catch { /* storage unavailable */ }
});

export const weatherOn = signal(weatherDefault.value);
export const seasonOn = signal(true);
export const weather = signal<WeatherInfo | null>(null);
export const weatherLoading = signal(false);
effect(() => {
  if (!weatherOn.value) return;
  const loc = userLocation.value;
  const lat = Math.round((loc?.lat ?? CENTER[1]) * 50) / 50;
  const lng = Math.round((loc?.lng ?? CENTER[0]) * 50) / 50;
  let dead = false;
  weatherLoading.value = true;
  fetchWeather(lat, lng).then((w) => {
    if (dead) return;
    weather.value = w;
    weatherLoading.value = false;
  });
  return () => { dead = true; };
});

const ctx = computed<PickContext>(() => {
  nowTick.value;
  const now = new Date();
  return {
    categories: categories.value,
    weather: weatherOn.value ? weatherKind(weather.value, now.getHours()) : null,
    season: seasonOn.value && hasSeasons.value ? seasonOf(now.getMonth()) : null,
    visitsOf: (p) => groupVisits(groupIdx.value, p),
  };
});

// ---------------------------------------------------------------- moods

export type DrawMood = 'longAgo' | 'new' | 'home';
const MOODS: DrawMood[] = ['longAgo', 'new', 'home'];
const LONG_AGO_DAYS = 60;
const HOME_KM = 3;
/** The chosen mood (single-select, not persisted). Read `activeMood`, which drops a mood that stopped making sense. */
export const drawMood = signal<DrawMood | null>(null);
/** Set when "near home" was tapped without a home: saving the home point then turns the mood on. */
export const homeIntent = signal(false);

/** On a break after a visit (`revisitMonths`, a visit to any location counts for the group); call it inside a computed that reads `nowTick`. */
const resting = (p: Place) => !!groupRestingUntil(groupIdx.value, p);
function moodOk(p: Place, mood: DrawMood, home: { lat: number; lng: number } | null): boolean {
  const visits = groupVisits(groupIdx.value, p);
  if (mood === 'new') return visits.length === 0;
  if (mood === 'home') return !!home && haversineKm(home, p) <= HOME_KM;
  const d = lastVisitDate({ visits });
  return !!d && !resting(p) && (Date.now() - d.getTime()) / 86400000 > LONG_AGO_DAYS;
}
/** "Long ago" and "new" only show when they would change something; "near home" always does. */
export const availableMoods = computed<DrawMood[]>(() => {
  nowTick.value;
  const all = allPlaces.value.filter((p) => !resting(p));
  return MOODS.filter((m) => {
    if (m === 'home') return true;
    const n = all.filter((p) => moodOk(p, m, null)).length;
    return n > 0 && n < all.length;
  });
});
export const activeMood = computed<DrawMood | null>(() => {
  const m = drawMood.value;
  if (!m || !availableMoods.value.includes(m)) return null;
  return m === 'home' && !homeLocation.value ? null : m;
});

// ---------------------------------------------------------------- hidden today

const HIDDEN_KEY = 'randomka.notToday.v1';
interface Hidden { date: string; ids: string[] }
function loadHidden(): Hidden {
  try {
    const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? 'null');
    if (v && typeof v.date === 'string' && Array.isArray(v.ids)) return { date: v.date, ids: v.ids.filter((x: unknown) => typeof x === 'string') };
  } catch { /* ignore */ }
  return { date: localDate(), ids: [] };
}
const hiddenState = signal<Hidden>(loadHidden());
effect(() => {
  try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(hiddenState.value)); } catch { /* storage unavailable */ }
});
/** Ids hidden until tomorrow; a list saved on another date is ignored. */
export const hiddenToday = computed<string[]>(() => {
  nowTick.value;
  const h = hiddenState.value;
  return h.date === localDate() ? h.ids : [];
});
export function hideToday(ids: string[]) {
  hiddenState.value = { date: localDate(), ids: [...new Set([...hiddenToday.value, ...ids])] };
}
export function restoreHidden() {
  hiddenState.value = { date: localDate(), ids: [] };
}

// ---------------------------------------------------------------- pool

/** The shared distance limit (filters.maxKm); drawablePlaces already applies it, the date combo's fallback list needs it too. */
const withinKm = (p: Place) => {
  const km = filters.value.maxKm;
  if (km === null) return true;
  const d = distanceTo(p, userLocation.value);
  return d === null || d <= km; // no fix yet: the CTA is disabled while locating
};
/** Hiding a place hides its whole group (the stored list keeps the shown ids only). */
const hiddenSet = computed(() => expandIds(groupIdx.value, hiddenToday.value));
const notHidden = (p: Place) => !hiddenSet.value.has(p.id);
const inMood = (p: Place) => { const m = activeMood.value; return !m || moodOk(p, m, homeLocation.value); };

/** Everything that passes the filters, one entry per place (the date combo needs the exact locations). */
export const candidates = computed<Place[]>(() => {
  const kind = drawKind.value;
  const cats = categories.value;
  nowTick.value; // a break can end while the app is open
  const base = drawablePlaces.value.filter((p) => (kind === 'date' || kindOf(p, cats) === kind) && notHidden(p) && !resting(p) && inMood(p));
  return contextualPool(base, ctx.value);
});
/** The pool: `candidates` with each group collapsed to its best-weighted location (the nearest with a fix), so a group has the odds of one place. */
export const drawPool = computed<Place[]>(() => {
  const gi = groupIdx.value;
  if (!gi.members.size) return candidates.value;
  const best = new Map<string, { p: Place; w: number }>();
  for (const p of candidates.value) {
    const k = groupKey(gi, p);
    const w = weightOf(p, userLocation.value, ctx.value);
    const cur = best.get(k);
    if (!cur || w > cur.w) best.set(k, { p, w });
  }
  return [...best.values()].map((x) => x.p);
});
/** Weather/season reasons to show: only the ones that really change the odds in this pool. */
export const drawReasons = computed(() =>
  contextReasons(ctx.value).filter((r) => {
    if (r === 'snow') return drawPool.value.some((p) => p.seasons?.includes('winter'));
    if (r === 'summer' || r === 'winter') return drawPool.value.some((p) => p.seasons?.length);
    return true;
  }),
);
/** All places that are still live (not hidden today, within the distance): the combo's fallback. */
const livePlaces = computed(() => {
  nowTick.value;
  return allPlaces.value.filter((p) => withinKm(p) && notHidden(p) && !resting(p) && (activeMood.value !== 'home' || inMood(p)));
});

/** Category kinds: a category without `kind` counts as activity, like places do. */
export const catKind = (id: string) => categories.value.find((c) => c.id === id)?.kind ?? 'activity';

/** Align the kind with the selected categories: all one kind -> that kind (unless date), mixed -> date. */
export function syncKindFromFilters() {
  const kinds = new Set(filters.value.categories.map(catKind));
  if (kinds.size > 1) drawKind.value = 'date';
  else if (kinds.size === 1 && drawKind.value !== 'date') drawKind.value = [...kinds][0];
}
export function setKind(k: DrawKind) {
  drawKind.value = k;
  if (k !== 'date') {
    const cats = filters.value.categories.filter((id) => catKind(id) === k);
    if (cats.length !== filters.value.categories.length) filters.value = { ...filters.value, categories: cats };
  }
}

// ---------------------------------------------------------------- the draw

export interface Reveal { phase: 'rolling' | 'shown'; places: Place[]; note?: string; seq: number }
export const reveal = signal<Reveal | null>(null);

const seen = new Set<string>();
let rollTimer: number | undefined;
let seq = 0;

function pick(): { places: Place[]; note?: string } | 'empty' | 'nopair' {
  const pool = drawPool.value;
  if (!pool.length) return 'empty';
  const loc = userLocation.value;
  const c = ctx.value;
  if (drawKind.value === 'date') {
    const cats = categories.value;
    const gi = groupIdx.value;
    const keyOf = (p: Place) => groupKey(gi, p);
    const cand = candidates.value;
    const ex = expandIds(gi, seen);
    let pair = pickCombo(cand, livePlaces.value, cats, loc, 1.5, ex, c, keyOf);
    let note: string | undefined;
    if (!pair && seen.size) {
      seen.clear();
      note = t.random.exhausted;
      pair = pickCombo(cand, livePlaces.value, cats, loc, 1.5, [], c, keyOf);
    }
    if (!pair) return 'nopair';
    if (!dateThird.value) return { places: pair, note };
    const third = pickThird(pair, cand, livePlaces.value, loc, 1.5, note ? [] : ex, c, keyOf);
    if (third) return { places: [...pair, third], note };
    return { places: pair, note: [note, t.random.noThird].filter(Boolean).join(' ') };
  }
  let note: string | undefined;
  const ex = expandIds(groupIdx.value, seen);
  let p = weightedPick(pool, loc, ex, c);
  if (!p && seen.size) {
    seen.clear();
    note = t.random.exhausted;
    p = weightedPick(pool, loc, [], c);
  }
  return p ? { places: [p], note } : 'empty';
}

function land() {
  clearTimeout(rollTimer);
  rollTimer = undefined;
  const r = reveal.peek();
  if (!r || r.phase !== 'rolling') return;
  r.places.forEach((p) => seen.add(p.id));
  recordPick(r.places);
  reveal.value = { ...r, phase: 'shown' };
  navigator.vibrate?.([15, 40, 25]);
}

/** Start (or redo) a draw. A first draw pushes the reveal route; a redraw stays on it. */
export function startDraw(): 'ok' | 'empty' | 'nopair' {
  const res = pick();
  if (typeof res === 'string') return res;
  clearTimeout(rollTimer);
  rollTimer = undefined;
  const reduced = reducedMotion();
  const first = !reveal.peek();
  // set before navigating: the route effect below only clears a reveal that already exists
  reveal.value = { phase: 'rolling', places: res.places, note: res.note, seq: ++seq };
  if (first && route.peek() !== DRAW_ROUTE) navigate(DRAW_ROUTE);
  if (reduced) land();
  else rollTimer = window.setTimeout(land, ROLL_MS);
  return 'ok';
}
/** Switch a shown place to another location of its group (no new draw). */
export function chooseLocation(index: number, place: Place) {
  const r = reveal.peek();
  const cur = r?.places[index];
  if (!r || r.phase !== 'shown' || !cur || cur.id === place.id || !membersOf(groupIdx.peek(), cur).some((m) => m.id === place.id)) return;
  reveal.value = { ...r, places: r.places.map((p, i) => (i === index ? place : p)) };
}
export function skipRoll() {
  if (reveal.peek()?.phase === 'rolling') land();
}
/** Hide the shown places until tomorrow and draw again; closes the reveal when nothing is left. */
export function notToday() {
  const r = reveal.peek();
  if (!r) return;
  hideToday(r.places.map((p) => p.id));
  const res = startDraw();
  if (res !== 'ok') {
    closeReveal();
    showToast(res === 'nopair' ? t.random.noCombo : t.random.none, 'err');
  }
}

function clearReveal() {
  clearTimeout(rollTimer);
  rollTimer = undefined;
  reveal.value = null;
}
export function closeReveal() {
  if (!reveal.peek()) return;
  if (route.peek() !== DRAW_ROUTE) return clearReveal();
  leaveOverlay('#/random'); // the route effect clears the reveal once the route has left
  if (route.peek() !== DRAW_ROUTE) clearReveal(); // replaceState path
}

// The reveal lives on #/random/draw (and under a place sheet opened from it). Any other route ends it;
// arriving on the draw route without a reveal (reload, forward) goes home.
effect(() => {
  const r = route.value;
  const open = reveal.peek();
  if (r === DRAW_ROUTE) {
    if (!open) {
      history.replaceState(null, '', '#/random');
      route.value = '#/random';
    }
  } else if (open && !r.startsWith('#/place/')) clearReveal();
});

/** One weighted pick from the current pool (used by the duel). */
export const pickOne = (exclude: Iterable<string>) => weightedPick(drawPool.value, userLocation.value, expandIds(groupIdx.value, exclude), ctx.value);

/** Reset everything that narrows the pool (used by the empty-pool button). */
export function clearDrawNarrowing() {
  filters.value = defaultFilters();
  drawMood.value = null;
  restoreHidden();
}

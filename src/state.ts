import { computed, effect, signal } from '@preact/signals';
import type { Category, Filters, Mode, Place, PlacesFile, Settings, UserLocation } from './types';
import { loadSettings, saveSettings } from './data/settings';
import { loadPlaces } from './data/load';
import { addPending, applyPending } from './data/pending';
import { drafts, onDraftsChangedElsewhere, setDrafts } from './data/drafts';
import { openChangeIssue } from './data/issue';
import { newRef } from './lib/issueMatch';
import { applyOps, diffToOps } from './lib/changes';
import { describeOp } from './lib/describe';
import { applyFilters, defaultFilters } from './lib/filter';
import { parseOpeningHours } from './lib/openingHours';
import { coarsePoint, inWarsaw } from './lib/geo';
import { buildGroups } from './lib/groups';
import { t } from './i18n';

export const data = signal<PlacesFile | null>(null);
export const loadError = signal<string | null>(null);
export const filters = signal<Filters>(defaultFilters());
export const selectedPlaceId = signal<string | null>(null);
export const userLocation = signal<UserLocation | null>(null);
export const locationState = signal<'off' | 'locating' | 'on' | 'denied'>('off');
export const settings = signal<Settings>(loadSettings());
export const toast = signal<{ msg: string; kind: 'ok' | 'err' } | null>(null);
export const route = signal<string>(location.hash || '#/random');
export const sharePrefill = signal<import('./lib/share').ParsedShare | null>(null);

const MODES_KEY = 'randomka.modes.v1';
function loadLocalModes(): Mode[] {
  try {
    const v = JSON.parse(localStorage.getItem(MODES_KEY) ?? '[]');
    return Array.isArray(v)
      ? v
          .filter((m) => m && typeof m.id === 'string' && typeof m.name === 'string')
          .map((m) => ({
            id: m.id,
            name: m.name,
            categories: Array.isArray(m.categories) ? m.categories : [],
            prices: Array.isArray(m.prices) ? m.prices : [],
            tags: Array.isArray(m.tags) ? m.tags : [],
          }))
      : [];
  } catch {
    return [];
  }
}
function saveLocalModes(v: Mode[]) {
  try {
    if (v.length) localStorage.setItem(MODES_KEY, JSON.stringify(v));
    else localStorage.removeItem(MODES_KEY);
  } catch {
    /* storage unavailable */
  }
}
/** Device-local fallback, used when places.json has no `modes` key . */
const localModes = signal<Mode[]>(loadLocalModes());
/** Shared modes from places.json, falling back to the local ones. */
export const modes = computed<Mode[]>(() => data.value?.modes ?? localModes.value);

/**
 * Save the whole modes list. If places.json already has a shared `modes` key, the change goes
 * through a draft (set-modes); otherwise it stays on this device only.
 */
export function saveModes(next: Mode[]): boolean {
  if (!data.value?.modes) {
    localModes.value = next;
    saveLocalModes(next);
    return true;
  }
  return commit((f) => ({ ...f, modes: next }));
}

/** Random-pick history (device-local, newest first). */
const HISTORY_KEY = 'randomka.history.v1';
export interface PickEntry {
  at: string;
  places: { id: string; name: string; category: string }[];
}
function loadHistory(): PickEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((e) => e && typeof e.at === 'string' && Array.isArray(e.places)).slice(0, 20) : [];
  } catch {
    return [];
  }
}
export const pickHistory = signal<PickEntry[]>(loadHistory());
effect(() => {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(pickHistory.value));
  } catch {
    /* storage unavailable */
  }
});
export function recordPick(places: Place[]) {
  const entry: PickEntry = { at: new Date().toISOString(), places: places.map((p) => ({ id: p.id, name: p.name, category: p.category })) };
  pickHistory.value = [entry, ...pickHistory.value].slice(0, 20);
}

/**
 * Home point for the "near home" mood. PRIVACY: device-local only. It is never part of places.json,
 * drafts, issues, the JSON export, shared text or any request. Only a point snapped to a ~500 m grid
 * is ever stored; exact points saved by older versions are replaced at the next start.
 */
const HOME_KEY = 'randomka.home.v1';
function loadHome(): UserLocation | null {
  try {
    const v = JSON.parse(localStorage.getItem(HOME_KEY) ?? 'null');
    if (v && Number.isFinite(v.lat) && Number.isFinite(v.lng) && inWarsaw(v.lat, v.lng)) return coarsePoint(v);
  } catch {
    /* corrupt storage */
  }
  return null;
}
export const homeLocation = signal<UserLocation | null>(loadHome());
effect(() => {
  try {
    const h = homeLocation.value;
    if (h) localStorage.setItem(HOME_KEY, JSON.stringify(coarsePoint(h)));
    else localStorage.removeItem(HOME_KEY);
  } catch {
    /* storage unavailable */
  }
});

/** Shake-to-pick toggle (device-local). */
const SHAKE_KEY = 'randomka.shake';
export const shakeEnabled = signal<boolean>(localStorage.getItem(SHAKE_KEY) === '1');
effect(() => {
  try {
    localStorage.setItem(SHAKE_KEY, shakeEnabled.value ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
});

/** Weather-aware random pick: device-local default (the random panel can still switch it per visit). */
const WEATHER_KEY = 'randomka.weather';
export const weatherDefault = signal<boolean>(localStorage.getItem(WEATHER_KEY) !== '0');
effect(() => {
  try {
    localStorage.setItem(WEATHER_KEY, weatherDefault.value ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
});

export const categories = computed<Category[]>(() => data.value?.categories ?? []);
export const allPlaces = computed<Place[]>(() => data.value?.places ?? []);
/** Effective place groups (several places that count as one in the draw). */
export const groupIdx = computed(() => buildGroups(allPlaces.value, data.value?.groups));
/** The location only matters to the result with a distance limit or the distance sort (no refresh on every GPS tick otherwise). */
const filtered = (f: Filters) => applyFilters(allPlaces.value, f, f.maxKm !== null || f.sort === 'distance' ? userLocation.value : null, categories.value);
export const filteredPlaces = computed(() => filtered(filters.value));
/** Filtered places without the list's kind: the draw picks its own kind, so it must not empty its pool. */
export const drawablePlaces = computed(() => filtered({ ...filters.value, kind: null }));
export const allTags = computed(() => {
  const m = new Map<string, number>();
  for (const p of allPlaces.value) for (const tg of p.tags) m.set(tg, (m.get(tg) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
});
const MIN_FOR_CONTROL = 5;
/** Filters that only make sense once enough places have the data behind them. */
export const hasHours = computed(() => allPlaces.value.filter((p) => p.hours && parseOpeningHours(p.hours)).length >= MIN_FOR_CONTROL);
export const dietTags = computed<string[]>(() =>
  ['vegan', 'gluten-free'].filter((tag) => allPlaces.value.filter((p) => p.tags.includes(tag)).length >= MIN_FOR_CONTROL),
);
/** Lower bar: even a few seasonal places (kayaks, golf) should not be drawn in winter. */
export const hasSeasons = computed(() => allPlaces.value.filter((p) => p.seasons?.length).length >= 3);
export const allDistricts = computed(() =>
  [...new Set(allPlaces.value.map((p) => p.district).filter((d): d is string => !!d))].sort((a, b) =>
    a.localeCompare(b, 'pl'),
  ),
);

effect(() => saveSettings(settings.value));

let toastTimer: number | undefined;
export function showToast(msg: string, kind: 'ok' | 'err' = 'ok', ms = 3200) {
  toast.value = { msg, kind };
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.value = null), ms);
}

let closing = false;
export function navigate(hash: string) {
  if (location.hash !== hash) history.pushState({ inApp: true }, '', hash);
  route.value = hash;
}
/** Swap the current route without a new history entry (the place sheet switching to a sibling location). */
export function replaceRoute(hash: string) {
  history.replaceState(history.state, '', hash);
  route.value = hash;
}
window.addEventListener('hashchange', () => (route.value = location.hash || '#/random'));
// back/forward within the app (pushState + back fires popstate and hashchange)
window.addEventListener('popstate', () => {
  closing = false;
  route.value = location.hash || '#/random';
});

/**
 * Leave an overlay route: go back if we got here from inside the app, else replace with `fallback`.
 * Guarded so a second call while a history.back() is still pending does not go back twice.
 */
export function leaveOverlay(fallback: string) {
  if (closing) return;
  if (history.state?.inApp) {
    closing = true;
    history.back();
  } else {
    history.replaceState(null, '', fallback);
    route.value = fallback;
  }
}

/** Close the place sheet. */
export function closePlace(fallback: string) {
  if (!route.value.startsWith('#/place/')) return;
  leaveOverlay(fallback);
}

/** Bumped on every tap of "near me"; the map centres on the user once per request. */
export const locateRequest = signal(0);

/** places.json as the server has it; `base` = raw + sent-but-unpublished changes; `data` = base + drafts. */
let raw: PlacesFile | null = null;
let rawAt = 0; // when `raw` was downloaded
let base: PlacesFile | null = null;

/** Rebuild `data` from the server file, the sent (pending) changes and the drafts. Synchronous, no network. */
export function rebuild() {
  if (!raw) return;
  base = applyPending(raw, rawAt);
  const after = applyOps(base, drafts.peek());
  data.value = after;
  const next = diffToOps(base, after); // drafts that are already reflected, or undone, vanish by themselves
  if (JSON.stringify(next) !== JSON.stringify(drafts.peek())) setDrafts(next);
}
onDraftsChangedElsewhere(rebuild);

/** Places to look names up in: the current ones first, then the server's (it still has deleted places). */
export const lookupPlaces = (): Place[] => [...(data.peek()?.places ?? []), ...(base?.places ?? [])];

export async function reload(silent = false) {
  try {
    raw = await loadPlaces();
    rawAt = Date.now();
    rebuild();
    loadError.value = null;
    if (!silent) showToast(t.toast.reloaded);
  } catch (e) {
    loadError.value = String((e as Error).message ?? e);
  }
}

/**
 * Save a change on this phone only: apply `fn` right away and keep the difference to the server
 * state as drafts (sent later, all at once, by sendDrafts).
 */
export function commit(fn: (f: PlacesFile) => PlacesFile, okMsg?: string): boolean {
  const before = data.value;
  if (!before || !base) return false;
  const after = fn(structuredClone(before));
  if (!diffToOps(before, after).length) return true;
  data.value = after;
  setDrafts(diffToOps(base, after));
  showToast(okMsg ?? t.toast.savedLocal, 'ok', 1800);
  return true;
}

/** Open one GitHub issue with (up to 100 of) the drafts. Call synchronously from a click. */
export function sendDrafts(): boolean {
  const all = drafts.peek();
  const ops = all.slice(0, 100);
  if (!ops.length) return false;
  const ref = newRef();
  const summary = ops.length === 1 ? describeOp(ops[0], lookupPlaces(), categories.peek()) : t.outbox.summary(ops.length);
  if (!openChangeIssue(summary, settings.value.name.trim(), ops, t.toast.pasteBody, ref)) {
    showToast(t.toast.failed, 'err');
    return false;
  }
  addPending(ops, ref, summary);
  setDrafts(all.slice(ops.length));
  rebuild();
  return true; // the outbox sheet tells the user about the last step on GitHub
}

export function removeDraft(index: number) {
  setDrafts(drafts.peek().filter((_, i) => i !== index));
  rebuild();
}

export function discardDrafts() {
  setDrafts([]);
  rebuild();
}

export function updatePlace(id: string, patch: Partial<Place>) {
  return commit((f) => ({
    ...f,
    places: f.places.map((p) => {
      if (p.id !== id) return p;
      const n: Place = { ...p, ...patch };
      for (const k of Object.keys(n) as (keyof Place)[]) if (n[k] === undefined) delete n[k];
      return n;
    }),
  }));
}

/** The one distance limit shared by map, list and draw. It needs the location, so it starts it. */
export function setMaxKm(km: number | null) {
  filters.value = { ...filters.value, maxKm: km };
  if (km !== null) startLocation();
}
/** Quick/sheet kind filter: picking a kind drops selected categories of the other kind. */
export function setFilterKind(k: 'food' | 'activity' | null) {
  const f = filters.value;
  const keep = k === null ? f.categories : f.categories.filter((id) => (categories.value.find((c) => c.id === id)?.kind ?? 'activity') === k);
  filters.value = { ...f, kind: k, categories: keep };
}
// categories picked elsewhere (draw screen, a saved mode) that contradict the kind: the kind gives way
effect(() => {
  const cats = categories.value;
  const f = filters.value;
  if (!f.kind || !cats.length) return;
  if (f.categories.some((id) => (cats.find((c) => c.id === id)?.kind ?? 'activity') !== f.kind)) filters.value = { ...f, kind: null };
});
// location refused: the limit can never apply, so drop it (the existing toast explains)
effect(() => {
  if (locationState.value === 'denied' && filters.peek().maxKm !== null) filters.value = { ...filters.peek(), maxKm: null };
});

export function startLocation() {
  if (!('geolocation' in navigator)) {
    locationState.value = 'denied';
    return;
  }
  if (locationState.value === 'locating' || locationState.value === 'on') return;
  locationState.value = 'locating';
  navigator.geolocation.watchPosition(
    (pos) => {
      userLocation.value = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      locationState.value = 'on';
    },
    () => {
      locationState.value = 'denied';
      showToast(t.locationDenied, 'err');
    },
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
  );
}

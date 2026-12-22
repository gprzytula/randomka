import { computed, effect, signal } from '@preact/signals';
import type { Category, Filters, Mode, Place, PlacesFile, Settings, UserLocation } from './types';
import { loadSettings, saveSettings } from './data/settings';
import { loadPlaces } from './data/load';
import { addPending } from './data/pending';
import { openChangeIssue } from './data/issue';
import { newRef } from './lib/issueMatch';
import { diffToOps } from './lib/changes';
import { applyFilters, defaultFilters } from './lib/filter';
import { parseOpeningHours } from './lib/openingHours';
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
 * through an issue (set-modes); otherwise it stays on this device only.
 */
export async function saveModes(next: Mode[], action: string): Promise<boolean> {
  if (!data.value?.modes) {
    localModes.value = next;
    saveLocalModes(next);
    return true;
  }
  return commit(action, (f) => ({ ...f, modes: next }));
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
export const filteredPlaces = computed(() =>
  applyFilters(allPlaces.value, filters.value, userLocation.value),
);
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
export const hasSeasons = computed(() => allPlaces.value.filter((p) => p.seasons?.length).length >= MIN_FOR_CONTROL);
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

export async function reload(silent = false) {
  try {
    data.value = await loadPlaces();
    loadError.value = null;
    if (!silent) showToast(t.toast.reloaded);
  } catch (e) {
    loadError.value = String((e as Error).message ?? e);
  }
}

/**
 * Optimistic update: apply `fn` locally right away, turn the difference into change ops and open a
 * prefilled GitHub issue; a GitHub Action validates it and commits places.json. The ops are kept
 * as pending (re-applied on every load) until the deployed file reflects them.
 * Must be called synchronously from a user gesture so the browser allows the new tab.
 */
export async function commit(
  message: string,
  fn: (f: PlacesFile) => PlacesFile,
  okMsg?: string,
): Promise<boolean> {
  const before = data.value;
  if (!before) return false;
  const after = fn(structuredClone(before));
  const ops = diffToOps(before, after);
  if (!ops.length) return true;
  data.value = after;
  const ref = newRef();
  if (!openChangeIssue(message, settings.value.name.trim(), ops, t.toast.pasteBody, ref)) {
    data.value = before;
    showToast(t.toast.failed, 'err');
    return false;
  }
  addPending(ops, ref, message);
  showToast(okMsg ?? t.toast.submitted, 'ok', 8000);
  return true;
}

export function updatePlace(id: string, patch: Partial<Place>, action: string) {
  const name = allPlaces.value.find((p) => p.id === id)?.name ?? '';
  return commit(`${action}: ${name}`, (f) => ({
    ...f,
    places: f.places.map((p) => {
      if (p.id !== id) return p;
      const n: Place = { ...p, ...patch };
      for (const k of Object.keys(n) as (keyof Place)[]) if (n[k] === undefined) delete n[k];
      return n;
    }),
  }));
}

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

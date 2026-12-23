import type { Category, Place, Season, Setting } from '../types';

/** Open-Meteo (free, no key). Pure helpers first, network last. */

export interface WeatherInfo {
  tempC: number;
  /** WMO weather code */
  code: number;
  precipMm: number;
}

export type WeatherKind = 'rain' | 'snow' | 'warm';

/** WMO codes: 51–67 drizzle/rain, 80–82 showers, 95–99 thunderstorm; 71–77 snow, 85–86 snow showers. */
export function isRain(w: WeatherInfo): boolean {
  const c = w.code;
  return (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95 || (w.precipMm >= 0.2 && !isSnow(w));
}
export function isSnow(w: WeatherInfo): boolean {
  return (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86;
}

/** `hour` is the local hour (0–23). Rain beats snow beats warm-evening. */
export function weatherKind(w: WeatherInfo | null | undefined, hour: number): WeatherKind | null {
  if (!w) return null;
  if (isSnow(w)) return 'snow';
  if (isRain(w)) return 'rain';
  if (w.tempC >= 18 && hour >= 17) return 'warm';
  return null;
}

/** Summer May–Sep, winter Nov–Mar, shoulder months (Apr, Oct) have no preference. `month` is 0–11. */
export function seasonOf(month: number): Season | null {
  if (month >= 4 && month <= 8) return 'summer';
  if (month >= 10 || month <= 2) return 'winter';
  return null;
}

const DEFAULT_SETTING: Record<string, Setting> = {
  asian: 'indoor',
  italian: 'indoor',
  burgers: 'indoor',
  georgian: 'indoor',
  cafes: 'indoor',
  bars: 'indoor',
  polish: 'indoor',
  seafood: 'indoor',
  world: 'indoor',
  dates: 'both',
  outdoor: 'outdoor',
};

/**
 * Place override → category value → built-in default per category id → food category = 'indoor' → 'both'.
 * The food fallback keeps a new restaurant category from getting warm-evening odds meant for terraces.
 */
export function settingOf(p: Place, categories: Category[]): Setting {
  const cat = categories.find((c) => c.id === p.category);
  return p.setting ?? cat?.setting ?? DEFAULT_SETTING[p.category] ?? (cat?.kind === 'food' ? 'indoor' : 'both');
}

export interface PickContext {
  /** Visits to judge recency by (a group's merged visits); default `p.visits`. */
  visitsOf?: (p: Place) => string[];
  categories: Category[];
  weather?: WeatherKind | null;
  season?: Season | null;
}

/** 0 = excluded; otherwise a weight multiplier. */
export function contextMultiplier(p: Place, ctx: PickContext): number {
  let m = 1;
  const setting = settingOf(p, ctx.categories);
  if (ctx.weather === 'rain' && setting === 'outdoor') return 0;
  if (ctx.weather === 'snow' && p.seasons?.includes('winter')) m *= 3;
  if (ctx.weather === 'warm') m *= setting === 'outdoor' ? 3 : setting === 'both' ? 1.5 : 1;
  if (ctx.season && p.seasons?.length) m *= p.seasons.includes(ctx.season) ? 2.5 : 0.1;
  return m;
}

/** Drop excluded places; if that would empty the pool, keep it as is. */
export function contextualPool(pool: Place[], ctx: PickContext): Place[] {
  const kept = pool.filter((p) => contextMultiplier(p, ctx) > 0);
  return kept.length ? kept : pool;
}

/** Reasons to show as badges, in priority order. */
export function contextReasons(ctx: Pick<PickContext, 'weather' | 'season'>): string[] {
  const out: string[] = [];
  if (ctx.weather) out.push(ctx.weather);
  if (ctx.season) out.push(ctx.season);
  return out;
}

// ---------------------------------------------------------------- network + cache

const CACHE_KEY = 'randomka.weather.v1';
const TTL_MS = 30 * 60 * 1000;
let mem: { key: string; at: number; w: WeatherInfo } | null = null;

const cacheKey = (lat: number, lng: number) => `${lat.toFixed(2)},${lng.toFixed(2)}`;

function readCache(key: string, now: number): WeatherInfo | null {
  if (mem && mem.key === key && now - mem.at < TTL_MS) return mem.w;
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (v && v.key === key && now - v.at < TTL_MS && typeof v.w?.tempC === 'number') {
      mem = v;
      return v.w;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Current weather; cached ~30 min; resolves null on any failure (offline, blocked, bad data). */
export async function fetchWeather(lat: number, lng: number): Promise<WeatherInfo | null> {
  const key = cacheKey(lat, lng);
  const now = Date.now();
  const hit = readCache(key, now);
  if (hit) return hit;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&current=temperature_2m,precipitation,weather_code&timezone=Europe%2FWarsaw`;
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    const c = j?.current;
    if (typeof c?.temperature_2m !== 'number' || typeof c?.weather_code !== 'number') return null;
    const w: WeatherInfo = { tempC: c.temperature_2m, code: c.weather_code, precipMm: Number(c.precipitation) || 0 };
    mem = { key, at: now, w };
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(mem));
    } catch {
      /* storage unavailable */
    }
    return w;
  } catch {
    return null;
  }
}

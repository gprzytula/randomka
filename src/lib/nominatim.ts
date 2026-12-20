import { BBOX, inWarsaw } from './geo';

export interface Candidate {
  displayName: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  district?: string;
}

let last = 0;
let chain: Promise<unknown> = Promise.resolve();

/** Serialises requests and spaces them >= 1.1 s apart (Nominatim usage policy: max 1 req/s). */
function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = last + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return fn();
  });
  chain = run.catch(() => undefined);
  return run;
}

export async function search(query: string, signal?: AbortSignal): Promise<Candidate[]> {
  const q = query.trim();
  if (!q) return [];
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
    countrycodes: 'pl',
    bounded: '1',
    viewbox: `${BBOX.west},${BBOX.north},${BBOX.east},${BBOX.south}`,
    q: /warszaw|warsaw/i.test(q) ? q : `${q}, Warszawa`,
  });
  const rows: any[] = await throttled(async () => {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      signal,
      headers: { 'Accept-Language': 'pl,en' },
    });
    if (!r.ok) throw new Error(`Nominatim ${r.status}`);
    return r.json();
  });
  return rows
    .map((r) => {
      const a = r.address ?? {};
      const road = [a.road, a.house_number].filter(Boolean).join(' ');
      return {
        displayName: r.display_name as string,
        name: (r.name as string) || road || (r.display_name as string).split(',')[0],
        lat: parseFloat(r.lat),
        lng: parseFloat(r.lon),
        address: road ? `${road}, ${a.city ?? 'Warszawa'}` : (r.display_name as string).split(',').slice(0, 3).join(',').trim(),
        district: a.city_district ?? a.suburb ?? a.borough,
      } as Candidate;
    })
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng) && inWarsaw(c.lat, c.lng));
}

export async function reverseDistrict(lat: number, lng: number): Promise<string | undefined> {
  const params = new URLSearchParams({
    format: 'jsonv2', lat: String(lat), lon: String(lng), zoom: '14', addressdetails: '1',
  });
  try {
    const j: any = await throttled(async () => {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
        headers: { 'Accept-Language': 'pl,en' },
      });
      if (!r.ok) throw new Error(`Nominatim ${r.status}`);
      return r.json();
    });
    const a = j.address ?? {};
    return a.city_district ?? a.suburb ?? a.borough;
  } catch {
    return undefined;
  }
}

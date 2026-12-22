import type { PlacesFile } from '../types';

/** Loads the static places.json as the server has it (pending and draft changes are applied by state.ts). */
export async function loadPlaces(): Promise<PlacesFile> {
  const r = await fetch(import.meta.env.BASE_URL + 'data/places.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`places.json ${r.status}`);
  return (await r.json()) as PlacesFile;
}

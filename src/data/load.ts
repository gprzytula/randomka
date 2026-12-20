import type { PlacesFile } from '../types';
import { applyPending } from './pending';

/** Loads the static places.json and re-applies changes submitted but not yet deployed. */
export async function loadPlaces(): Promise<PlacesFile> {
  const r = await fetch(import.meta.env.BASE_URL + 'data/places.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`places.json ${r.status}`);
  return applyPending((await r.json()) as PlacesFile);
}

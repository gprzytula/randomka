import type { PlacesFile } from '../types';
import { getFile, isConfigured } from './github';
import { loadSettings } from './settings';

export async function loadPlaces(): Promise<PlacesFile> {
  const s = loadSettings();
  if (isConfigured(s)) {
    try {
      return (await getFile(s)).data;
    } catch (e) {
      console.warn('GitHub read failed, falling back to static file', e);
    }
  }
  const r = await fetch(import.meta.env.BASE_URL + 'data/places.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`places.json ${r.status}`);
  return (await r.json()) as PlacesFile;
}

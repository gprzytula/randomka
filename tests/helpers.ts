import type { Category, Place, PlacesFile } from '../src/types';

let n = 0;
/** A minimal valid place near the centre of Warsaw; override anything. */
export function mkPlace(over: Partial<Place> = {}): Place {
  n++;
  return {
    id: `place-${n}-abcd`,
    name: `Place ${n}`,
    category: 'italian',
    tags: [],
    lat: 52.23,
    lng: 21.01,
    visits: [],
    addedAt: '2026-01-01T10:00:00.000Z',
    ...over,
  };
}

export const CATEGORIES: Category[] = [
  { id: 'italian', name: 'Włoskie', emoji: '🍕', color: '#2E9E6B', kind: 'food' },
  { id: 'polish', name: 'Polskie', emoji: '🥔', color: '#9C4A1A', kind: 'food' },
  { id: 'outdoor', name: 'Plener', emoji: '🌳', color: '#3A8F3A', kind: 'activity' },
  { id: 'cafes', name: 'Kawiarnie', emoji: '☕', color: '#8B5E3C', kind: 'food' },
  { id: 'bars', name: 'Bary', emoji: '🍸', color: '#B03A6B', kind: 'activity' },
  { id: 'games', name: 'Gry', emoji: '🎮', color: '#6A4C93', kind: 'activity', setting: 'indoor' },
];

export const mkFile = (places: Place[], extra: Partial<PlacesFile> = {}): PlacesFile => ({
  version: 1,
  categories: CATEGORIES,
  places,
  ...extra,
});

/** Latitude offset (degrees) that is `km` kilometres north. */
export const kmNorth = (km: number) => km / 111.195;

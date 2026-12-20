export interface PlacesFile {
  version: 1;
  categories: Category[];
  places: Place[];
  /** Shared random-pick presets. Optional: older files lack it. */
  modes?: Mode[];
}

export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** Used by the date combo: food side or activity side. */
  kind?: 'food' | 'activity';
  /** Indoor/outdoor default for places in this category (code falls back to a per-id default). */
  setting?: Setting;
}

export type Setting = 'indoor' | 'outdoor' | 'both';
export type Season = 'summer' | 'winter';

export interface PersonRating {
  rating: 1 | 2 | 3 | 4 | 5;
  note?: string;
}

export type Status = 'want' | 'visited' | 'favorite' | 'nope';

export interface Place {
  id: string;
  name: string;
  category: string;
  tags: string[];
  lat: number;
  lng: number;
  address?: string;
  district?: string;
  googleUrl?: string;
  googlePlaceId?: string;
  status: Status;
  rating?: 1 | 2 | 3 | 4 | 5;
  /** Price per person: 1 <40 zł, 2 40–80, 3 80–150, 4 150+. */
  price?: 1 | 2 | 3 | 4;
  notes?: string;
  /** Per-place override of the category's indoor/outdoor setting. */
  setting?: Setting;
  /** Seasons the place is best in. Missing/empty = year-round. */
  seasons?: Season[];
  /** OSM opening_hours syntax, e.g. "Mo-Fr 08:00-20:00; Sa,Su 10:00-18:00". */
  hours?: string;
  /** Per-person ratings keyed by GitHub login (or free name). */
  ratings?: Record<string, PersonRating>;
  visits: string[];
  addedAt: string;
  addedBy?: string;
}

export type SortKey = 'distance' | 'rating' | 'name' | 'recent' | 'lastVisited';

export interface Filters {
  text: string;
  categories: string[];
  tags: string[];
  /** Dietary tags (AND), e.g. vegan, gluten-free. */
  diet: string[];
  prices: number[];
  statuses: Status[];
  district: string;
  /** Only places known to be open right now (needs `hours`). */
  openNow: boolean;
  sort: SortKey;
}

export interface Mode {
  id: string;
  name: string;
  categories: string[];
  prices: number[];
  tags: string[];
}

export interface UserLocation {
  lat: number;
  lng: number;
}

export interface Settings {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  login: string;
  /** Free display name used for ratings when not connected to GitHub. */
  name: string;
}

declare global {
  const __BUILD_TIME__: string;
}

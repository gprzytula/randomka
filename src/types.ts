export interface PlacesFile {
  version: 1;
  categories: Category[];
  places: Place[];
  /** Shared random-pick presets. Optional: older files lack it. */
  modes?: Mode[];
  /** Hand-maintained in places.json (never sent in issues): places that count as one in the draw. */
  groups?: PlaceGroup[];
}

/** chain = one business with several locations; activity = one activity at different venues. */
export interface PlaceGroup {
  id: string;
  name: string;
  type: 'chain' | 'activity';
  emoji?: string;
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
  /** Price per person: 1 <40 zł, 2 40–80, 3 80–150, 4 150+. */
  price?: 1 | 2 | 3 | 4;
  /** Short blurb about the place (max 200 chars). */
  description?: string;
  notes?: string;
  /** Hand-maintained in places.json (not editable in the app, never sent in issues): hotlinked Wikimedia thumbnail. */
  photo?: { url: string; page: string; credit: string };
  /** Id of its `PlaceGroup`; hand-maintained like `photo`. Only effective while 2+ places share it. */
  group?: string;
  /** Per-place override of the category's indoor/outdoor setting. */
  setting?: Setting;
  /** Seasons the place is best in. Missing/empty = year-round. */
  seasons?: Season[];
  /** Break after a visit: the place is not drawn again for this many months (e.g. museums). Missing = no break. */
  revisitMonths?: 1 | 3 | 6 | 12 | 24;
  /** OSM opening_hours syntax, e.g. "Mo-Fr 08:00-20:00; Sa,Su 10:00-18:00". */
  hours?: string;
  /** Per-person ratings keyed by the rater's display name. */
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
  /** Whole category group; map and list only, the draw has its own `drawKind`. */
  kind: 'food' | 'activity' | null;
  district: string;
  /** Max distance from the user in km (needs a location); null = any. Shared by map, list and draw. */
  maxKm: number | null;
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
  /** Display name: used for ratings and as the issue author tag. */
  name: string;
}

declare global {
  const __BUILD_TIME__: string;
}

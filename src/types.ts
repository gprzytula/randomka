export interface PlacesFile {
  version: 1;
  categories: Category[];
  places: Place[];
}

export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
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
  notes?: string;
  visits: string[];
  addedAt: string;
  addedBy?: string;
}

export type SortKey = 'distance' | 'rating' | 'name' | 'recent' | 'lastVisited';

export interface Filters {
  text: string;
  categories: string[];
  tags: string[];
  statuses: Status[];
  district: string;
  sort: SortKey;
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
}

declare global {
  const __BUILD_TIME__: string;
}

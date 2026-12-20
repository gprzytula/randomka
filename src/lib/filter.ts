import type { Filters, Place, UserLocation } from '../types';
import { haversineKm } from './geo';
import { isOpenNow } from './openingHours';

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase();

export const DEFAULT_STATUSES: Filters['statuses'] = ['want', 'visited', 'favorite'];

export function defaultFilters(): Filters {
  return { text: '', categories: [], tags: [], diet: [], prices: [], statuses: [...DEFAULT_STATUSES], district: '', openNow: false, sort: 'recent' };
}

export function activeFilterCount(f: Filters): number {
  let n = 0;
  if (f.categories.length) n++;
  if (f.tags.length) n++;
  if (f.diet.length) n++;
  if (f.prices.length) n++;
  if (f.district) n++;
  if (f.openNow) n++;
  const d = DEFAULT_STATUSES;
  if (f.statuses.length !== d.length || !d.every((s) => f.statuses.includes(s))) n++;
  return n;
}

export function distanceTo(p: Place, loc: UserLocation | null): number | null {
  return loc ? haversineKm(loc, p) : null;
}

export function applyFilters(places: Place[], f: Filters, loc: UserLocation | null): Place[] {
  const q = norm(f.text.trim());
  const out = places.filter((p) => {
    if (f.categories.length && !f.categories.includes(p.category)) return false;
    if (f.tags.length && !f.tags.every((t) => p.tags.includes(t))) return false;
    if (f.diet.length && !f.diet.every((t) => p.tags.includes(t))) return false;
    if (f.prices.length && !(p.price && f.prices.includes(p.price))) return false;
    if (f.statuses.length && !f.statuses.includes(p.status)) return false;
    if (f.district && p.district !== f.district) return false;
    if (f.openNow && !(p.hours && isOpenNow(p.hours) === true)) return false;
    if (q) {
      const hay = norm([p.name, p.notes ?? '', p.address ?? '', p.district ?? '', p.tags.join(' ')].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const sort = f.sort === 'distance' && !loc ? 'recent' : f.sort;
  const cmpStr = (a: string, b: string) => a.localeCompare(b, 'pl');
  out.sort((a, b) => {
    switch (sort) {
      case 'distance':
        return haversineKm(loc!, a) - haversineKm(loc!, b);
      case 'rating':
        return (b.rating ?? 0) - (a.rating ?? 0) || cmpStr(a.name, b.name);
      case 'name':
        return cmpStr(a.name, b.name);
      case 'lastVisited':
        return (b.visits[0] ?? '').localeCompare(a.visits[0] ?? '') || cmpStr(a.name, b.name);
      default:
        return b.addedAt.localeCompare(a.addedAt);
    }
  });
  return out;
}

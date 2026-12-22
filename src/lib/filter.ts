import type { Category, Filters, Place, UserLocation } from '../types';
import { haversineKm } from './geo';
import { isOpenNow } from './openingHours';
import { averageRating } from './ratings';
import { norm } from './norm';
import { kindOf } from './random';
import { tagLabel } from '../i18n';

export { norm };

export function defaultFilters(): Filters {
  return { text: '', categories: [], tags: [], diet: [], prices: [], kind: null, district: '', maxKm: null, openNow: false, sort: 'recent' };
}

export function activeFilterCount(f: Filters): number {
  let n = 0;
  if (f.categories.length) n++;
  if (f.tags.length) n++;
  if (f.diet.length) n++;
  if (f.prices.length) n++;
  if (f.kind) n++;
  if (f.district) n++;
  if (f.maxKm !== null) n++;
  if (f.openNow) n++;
  return n;
}

export function distanceTo(p: Place, loc: UserLocation | null): number | null {
  return loc ? haversineKm(loc, p) : null;
}

export function applyFilters(places: Place[], f: Filters, loc: UserLocation | null, categories: Category[]): Place[] {
  const q = norm(f.text.trim());
  const out = places.filter((p) => {
    if (f.categories.length && !f.categories.includes(p.category)) return false;
    if (f.tags.length && !f.tags.every((t) => p.tags.includes(t))) return false;
    if (f.diet.length && !f.diet.every((t) => p.tags.includes(t))) return false;
    if (f.prices.length && !(p.price && f.prices.includes(p.price))) return false;
    if (f.kind && kindOf(p, categories) !== f.kind) return false;
    if (f.district && p.district !== f.district) return false;
    if (f.maxKm !== null && loc && haversineKm(loc, p) > f.maxKm) return false; // location unknown: not narrowed
    if (f.openNow && p.hours && isOpenNow(p.hours) === false) return false; // unknown hours stay
    if (q) {
      const hay = norm([p.name, p.description ?? '', p.notes ?? '', p.address ?? '', p.district ?? '', p.tags.join(' '), p.tags.map(tagLabel).join(' ')].join(' '));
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
        return (averageRating(b)?.avg ?? 0) - (averageRating(a)?.avg ?? 0) || cmpStr(a.name, b.name);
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

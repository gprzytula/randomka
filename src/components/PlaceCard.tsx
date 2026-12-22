import type { Place } from '../types';
import { categories, filters, groupIdx, navigate, userLocation } from '../state';
import { groupOf, membersOf } from '../lib/groups';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';
import { priceLabel } from '../lib/price';
import { t } from '../i18n';
import { morphOpen } from '../lib/morph';
import { roundedRating } from '../lib/ratings';
import { isOpenNow } from '../lib/openingHours';

export function Stars({ n }: { n?: number }) {
  if (!n) return null;
  return <span class="stars-ro" aria-label={t.aria.starsOf(n)}>{'★'.repeat(n)}<span class="dim">{'★'.repeat(5 - n)}</span></span>;
}

/** While "open now" is on, tells known-open places from unknown hours (known-closed ones are filtered out). */
export function OpenMark({ place }: { place: Place }) {
  if (!filters.value.openNow) return null;
  const open = place.hours ? isOpenNow(place.hours) : undefined;
  if (open === undefined) return <span class="hours-unknown">{t.place.hoursUnknown}</span>;
  return open ? <span class="open-badge open" style={{ marginLeft: 0 }}>{t.place.openNow}</span> : null;
}

export function PlaceCard({ place, onClick }: { place: Place; onClick?: () => void }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  const g = groupOf(groupIdx.value, place);
  return (
    <button class="card place-card" style={{ '--c': cat?.color ?? '#888' }} onClick={(e) => (onClick ? onClick() : morphOpen((e.currentTarget as HTMLElement).querySelector('.pin-emoji'), () => navigate('#/place/' + encodeURIComponent(place.id))))}>
      <span class="pin-emoji">{cat?.emoji ?? '📍'}</span>
      <span class="card-body">
        <span class="card-title">{place.name}</span>
        <span class="card-meta">
          {cat?.name}{place.district ? ` · ${place.district}` : ''}{km !== null ? ` · ${formatKm(km)}` : ''}{place.price ? ` · ${priceLabel(place.price)}` : ''}
          {g && <span class="cat-chip count-chip">{t.groups.count(g.type, membersOf(groupIdx.value, place).length)}</span>}
        </span>
        {place.description && <span class="card-desc">{place.description}</span>}
        <span class="card-meta">
          <Stars n={roundedRating(place)} />
          <OpenMark place={place} />
        </span>
      </span>
    </button>
  );
}

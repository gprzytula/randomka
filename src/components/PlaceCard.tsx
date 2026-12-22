import type { Place } from '../types';
import { categories, navigate, userLocation } from '../state';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';
import { priceLabel } from '../lib/price';
import { t } from '../i18n';
import { morphOpen } from '../lib/morph';
import { roundedRating } from '../lib/ratings';

export function Stars({ n }: { n?: number }) {
  if (!n) return null;
  return <span class="stars-ro" aria-label={t.aria.starsOf(n)}>{'★'.repeat(n)}<span class="dim">{'★'.repeat(5 - n)}</span></span>;
}

export function PlaceCard({ place, onClick }: { place: Place; onClick?: () => void }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  return (
    <button class="card place-card" style={{ '--c': cat?.color ?? '#888' }} onClick={(e) => (onClick ? onClick() : morphOpen((e.currentTarget as HTMLElement).querySelector('.pin-emoji'), () => navigate('#/place/' + encodeURIComponent(place.id))))}>
      <span class="pin-emoji">{cat?.emoji ?? '📍'}</span>
      <span class="card-body">
        <span class="card-title">{place.name}</span>
        <span class="card-meta">
          {cat?.name}{place.district ? ` · ${place.district}` : ''}{km !== null ? ` · ${formatKm(km)}` : ''}{place.price ? ` · ${priceLabel(place.price)}` : ''}
        </span>
        {place.description && <span class="card-desc">{place.description}</span>}
        <span class="card-meta">
          <Stars n={roundedRating(place)} />
        </span>
      </span>
    </button>
  );
}

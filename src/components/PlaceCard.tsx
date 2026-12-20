import type { Place } from '../types';
import { categories, navigate, userLocation } from '../state';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';

export function Stars({ n }: { n?: number }) {
  if (!n) return null;
  return <span class="stars-ro" aria-label={`${n} of 5`}>{'★'.repeat(n)}<span class="dim">{'★'.repeat(5 - n)}</span></span>;
}

export function PlaceCard({ place, onClick }: { place: Place; onClick?: () => void }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  return (
    <button class="card place-card" style={{ '--c': cat?.color ?? '#888' }} onClick={onClick ?? (() => navigate('#/place/' + encodeURIComponent(place.id)))}>
      <span class="pin-emoji">{cat?.emoji ?? '📍'}</span>
      <span class="card-body">
        <span class="card-title">{place.name}</span>
        <span class="card-meta">
          {cat?.name}{place.district ? ` · ${place.district}` : ''}{km !== null ? ` · ${formatKm(km)}` : ''}
        </span>
        <span class="card-meta">
          <Stars n={place.rating} />
          {place.status !== 'want' && <span class={'status-pill s-' + place.status}>{place.status}</span>}
        </span>
      </span>
    </button>
  );
}

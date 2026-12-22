import { filteredPlaces, filters } from '../state';
import { defaultFilters } from '../lib/filter';
import { PlaceCard } from './PlaceCard';
import { t } from '../i18n';
import { Mascot } from './Mascot';

export function ListView() {
  const list = filteredPlaces.value;
  return (
    <div class="scroll list-view">
      {list.length === 0 ? (
        <div class="center-msg">
          <Mascot mood="sleepy" />
          <p>{t.noResults}</p>
          <button class="btn" onClick={() => (filters.value = defaultFilters())}>{t.clearFilters}</button>
        </div>
      ) : (
        list.map((p) => <PlaceCard key={p.id} place={p} />)
      )}
    </div>
  );
}

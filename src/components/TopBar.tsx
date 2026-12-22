import { filters, filteredPlaces, locateRequest, locationState, startLocation, navigate } from '../state';
import { activeFilterCount } from '../lib/filter';
import { t } from '../i18n';
import { Icon } from './Icon';
import { Mascot } from './Mascot';
import { QuickFilters } from './QuickFilters';

/** Search + filter button. The filters themselves are a bottom sheet on `#/<tab>/filters`. */
export function TopBar({ tab, filtersOpen }: { tab: 'map' | 'list'; filtersOpen: boolean }) {
  const count = activeFilterCount(filters.value);
  const loc = locationState.value;
  const locate = () => {
    startLocation();
    locateRequest.value++;
  };
  return (
    <header class="topbar">
      <div class="topbar-row">
        <h1 class="brand"><Mascot size={26} />{t.appName}</h1>
        <button class={'chip small' + (loc === 'on' ? ' on' : '')} onClick={locate} aria-label={t.nearMe}>
          <Icon name="locate" size={16} />{loc === 'on' ? t.nearMeOn : loc === 'locating' ? t.locating : t.nearMe}
        </button>
        <button class="icon-btn" onClick={() => navigate('#/settings')} aria-label={t.settings}><Icon name="settings" /></button>
      </div>
      <div class="topbar-row">
        <input
          class="search"
          type="search"
          placeholder={t.search}
          value={filters.value.text}
          onInput={(e) => (filters.value = { ...filters.value, text: (e.target as HTMLInputElement).value })}
        />
        <button class={'icon-btn filter-btn' + (filtersOpen ? ' on' : '')} onClick={() => navigate(`#/${tab}/filters`)} aria-label={t.filters} aria-haspopup="dialog" aria-expanded={filtersOpen}>
          <Icon name="filter" />{count > 0 && <span class="badge">{count}</span>}
        </button>
      </div>
      <QuickFilters />
      <div class="count-line">{t.places(filteredPlaces.value.length)}</div>
    </header>
  );
}

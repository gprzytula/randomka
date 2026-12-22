import { useState } from 'preact/hooks';
import { filters, filteredPlaces, locateRequest, locationState, startLocation, navigate } from '../state';
import { activeFilterCount } from '../lib/filter';
import { FilterPanel } from './FilterPanel';
import { t } from '../i18n';
import { Icon } from './Icon';
import { Mascot } from './Mascot';

export function TopBar() {
  const [open, setOpen] = useState(false);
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
        <button class={'icon-btn filter-btn' + (open ? ' on' : '')} onClick={() => setOpen(!open)} aria-label={t.filters} aria-expanded={open}>
          <Icon name="filter" />{count > 0 && <span class="badge">{count}</span>}
        </button>
      </div>
      <div class="count-line">{t.places(filteredPlaces.value.length)}</div>
      {open && <FilterPanel onClose={() => setOpen(false)} />}
    </header>
  );
}

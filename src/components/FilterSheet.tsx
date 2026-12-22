import { useState } from 'preact/hooks';
import { allDistricts, allTags, categories, dietTags, filteredPlaces, filters, hasHours, locationState, setFilterKind, setMaxKm, userLocation } from '../state';
import { activeFilterCount, defaultFilters, norm } from '../lib/filter';
import type { SortKey } from '../types';
import { priceLabel } from '../lib/price';
import { t, tagLabel } from '../i18n';
import { tagMatches } from '../lib/tags';
import { BottomSheet } from './BottomSheet';

export const DIET_LABEL: Record<string, string> = { vegan: t.filterPanel.vegan, 'gluten-free': t.filterPanel.glutenFree };
const KINDS: [typeof filters.value.kind, string][] = [[null, t.random.all], ['food', '🍽️ ' + t.quick.food], ['activity', '🎟️ ' + t.quick.activity]];
const DISTANCES = [null, 2, 5, 10];
const TOP_TAGS = 8;
const MAX_FOUND = 20;
const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
const set = (p: Partial<typeof filters.value>) => (filters.value = { ...filters.value, ...p });

/** Selected tags first, then the most common others; a search box reaches all of them. */
function Tags() {
  const f = filters.value;
  const [q, setQ] = useState('');
  const diet = dietTags.value;
  const all = allTags.value.filter((tg) => !diet.includes(tg));
  const query = norm(q.trim().replace(/^#/, ''));
  const shown = query
    ? all.filter((tg) => tagMatches(tg, query)).slice(0, MAX_FOUND)
    : [...f.tags.filter((tg) => all.includes(tg)), ...all.filter((tg) => !f.tags.includes(tg)).slice(0, TOP_TAGS)];
  return (
    <section>
      <h3>{t.filterPanel.tags}</h3>
      <input
        type="search"
        class="tag-search"
        value={q}
        placeholder={t.filterPanel.tagSearch}
        aria-label={t.filterPanel.tagSearch}
        onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); } }}
      />
      <div class="chips">
        {shown.map((tg) => (
          <button key={tg} class={'chip' + (f.tags.includes(tg) ? ' on' : '')} aria-pressed={f.tags.includes(tg)} onClick={() => set({ tags: toggle(f.tags, tg) })}>#{tagLabel(tg)}</button>
        ))}
        {query && shown.length === 0 && <span class="muted">{t.filterPanel.noTag}</span>}
      </div>
    </section>
  );
}

/** Filters as a bottom sheet (#/map/filters, #/list/filters). The footer shows the live result count. */
export function FilterSheet({ onClose }: { onClose: () => void }) {
  const f = filters.value;
  const diet = dietTags.value;
  const n = filteredPlaces.value.length;
  const locating = f.maxKm !== null && !userLocation.value && locationState.value === 'locating';
  return (
    <BottomSheet
      onClose={onClose}
      label={t.filters}
      footer={(requestClose) => (
        <div class="footer-row">
          <button class="btn ghost" disabled={activeFilterCount(f) === 0} onClick={() => (filters.value = { ...defaultFilters(), text: f.text, sort: f.sort })}>{t.filterPanel.clear}</button>
          <button class="btn primary" disabled={n === 0} onClick={requestClose}>{n === 0 ? t.filterPanel.noMatch : t.filterPanel.show(n)}</button>
        </div>
      )}
    >
      <div class="sheet-body filter-sheet">
        <h2>{t.filters}</h2>
        <section>
          <h3>{t.filterPanel.kind}</h3>
          <div class="chips tight">
            {KINDS.map(([k, label]) => (
              <button key={k ?? 'any'} class={'chip' + (f.kind === k ? ' on' : '')} aria-pressed={f.kind === k} onClick={() => setFilterKind(k)}>{label}</button>
            ))}
          </div>
        </section>
        <section>
          <h3>{t.filterPanel.categories}</h3>
          <div class="cat-grid">
            {categories.value.filter((c) => !f.kind || (c.kind ?? 'activity') === f.kind).map((c) => (
              <button key={c.id} class={'chip' + (f.categories.includes(c.id) ? ' on' : '')} aria-pressed={f.categories.includes(c.id)} style={{ '--c': c.color }} onClick={() => set({ categories: toggle(f.categories, c.id) })}>
                {c.emoji} {c.name}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>{t.filterPanel.price}</h3>
          <div class="chips tight">
            {[1, 2, 3, 4].map((p) => (
              <button key={p} class={'chip' + (f.prices.includes(p) ? ' on' : '')} aria-pressed={f.prices.includes(p)} title={t.price.hints[p - 1]} onClick={() => set({ prices: toggle(f.prices, p) })}>
                {priceLabel(p)}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>{t.filterPanel.distance}</h3>
          <div class="chips tight">
            {DISTANCES.map((km) => (
              <button key={km ?? 'any'} class={'chip' + (f.maxKm === km ? ' on' : '')} aria-pressed={f.maxKm === km} onClick={() => setMaxKm(km)}>
                {km === null ? t.random.indifferent : t.random.upTo(km)}
              </button>
            ))}
          </div>
          {locating && <div class="muted" role="status">{t.locating}</div>}
        </section>
        <Tags />
        <section class="grid2">
          <label>
            <h3>{t.filterPanel.district}</h3>
            <select value={f.district} onChange={(e) => set({ district: (e.target as HTMLSelectElement).value })}>
              <option value="">{t.filterPanel.allDistricts}</option>
              {allDistricts.value.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label>
            <h3>{t.filterPanel.sort}</h3>
            <select value={f.sort} onChange={(e) => set({ sort: (e.target as HTMLSelectElement).value as SortKey })}>
              {(Object.keys(t.sort) as SortKey[]).map((k) => <option key={k} value={k}>{t.sort[k]}</option>)}
            </select>
          </label>
        </section>
        {diet.length > 0 && (
          <section>
            <h3>{t.filterPanel.diet}</h3>
            <div class="chips">
              {diet.map((tag) => (
                <button key={tag} class={'chip' + (f.diet.includes(tag) ? ' on' : '')} aria-pressed={f.diet.includes(tag)} onClick={() => set({ diet: toggle(f.diet, tag) })}>{DIET_LABEL[tag]}</button>
              ))}
            </div>
          </section>
        )}
        {hasHours.value && (
          <section>
            <h3>{t.filterPanel.openNowTitle}</h3>
            <div class="chips">
              <button class={'chip' + (f.openNow ? ' on' : '')} aria-pressed={f.openNow} onClick={() => set({ openNow: !f.openNow })}>{t.filterPanel.openNow}</button>
            </div>
            <small class="muted">{t.filterPanel.openNowHint}</small>
          </section>
        )}
      </div>
    </BottomSheet>
  );
}

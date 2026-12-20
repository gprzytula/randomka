import { allDistricts, allTags, categories, filters } from '../state';
import { DEFAULT_STATUSES, defaultFilters } from '../lib/filter';
import type { SortKey, Status } from '../types';
import { priceSymbol } from '../lib/price';
import { t } from '../i18n';

function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

export function FilterPanel({ onClose }: { onClose: () => void }) {
  const f = filters.value;
  const set = (p: Partial<typeof f>) => (filters.value = { ...filters.value, ...p });
  const statuses: Status[] = ['want', 'visited', 'favorite', 'nope'];
  return (
    <div class="filter-panel">
      <section>
        <h3>{t.filterPanel.categories}</h3>
        <div class="chips">
          {categories.value.map((c) => (
            <button key={c.id} class={'chip' + (f.categories.includes(c.id) ? ' on' : '')} style={{ '--c': c.color }} onClick={() => set({ categories: toggle(f.categories, c.id) })}>
              {c.emoji} {c.name}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>{t.filterPanel.tags}</h3>
        <div class="chips">
          {allTags.value.map((tg) => (
            <button key={tg} class={'chip' + (f.tags.includes(tg) ? ' on' : '')} onClick={() => set({ tags: toggle(f.tags, tg) })}>
              #{tg}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>{t.filterPanel.price}</h3>
        <div class="chips">
          {[1, 2, 3, 4].map((n) => (
            <button key={n} class={'chip' + (f.prices.includes(n) ? ' on' : '')} title={t.price.hints[n - 1]} onClick={() => set({ prices: toggle(f.prices, n) })}>
              {priceSymbol(n)} · {t.price.levels[n - 1]}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>{t.filterPanel.status}</h3>
        <div class="chips">
          {statuses.map((s) => (
            <button key={s} class={'chip' + (f.statuses.includes(s) ? ' on' : '')} onClick={() => set({ statuses: toggle(f.statuses, s) })}>
              {t.status[s]}
            </button>
          ))}
        </div>
      </section>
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
      <div class="row-end">
        <button class="btn ghost" onClick={() => (filters.value = { ...defaultFilters(), text: f.text, sort: f.sort, statuses: [...DEFAULT_STATUSES] })}>{t.filterPanel.reset}</button>
        <button class="btn primary" onClick={onClose}>{t.filterPanel.done}</button>
      </div>
    </div>
  );
}

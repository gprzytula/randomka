import { dietTags, filters, hasHours, setFilterKind, setMaxKm } from '../state';
import { t } from '../i18n';
import { DIET_LABEL } from './FilterSheet';

const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
const set = (p: Partial<typeof filters.value>) => (filters.value = { ...filters.value, ...p });

/** One-tap filters under the search box (map and list). Each chip is a toggle: tap on, tap again off. */
export function QuickFilters() {
  const f = filters.value;
  const cheap = f.prices.length === 1 && f.prices[0] === 1;
  const chip = (key: string, on: boolean, label: string, click: () => void, title?: string) => (
    <button key={key} class={'chip' + (on ? ' on' : '')} aria-pressed={on} title={title} onClick={click}>{label}</button>
  );
  return (
    <div class="chip-row quick-filters" role="group" aria-label={t.quick.label}>
      {chip('food', f.kind === 'food', '🍽️ ' + t.quick.food, () => setFilterKind(f.kind === 'food' ? null : 'food'))}
      {chip('activity', f.kind === 'activity', '🎟️ ' + t.quick.activity, () => setFilterKind(f.kind === 'activity' ? null : 'activity'))}
      {hasHours.value && chip('open', f.openNow, t.filterPanel.openNow, () => set({ openNow: !f.openNow }))}
      {chip('cheap', cheap, t.price.levels[0], () => set({ prices: cheap ? [] : [1] }), t.price.hints[0])}
      {chip('km', f.maxKm === 2, t.random.upTo(2), () => setMaxKm(f.maxKm === 2 ? null : 2))}
      {dietTags.value.map((tag) => chip(tag, f.diet.includes(tag), DIET_LABEL[tag], () => set({ diet: toggle(f.diet, tag) })))}
    </div>
  );
}

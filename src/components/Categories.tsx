import { useState } from 'preact/hooks';
import { allPlaces, categories, commit, leaveOverlay, showToast } from '../state';
import type { Category, Setting } from '../types';
import { settingOf } from '../lib/weather';
import { t } from '../i18n';
import { Icon } from './Icon';

const PALETTE = ['#D7263D', '#C2338A', '#2B7BB9', '#2E9E6B', '#E07B1F', '#7B52C9', '#0F9CA8', '#8A6D3B'];
const MAX_NAME = 40; // the server's limits
const MAX_EMOJI = 16;
const s_ = t.settings_;
const slugify = (s: string) =>
  s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** The category editor (#/settings/categories). Changes are saved on the phone like any other. */
export function Categories() {
  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState('📍');
  const [newKind, setNewKind] = useState<'food' | 'activity'>('food');
  const upCat = (id: string, patch: Partial<Category>) =>
    commit((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const delCat = (c: Category) => {
    // Re-check against the live data: never delete a category that places still use.
    if (allPlaces.value.some((p) => p.category === c.id)) return showToast(s_.deleteBlocked, 'err');
    if (!confirm(s_.confirmDeleteCat(c.name))) return;
    commit((d) =>
      d.places.some((p) => p.category === c.id) ? d : { ...d, categories: d.categories.filter((x) => x.id !== c.id) });
  };
  const addCat = () => {
    const name = newName.trim().slice(0, MAX_NAME);
    if (!name) return;
    const base = slugify(name).slice(0, 24).replace(/-+$/, '') || 'category'; // the server's id limit is 30
    const color = PALETTE[categories.value.length % PALETTE.length];
    const emoji = newEmoji.trim() || '📍';
    const kind = newKind;
    commit((d) => {
      let uid = base;
      for (let i = 2; d.categories.some((c) => c.id === uid); i++) uid = `${base}-${i}`;
      return { ...d, categories: [...d.categories, { id: uid, name, emoji, color, kind }] };
    });
    setNewName('');
    setNewEmoji('📍');
  };

  return (
    <div class="scroll form">
      <div class="page-head">
        <button class="icon-btn" onClick={() => leaveOverlay('#/settings')} aria-label={t.aria.back}><Icon name="back" /></button>
        <h2 class="page-title">{s_.categories}</h2>
      </div>

      <section class="card pad">
        <small class="muted">{s_.categoriesHelp}</small>
        {categories.value.map((c) => {
          const used = allPlaces.value.some((p) => p.category === c.id);
          return (
            <div class="cat-row" key={c.id}>
              <input class="emoji-in" value={c.emoji} maxLength={MAX_EMOJI} aria-label={s_.emoji} onChange={(e) => {
                const el = e.target as HTMLInputElement;
                const v = el.value.trim() || '📍';
                if (v === c.emoji) { el.value = c.emoji; return; }
                upCat(c.id, { emoji: v });
              }} />
              <input class="name-in" value={c.name} maxLength={MAX_NAME} aria-label={s_.categoryName} onChange={(e) => {
                const el = e.target as HTMLInputElement;
                const v = el.value.trim() || c.name;
                if (v === c.name) { el.value = c.name; return; }
                upCat(c.id, { name: v });
              }} />
              <select class="kind-in" value={c.kind ?? 'activity'} aria-label={s_.kind} onChange={(e) => {
                const v = (e.target as HTMLSelectElement).value as 'food' | 'activity';
                if (v !== (c.kind ?? 'activity')) upCat(c.id, { kind: v });
              }}>
                <option value="food">{s_.kindFood}</option>
                <option value="activity">{s_.kindActivity}</option>
              </select>
              <select class="setting-in" value={c.setting ?? ''} aria-label={s_.setting} onChange={(e) => {
                const v = ((e.target as HTMLSelectElement).value || undefined) as Setting | undefined;
                if (v !== c.setting) upCat(c.id, { setting: v });
              }}>
                <option value="">{t.place.settingAuto} ({({ indoor: s_.settingIndoor, outdoor: s_.settingOutdoor, both: s_.settingBoth })[settingOf({ category: c.id } as any, categories.value)]})</option>
                <option value="indoor">{s_.settingIndoor}</option>
                <option value="outdoor">{s_.settingOutdoor}</option>
                <option value="both">{s_.settingBoth}</option>
              </select>
              <select class="color-in" value={c.color} style={{ background: c.color }} aria-label={s_.color} onChange={(e) => {
                const v = (e.target as HTMLSelectElement).value;
                if (v !== c.color) upCat(c.id, { color: v });
              }}>
                {PALETTE.map((p) => <option key={p} value={p} style={{ background: p }}>{p}</option>)}
                {!PALETTE.includes(c.color) && <option value={c.color}>{c.color}</option>}
              </select>
              <button class="icon-btn" disabled={used} title={used ? s_.deleteBlocked : t.place.delete} aria-label={`${t.place.delete}: ${c.name}`} onClick={() => delCat(c)}><Icon name="trash" size={20} /></button>
            </div>
          );
        })}
      </section>

      <section class="card pad">
        <h3>{s_.addCategory}</h3>
        <div class="cat-add">
          <input class="emoji-in" value={newEmoji} maxLength={MAX_EMOJI} aria-label={s_.emoji} onInput={(e) => setNewEmoji((e.target as HTMLInputElement).value)} />
          <input class="name-in" value={newName} maxLength={MAX_NAME} placeholder={s_.categoryName} aria-label={s_.categoryName} onInput={(e) => setNewName((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') addCat(); }} />
          <select class="kind-in" value={newKind} aria-label={s_.kind} onChange={(e) => setNewKind((e.target as HTMLSelectElement).value as 'food' | 'activity')}>
            <option value="food">{s_.kindFood}</option>
            <option value="activity">{s_.kindActivity}</option>
          </select>
        </div>
        <button class="btn" disabled={!newName.trim()} onClick={addCat}><Icon name="plus" size={20} />{s_.addCategory}</button>
      </section>
    </div>
  );
}

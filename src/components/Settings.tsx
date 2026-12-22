import { useState } from 'preact/hooks';
import { allPlaces, categories, commit, data, navigate, reload, settings, shakeEnabled, showToast, weatherDefault } from '../state';
import { Notices } from './Notices';
import { requestShakePermission, shakeSupported } from '../lib/shake';
import { clearPending, pendingCount } from '../data/pending';
import type { Category, Setting } from '../types';
import { settingOf } from '../lib/weather';
import { t, lang, setLang, type Lang } from '../i18n';
import { Icon } from './Icon';

const PALETTE = ['#D7263D', '#C2338A', '#2B7BB9', '#2E9E6B', '#E07B1F', '#7B52C9', '#0F9CA8', '#8A6D3B'];
const s_ = t.settings_;
const slugify = (s: string) =>
  s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function Settings() {
  const cur = settings.value;
  const [f, setF] = useState(cur);
  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState('📍');
  const [newKind, setNewKind] = useState<'food' | 'activity'>('food');
  const upCat = (id: string, patch: Partial<Category>) =>
    commit(`category: ${id}`, (d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const delCat = (c: Category) => {
    // Re-check against the live data: never delete a category that places still use.
    if (allPlaces.value.some((p) => p.category === c.id)) return showToast(s_.deleteBlocked, 'err');
    if (!confirm(s_.confirmDeleteCat(c.name))) return;
    commit(`delete category: ${c.id}`, (d) =>
      d.places.some((p) => p.category === c.id) ? d : { ...d, categories: d.categories.filter((x) => x.id !== c.id) });
  };
  const addCat = () => {
    const name = newName.trim();
    if (!name) return;
    const base = slugify(name) || 'category';
    let id = base;
    for (let i = 2; categories.value.some((c) => c.id === id); i++) id = `${base}-${i}`;
    const color = PALETTE[categories.value.length % PALETTE.length];
    const emoji = newEmoji.trim() || '📍';
    const kind = newKind;
    commit(`add category: ${id}`, (d) => {
      let uid = base;
      for (let i = 2; d.categories.some((c) => c.id === uid); i++) uid = `${base}-${i}`;
      return { ...d, categories: [...d.categories, { id: uid, name, emoji, color, kind }] };
    });
    setNewName('');
    setNewEmoji('📍');
  };
  async function toggleShake(on: boolean) {
    if (!on) { shakeEnabled.value = false; return; }
    if (!shakeSupported()) return showToast(s_.shakeUnsupported, 'err');
    if (await requestShakePermission()) shakeEnabled.value = true;
    else showToast(s_.shakeDenied, 'err');
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(data.value, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'places.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div class="scroll form">
      <div class="page-head"><button class="icon-btn" onClick={() => history.length > 1 ? history.back() : navigate('#/random')} aria-label={t.aria.back}><Icon name="back" /></button><h2 class="page-title">{s_.title}</h2></div>

      <section class="card pad">
        <label class="field"><span class="field-label">{s_.language}</span>
          <select value={lang} onChange={(e) => setLang((e.target as HTMLSelectElement).value as Lang)}>
            <option value="pl">Polski</option>
            <option value="en">English</option>
          </select>
        </label>
      </section>

      <section class="card pad">
        <label class="toggle row-toggle">
          <input type="checkbox" checked={shakeEnabled.value} onChange={(e) => toggleShake((e.target as HTMLInputElement).checked)} />
          <span>{s_.shake}</span>
        </label>
        <small class="muted">{s_.shakeHelp}</small>
        <label class="toggle row-toggle">
          <input type="checkbox" checked={weatherDefault.value} onChange={(e) => (weatherDefault.value = (e.target as HTMLInputElement).checked)} />
          <span>{s_.weather}</span>
        </label>
        <small class="muted">{s_.weatherHelp}</small>
        <label class="field"><span class="field-label">{s_.name}</span>
          <input type="text" autocomplete="off" maxLength={40} value={f.name} onInput={(e) => { const name = (e.target as HTMLInputElement).value; setF({ ...f, name }); settings.value = { ...settings.value, name: name.trim() }; }} />
        </label>
        <small class="muted">{s_.nameHelp}</small>
        <button class="btn" onClick={() => navigate('#/stats')}><Icon name="chart" size={20} />{s_.stats}</button>
      </section>

      <section class="card pad">
        <h3>{s_.categories}</h3>
        <small class="muted">{s_.categoriesHelp}</small>
        {categories.value.map((c) => {
          const used = allPlaces.value.some((p) => p.category === c.id);
          return (
            <div class="cat-row" key={c.id}>
              <input class="emoji-in" value={c.emoji} maxLength={4} onChange={(e) => upCat(c.id, { emoji: (e.target as HTMLInputElement).value || '📍' })} />
              <input class="name-in" value={c.name} onChange={(e) => upCat(c.id, { name: (e.target as HTMLInputElement).value.trim() || c.name })} />
              <select class="kind-in" value={c.kind ?? 'activity'} aria-label={s_.kind} onChange={(e) => upCat(c.id, { kind: (e.target as HTMLSelectElement).value as 'food' | 'activity' })}>
                <option value="food">{s_.kindFood}</option>
                <option value="activity">{s_.kindActivity}</option>
              </select>
              <select class="setting-in" value={c.setting ?? ''} aria-label={s_.setting} onChange={(e) => upCat(c.id, { setting: ((e.target as HTMLSelectElement).value || undefined) as Setting | undefined })}>
                <option value="">{t.place.settingAuto} ({({ indoor: s_.settingIndoor, outdoor: s_.settingOutdoor, both: s_.settingBoth })[settingOf({ category: c.id } as any, categories.value)]})</option>
                <option value="indoor">{s_.settingIndoor}</option>
                <option value="outdoor">{s_.settingOutdoor}</option>
                <option value="both">{s_.settingBoth}</option>
              </select>
              <select class="color-in" value={c.color} style={{ background: c.color }} onChange={(e) => upCat(c.id, { color: (e.target as HTMLSelectElement).value })}>
                {PALETTE.map((p) => <option key={p} value={p} style={{ background: p }}>{p}</option>)}
                {!PALETTE.includes(c.color) && <option value={c.color}>{c.color}</option>}
              </select>
              <button class="icon-btn" disabled={used} title={used ? s_.deleteBlocked : t.place.delete} aria-label={t.place.delete} onClick={() => delCat(c)}><Icon name="trash" size={20} /></button>
            </div>
          );
        })}
        <div class="cat-add">
          <input class="emoji-in" value={newEmoji} maxLength={4} aria-label="emoji" onInput={(e) => setNewEmoji((e.target as HTMLInputElement).value)} />
          <input class="name-in" value={newName} placeholder={s_.categoryName} onInput={(e) => setNewName((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') addCat(); }} />
          <select class="kind-in" value={newKind} aria-label={s_.kind} onChange={(e) => setNewKind((e.target as HTMLSelectElement).value as 'food' | 'activity')}>
            <option value="food">{s_.kindFood}</option>
            <option value="activity">{s_.kindActivity}</option>
          </select>
        </div>
        <button class="btn" disabled={!newName.trim()} onClick={addCat}><Icon name="plus" size={20} />{s_.addCategory}</button>
      </section>

      <section class="card pad">
        <h3>{s_.data}</h3>
        <Notices />
        {pendingCount.value > 0 && (
          <>
            <div class="hint">{s_.pending(pendingCount.value)}</div>
            <button class="btn ghost" onClick={() => { clearPending(); reload(true); }}>{s_.clearPending}</button>
          </>
        )}
        <div class="btn-row">
          <button class="btn" onClick={exportJson}>{s_.export}</button>
          <button class="btn" onClick={() => reload()}>{s_.reload}</button>
        </div>
        <small class="muted">{s_.version}: {__BUILD_TIME__}</small>
      </section>
    </div>
  );
}

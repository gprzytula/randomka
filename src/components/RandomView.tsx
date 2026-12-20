import { useEffect, useRef, useState } from 'preact/hooks';
import type { Place } from '../types';
import { allPlaces, categories, filteredPlaces, filters, modes, navigate, userLocation } from '../state';
import { pickCombo, weightedPick } from '../lib/random';
import { googleDriveLink, googlePlaceLink } from '../lib/links';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';
import { priceSymbol } from '../lib/price';
import type { Mode } from '../types';
import { Stars } from './PlaceCard';
import { t } from '../i18n';

const sameSet = (a: (string | number)[], b: (string | number)[]) =>
  a.length === b.length && a.every((x) => b.includes(x));
const modeMatches = (m: Mode) => {
  const f = filters.value;
  return sameSet(m.categories, f.categories) && sameSet(m.prices, f.prices) && sameSet(m.tags, f.tags);
};
const toggleIn = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

function defaultModeName(): string {
  const f = filters.value;
  const parts = [
    ...f.categories.map((id) => categories.value.find((c) => c.id === id)?.name).filter((x): x is string => !!x),
    ...[...f.prices].sort().map((n) => t.price.levels[n - 1]).filter(Boolean),
    ...f.tags.map((x) => '#' + x),
  ];
  return parts.length ? parts.join(' · ') : t.random.modeDefault;
}

function Picker() {
  const f = filters.value;
  const set = (p: Partial<typeof f>) => (filters.value = { ...filters.value, ...p });
  const [editing, setEditing] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const list = modes.value;
  const hasSel = f.categories.length > 0 || f.prices.length > 0 || f.tags.length > 0;
  const canSave = hasSel && !list.some(modeMatches);
  const otherActive = f.text.trim() !== '' || f.tags.length > 0 || f.district !== '';

  const applyMode = (m: Mode) => set({ categories: [...m.categories], prices: [...m.prices], tags: [...m.tags], text: '', district: '' });
  const startNaming = () => { setName(defaultModeName()); setNaming(true); };
  const saveMode = () => {
    const n = name.trim();
    if (!n) return;
    modes.value = [...modes.value, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: n, categories: [...f.categories], prices: [...f.prices], tags: [...f.tags] }];
    setNaming(false);
  };
  const delMode = (id: string) => {
    const next = modes.value.filter((m) => m.id !== id);
    modes.value = next;
    if (!next.length) setEditing(false);
  };

  return (
    <div class="picker">
      <h3>{t.random.what}</h3>
      {list.length > 0 && (
        <div class="chip-row-wrap">
          <div class="chip-row" role="group" aria-label={t.random.modes}>
            {list.map((m) => (
              <span key={m.id} class={'chip mode' + (modeMatches(m) ? ' on' : '')}>
                <button class="mode-btn" aria-pressed={modeMatches(m)} onClick={() => applyMode(m)}>{m.name}</button>
                {editing && <button class="x" aria-label={t.random.deleteMode(m.name)} onClick={() => delMode(m.id)}>✕</button>}
              </span>
            ))}
          </div>
          <button class="link-btn" onClick={() => setEditing(!editing)}>{editing ? t.random.doneModes : t.random.editModes}</button>
        </div>
      )}
      <div class="chip-row">
        <button class={'chip' + (f.categories.length === 0 ? ' on' : '')} onClick={() => set({ categories: [] })}>{t.random.all}</button>
        {categories.value.map((c) => (
          <button key={c.id} class={'chip' + (f.categories.includes(c.id) ? ' on' : '')} style={{ '--c': c.color }} onClick={() => set({ categories: toggleIn(f.categories, c.id) })}>
            {c.emoji} {c.name}
          </button>
        ))}
      </div>
      <div class="chip-row">
        <button class={'chip' + (f.prices.length === 0 ? ' on' : '')} onClick={() => set({ prices: [] })}>{t.price.any}</button>
        {[1, 2, 3, 4].map((n) => (
          <button key={n} class={'chip' + (f.prices.includes(n) ? ' on' : '')} title={`${t.price.levels[n - 1]} (${t.price.hints[n - 1]})`} onClick={() => set({ prices: toggleIn(f.prices, n) })}>
            {priceSymbol(n)}
          </button>
        ))}
      </div>
      {canSave && !naming && <button class="btn ghost save-mode" onClick={startNaming}>{t.random.saveMode}</button>}
      {naming && (
        <div class="mode-form">
          <input
            autoFocus
            value={name}
            maxLength={40}
            placeholder={t.random.modeName}
            aria-label={t.random.modeName}
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => { if (e.key === 'Enter') saveMode(); else if (e.key === 'Escape') setNaming(false); }}
          />
          <button class="btn primary" disabled={!name.trim()} onClick={saveMode}>{t.random.save}</button>
          <button class="btn ghost" onClick={() => setNaming(false)}>{t.random.cancel}</button>
        </div>
      )}
      {otherActive && (
        <div class="muted other-note">
          {t.random.otherFilters} · <button class="link-btn" onClick={() => set({ text: '', tags: [], district: '' })}>{t.random.clearOther}</button>
        </div>
      )}
    </div>
  );
}

function Result({ place }: { place: Place }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  return (
    <div class="card result" style={{ '--c': cat?.color ?? '#888' }}>
      <div class="result-emoji">{cat?.emoji}</div>
      <h2>{place.name}</h2>
      <div class="card-meta">
        {cat?.name}{place.district ? ` · ${place.district}` : ''}{km !== null ? ` · ${formatKm(km)}` : ''}{place.price ? ` · ${priceSymbol(place.price)}` : ''}
      </div>
      <Stars n={place.rating} />
      <div class="btn-row">
        <a class="btn primary" href={googleDriveLink(place)} target="_blank" rel="noopener">🚗 {t.place.drive}</a>
        <a class="btn" href={googlePlaceLink(place)} target="_blank" rel="noopener">{t.place.openMaps}</a>
        <button class="btn ghost" onClick={() => navigate('#/place/' + encodeURIComponent(place.id))}>{t.random.open}</button>
      </div>
    </div>
  );
}

export function RandomView() {
  const [combo, setCombo] = useState(false);
  const [spinName, setSpinName] = useState<string | null>(null);
  const [result, setResult] = useState<Place[] | null>(null);
  const [msg, setMsg] = useState('');
  const seen = useRef(new Set<string>());
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);

  const pool = filteredPlaces.value;

  function draw(): Place[] | null {
    if (combo) {
      let pair = pickCombo(pool, allPlaces.value, categories.value, userLocation.value, 1.5, seen.current);
      if (!pair && seen.current.size) {
        seen.current.clear();
        pair = pickCombo(pool, allPlaces.value, categories.value, userLocation.value);
      }
      return pair;
    }
    let p = weightedPick(pool, userLocation.value, seen.current);
    if (!p && seen.current.size) {
      seen.current.clear();
      setMsg(t.random.exhausted);
      p = weightedPick(pool, userLocation.value, seen.current);
    }
    return p ? [p] : null;
  }

  function go() {
    setMsg('');
    setResult(null);
    if (!live.length) return;
    const final = draw();
    if (!final) {
      setMsg(combo ? t.random.noCombo : t.random.none);
      return;
    }
    const start = Date.now();
    clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      if (Date.now() - start > 1200) {
        clearInterval(timer.current);
        setSpinName(null);
        final.forEach((p) => seen.current.add(p.id));
        setResult(final);
      } else setSpinName(live[Math.floor(Math.random() * live.length)].name);
    }, 80);
  }

  const live = pool.filter((p) => p.status !== 'nope');
  const spinning = spinName !== null;
  return (
    <div class="scroll random-view">
      <div class="random-hero">
        <h2>{t.random.title}</h2>
        <p>{t.random.subtitle}</p>
      </div>
      <Picker />
      <div class="pool-line">{t.random.pool(live.length)}</div>
      {live.length === 0 && <div class="hint">{t.random.none}</div>}
      <button class={'surprise' + (spinning ? ' spin' : '')} onClick={go} disabled={spinning || live.length === 0}>
        {spinning ? <span class="slot">{spinName}</span> : result ? `🎲 ${t.random.reroll}` : `🎲 ${t.random.surprise}`}
      </button>
      <label class="toggle">
        <input type="checkbox" checked={combo} onChange={(e) => { setCombo((e.target as HTMLInputElement).checked); setResult(null); setMsg(''); }} />
        <span>{t.random.dateCombo}</span>
      </label>
      {msg && <div class="hint">{msg}</div>}
      {!spinning && result && result.map((p, i) => (
        <div key={p.id}>
          {i > 0 && <div class="plus">{t.random.plus}</div>}
          <Result place={p} />
        </div>
      ))}
    </div>
  );
}

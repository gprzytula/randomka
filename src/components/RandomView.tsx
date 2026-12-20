import { useEffect, useRef, useState } from 'preact/hooks';
import type { Place } from '../types';
import { categories, filteredPlaces, navigate, userLocation } from '../state';
import { pickCombo, weightedPick } from '../lib/random';
import { googleDriveLink, googlePlaceLink } from '../lib/links';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';
import { Stars } from './PlaceCard';
import { t } from '../i18n';

function Result({ place }: { place: Place }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  return (
    <div class="card result" style={{ '--c': cat?.color ?? '#888' }}>
      <div class="result-emoji">{cat?.emoji}</div>
      <h2>{place.name}</h2>
      <div class="card-meta">
        {cat?.name}{place.district ? ` · ${place.district}` : ''}{km !== null ? ` · ${formatKm(km)}` : ''}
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
      const pair = pickCombo(pool, userLocation.value);
      return pair ? pair : null;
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
    const live = pool.filter((p) => p.status !== 'nope');
    if (!live.length) {
      setMsg(t.random.none);
      return;
    }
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

  const spinning = spinName !== null;
  return (
    <div class="scroll random-view">
      <div class="random-hero">
        <h2>{t.random.title}</h2>
        <p>{t.random.subtitle}</p>
      </div>
      <button class={'surprise' + (spinning ? ' spin' : '')} onClick={go} disabled={spinning}>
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

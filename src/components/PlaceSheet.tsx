import { useEffect, useRef, useState } from 'preact/hooks';
import type { Place, Status } from '../types';
import { allTags, canEdit, categories, commit, navigate, showToast, updatePlace, userLocation } from '../state';
import { googleDriveLink, googlePlaceLink, googleWalkLink, jakdojadeLink } from '../lib/links';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';
import { priceSymbol } from '../lib/price';
import { t, formatDate } from '../i18n';

const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in local tz

export function PlaceSheet({ place, onClose }: { place?: Place; onClose: () => void }) {
  const [dy, setDy] = useState(0);
  const drag = useRef<{ y: number } | null>(null);
  const edit = canEdit.value;

  const onDown = (e: PointerEvent) => {
    drag.current = { y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (drag.current) setDy(Math.max(0, e.clientY - drag.current.y));
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dy > 110) onClose();
    else setDy(0);
  };

  return (
    <>
      <div class="scrim" onClick={onClose} />
      <section class="sheet" style={{ transform: `translateY(${dy}px)`, transition: drag.current ? 'none' : undefined }} role="dialog" aria-modal="true">
        <div class="sheet-grip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span />
        </div>
        <div class="sheet-scroll">
          {place ? <Body key={place.id} place={place} edit={edit} onClose={onClose} /> : (
            <div class="center-msg"><p>{t.place.notFound}</p><button class="btn" onClick={onClose}>{t.place.close}</button></div>
          )}
        </div>
      </section>
    </>
  );
}

function Body({ place, edit, onClose }: { place: Place; edit: boolean; onClose: () => void }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  const [notes, setNotes] = useState(place.notes ?? '');
  const [tagInput, setTagInput] = useState('');
  const saveTimer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);

  const saveNotes = () => {
    clearTimeout(saveTimer.current);
    if (!dirty.current) return;
    dirty.current = false;
    updatePlace(place.id, { notes: notes.trim() || undefined }, 'notes');
  };
  const notesRef = useRef(saveNotes);
  notesRef.current = saveNotes;
  useEffect(() => () => notesRef.current(), []);

  const setStatus = (s: Status) => updatePlace(place.id, { status: s }, 'status');
  const setRating = (n: number) =>
    updatePlace(place.id, { rating: (place.rating === n ? undefined : n) as Place['rating'] }, 'rate');
  const setPrice = (n: number) =>
    updatePlace(place.id, { price: (place.price === n ? undefined : n) as Place['price'] }, 'price');
  const visitedToday = () => {
    const d = today();
    updatePlace(
      place.id,
      {
        visits: [d, ...place.visits.filter((v) => v !== d)],
        status: place.status === 'want' ? 'visited' : place.status,
      },
      'visit',
    ).then((ok) => ok && showToast(t.toast.visited));
  };
  const addTag = (raw: string) => {
    const tag = raw.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-');
    setTagInput('');
    if (!tag || place.tags.includes(tag)) return;
    updatePlace(place.id, { tags: [...place.tags, tag] }, 'tag');
  };
  const del = async () => {
    if (!confirm(t.place.confirmDelete(place.name))) return;
    const ok = await commit(`delete: ${place.name}`, (f) => ({ ...f, places: f.places.filter((p) => p.id !== place.id) }), t.toast.deleted);
    if (ok) onClose();
  };

  const suggestions = allTags.value.filter((x) => !place.tags.includes(x) && tagInput && x.includes(tagInput.toLowerCase())).slice(0, 5);

  return (
    <div class="sheet-body" style={{ '--c': cat?.color ?? '#888' }}>
      <header class="sheet-head">
        <span class="pin-emoji big">{cat?.emoji ?? '📍'}</span>
        <div>
          <h2>{place.name}</h2>
          <div class="card-meta">
            <span class="cat-chip">{cat?.name}</span>
            {place.district && <span>{place.district}</span>}
            {km !== null && <span>{t.place.away(formatKm(km))}</span>}
          </div>
          {place.address && <div class="card-meta">{place.address}</div>}
        </div>
      </header>

      <div class="nav-row">
        <a class="btn primary grow" href={googleDriveLink(place)} target="_blank" rel="noopener">🚗 {t.place.drive}</a>
        <a class="btn" href={googleWalkLink(place)} target="_blank" rel="noopener">🚶 {t.place.walk}</a>
        <a class="btn" href={jakdojadeLink(place)} target="_blank" rel="noopener">🚇 {t.place.transit}</a>
        <a class="btn" href={googlePlaceLink(place)} target="_blank" rel="noopener">🗺️ {t.place.openMaps}</a>
      </div>

      {!edit && <div class="hint">{t.readOnlyHint}</div>}

      <div class="seg" role="radiogroup">
        {(['want', 'visited', 'favorite', 'nope'] as Status[]).map((s) => (
          <button key={s} role="radio" aria-checked={place.status === s} data-s={s} class={place.status === s ? 'on' : ''} disabled={!edit} onClick={() => setStatus(s)}>
            {t.status[s]}
          </button>
        ))}
      </div>

      <div class="field-label">{t.place.rating}</div>
      <div class="stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} disabled={!edit} class={(place.rating ?? 0) >= n ? 'on' : ''} onClick={() => setRating(n)} aria-label={t.aria.stars(n)}>★</button>
        ))}
      </div>

      <div class="field-label">{t.price.label}</div>
      <div class="price-seg" role="group" aria-label={t.price.label}>
        {[1, 2, 3, 4].map((n) => (
          <button key={n} disabled={!edit} class={place.price === n ? 'on' : ''} aria-pressed={place.price === n} aria-label={t.price.levels[n - 1]} title={`${t.price.levels[n - 1]} (${t.price.hints[n - 1]})`} onClick={() => setPrice(n)}>
            {priceSymbol(n)}
          </button>
        ))}
      </div>

      <button class="btn block" disabled={!edit} onClick={visitedToday}>{t.place.visitedToday}</button>

      <div class="field-label">{t.place.notes}</div>
      <textarea
        rows={3}
        placeholder={t.place.notesPlaceholder}
        value={notes}
        disabled={!edit}
        onInput={(e) => {
          setNotes((e.target as HTMLTextAreaElement).value);
          dirty.current = true;
          clearTimeout(saveTimer.current);
          saveTimer.current = window.setTimeout(() => notesRef.current(), 1500);
        }}
        onBlur={saveNotes}
      />

      <div class="field-label">{t.place.tags}</div>
      <div class="chips">
        {place.tags.map((tg) => (
          <span key={tg} class="chip on static">
            #{tg}
            {edit && <button class="x" aria-label={t.aria.removeTag(tg)} onClick={() => updatePlace(place.id, { tags: place.tags.filter((x) => x !== tg) }, 'untag')}>×</button>}
          </span>
        ))}
        {edit && (
          <input
            class="tag-input"
            value={tagInput}
            placeholder={t.place.addTag}
            onInput={(e) => setTagInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ',') && (e.preventDefault(), addTag(tagInput))}
          />
        )}
      </div>
      {suggestions.length > 0 && (
        <div class="chips">{suggestions.map((s) => <button key={s} class="chip" onClick={() => addTag(s)}>#{s}</button>)}</div>
      )}

      <div class="field-label">{t.place.visits}</div>
      {place.visits.length ? <ul class="visits">{place.visits.map((v) => <li key={v}>{formatDate(v)}</li>)}</ul> : <div class="muted">{t.place.noVisits}</div>}

      <button class="btn danger block" disabled={!edit} onClick={del}>🗑 {t.place.delete}</button>
    </div>
  );
}

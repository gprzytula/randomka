import { useEffect, useRef, useState } from 'preact/hooks';
import type { Place, Season, Setting } from '../types';
import { allTags, categories, commit, navigate, settings, updatePlace, userLocation } from '../state';
import { isOpenNow, parseOpeningHours } from '../lib/openingHours';
import { averageRating, ratingEntries, raterName, withRating } from '../lib/ratings';
import { settingOf } from '../lib/weather';
import { googleDriveLink, googlePlaceLink, googleWalkLink, jakdojadeLink } from '../lib/links';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';
import { priceLabel } from '../lib/price';
import { t, formatDate } from '../i18n';
import { morphing } from '../lib/morph';
import { Icon } from './Icon';
import { Mascot } from './Mascot';

/** Unsaved text drafts survive closing the sheet; keyed by `placeId:field`. */
const drafts = new Map<string, string>();

/** Text field that is only saved on an explicit tap of Save (or Enter for single-line inputs). */
function DraftField({ id, stored, multiline, valid = true, maxLength, placeholder, label, onSave, onChange }: {
  id: string;
  stored: string;
  multiline?: boolean;
  valid?: boolean;
  maxLength?: number;
  placeholder: string;
  label: string;
  onSave: (v: string) => void;
  onChange?: (v: string) => void;
}) {
  const [value, setValue] = useState(() => drafts.get(id) ?? stored);
  const trimmed = value.trim();
  const changed = trimmed !== stored;
  const set = (v: string) => {
    setValue(v);
    onChange?.(v);
    if (v.trim() !== stored) drafts.set(id, v);
    else drafts.delete(id);
  };
  const save = () => {
    if (!changed || !valid) return;
    drafts.delete(id);
    setValue(trimmed);
    onChange?.(trimmed);
    onSave(trimmed);
  };
  const discard = () => {
    drafts.delete(id);
    setValue(stored);
    onChange?.(stored);
  };
  const common = {
    value,
    maxLength,
    placeholder,
    'aria-label': label,
    'aria-invalid': !valid,
  };
  return (
    <>
      {multiline ? (
        <textarea rows={3} {...common} onInput={(e) => set((e.target as HTMLTextAreaElement).value)} />
      ) : (
        <input
          {...common}
          onInput={(e) => set((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }}
        />
      )}
      {changed && (
        <div class="field-actions">
          <button class="btn primary" disabled={!valid} onClick={save}>{t.random.save}</button>
          <button class="btn ghost" onClick={discard}>{t.random.cancel}</button>
        </div>
      )}
    </>
  );
}

const prefersReducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in local tz

export function PlaceSheet({ place, onClose }: { place?: Place; onClose: () => void }) {
  const sheet = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const closed = useRef(false);
  const closing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const noAnim = useRef(morphing.value); // a view transition slides the sheet in: no second CSS entrance
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const finish = () => {
    clearTimeout(timer.current);
    if (closed.current) return;
    closed.current = true;
    onCloseRef.current();
  };
  /** Slide out (scrim fading), then close exactly once. */
  const requestClose = () => {
    if (closed.current || closing.current) return;
    closing.current = true;
    const el = sheet.current;
    if (!el || prefersReducedMotion()) return finish();
    el.style.transition = 'transform var(--t-med) var(--ease-out)';
    el.style.transform = 'translateY(100%)';
    if (scrim.current) { scrim.current.style.transition = 'opacity var(--t-med)'; scrim.current.style.opacity = '0'; }
    timer.current = window.setTimeout(finish, 240);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // drag from the grip, or from the content when it is scrolled to the top and pulled down (1:1 with the finger)
  useEffect(() => {
    const el = sheet.current!;
    const sc = scroller.current!;
    let st: { x0: number; y0: number; grip: boolean; drag: boolean; h: number; samples: { t: number; y: number }[] } | null = null;
    const reset = (ms: number) => {
      el.style.transition = 'transform var(--t-med) var(--ease-spring)';
      el.style.transform = 'translateY(0)';
      if (scrim.current) { scrim.current.style.transition = 'opacity var(--t-med)'; scrim.current.style.opacity = ''; }
      window.setTimeout(() => {
        if (closing.current) return;
        el.style.transition = ''; el.style.transform = '';
        if (scrim.current) scrim.current.style.transition = '';
      }, ms);
    };
    const onStart = (e: TouchEvent) => {
      st = null;
      if (closing.current || e.touches.length !== 1) return;
      const tg = e.target as Element;
      const grip = !!tg.closest('.sheet-grip');
      if (!grip && (tg.closest('input,textarea,select') || sc.scrollTop > 0)) return; // normal scrolling / editing
      const p = e.touches[0];
      st = { x0: p.clientX, y0: p.clientY, grip, drag: false, h: el.offsetHeight, samples: [{ t: e.timeStamp, y: p.clientY }] };
    };
    const onMove = (e: TouchEvent) => {
      if (!st || closing.current) return;
      const p = e.touches[0];
      if (!st.drag) {
        const dy = p.clientY - st.y0;
        if (dy <= 0) { st.y0 = p.clientY; return; } // moving up: let the content scroll
        if (!st.grip && sc.scrollTop > 0) { st = null; return; }
        if (Math.abs(p.clientX - st.x0) > dy) return;
        if (e.cancelable) e.preventDefault();
        if (dy < 6) return;
        st.drag = true;
        st.y0 = p.clientY;
        el.style.transition = 'none';
        if (scrim.current) scrim.current.style.transition = 'none';
        return;
      }
      if (e.cancelable) e.preventDefault();
      const dy = Math.max(0, p.clientY - st.y0);
      el.style.transform = `translateY(${dy}px)`;
      if (scrim.current) scrim.current.style.opacity = String(Math.max(0, 1 - dy / st.h));
      st.samples.push({ t: e.timeStamp, y: p.clientY });
      while (st.samples.length > 2 && e.timeStamp - st.samples[0].t > 80) st.samples.shift();
    };
    const onEnd = (e: TouchEvent) => {
      const s = st;
      st = null;
      if (!s || !s.drag) return;
      const last = s.samples[s.samples.length - 1];
      const first = s.samples[0];
      const dy = Math.max(0, last.y - s.y0);
      const v = (last.y - first.y) / Math.max(1, last.t - first.t); // px/ms, + = down
      if (e.type === 'touchcancel' || v < -0.5) reset(260);
      else if (dy > s.h * 0.35 || v > 0.5) requestClose();
      else reset(260);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  return (
    <>
      <div class="scrim" ref={scrim} onClick={requestClose} />
      <section ref={sheet} class={'sheet' + (noAnim.current ? ' no-anim' : '')} style={morphing.value ? { viewTransitionName: 'place-sheet' } : undefined} role="dialog" aria-modal="true">
        <div class="sheet-grip">
          <span />
        </div>
        <div class="sheet-scroll" ref={scroller}>
          {place ? <Body key={place.id} place={place} onClose={requestClose} /> : (
            <div class="center-msg"><Mascot mood="confused" size={96} /><p>{t.place.notFound}</p><button class="btn" onClick={requestClose}>{t.place.close}</button></div>
          )}
        </div>
      </section>
    </>
  );
}

function Body({ place, onClose }: { place: Place; onClose: () => void }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  const saveDesc = (v: string) => updatePlace(place.id, { description: v || undefined }, 'description');
  const saveNotes = (v: string) => updatePlace(place.id, { notes: v || undefined }, 'notes');
  const [tagInput, setTagInput] = useState('');
  const [hoursDraft, setHoursDraft] = useState(drafts.get(`${place.id}:hours`) ?? place.hours ?? '');
  const hoursOk = !hoursDraft.trim() || !!parseOpeningHours(hoursDraft);
  const open = place.hours ? isOpenNow(place.hours) : undefined;
  const me = raterName(settings.value);
  const mine = me ? place.ratings?.[me] : undefined;
  const avg = averageRating(place);
  const saveHours = (v: string) => updatePlace(place.id, { hours: v || undefined }, 'hours');
  const rateAs = (n: number) =>
    updatePlace(place.id, { ratings: withRating(place, me, mine?.rating === n ? null : { rating: n as 1, note: mine?.note }) }, 'rate-person');
  const saveMyNote = (v: string) => {
    if (!mine) return;
    updatePlace(place.id, { ratings: withRating(place, me, { rating: mine.rating, note: v || undefined }) }, 'note-person');
  };
  const toggleSeason = (x: Season) => {
    const cur = place.seasons ?? [];
    const next = cur.includes(x) ? cur.filter((y) => y !== x) : [...cur, x];
    updatePlace(place.id, { seasons: next.length ? next : undefined }, 'seasons');
  };
  const setSetting = (v: string) => updatePlace(place.id, { setting: (v || undefined) as Setting | undefined }, 'setting');
  const effSetting = settingOf(place, categories.value);

  const setRating = (n: number) =>
    updatePlace(place.id, { rating: (place.rating === n ? undefined : n) as Place['rating'] }, 'rate');
  const setPrice = (n: number) =>
    updatePlace(place.id, { price: (place.price === n ? undefined : n) as Place['price'] }, 'price');
  const visitedToday = () => {
    const d = today();
    updatePlace(place.id, { visits: [d, ...place.visits.filter((v) => v !== d)] }, 'visit');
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
        <span class="pin-emoji big" style={morphing.value ? { viewTransitionName: 'place-emoji' } : undefined}>{cat?.emoji ?? '📍'}</span>
        <div>
          <h2>{place.name}</h2>
          <div class="card-meta">
            <span class="cat-chip">{cat?.name}</span>
            {place.district && <span>{place.district}</span>}
            {km !== null && <span>{t.place.away(formatKm(km))}</span>}
          </div>
          {place.address && <div class="card-meta">{place.address}</div>}
          {place.description && <div class="sheet-desc muted">{place.description}</div>}
        </div>
      </header>

      <div class="nav-row">
        <a class="btn primary grow" href={googleDriveLink(place)} target="_blank" rel="noopener"><Icon name="car" size={20} />{t.place.drive}</a>
        <a class="btn" href={googleWalkLink(place)} target="_blank" rel="noopener"><Icon name="walk" size={20} />{t.place.walk}</a>
        <a class="btn" href={jakdojadeLink(place)} target="_blank" rel="noopener"><Icon name="transit" size={20} />{t.place.transit}</a>
        <a class="btn" href={googlePlaceLink(place)} target="_blank" rel="noopener"><Icon name="external" size={20} />{t.place.openMaps}</a>
      </div>


      <div class="field-label">{t.place.rating}</div>
      <div class="stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} class={(place.rating ?? 0) >= n ? 'on' : ''} onClick={() => setRating(n)} aria-label={t.aria.stars(n)}>★</button>
        ))}
      </div>

      <div class="field-label">{t.price.label}</div>
      <div class="price-seg" role="group" aria-label={t.price.label}>
        {[1, 2, 3, 4].map((n) => (
          <button key={n} class={place.price === n ? 'on' : ''} aria-pressed={place.price === n} aria-label={`${t.price.levels[n - 1]} (${priceLabel(n)})`} title={t.price.levels[n - 1]} onClick={() => setPrice(n)}>
            {priceLabel(n)}
          </button>
        ))}
      </div>

      <div class="field-label">{t.place.ratingsTitle}</div>
      <div class="people-ratings">
        {avg && <div class="muted">★ {t.place.ratingAverage(avg.avg.toFixed(1), avg.n)}</div>}
        {ratingEntries(place).map(([who, r]) => (
          <div key={who} class="person-rating">
            <b>{who}</b> <span class="stars-static" aria-label={t.aria.stars(r.rating)}>{'★'.repeat(r.rating)}<span class="off">{'★'.repeat(5 - r.rating)}</span></span>
            {r.note && <div class="muted">{r.note}</div>}
          </div>
        ))}
        {me ? (
          <>
            <div class="field-label">{t.place.ratingYou(me)}</div>
            <div class="stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} class={(mine?.rating ?? 0) >= n ? 'on' : ''} onClick={() => rateAs(n)} aria-label={t.aria.stars(n)}>★</button>
              ))}
            </div>
            {mine && (
              <DraftField id={`${place.id}:myNote`} stored={mine.note ?? ''} maxLength={200} placeholder={t.place.ratingNote} label={t.place.ratingNote} onSave={saveMyNote} />
            )}
          </>
        ) : (
          <div class="muted">{t.place.ratingNoName} <button class="link-btn" onClick={() => navigate('#/settings')}>{t.settings_.title}</button></div>
        )}
      </div>

      <div class="field-label">{t.place.hours}{open !== undefined && <span class={'open-badge ' + (open ? 'open' : 'closed')}>{open ? t.place.openNow : t.place.closedNow}</span>}</div>
      <DraftField id={`${place.id}:hours`} stored={place.hours ?? ''} valid={hoursOk} placeholder={t.place.hoursPlaceholder} label={t.place.hours} onSave={saveHours} onChange={setHoursDraft} />
      {!hoursOk && <div class="hint err">{t.place.hoursInvalid}</div>}

      <div class="field-label">{t.place.setting}</div>
      <select value={place.setting ?? ''} aria-label={t.place.setting} onChange={(e) => setSetting((e.target as HTMLSelectElement).value)}>
        <option value="">{t.place.settingAuto} ({t.settings_[('setting' + effSetting[0].toUpperCase() + effSetting.slice(1)) as 'settingIndoor']})</option>
        <option value="indoor">{t.settings_.settingIndoor}</option>
        <option value="outdoor">{t.settings_.settingOutdoor}</option>
        <option value="both">{t.settings_.settingBoth}</option>
      </select>

      <div class="field-label">{t.place.seasons}</div>
      <div class="chips">
        {(['summer', 'winter'] as Season[]).map((x) => (
          <button key={x} class={'chip' + (place.seasons?.includes(x) ? ' on' : '')} aria-pressed={!!place.seasons?.includes(x)} onClick={() => toggleSeason(x)}>
            <Icon name={x === 'summer' ? 'sun' : 'snow'} size={16} />{x === 'summer' ? t.place.seasonSummer : t.place.seasonWinter}
          </button>
        ))}
      </div>

      <button class="btn block" onClick={visitedToday}><Icon name="check" size={20} />{t.place.visitedToday}</button>

      <div class="field-label">{t.place.description}</div>
      <DraftField id={`${place.id}:description`} stored={place.description ?? ''} maxLength={200} placeholder={t.place.descriptionPlaceholder} label={t.place.description} onSave={saveDesc} />

      <div class="field-label">{t.place.notes}</div>
      <DraftField id={`${place.id}:notes`} stored={place.notes ?? ''} multiline placeholder={t.place.notesPlaceholder} label={t.place.notes} onSave={saveNotes} />

      <div class="field-label">{t.place.tags}</div>
      <div class="chips">
        {place.tags.map((tg) => (
          <span key={tg} class="chip on static">
            #{tg}
            {<button class="x" aria-label={t.aria.removeTag(tg)} onClick={() => updatePlace(place.id, { tags: place.tags.filter((x) => x !== tg) }, 'untag')}><Icon name="close" size={14} /></button>}
          </span>
        ))}
        {(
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

      <button class="btn danger block" onClick={del}><Icon name="trash" size={20} />{t.place.delete}</button>
    </div>
  );
}

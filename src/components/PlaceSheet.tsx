import { useEffect, useRef, useState } from 'preact/hooks';
import type { PersonRating, Place, Season, Setting } from '../types';
import { allTags, categories, commit, groupIdx, hasHours, replaceRoute, settings, updatePlace, userLocation } from '../state';
import { groupOf, groupRestingUntil, membersOf, shortAddress } from '../lib/groups';
import { isOpenNow, parseOpeningHours, todayHours } from '../lib/openingHours';
import { tagFromInput, tagMatches } from '../lib/tags';
import { averageRating, raterName, ratingEntries, withRating } from '../lib/ratings';
import { settingOf } from '../lib/weather';
import { REVISIT_MONTHS } from '../lib/revisit';
import { googleDriveLink, googlePlaceLink, googleWalkLink, jakdojadeLink } from '../lib/links';
import { distanceTo } from '../lib/filter';
import { formatKm } from '../lib/geo';
import { priceLabel } from '../lib/price';
import { t, formatDate, tagLabel } from '../i18n';
import { morphing } from '../lib/morph';
import { BottomSheet } from './BottomSheet';
import { NamePrompt } from './NamePrompt';
import { Icon } from './Icon';
import { Mascot } from './Mascot';
import { PlacePhoto } from './PlacePhoto';

/** Unsaved text drafts survive closing the sheet; keyed by `placeId:field`. */
const textDrafts = new Map<string, string>();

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
  const [value, setValue] = useState(() => textDrafts.get(id) ?? stored);
  const trimmed = value.trim();
  const changed = trimmed !== stored;
  const set = (v: string) => {
    setValue(v);
    onChange?.(v);
    if (v.trim() !== stored) textDrafts.set(id, v);
    else textDrafts.delete(id);
  };
  const save = () => {
    if (!changed || !valid) return;
    textDrafts.delete(id);
    setValue(trimmed);
    onChange?.(trimmed);
    onSave(trimmed);
  };
  const discard = () => {
    textDrafts.delete(id);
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

const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in local tz
const REACTIONS = [
  { n: 5, emoji: '😍', label: () => t.place.reactGreat },
  { n: 4, emoji: '🙂', label: () => t.place.reactOk },
  { n: 2, emoji: '😕', label: () => t.place.reactBad },
];

export function PlaceSheet({ place, onClose }: { place?: Place; onClose: () => void }) {
  return (
    <BottomSheet onClose={onClose} label={place?.name ?? t.place.notFound} morph>
      {(requestClose) =>
        place ? <Body key={place.id} place={place} onClose={requestClose} /> : (
          <div class="center-msg"><Mascot mood="confused" size={96} /><p>{t.place.notFound}</p><button class="btn" onClick={requestClose}>{t.place.close}</button></div>
        )
      }
    </BottomSheet>
  );
}

/** View first, edit second: editing is local state, not a route. */
function Body({ place, onClose }: { place: Place; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    root.current?.closest('.sheet-scroll')?.scrollTo({ top: 0 });
  }, [editing]);
  return (
    <div ref={root}>
      {editing
        ? <EditBody place={place} onClose={onClose} onDone={() => setEditing(false)} />
        : <ViewBody place={place} onEdit={() => setEditing(true)} />}
    </div>
  );
}

function TodayHours({ hours }: { hours: string }) {
  const sched = parseOpeningHours(hours);
  if (!sched) return null;
  const h = todayHours(sched);
  return <span class="muted">{h.kind === 'closed' ? t.place.todayClosed : h.kind === 'allDay' ? t.place.today24h : t.place.todayHours(h.text)}</span>;
}

function ViewBody({ place, onEdit }: { place: Place; onEdit: () => void }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  const open = place.hours ? isOpenNow(place.hours) : undefined;
  const me = raterName(settings.value);
  const mine = me ? place.ratings?.[me] : undefined;
  const avg = averageRating(place);
  const day = today();
  const visitedToday = place.visits.includes(day);
  const gi = groupIdx.value;
  const group = groupOf(gi, place);
  const others = group ? membersOf(gi, place).filter((m) => m.id !== place.id) : [];
  const back = groupRestingUntil(gi, place);
  const [panel, setPanel] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [askStar, setAskStar] = useState<number | null>(null);
  const [askReact, setAskReact] = useState<number | null>(null);

  const setRating = (who: string, n: number | null) => {
    const note = place.ratings?.[who]?.note;
    updatePlace(place.id, { ratings: withRating(place, who, n === null ? null : { rating: n as PersonRating['rating'], note }) });
  };
  const tapStar = (n: number) => {
    if (!me) return setAskStar(n);
    setRating(me, mine?.rating === n ? null : n);
  };
  const went = () => {
    navigator.vibrate?.(20);
    if (!visitedToday) {
      updatePlace(place.id, { visits: [day, ...place.visits] });
      setThanks(false);
      setPanel(true);
    } else setPanel(!panel); // no duplicate visit; just show or hide the panel
  };
  const undo = () => {
    updatePlace(place.id, { visits: place.visits.filter((v) => v !== day) });
    setPanel(false);
    setThanks(false);
    setAskReact(null);
  };
  const react = (n: number) => {
    if (!me) return setAskReact(n);
    setRating(me, n);
    setAskReact(null);
    setThanks(true);
    navigator.vibrate?.(20);
  };

  return (
    <div class="sheet-body" style={{ '--c': cat?.color ?? '#888' }}>
      <header class="sheet-head">
        <span class="pin-emoji big" style={morphing.value ? { viewTransitionName: 'place-emoji' } : undefined}>{cat?.emoji ?? '📍'}</span>
        <div class="sheet-title">
          <h2>{place.name}</h2>
          <div class="card-meta">
            <span class="cat-chip">{cat?.name}</span>
            {place.district && <span>{place.district}</span>}
            {km !== null && <span>{t.place.away(formatKm(km))}</span>}
            {place.price && <span>{priceLabel(place.price)}</span>}
          </div>
        </div>
        <button class="icon-btn" onClick={onEdit} aria-label={t.place.edit}><Icon name="pencil" size={20} /></button>
      </header>
      {place.address && <div class="card-meta">{place.address}</div>}
      {place.description && <div class="sheet-desc muted">{place.description}</div>}
      <PlacePhoto place={place} />
      {open !== undefined && <div><span class={'open-badge ' + (open ? 'open' : 'closed')} style={{ marginLeft: 0 }}>{open ? t.place.openNow : t.place.closedNow}</span> <TodayHours hours={place.hours!} /></div>}
      {open === undefined && hasHours.value && <div class="muted">{t.place.hoursUnknown}</div>}

      <div class="cta-row">
        <a class="btn primary" href={googleDriveLink(place)} target="_blank" rel="noopener"><Icon name="car" size={22} />{t.place.drive}</a>
        <button class={'btn' + (visitedToday ? ' visited' : '')} aria-pressed={visitedToday} onClick={went}>
          <Icon name={visitedToday ? 'check' : 'heart'} size={22} />{visitedToday ? t.place.visitedToday : t.place.visited}
        </button>
      </div>
      <div class="link-row">
        <a class="btn ghost" href={googleWalkLink(place)} target="_blank" rel="noopener"><Icon name="walk" size={18} />{t.place.walk}</a>
        <a class="btn ghost" href={jakdojadeLink(place)} target="_blank" rel="noopener"><Icon name="transit" size={18} />{t.place.transit}</a>
        <a class="btn ghost" href={googlePlaceLink(place)} target="_blank" rel="noopener"><Icon name="external" size={18} />{t.place.openMaps}</a>
      </div>
      {group && others.length > 0 && (
        <div class="group-sec">
          <div class="field-label">{t.groups.others(group.type, group.name)}</div>
          {others.map((m) => {
            const mk = distanceTo(m, userLocation.value);
            return (
              <button key={m.id} class="loc-opt" onClick={() => replaceRoute('#/place/' + encodeURIComponent(m.id))}>
                <span class="loc-name">{m.name}</span>
                <span class="loc-meta">{[shortAddress(m.address), m.district, mk !== null ? formatKm(mk) : ''].filter(Boolean).join(' · ')}</span>
              </button>
            );
          })}
          <div class="muted">{t.groups.hint}</div>
        </div>
      )}
      {visitedToday && <button class="link-btn undo-link" onClick={undo}>{t.place.visitUndo}</button>}

      {panel && visitedToday && (
        <div class="visit-panel">
          <Mascot mood="happy" size={72} />
          {thanks ? (
            <p class="visit-line" role="status">{t.place.visitThanks}</p>
          ) : askReact !== null ? (
            <NamePrompt onDone={(who) => { setRating(who, askReact); setAskReact(null); setThanks(true); }} onCancel={() => setAskReact(null)} />
          ) : (
            <>
              <p class="visit-line">{t.place.visitCheer}</p>
              <div class="react-row">
                {REACTIONS.map((r) => (
                  <button key={r.n} class={'react' + (mine?.rating === r.n ? ' on' : '')} aria-label={r.label()} aria-pressed={mine?.rating === r.n} onClick={() => react(r.n)}>{r.emoji}</button>
                ))}
              </div>
              <button class="link-btn skip-link" onClick={() => setPanel(false)}>{t.place.skip}</button>
            </>
          )}
        </div>
      )}

      <div class="field-label">{t.place.ratingMine}</div>
      <div class="stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} class={(mine?.rating ?? 0) >= n ? 'on' : ''} aria-pressed={mine?.rating === n} onClick={() => tapStar(n)} aria-label={t.aria.stars(n)}>★</button>
        ))}
      </div>
      {askStar !== null && <NamePrompt onDone={(who) => { setRating(who, askStar); setAskStar(null); }} onCancel={() => setAskStar(null)} />}
      <div class="people-ratings">
        {ratingEntries(place).filter(([who]) => who !== me).map(([who, r]) => (
          <div key={who} class="person-rating">
            <b>{who}</b> <span class="stars-static" aria-label={t.aria.stars(r.rating)}>{'★'.repeat(r.rating)}<span class="off">{'★'.repeat(5 - r.rating)}</span></span>
            {r.note && <div class="muted">{r.note}</div>}
          </div>
        ))}
        {avg && avg.n >= 2 && <div class="muted">★ {t.place.ratingAverage(avg.avg.toFixed(1), avg.n)}</div>}
      </div>

      {place.notes && <div class="sheet-notes">{place.notes}</div>}
      {place.tags.length > 0 && <div class="muted">{place.tags.map((tg) => '#' + tagLabel(tg)).join(' ')}</div>}
      <div class="muted">{place.visits.length ? t.place.visitsSummary(place.visits.length, formatDate(place.visits[0])) : t.place.noVisits}</div>
      {back && <div class="muted">{t.place.revisitBack(formatDate(back.toLocaleDateString('sv-SE')))}</div>}
    </div>
  );
}

function EditBody({ place, onClose, onDone }: { place: Place; onClose: () => void; onDone: () => void }) {
  const cat = categories.value.find((c) => c.id === place.category);
  const saveDesc = (v: string) => updatePlace(place.id, { description: v || undefined });
  const saveNotes = (v: string) => updatePlace(place.id, { notes: v || undefined });
  const [tagInput, setTagInput] = useState('');
  const [hoursDraft, setHoursDraft] = useState(textDrafts.get(`${place.id}:hours`) ?? place.hours ?? '');
  const hoursOk = !hoursDraft.trim() || !!parseOpeningHours(hoursDraft);
  const open = place.hours ? isOpenNow(place.hours) : undefined;
  const me = raterName(settings.value);
  const mine = me ? place.ratings?.[me] : undefined;
  const saveHours = (v: string) => updatePlace(place.id, { hours: v || undefined });
  const saveMyNote = (v: string) => {
    if (!mine) return;
    updatePlace(place.id, { ratings: withRating(place, me, { rating: mine.rating, note: v || undefined }) });
  };
  const toggleSeason = (x: Season) => {
    const cur = place.seasons ?? [];
    const next = cur.includes(x) ? cur.filter((y) => y !== x) : [...cur, x];
    updatePlace(place.id, { seasons: next.length ? next : undefined });
  };
  const setRevisit = (v: string) => updatePlace(place.id, { revisitMonths: (v ? Number(v) : undefined) as Place['revisitMonths'] });
  const setSetting = (v: string) => updatePlace(place.id, { setting: (v || undefined) as Setting | undefined });
  const effSetting = settingOf(place, categories.value);
  const setPrice = (n: number) => updatePlace(place.id, { price: (place.price === n ? undefined : n) as Place['price'] });
  const addTag = (raw: string) => {
    const tag = tagFromInput(raw, allTags.value);
    setTagInput('');
    if (!tag || place.tags.includes(tag) || place.tags.length >= 20) return;
    updatePlace(place.id, { tags: [...place.tags, tag] });
  };
  const del = () => {
    if (!confirm(t.place.confirmDelete(place.name))) return;
    if (commit((f) => ({ ...f, places: f.places.filter((p) => p.id !== place.id) }), t.toast.deleted)) onClose();
  };

  const suggestions = allTags.value.filter((x) => !place.tags.includes(x) && tagInput && tagMatches(x, tagInput)).slice(0, 5);

  return (
    <div class="sheet-body" style={{ '--c': cat?.color ?? '#888' }}>
      <header class="sheet-head">
        <button class="icon-btn" onClick={onDone} aria-label={t.aria.back}><Icon name="back" size={20} /></button>
        <div class="sheet-title">
          <h2>{t.place.edit}</h2>
          <div class="card-meta">{place.name}</div>
        </div>
      </header>

      <div class="field-label">{t.price.label}</div>
      <div class="price-seg" role="group" aria-label={t.price.label}>
        {[1, 2, 3, 4].map((n) => (
          <button key={n} class={place.price === n ? 'on' : ''} aria-pressed={place.price === n} aria-label={`${t.price.levels[n - 1]} (${priceLabel(n)})`} title={t.price.levels[n - 1]} onClick={() => setPrice(n)}>
            {priceLabel(n)}
          </button>
        ))}
      </div>

      <div class="field-label">{t.place.description}</div>
      <DraftField id={`${place.id}:description`} stored={place.description ?? ''} maxLength={200} placeholder={t.place.descriptionPlaceholder} label={t.place.description} onSave={saveDesc} />

      <div class="field-label">{t.place.notes}</div>
      <DraftField id={`${place.id}:notes`} stored={place.notes ?? ''} multiline maxLength={500} placeholder={t.place.notesPlaceholder} label={t.place.notes} onSave={saveNotes} />

      {mine && (
        <>
          <div class="field-label">{t.place.ratingMine}</div>
          <DraftField id={`${place.id}:myNote`} stored={mine.note ?? ''} maxLength={200} placeholder={t.place.ratingNote} label={t.place.ratingNote} onSave={saveMyNote} />
        </>
      )}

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

      <div class="field-label">{t.place.revisit}</div>
      <select value={place.revisitMonths ?? ''} aria-label={t.place.revisit} onChange={(e) => setRevisit((e.target as HTMLSelectElement).value)}>
        <option value="">{t.place.revisitNone}</option>
        {REVISIT_MONTHS.map((n) => <option key={n} value={n}>{t.place.revisitMonths(n)}</option>)}
      </select>

      <div class="field-label">{t.place.tags}</div>
      <div class="chips">
        {place.tags.map((tg) => (
          <span key={tg} class="chip on static">
            #{tagLabel(tg)}
            <button class="x" aria-label={t.aria.removeTag(tg)} onClick={() => updatePlace(place.id, { tags: place.tags.filter((x) => x !== tg) })}><Icon name="close" size={14} /></button>
          </span>
        ))}
        {place.tags.length < 20 && (
          <input
            class="tag-input"
            value={tagInput}
            maxLength={40}
            placeholder={t.place.addTag}
            onInput={(e) => setTagInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ',') && (e.preventDefault(), addTag(tagInput))}
          />
        )}
      </div>
      {suggestions.length > 0 && (
        <div class="chips">{suggestions.map((s) => <button key={s} class="chip" onClick={() => addTag(s)}>#{tagLabel(s)}</button>)}</div>
      )}

      <div class="field-label">{t.place.visits}</div>
      {place.visits.length ? (
        <ul class="visit-list">
          {place.visits.map((v) => (
            <li key={v}>
              <span>{formatDate(v)}</span>
              <button class="icon-btn" aria-label={t.place.removeVisit(formatDate(v))} onClick={() => updatePlace(place.id, { visits: place.visits.filter((x) => x !== v) })}><Icon name="close" size={18} /></button>
            </li>
          ))}
        </ul>
      ) : <div class="muted">{t.place.noVisits}</div>}

      <button class="btn danger block" onClick={del}><Icon name="trash" size={20} />{t.place.delete}</button>
      <button class="btn primary block" onClick={onDone}>{t.place.editDone}</button>
    </div>
  );
}

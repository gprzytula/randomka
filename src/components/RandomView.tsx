import { useEffect, useState } from 'preact/hooks';
import { allPlaces, categories, dietTags, filters, hasHours, hasSeasons, homeLocation, locationState, modes, navigate, pickHistory, saveModes, setMaxKm, showToast } from '../state';
import { activeMood, availableMoods, clearDrawNarrowing, dateThird, drawKind, drawMood, drawPool, homeIntent, drawReasons, hiddenToday, restoreHidden, seasonOn, setKind, startDraw, syncKindFromFilters, weather, weatherLoading, weatherOn, type DrawKind, type DrawMood } from '../draw';
import { canDuel, startDuel } from '../duel';
import { locale, t, tagLabel } from '../i18n';
import { priceLabel } from '../lib/price';
import type { Mode } from '../types';
import { Icon, type IconName } from './Icon';
import { Mascot } from './Mascot';
import { OutboxPill } from './OutboxPill';

const sameSet = (a: (string | number)[], b: (string | number)[]) =>
  a.length === b.length && a.every((x) => b.includes(x));
const modeMatches = (m: Mode) => {
  const f = filters.value;
  return sameSet(m.categories, f.categories) && sameSet(m.prices, f.prices) && sameSet(m.tags, f.tags);
};
const DIET = [
  { tag: 'vegan', label: t.filterPanel.vegan },
  { tag: 'gluten-free', label: t.filterPanel.glutenFree },
];
const REASON_ICON: Record<string, IconName> = { rain: 'cloud-rain', snow: 'snow', warm: 'moon', summer: 'sun', winter: 'snow' };
const KINDS: DrawKind[] = ['food', 'activity', 'date'];

/** Arrow keys move the radio selection (roving tabindex); Home/End jump to the ends. */
function kindKeys(e: KeyboardEvent) {
  const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'Home' ? -KINDS.length : e.key === 'End' ? KINDS.length : 0;
  if (!d) return;
  e.preventDefault();
  const grp = e.currentTarget as HTMLElement;
  const i = KINDS.indexOf(drawKind.peek());
  const next = Math.abs(d) > 1 ? (d < 0 ? 0 : KINDS.length - 1) : (i + d + KINDS.length) % KINDS.length;
  setKind(KINDS[next]);
  requestAnimationFrame(() => grp.querySelector<HTMLElement>('[aria-checked=true]')?.focus());
}
const DISTANCES = [null, 2, 5, 10];
const MOOD_ICON: Record<DrawMood, IconName> = { longAgo: 'clock', new: 'sparkle', home: 'home' };
const toggleIn = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
const set = (p: Partial<typeof filters.value>) => (filters.value = { ...filters.value, ...p });

function defaultModeName(): string {
  const f = filters.value;
  const parts = [
    ...f.categories.map((id) => categories.value.find((c) => c.id === id)?.name).filter((x): x is string => !!x),
    ...[...f.prices].sort().map((n) => t.price.levels[n - 1]).filter(Boolean),
    ...f.tags.map((x) => '#' + tagLabel(x)),
  ];
  return parts.length ? parts.join(' · ') : t.random.modeDefault;
}

/** Saved modes: apply, edit, save the current selection as a new one. */
function Modes() {
  const f = filters.value;
  const [editing, setEditing] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const list = modes.value;
  const hasSel = f.categories.length > 0 || f.prices.length > 0 || f.tags.length > 0;
  const canSave = hasSel && !list.some(modeMatches);
  const applyMode = (m: Mode) => {
    set({ categories: [...m.categories], prices: [...m.prices], tags: [...m.tags], text: '', district: '' });
    syncKindFromFilters();
  };
  const startNaming = () => { setName(defaultModeName()); setNaming(true); };
  const saveMode = () => {
    const n = name.trim();
    if (!n) return;
    saveModes([...modes.value, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: n, categories: [...f.categories], prices: [...f.prices], tags: [...f.tags] }]);
    setNaming(false);
  };
  const delMode = (id: string) => {
    const next = modes.value.filter((m) => m.id !== id);
    saveModes(next);
    if (!next.length) setEditing(false);
  };
  return (
    <>
      {list.length > 0 && (
        <div class="chip-row-wrap">
          <div class="chip-row" role="group" aria-label={t.random.modes}>
            {list.map((m) => (
              <span key={m.id} class={'chip mode' + (modeMatches(m) ? ' on' : '')}>
                <button class="mode-btn" aria-pressed={modeMatches(m)} onClick={() => applyMode(m)}>{m.name}</button>
                {editing && <button class="x" aria-label={t.random.deleteMode(m.name)} onClick={() => delMode(m.id)}><Icon name="close" size={14} /></button>}
              </span>
            ))}
          </div>
          <button class="link-btn" onClick={() => setEditing(!editing)}>{editing ? t.random.doneModes : t.random.editModes}</button>
        </div>
      )}
      {canSave && !naming && <button class="btn ghost save-mode" onClick={startNaming}><Icon name="plus" size={18} />{t.random.saveMode}</button>}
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
    </>
  );
}

function History() {
  const list = pickHistory.value;
  if (!list.length) return null;
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <section class="history">
      <div class="history-head">
        <h3>{t.random.history}</h3>
        <button class="link-btn" onClick={() => (pickHistory.value = [])}>{t.random.clearHistory}</button>
      </div>
      <ul>
        {list.map((e) => (
          <li key={e.at}>
            <span class="muted">{fmt(e.at)}</span>
            <span class="history-places">
              {e.places.map((p) => {
                const cat = categories.value.find((c) => c.id === p.category);
                const exists = allPlaces.value.some((x) => x.id === p.id);
                return exists
                  ? <button key={p.id} class="link-btn" onClick={() => navigate('#/place/' + encodeURIComponent(p.id))}>{cat?.emoji} {p.name}</button>
                  : <span key={p.id}>{cat?.emoji} {p.name}</span>;
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The home screen: pick what to draw, then one big button. The result is shown by DrawReveal. */
export function RandomView() {
  const [more, setMore] = useState(false);
  const f = filters.value;
  const kind = drawKind.value;
  const pool = drawPool.value;
  const hidden = hiddenToday.value.length;
  const locating = f.maxKm !== null && locationState.value === 'locating';
  const otherActive = f.text.trim() !== '' || f.tags.length > 0 || f.district !== '';
  const moreCount = f.diet.length + (f.openNow ? 1 : 0) + (hidden ? 1 : 0);
  const cats = categories.value.filter((c) => kind === 'date' || (c.kind ?? 'activity') === kind);
  useEffect(() => { syncKindFromFilters(); }, []);
  const pickMood = (m: DrawMood) => {
    if (m === 'home' && !homeLocation.value) { homeIntent.value = true; navigate('#/settings/home'); return; } // saving it returns here with the mood on
    drawMood.value = activeMood.value === m ? null : m;
  };

  return (
    <div class="draw-home">
      <header class="draw-head">
        <h1 class="brand"><Mascot size={26} />{t.appName}</h1>
        <OutboxPill variant="head" />
        <button class="icon-btn" onClick={() => navigate('#/stats')} aria-label={t.memories.title}><Icon name="book" /></button>
        <button class="icon-btn" onClick={() => navigate('#/settings')} aria-label={t.settings}><Icon name="settings" /></button>
      </header>

      <div class="draw-scroll">
        <Mascot mood={pool.length ? 'idle' : 'sleepy'} size={112} />
        <h2 class="draw-title">{t.random.title}</h2>
        <div class="seg" role="radiogroup" aria-label={t.random.kindLabel} onKeyDown={kindKeys}>
          {KINDS.map((k) => (
            <button key={k} role="radio" aria-checked={kind === k} tabIndex={kind === k ? 0 : -1} class={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{t.random.kinds[k]}</button>
          ))}
        </div>
        {kind === 'date' && (
          <button class={'chip third' + (dateThird.value ? ' on' : '')} aria-pressed={dateThird.value} onClick={() => (dateThird.value = !dateThird.value)}>
            <Icon name="heart" size={16} />{t.random.third}
          </button>
        )}

        <section class="q">
          <h3>{t.random.qWhat}</h3>
          <div class="chip-row">
            <button class={'chip' + (f.categories.length === 0 ? ' on' : '')} aria-pressed={f.categories.length === 0} onClick={() => set({ categories: [] })}>{t.random.all}</button>
            {cats.map((c) => (
              <button key={c.id} class={'chip' + (f.categories.includes(c.id) ? ' on' : '')} aria-pressed={f.categories.includes(c.id)} style={{ '--c': c.color }} onClick={() => set({ categories: toggleIn(f.categories, c.id) })}>
                {c.emoji} {c.name}
              </button>
            ))}
          </div>
        </section>
        <section class="q">
          <h3>{t.random.qPrice}</h3>
          <div class="chip-row">
            <button class={'chip' + (f.prices.length === 0 ? ' on' : '')} aria-pressed={f.prices.length === 0} onClick={() => set({ prices: [] })}>{t.random.indifferent}</button>
            {[1, 2, 3, 4].map((n) => (
              <button key={n} class={'chip' + (f.prices.includes(n) ? ' on' : '')} aria-pressed={f.prices.includes(n)} title={`${t.price.levels[n - 1]} (${t.price.hints[n - 1]})`} onClick={() => set({ prices: toggleIn(f.prices, n) })}>
                {priceLabel(n)}
              </button>
            ))}
          </div>
        </section>
        <section class="q">
          <h3>{t.random.qFar}</h3>
          <div class="chip-row">
            {DISTANCES.map((km) => (
              <button key={km ?? 'any'} class={'chip' + (f.maxKm === km ? ' on' : '')} aria-pressed={f.maxKm === km} onClick={() => setMaxKm(km)}>
                {km === null ? t.random.indifferent : t.random.upTo(km)}
              </button>
            ))}
          </div>
        </section>

        <section class="q">
          <h3>{t.random.qMood}</h3>
          <div class="chip-row" role="group" aria-label={t.random.qMood}>
            {availableMoods.value.map((m) => (
              <button key={m} class={'chip' + (activeMood.value === m ? ' on' : '')} aria-pressed={activeMood.value === m} onClick={() => pickMood(m)}>
                <Icon name={MOOD_ICON[m]} size={16} />{t.random.moods[m]}
              </button>
            ))}
          </div>
        </section>

        {otherActive && (
          <div class="muted other-note">
            {t.random.otherFilters} · <button class="link-btn" onClick={() => set({ text: '', tags: [], district: '' })}>{t.random.clearOther}</button>
          </div>
        )}

        <button class="more-btn" aria-expanded={more} aria-controls="draw-more" onClick={() => setMore(!more)}>
          {t.random.more}{moreCount > 0 && <span class="more-count">{moreCount}</span>}
          <Icon name="chevron" size={18} />
        </button>
        {more && (
          <div class="more" id="draw-more">
            <Modes />
            {dietTags.value.length > 0 && (
              <div class="chip-row" role="group" aria-label={t.filterPanel.diet}>
                {DIET.filter((d) => dietTags.value.includes(d.tag)).map((d) => (
                  <button key={d.tag} class={'chip' + (f.diet.includes(d.tag) ? ' on' : '')} aria-pressed={f.diet.includes(d.tag)} onClick={() => set({ diet: toggleIn(f.diet, d.tag) })}>{d.tag === 'vegan' && <Icon name="leaf" size={16} />}{d.label}</button>
                ))}
              </div>
            )}
            <div class="chip-row" role="group">
              {hasHours.value && <button class={'chip' + (f.openNow ? ' on' : '')} aria-pressed={f.openNow} title={t.filterPanel.openNowHint} onClick={() => set({ openNow: !f.openNow })}><Icon name="clock" size={16} />{t.filterPanel.openNow}</button>}
              <button class={'chip' + (weatherOn.value ? ' on' : '')} aria-pressed={weatherOn.value} title={t.random.weatherHint} onClick={() => (weatherOn.value = !weatherOn.value)}><Icon name="cloud-rain" size={16} />{t.random.weather}</button>
              {hasSeasons.value && <button class={'chip' + (seasonOn.value ? ' on' : '')} aria-pressed={seasonOn.value} title={t.random.seasonHint} onClick={() => (seasonOn.value = !seasonOn.value)}><Icon name="leaf" size={16} />{t.random.season}</button>}
            </div>
            {weatherOn.value && weatherLoading.value && !weather.value && <div class="muted">{t.random.weatherLoading}</div>}
            {hidden > 0 && (
              <div class="muted">{t.random.hiddenToday(hidden)} · <button class="link-btn" onClick={restoreHidden}>{t.random.restore}</button></div>
            )}
            <History />
          </div>
        )}
      </div>

      <div class="draw-cta">
        {pool.length === 0 && (
          <div class="hint empty-hint">
            {t.random.none}
            <button class="btn" onClick={clearDrawNarrowing}>{t.clearFilters}</button>
          </div>
        )}
        <div class="go-split">
          <button class="go" disabled={pool.length === 0 || locating} onClick={() => { if (startDraw() === 'nopair') showToast(t.random.noCombo, 'err'); }}>
            {locating ? t.locating : <><Icon name="dice" size={30} />{t.random.go}</>}
          </button>
          <button class="duel-btn" disabled={!canDuel.value || locating} onClick={() => { if (startDuel() === 'empty') showToast(t.random.none, 'err'); }}>
            <Icon name="heart" size={20} />{t.random.together}
          </button>
        </div>
        <div class="pool-line">
          {t.random.pool(pool.length)}
          {drawReasons.value.length > 0 && (
            <span class="pool-reasons">{drawReasons.value.map((r) => <span key={r} class="pool-reason"><Icon name={REASON_ICON[r] ?? 'sun'} size={14} />{t.random[('reason' + r[0].toUpperCase() + r.slice(1)) as 'reasonRain']}</span>)}</span>
          )}
        </div>
      </div>
    </div>
  );
}

import { Fragment } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Place } from '../types';
import { categories, groupIdx, navigate, route, showToast, userLocation } from '../state';
import { chooseLocation, closeReveal, drawPool, notToday, reveal, skipRoll, startDraw, type Reveal } from '../draw';
import { distanceTo } from '../lib/filter';
import { formatKm, haversineKm, walkMinutes } from '../lib/geo';
import { groupOf, membersOf, shortAddress } from '../lib/groups';
import { invite } from '../lib/invite';
import { googleComboLink, googleDriveLink } from '../lib/links';
import { priceLabel } from '../lib/price';
import { roundedRating } from '../lib/ratings';
import { t } from '../i18n';
import { Icon } from './Icon';
import { Mascot } from './Mascot';
import { PlacePhoto } from './PlacePhoto';
import { OpenMark, Stars } from './PlaceCard';

const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function Confetti({ colors }: { colors: string[] }) {
  const [on, setOn] = useState(!reduced());
  const bits = useMemo(
    () => Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2 + Math.random() * 0.4;
      const d = 90 + Math.random() * 130;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d - 60, r: Math.random() * 540 - 270, delay: Math.random() * 120, c: colors[i % colors.length], w: 6 + Math.random() * 5 };
    }),
    [],
  );
  useEffect(() => {
    const id = window.setTimeout(() => setOn(false), 1600);
    return () => clearTimeout(id);
  }, []);
  if (!on) return null;
  return (
    <div class="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <span key={i} style={{ '--x': b.x + 'px', '--y': b.y + 'px', '--r': b.r + 'deg', '--d': b.delay + 'ms', '--col': b.c, '--w': b.w + 'px' }} />
      ))}
    </div>
  );
}

/** The locations of a place's group as a radio list; picking one swaps the shown place. */
function LocationPicker({ place, pick }: { place: Place; pick: (p: Place) => void }) {
  const gi = groupIdx.value;
  const g = groupOf(gi, place);
  const loc = userLocation.value;
  const items = useMemo(() => {
    const ms = membersOf(gi, place).map((m) => ({ m, km: distanceTo(m, loc) }));
    return loc ? ms.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9)) : ms;
  }, [gi, place.group, loc]);
  if (!g) return null;
  return (
    <div class="loc-picker" role="radiogroup" aria-label={t.groups.pick(g.type)}>
      {items.map(({ m, km }) => (
        <button key={m.id} type="button" role="radio" aria-checked={m.id === place.id} class={'loc-opt' + (m.id === place.id ? ' on' : '')} onClick={() => pick(m)}>
          <span class="loc-name">{m.name}</span>
          <span class="loc-meta">{[shortAddress(m.address), m.district, km !== null ? formatKm(km) : ''].filter(Boolean).join(' · ')}</span>
          <OpenMark place={m} />
        </button>
      ))}
    </div>
  );
}

export function RevealCard({ place, compact, headingRef, noDetails, pick }: { place: Place; compact: boolean; headingRef?: preact.Ref<HTMLHeadingElement>; noDetails?: boolean; pick?: (p: Place) => void }) {
  const gi = groupIdx.value;
  const g = groupOf(gi, place);
  const cat = categories.value.find((c) => c.id === place.category);
  const km = distanceTo(place, userLocation.value);
  const meta = [cat?.name, place.district, km !== null ? formatKm(km) : '', place.price ? priceLabel(place.price) : ''].filter(Boolean).join(' · ');
  return (
    <article class={'reveal-card' + (compact ? ' compact' : '')} style={{ '--c': cat?.color ?? '#888' }}>
      <span class="pin-emoji xl">{g?.emoji ?? cat?.emoji ?? '📍'}</span>
      <h2 ref={headingRef} tabIndex={-1}>{g ? g.name : place.name}</h2>
      {g && !pick && <div class="group-sub"><span>{place.name === g.name ? shortAddress(place.address) : place.name}</span><span class="cat-chip count-chip">{t.groups.count(g.type, membersOf(gi, place).length)}</span></div>}
      <div class="card-meta">{meta}</div>
      {g && pick && !compact ? <LocationPicker place={place} pick={pick} /> : <OpenMark place={place} />}
      {place.description && <p class="reveal-desc">{place.description}</p>}
      {!compact && !noDetails && <PlacePhoto place={place} />}
      <Stars n={roundedRating(place)} />
      {!noDetails && <button class="link-btn" onClick={() => navigate('#/place/' + encodeURIComponent(place.id))}>{t.random.open}</button>}
    </article>
  );
}

/** "Idziemy!" (navigation) next to "Zaproś" (share the invitation). */
export function GoRow({ href, places }: { href: string; places: Place[] }) {
  return (
    <div class="go-row">
      <a class="btn primary big" href={href} target="_blank" rel="noopener"><Icon name="car" size={22} />{t.random.letsGo}</a>
      <button class="btn big invite-btn" onClick={() => invite(places, categories.value)}><Icon name="send" size={20} />{t.invite.button}</button>
    </div>
  );
}

function Inner({ r }: { r: Reveal }) {
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [flick, setFlick] = useState('');
  const sheetOpen = route.value.startsWith('#/place/') || route.value === '#/changes';
  const rolling = r.phase === 'rolling';
  const cat = categories.value.find((c) => c.id === r.places[0]?.category);
  const accent = cat?.color ?? '#D7263D';

  useEffect(() => { root.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!rolling && !sheetOpen) heading.current?.focus({ preventScroll: true });
  }, [rolling, sheetOpen, r.seq]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !/^#\/(place\/|changes)/.test(route.peek())) closeReveal(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  // flickering name slot while rolling
  useEffect(() => {
    if (!rolling) return;
    const gi = groupIdx.peek();
    const names = drawPool.peek().map((p) => groupOf(gi, p)?.name ?? p.name);
    if (!names.length) return;
    const tick = () => setFlick(names[Math.floor(Math.random() * names.length)]);
    tick();
    const id = window.setInterval(tick, 80);
    return () => clearInterval(id);
  }, [rolling, r.seq]);

  const again = () => {
    const res = startDraw();
    if (res !== 'ok') showToast(res === 'nopair' ? t.random.noCombo : t.random.none, 'err'); // the pool can be empty after "Byliśmy!" on a place with a break
  };
  const href = r.places.length > 1 ? googleComboLink(r.places) : googleDriveLink(r.places[0]);

  return (
    <div
      ref={root}
      class={'reveal' + (rolling ? ' rolling' : '')}
      style={{ '--c': accent }}
      role="dialog"
      aria-modal="true"
      aria-label={t.random.title}
      tabIndex={-1}
      onClick={rolling ? skipRoll : undefined}
      {...({ inert: sheetOpen } as object)}
    >
      <button class="icon-btn reveal-close" aria-label={t.place.close} onClick={(e) => { e.stopPropagation(); closeReveal(); }}><Icon name="close" /></button>
      {rolling ? (
        <div class="reveal-roll">
          <Mascot mood="rolling" size={180} />
          <div class="slot" aria-hidden="true">{flick}</div>
          <div class="muted">{t.random.skipHint}</div>
        </div>
      ) : (
        <>
          <div class="reveal-body">
            <div class="reveal-stage" key={r.seq}>
              <div class="reveal-mascot"><Mascot mood="happy" size={r.places.length > 2 ? 64 : 96} /></div>
              {r.note && <div class="hint">{r.note}</div>}
              <div class={'reveal-cards' + (r.places.length === 2 ? ' two' : r.places.length === 3 ? ' three' : '')}>
                {r.places.map((p, i) => (
                  <Fragment key={i}>
                    {i > 0 && <div class="leg"><Icon name="walk" size={18} />{t.random.walk(walkMinutes(haversineKm(r.places[i - 1], p)))}</div>}
                    <RevealCard place={p} compact={r.places.length > 1} headingRef={i === 0 ? heading : undefined} pick={r.places.length === 1 ? (m) => chooseLocation(i, m) : undefined} />
                  </Fragment>
                ))}
              </div>
              <Confetti colors={[accent, '#D7263D', '#F4B942']} />
            </div>
          </div>
          <div class="reveal-actions">
            <GoRow href={href} places={r.places} />
            <div class="reveal-row">
              <button class="btn" onClick={again}><Icon name="refresh" size={20} />{t.random.again}</button>
              <button class="btn" onClick={notToday}><Icon name="clock" size={20} />{t.random.notToday}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function DrawReveal() {
  const r = reveal.value;
  return r ? <Inner r={r} /> : null;
}

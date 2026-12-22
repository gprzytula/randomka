import { useEffect, useRef } from 'preact/hooks';
import type { Place } from '../types';
import { categories, route } from '../state';
import { beginSwipe, closeDuel, duel, restartDuel, rollDice, setMain, startSecond, undoVote, vote, type Duel as DuelState } from '../duel';
import { googleDriveLink } from '../lib/links';
import { t } from '../i18n';
import { Icon } from './Icon';
import { Mascot } from './Mascot';
import { Confetti, GoRow, RevealCard } from './DrawReveal';

const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const THRESHOLD = 90; // px of drag that decides
const FLY_MS = 200;

/** One person swiping through the cards: drag, buttons or arrow keys. */
function Swipe({ d, headingRef }: { d: DuelState; headingRef: preact.Ref<HTMLHeadingElement> }) {
  const order = d.order[d.person];
  const index = d.votes[d.person].length;
  const cur = order[index];
  const next = order[index + 1];
  const deck = useRef<HTMLDivElement>(null);
  const busy = useRef(false); // a fly-off is running
  const timer = useRef<number | undefined>(undefined);
  const drag = useRef<{ id: number; x0: number; lx: number; lt: number; v: number } | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const topCard = () => deck.current?.querySelector<HTMLElement>('.swipe-card.top') ?? null;
  const setDx = (el: HTMLElement | null, dx: number) => {
    if (!el) return;
    el.style.transform = `translateX(${dx}px) rotate(${Math.max(-18, Math.min(18, dx * 0.06))}deg)`;
    el.style.setProperty('--p', String(Math.max(-1, Math.min(1, dx / THRESHOLD))));
  };
  const reset = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.transform = '';
    el.style.removeProperty('--p');
  };

  const fly = (like: boolean) => {
    if (busy.current || !cur) return;
    busy.current = true;
    navigator.vibrate?.(12);
    const el = topCard();
    const done = () => { busy.current = false; vote(like); };
    if (!el || reduced()) return done();
    el.classList.remove('drag');
    setDx(el, (like ? 1 : -1) * window.innerWidth * 1.1);
    el.style.setProperty('--p', like ? '1' : '-1');
    timer.current = window.setTimeout(done, FLY_MS);
  };
  const flyRef = useRef(fly);
  flyRef.current = fly;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft') flyRef.current(false);
      else if (e.key === 'ArrowRight') flyRef.current(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const onDown = (e: PointerEvent) => {
    if (busy.current || drag.current || (e.pointerType === 'mouse' && e.button !== 0)) return; // ignore a second pointer
    drag.current = { id: e.pointerId, x0: e.clientX, lx: e.clientX, lt: e.timeStamp, v: 0 };
    deck.current?.setPointerCapture(e.pointerId);
    topCard()?.classList.add('drag');
  };
  const onMove = (e: PointerEvent) => {
    const g = drag.current;
    if (!g || e.pointerId !== g.id) return;
    const dt = e.timeStamp - g.lt;
    if (dt > 0) g.v = (e.clientX - g.lx) / dt; // px/ms over the last move
    g.lx = e.clientX;
    g.lt = e.timeStamp;
    setDx(topCard(), e.clientX - g.x0);
  };
  const onEnd = (e: PointerEvent, cancel: boolean) => {
    const g = drag.current;
    if (!g || e.pointerId !== g.id) return;
    drag.current = null;
    const el = topCard();
    el?.classList.remove('drag');
    const dx = e.clientX - g.x0;
    const v = e.timeStamp - g.lt > 80 ? 0 : g.v; // a pause before release is not a flick
    const flick = Math.abs(v) > 0.5 && Math.abs(dx) > 30 && Math.sign(v) === Math.sign(dx);
    if (!cancel && (Math.abs(dx) > THRESHOLD || flick)) fly(dx > 0);
    else reset(el);
  };

  const card = (p: Place, top: boolean) => (
    <div key={d.person + p.id} class={'swipe-card ' + (top ? 'top' : 'behind')} aria-hidden={top ? undefined : 'true'}>
      <RevealCard place={p} compact={false} noDetails />
      {top && <><span class="vote-stamp yes" aria-hidden="true">{t.duel.stampYes}</span><span class="vote-stamp no" aria-hidden="true">{t.duel.stampNo}</span></>}
    </div>
  );

  return (
    <>
      <div class="duel-head">
        <h2 ref={headingRef} tabIndex={-1}>{d.person === 0 ? t.duel.first : t.duel.second}</h2>
        <div class="steps" aria-hidden="true">
          {order.map((p, i) => <i key={p.id} class={i < index ? 'on' : i === index ? 'cur' : ''} />)}
        </div>
      </div>
      <div class="sr-only" aria-live="polite">{cur && t.duel.position(index + 1, order.length, cur.name)}</div>
      <div
        ref={deck}
        class="deck"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={(e) => onEnd(e, false)}
        onPointerCancel={(e) => onEnd(e, true)}
      >
        {next && card(next, false)}
        {cur && card(cur, true)}
      </div>
      <div class="vote-row">
        <button class="vote-btn no" onClick={() => fly(false)}><span class="vote-circle"><Icon name="close" size={30} /></span>{t.duel.no}</button>
        <button class="vote-btn yes" onClick={() => fly(true)}><span class="vote-circle"><Icon name="heart" size={30} /></span>{t.duel.yes}</button>
      </div>
      <button class="link-btn undo-link duel-undo" disabled={index === 0} onClick={() => !busy.current && undoVote()}><Icon name="undo" size={16} />{t.duel.undo}</button>
    </>
  );
}

function Result({ d, headingRef }: { d: DuelState; headingRef: preact.Ref<HTMLHeadingElement> }) {
  const main = d.main;
  const cat = categories.value.find((c) => c.id === main?.category);
  const again = <div class="reveal-row one"><button class="btn" onClick={restartDuel}><Icon name="refresh" size={20} />{main ? (d.cards.length === 5 ? t.duel.newSet : t.duel.again) : t.duel.again}</button></div>;
  if (!main) {
    return (
      <>
        <div class="reveal-body">
          <div class="reveal-stage">
            <div class="reveal-mascot"><Mascot mood="confused" size={120} /></div>
            <h2 class="duel-title" ref={headingRef} tabIndex={-1}>{t.duel.noMatch}</h2>
            <p class="duel-text">{d.liked.length ? t.duel.noMatchHint : t.duel.nothingLiked}</p>
          </div>
        </div>
        <div class="reveal-actions">
          {d.liked.length > 0 && <button class="btn primary big" onClick={rollDice}><Icon name="dice" size={24} />{t.duel.dice}</button>}
          {again}
        </div>
      </>
    );
  }
  return (
    <>
      <div class="reveal-body">
        <div class="reveal-stage" key={main.id}>
          <div class="reveal-mascot"><Mascot mood="happy" size={96} /></div>
          <h2 class="duel-title" ref={headingRef} tabIndex={-1}>{d.rolled ? t.duel.diceTitle : t.duel.match}</h2>
          <RevealCard place={main} compact={false} />
          {d.matches.length > 1 && (
            <div class="duel-matches">
              <div class="muted">{t.duel.matches(d.matches.length)}</div>
              <div class="chips tight">
                {d.matches.map((p) => {
                  const c = categories.value.find((x) => x.id === p.category);
                  return <button key={p.id} class={'chip' + (p.id === main.id ? ' on' : '')} style={{ '--c': c?.color ?? '#888' }} aria-pressed={p.id === main.id} onClick={() => setMain(p)}>{c?.emoji} {p.name}</button>;
                })}
              </div>
            </div>
          )}
          <Confetti colors={[cat?.color ?? '#D7263D', '#D7263D', '#F4B942']} />
        </div>
      </div>
      <div class="reveal-actions">
        <GoRow href={googleDriveLink(main)} places={[main]} />
        {again}
      </div>
    </>
  );
}

function Inner({ d }: { d: DuelState }) {
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sheetOpen = route.value.startsWith('#/place/') || route.value === '#/changes';
  const accent = categories.value.find((c) => c.id === d.main?.category)?.color ?? '#D7263D';

  useEffect(() => { root.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!sheetOpen) heading.current?.focus({ preventScroll: true });
  }, [d.phase, d.person, d.seq, sheetOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !/^#\/(place\/|changes)/.test(route.peek())) closeDuel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div ref={root} class="reveal duel" style={{ '--c': accent }} role="dialog" aria-modal="true" aria-label={t.duel.title} tabIndex={-1} {...({ inert: sheetOpen } as object)}>
      <button class="icon-btn reveal-close" aria-label={t.place.close} onClick={closeDuel}><Icon name="close" /></button>
      {d.phase === 'intro' && (
        <>
          <div class="reveal-body">
            <div class="reveal-stage">
              <div class="reveal-mascot"><Mascot mood="idle" size={120} /></div>
              <h2 class="duel-title" ref={heading} tabIndex={-1}>{t.duel.title}</h2>
              <p class="duel-text">{t.duel.intro(d.cards.length)}</p>
            </div>
          </div>
          <div class="reveal-actions"><button class="btn primary big" onClick={beginSwipe}>{t.duel.start}</button></div>
        </>
      )}
      {d.phase === 'swipe' && <Swipe d={d} headingRef={heading} />}
      {d.phase === 'handoff' && (
        <>
          <div class="reveal-body">
            <div class="reveal-stage">
              <div class="reveal-mascot"><Mascot mood="happy" size={120} /></div>
              <h2 class="duel-title" ref={heading} tabIndex={-1}>{t.duel.handoff}</h2>
              <p class="duel-text">{t.duel.handoffHint}</p>
            </div>
          </div>
          <div class="reveal-actions"><button class="btn primary big" onClick={startSecond}><Icon name="phone" size={22} />{t.duel.ready}</button></div>
        </>
      )}
      {d.phase === 'result' && <Result d={d} headingRef={heading} />}
    </div>
  );
}

export function DuelOverlay() {
  const d = duel.value;
  return d ? <Inner d={d} /> : null;
}

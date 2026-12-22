import { computed, effect, signal } from '@preact/signals';
import type { Place } from './types';
import { leaveOverlay, navigate, recordPick, route, showToast } from './state';
import { drawPool, pickOne } from './draw';
import { t } from './i18n';

export const DUEL_ROUTE = '#/random/duel';
const CARDS = 5;

export interface Duel {
  phase: 'intro' | 'swipe' | 'handoff' | 'result';
  person: 0 | 1;
  cards: Place[];
  /** Card order per person (the second sees them shuffled). */
  order: [Place[], Place[]];
  /** Votes per person, in that person's order (true = yes). Never shown before the result. */
  votes: [boolean[], boolean[]];
  /** Result: the shared yeses, the chosen place and everything either person liked. */
  matches: Place[];
  main: Place | null;
  liked: Place[];
  rolled: boolean;
  seq: number;
}
/** null = closed. */
export const duel = signal<Duel | null>(null);
export const canDuel = computed(() => drawPool.value.length >= 2);

const seenDuel = new Set<string>(); // shown in earlier duels of this session
let seq = 0;

const randomOf = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Up to five distinct places from the pool; places from earlier duels only when there are not enough others. */
function pickCards(): Place[] {
  const out: Place[] = [];
  const n = Math.min(CARDS, drawPool.value.length);
  for (const avoid of [[...seenDuel], []]) {
    while (out.length < n) {
      const p = pickOne([...avoid, ...out.map((c) => c.id)]);
      if (!p) break;
      out.push(p);
    }
  }
  return out;
}

/** Start a duel (or, from the result, a new round that skips the intro). */
export function startDuel(skipIntro = false): 'ok' | 'empty' {
  const cards = pickCards();
  if (cards.length < 2) return 'empty';
  cards.forEach((c) => seenDuel.add(c.id));
  let second = shuffle(cards);
  for (let i = 0; i < 6 && second.every((c, k) => c === cards[k]); i++) second = shuffle(cards);
  const first = !duel.peek();
  duel.value = { phase: skipIntro ? 'swipe' : 'intro', person: 0, cards, order: [cards, second], votes: [[], []], matches: [], main: null, liked: [], rolled: false, seq: ++seq };
  if (first && route.peek() !== DUEL_ROUTE) navigate(DUEL_ROUTE);
  return 'ok';
}

export function beginSwipe() {
  const d = duel.peek();
  if (d?.phase === 'intro') duel.value = { ...d, phase: 'swipe' };
}
export function startSecond() {
  const d = duel.peek();
  if (d?.phase === 'handoff') duel.value = { ...d, phase: 'swipe', person: 1 };
}

const withVotes = (d: Duel, v: boolean[]): Duel['votes'] => (d.person === 0 ? [v, d.votes[1]] : [d.votes[0], v]);

export function vote(like: boolean) {
  const d = duel.peek();
  if (!d || d.phase !== 'swipe') return;
  const v = d.votes[d.person];
  if (v.length >= d.cards.length) return;
  const next: Duel = { ...d, votes: withVotes(d, [...v, like]) };
  if (v.length + 1 < d.cards.length) duel.value = next;
  else if (d.person === 0) duel.value = { ...next, phase: 'handoff' };
  else finish(next);
}
/** Take back the last vote of the person who is swiping. */
export function undoVote() {
  const d = duel.peek();
  const v = d?.votes[d.person];
  if (d && d.phase === 'swipe' && v?.length) duel.value = { ...d, votes: withVotes(d, v.slice(0, -1)) };
}

function finish(d: Duel) {
  const likedBy = (p: 0 | 1) => new Set(d.order[p].filter((_, i) => d.votes[p][i]).map((c) => c.id));
  const a = likedBy(0), b = likedBy(1);
  const matches = d.cards.filter((c) => a.has(c.id) && b.has(c.id));
  const liked = d.cards.filter((c) => a.has(c.id) || b.has(c.id));
  const main = matches.length ? randomOf(matches) : null;
  if (main) recordPick([main]);
  duel.value = { ...d, phase: 'result', matches, liked, main };
}
/** No match: the die picks among everything either person liked. */
export function rollDice() {
  const d = duel.peek();
  if (!d || d.phase !== 'result' || d.main || !d.liked.length) return;
  const main = randomOf(d.liked);
  recordPick([main]);
  duel.value = { ...d, main, rolled: true };
}
export function setMain(p: Place) {
  const d = duel.peek();
  if (d?.phase === 'result') duel.value = { ...d, main: p };
}
export function restartDuel() {
  if (startDuel(true) === 'empty') {
    closeDuel();
    showToast(t.random.none, 'err');
  }
}

function clearDuel() {
  duel.value = null;
}
export function closeDuel() {
  if (!duel.peek()) return;
  if (route.peek() !== DUEL_ROUTE) return clearDuel();
  leaveOverlay('#/random'); // the route effect clears it once the route has left
  if (route.peek() !== DUEL_ROUTE) clearDuel(); // replaceState path
}

// Lives on #/random/duel (and under a place sheet opened from it). Any other route ends it;
// arriving on the route without a duel (reload) goes home.
effect(() => {
  const r = route.value;
  const open = duel.peek();
  if (r === DUEL_ROUTE) {
    if (!open) {
      history.replaceState(null, '', '#/random');
      route.value = '#/random';
    }
  } else if (open && !r.startsWith('#/place/')) clearDuel();
});

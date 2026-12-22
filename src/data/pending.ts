import { signal } from '@preact/signals';
import type { PlacesFile } from '../types';
import { applyOps, isReflected, type Op } from '../lib/changes';

const KEY = 'randomka.pending.v1';
const MAX_AGE_MS = 3 * 24 * 3600 * 1000;
/** Deploy + CDN delay: an applied entry is dropped once the file was downloaded this long after it. */
const APPLIED_GRACE_MS = 15 * 60 * 1000;

interface Entry {
  op: Op;
  at: number;
  ref?: string;
  summary?: string;
  /** When the issue for this entry was seen closed as applied; the entry only waits for the deploy now. */
  appliedAt?: number;
}

function read(): Entry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((e) => e && e.op && typeof e.at === 'number') : [];
  } catch {
    return [];
  }
}
function write(list: Entry[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
  pendingCount.value = list.length;
}

/** Number of submitted changes that have not shown up in places.json yet. */
export const pendingCount = signal<number>(read().length);

export function addPending(ops: Op[], ref?: string, summary?: string) {
  const at = Date.now();
  write([...read(), ...ops.map((op) => ({ op, at, ...(ref ? { ref, summary } : {}) }))]);
}

/** Entries still to be checked against GitHub: with a ref, not yet seen as applied. */
const polled = () => read().filter((e) => e.ref && e.appliedAt === undefined);

/** Distinct refs of pending entries (old entries without a ref are never checked). */
export function pendingRefs(): { ref: string; summary: string; at: number }[] {
  const m = new Map<string, { summary: string; at: number }>();
  for (const e of polled()) {
    if (!e.ref) continue;
    const cur = m.get(e.ref);
    if (!cur) m.set(e.ref, { summary: e.summary ?? '', at: e.at });
    else if (e.at < cur.at) cur.at = e.at;
  }
  return [...m].map(([ref, v]) => ({ ref, ...v }));
}
/** All ops that were submitted under `ref`. */
export function opsForRef(ref: string): Op[] {
  return read().filter((e) => e.ref === ref).map((e) => e.op);
}
export function oldestPendingAt(): number | null {
  const ts = polled().map((e) => e.at);
  return ts.length ? Math.min(...ts) : null;
}
export function newestPendingAt(): number | null {
  const ts = polled().map((e) => e.at);
  return ts.length ? Math.max(...ts) : null;
}
/** The issue for `ref` was closed as applied: remember when (once) and stop polling it. */
export function markApplied(ref: string) {
  const now = Date.now();
  let changed = false;
  const list = read().map((e) => {
    if (e.ref !== ref || e.appliedAt !== undefined) return e;
    changed = true;
    return { ...e, appliedAt: now };
  });
  if (changed) write(list);
}
export function removePendingRef(ref: string) {
  write(read().filter((e) => e.ref !== ref));
}

export function clearPending() {
  write([]);
}

/**
 * Drop entries already reflected in `file`, too old, or applied long before `fetchedAt` (the time the file
 * was downloaded: a change that was later reversed is never "reflected"), then re-apply the rest on top of it.
 */
export function applyPending(file: PlacesFile, fetchedAt = Date.now()): PlacesFile {
  const now = Date.now();
  const all = read();
  // Check each entry against the state left by the earlier ones: undoing a visit that is not published yet
  // looks "reflected" in `file`, and dropping only the undo would bring the visit back.
  let state = file;
  const keep = all.filter((e) => {
    const stale = now - e.at >= MAX_AGE_MS || (e.appliedAt !== undefined && e.appliedAt < fetchedAt - APPLIED_GRACE_MS);
    if (stale || isReflected(state, e.op)) return false;
    state = applyOps(state, [e.op]);
    return true;
  });
  if (keep.length !== all.length) write(keep);
  return state;
}

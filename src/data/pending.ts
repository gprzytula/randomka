import { signal } from '@preact/signals';
import type { PlacesFile } from '../types';
import { applyOps, isReflected, type Op } from '../lib/changes';

const KEY = 'randomka.pending.v1';
const MAX_AGE_MS = 3 * 24 * 3600 * 1000;

interface Entry {
  op: Op;
  at: number;
  ref?: string;
  summary?: string;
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

/** Distinct refs of pending entries (old entries without a ref are never checked). */
export function pendingRefs(): { ref: string; summary: string; at: number }[] {
  const m = new Map<string, { summary: string; at: number }>();
  for (const e of read()) {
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
  const ts = read().filter((e) => e.ref).map((e) => e.at);
  return ts.length ? Math.min(...ts) : null;
}
export function newestPendingAt(): number | null {
  const ts = read().filter((e) => e.ref).map((e) => e.at);
  return ts.length ? Math.max(...ts) : null;
}
export function removePendingRef(ref: string) {
  write(read().filter((e) => e.ref !== ref));
}

export function clearPending() {
  write([]);
}

/** Drop entries already reflected in `file` or too old, then re-apply the rest on top of it. */
export function applyPending(file: PlacesFile): PlacesFile {
  const now = Date.now();
  const all = read();
  const keep = all.filter((e) => now - e.at < MAX_AGE_MS && !isReflected(file, e.op));
  if (keep.length !== all.length) write(keep);
  return keep.length ? applyOps(file, keep.map((e) => e.op)) : file;
}

import type { Place, PlaceGroup } from '../types';
import { restingUntil } from './revisit';

/** Groups that are really in use: defined, and shared by at least 2 current places. */
export interface GroupIndex {
  defs: Map<string, PlaceGroup>;
  members: Map<string, Place[]>;
}

export function buildGroups(places: Place[], groups: PlaceGroup[] = []): GroupIndex {
  const defs = new Map(groups.map((g) => [g.id, g]));
  const all = new Map<string, Place[]>();
  for (const p of places) if (p.group && defs.has(p.group)) all.set(p.group, [...(all.get(p.group) ?? []), p]);
  const members = new Map([...all].filter(([, ps]) => ps.length >= 2));
  return { defs, members };
}

/** The place's group when it is effective, else null (the place acts as ungrouped). */
export const groupOf = (gi: GroupIndex, p: Place): PlaceGroup | null => (p.group && gi.members.has(p.group) ? gi.defs.get(p.group)! : null);
/** All locations of the place's group, itself included; just the place when ungrouped. */
export const membersOf = (gi: GroupIndex, p: Place): Place[] => (groupOf(gi, p) ? gi.members.get(p.group!)! : [p]);
/** Same key = same draw slot. */
export const groupKey = (gi: GroupIndex, p: Place): string => (groupOf(gi, p) ? p.group! : p.id);
/** The ids plus the ids of everything in the same groups. */
export function expandIds(gi: GroupIndex, ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  if (!gi.members.size) return out;
  for (const ps of gi.members.values()) if (ps.some((p) => out.has(p.id))) for (const p of ps) out.add(p.id);
  return out;
}
/** Visits of the whole group, newest first (just the place's own for an ungrouped one). */
export const groupVisits = (gi: GroupIndex, p: Place): string[] =>
  groupOf(gi, p) ? membersOf(gi, p).flatMap((m) => m.visits).sort().reverse() : p.visits;
/** Latest end of a break among the members; null when none is resting. */
export function groupRestingUntil(gi: GroupIndex, p: Place, now: Date = new Date()): Date | null {
  let out: Date | null = null;
  for (const m of membersOf(gi, p)) {
    const r = restingUntil(m, now);
    if (r && (!out || r > out)) out = r;
  }
  return out;
}
/** Address without the postcode and city, for lists of locations. */
export const shortAddress = (a?: string) => (a ?? '').replace(/,?\s*\d{2}-\d{3}\s+[^,]+$/, '').replace(/,\s*Warszawa$/i, '').trim();

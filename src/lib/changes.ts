import type { PersonRating, Place, PlacesFile } from '../types';

/** Change operations carried by a randomka issue. Same semantics as the server-side Action. */
export type Op =
  | { op: 'add-place'; place: Place }
  | { op: 'update-place'; id: string; set?: Partial<Place>; unset?: string[] }
  | { op: 'delete-place'; id: string }
  | { op: 'rate'; id: string; who: string; rating: PersonRating | null }
  | { op: 'set-categories'; categories: PlacesFile['categories'] }
  | { op: 'set-modes'; modes: NonNullable<PlacesFile['modes']> };

const NOT_UPDATABLE = new Set(['id', 'addedAt', 'ratings']);
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Operations that turn `before` into `after`. Ratings changes become `rate` ops. */
export function diffToOps(before: PlacesFile, after: PlacesFile): Op[] {
  const ops: Op[] = [];
  if (!eq(before.categories, after.categories)) ops.push({ op: 'set-categories', categories: after.categories });
  if (!eq(before.modes, after.modes) && after.modes) ops.push({ op: 'set-modes', modes: after.modes });

  const beforeById = new Map(before.places.map((p) => [p.id, p]));
  const afterIds = new Set(after.places.map((p) => p.id));
  for (const p of after.places) {
    const b = beforeById.get(p.id);
    if (!b) {
      ops.push({ op: 'add-place', place: p });
      continue;
    }
    if (eq(b, p)) continue;
    const set: Record<string, unknown> = {};
    const unset: string[] = [];
    const keys = new Set([...Object.keys(b), ...Object.keys(p)]);
    for (const k of keys) {
      if (NOT_UPDATABLE.has(k)) continue;
      const nv = (p as unknown as Record<string, unknown>)[k];
      const ov = (b as unknown as Record<string, unknown>)[k];
      if (nv === undefined) {
        if (ov !== undefined) unset.push(k);
      } else if (!eq(ov, nv)) set[k] = nv;
    }
    if (Object.keys(set).length || unset.length) {
      ops.push({ op: 'update-place', id: p.id, ...(Object.keys(set).length ? { set: set as Partial<Place> } : {}), ...(unset.length ? { unset } : {}) });
    }
    const br = b.ratings ?? {};
    const ar = p.ratings ?? {};
    for (const who of new Set([...Object.keys(br), ...Object.keys(ar)])) {
      if (eq(br[who], ar[who])) continue;
      ops.push({ op: 'rate', id: p.id, who, rating: ar[who] ?? null });
    }
  }
  for (const b of before.places) if (!afterIds.has(b.id)) ops.push({ op: 'delete-place', id: b.id });
  return ops;
}

/** Apply ops to a file (returns a new object). Idempotent; ops that don't apply are skipped. */
export function applyOps(file: PlacesFile, ops: Op[]): PlacesFile {
  let f: PlacesFile = { ...file, places: [...file.places] };
  for (const o of ops) {
    switch (o.op) {
      case 'add-place':
        if (!f.places.some((p) => p.id === o.place.id)) f.places.push(o.place);
        break;
      case 'delete-place':
        f.places = f.places.filter((p) => p.id !== o.id);
        break;
      case 'update-place':
        f.places = f.places.map((p) => {
          if (p.id !== o.id) return p;
          const n: Record<string, unknown> = { ...p, ...(o.set ?? {}) };
          for (const k of o.unset ?? []) if (!NOT_UPDATABLE.has(k)) delete n[k];
          return n as unknown as Place;
        });
        break;
      case 'rate':
        f.places = f.places.map((p) => {
          if (p.id !== o.id) return p;
          const r = { ...(p.ratings ?? {}) };
          if (o.rating) r[o.who] = o.rating;
          else delete r[o.who];
          const n = { ...p };
          if (Object.keys(r).length) n.ratings = r;
          else delete n.ratings;
          return n;
        });
        break;
      case 'set-categories':
        f = { ...f, categories: o.categories };
        break;
      case 'set-modes':
        f = { ...f, modes: o.modes };
        break;
    }
  }
  return f;
}

/** True when `file` already contains the effect of `o` (so a pending copy can be dropped). */
export function isReflected(file: PlacesFile, o: Op): boolean {
  const find = (id: string) => file.places.find((p) => p.id === id);
  switch (o.op) {
    case 'add-place':
      return !!find(o.place.id);
    case 'delete-place':
      return !find(o.id);
    case 'update-place': {
      const p = find(o.id) as unknown as Record<string, unknown> | undefined;
      if (!p) return true; // place gone: nothing left to show
      return Object.entries(o.set ?? {}).every(([k, v]) => eq(p[k], v)) && (o.unset ?? []).every((k) => p[k] === undefined);
    }
    case 'rate': {
      const p = find(o.id);
      if (!p) return true;
      return eq(p.ratings?.[o.who] ?? null, o.rating);
    }
    case 'set-categories':
      return eq(file.categories, o.categories);
    case 'set-modes':
      return eq(file.modes, o.modes);
  }
}

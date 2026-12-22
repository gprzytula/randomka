import type { PersonRating, Place, PlacesFile } from '../types';

/** Change operations carried by a randomka issue. Same semantics as the server-side Action. */
export type Op =
  | { op: 'add-place'; place: Place }
  | { op: 'update-place'; id: string; set?: Partial<Place>; unset?: string[] }
  | { op: 'delete-place'; id: string }
  | { op: 'rate'; id: string; who: string; rating: PersonRating | null }
  | { op: 'visit'; id: string; date: string; remove?: true }
  | { op: 'set-categories'; categories: PlacesFile['categories'] }
  | { op: 'set-modes'; modes: NonNullable<PlacesFile['modes']> };

const NOT_UPDATABLE = new Set(['id', 'addedAt', 'ratings']);
/** Never diffed into update-place: visits and ratings have their own per-item ops, `rating` is gone. */
const NOT_DIFFED = new Set([...NOT_UPDATABLE, 'visits', 'rating', 'photo', 'group']);
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const newestFirst = (xs: Iterable<string>) => [...new Set(xs)].sort().reverse();

/** Per-item ops (visits, ratings) for a place that exists on both sides. */
function itemOps(b: Place, p: Place): Op[] {
  const ops: Op[] = [];
  const bv = new Set(b.visits ?? []);
  const av = new Set(p.visits ?? []);
  for (const d of newestFirst(av)) if (!bv.has(d)) ops.push({ op: 'visit', id: p.id, date: d });
  for (const d of newestFirst(bv)) if (!av.has(d)) ops.push({ op: 'visit', id: p.id, date: d, remove: true });
  const br = b.ratings ?? {};
  const ar = p.ratings ?? {};
  for (const who of new Set([...Object.keys(br), ...Object.keys(ar)])) {
    if (eq(br[who], ar[who])) continue;
    ops.push({ op: 'rate', id: p.id, who, rating: ar[who] ?? null });
  }
  return ops;
}

/** Operations that turn `before` into `after`. Visits and ratings changes become per-item ops. */
export function diffToOps(before: PlacesFile, after: PlacesFile): Op[] {
  const afterCatIds = new Set(after.categories.map((c) => c.id));
  const catsRemoved = before.categories.some((c) => !afterCatIds.has(c.id));
  const catOps: Op[] = [];
  if (!eq(before.categories, after.categories)) catOps.push({ op: 'set-categories', categories: after.categories });
  const modeOps: Op[] = [];
  if (!eq(before.modes, after.modes) && after.modes) modeOps.push({ op: 'set-modes', modes: after.modes });

  const ops: Op[] = catsRemoved ? [] : [...catOps, ...modeOps];
  const beforeById = new Map(before.places.map((p) => [p.id, p]));
  const afterIds = new Set(after.places.map((p) => p.id));
  for (const p of after.places) {
    const b = beforeById.get(p.id);
    if (!b) {
      // the server rejects unknown fields and starts every new place without visits/ratings
      const { ratings, visits, ...rest } = p as Place & { rating?: unknown };
      delete (rest as { rating?: unknown }).rating;
      delete (rest as { photo?: unknown }).photo; // hand-maintained, the server rejects it
      delete (rest as { group?: unknown }).group;
      ops.push({ op: 'add-place', place: { ...rest, visits: [] } as Place });
      for (const d of newestFirst(visits ?? [])) ops.push({ op: 'visit', id: p.id, date: d });
      for (const [who, r] of Object.entries(ratings ?? {})) ops.push({ op: 'rate', id: p.id, who, rating: r });
      continue;
    }
    if (eq(b, p)) continue;
    const set: Record<string, unknown> = {};
    const unset: string[] = [];
    const keys = new Set([...Object.keys(b), ...Object.keys(p)]);
    for (const k of keys) {
      if (NOT_DIFFED.has(k)) continue;
      const nv = (p as unknown as Record<string, unknown>)[k];
      const ov = (b as unknown as Record<string, unknown>)[k];
      if (nv === undefined) {
        if (ov !== undefined) unset.push(k);
      } else if (!eq(ov, nv)) set[k] = nv;
    }
    if (Object.keys(set).length || unset.length) {
      ops.push({ op: 'update-place', id: p.id, ...(Object.keys(set).length ? { set: set as Partial<Place> } : {}), ...(unset.length ? { unset } : {}) });
    }
    ops.push(...itemOps(b, p));
  }
  for (const b of before.places) if (!afterIds.has(b.id)) ops.push({ op: 'delete-place', id: b.id });
  if (catsRemoved) ops.push(...modeOps, ...catOps);
  return ops;
}

/** Apply ops to a file (returns a new object, never mutates `file`). Idempotent; ops that don't apply are skipped. */
export function applyOps(file: PlacesFile, ops: Op[]): PlacesFile {
  let f: PlacesFile = { ...file, places: [...file.places] };
  for (const o of ops) {
    switch (o.op) {
      case 'add-place':
        if (!f.places.some((p) => p.id === o.place.id)) f.places.push(structuredClone(o.place));
        break;
      case 'delete-place':
        f.places = f.places.filter((p) => p.id !== o.id);
        break;
      case 'update-place':
        f.places = f.places.map((p) => {
          if (p.id !== o.id) return p;
          const n: Record<string, unknown> = { ...p, ...(o.set ?? {}) };
          if (o.set && 'visits' in o.set) n.visits = newestFirst((o.set.visits as string[] | undefined) ?? []); // old stored ops
          for (const k of o.unset ?? []) if (!NOT_UPDATABLE.has(k)) delete n[k];
          return n as unknown as Place;
        });
        break;
      case 'rate':
        f.places = f.places.map((p) => {
          if (p.id !== o.id) return p;
          const r = Object.fromEntries(Object.entries(p.ratings ?? {}).filter(([k]) => k !== o.who));
          if (o.rating) Object.defineProperty(r, o.who, { value: o.rating, enumerable: true, writable: true, configurable: true });
          const n = { ...p };
          if (Object.keys(r).length) n.ratings = r;
          else delete n.ratings;
          return n;
        });
        break;
      case 'visit':
        f.places = f.places.map((p) => {
          if (p.id !== o.id) return p;
          const has = (p.visits ?? []).includes(o.date);
          if (has !== !!o.remove) return p; // already in the wanted state
          const visits = o.remove ? p.visits.filter((d) => d !== o.date) : newestFirst([...(p.visits ?? []), o.date]);
          return { ...p, visits };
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
    case 'visit': {
      const p = find(o.id);
      if (!p) return true;
      return (p.visits ?? []).includes(o.date) !== !!o.remove;
    }
    case 'set-categories':
      return eq(file.categories, o.categories);
    case 'set-modes':
      return eq(file.modes, o.modes);
  }
}

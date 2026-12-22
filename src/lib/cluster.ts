import type { Place } from '../types';

/**
 * Hierarchical map clustering. Pure: no maplibre, no DOM. Works in Web Mercator world pixels
 * (512 px tiles, so the world is 512 * 2^z wide at zoom z). Levels are strictly nested: every node of
 * level z is a union of nodes of level z + 1, and level 17 has only singles.
 */
export interface CNode {
  id: string;
  lng: number;
  lat: number;
  places: Place[];
}

export interface ClusterIndex {
  nodesAt(level: number): CNode[];
  nodeOf(level: number, placeId: string): CNode | undefined;
  /** First level at which the members of a node no longer sit in one node. */
  splitLevel(node: CNode): number;
  /** Display coordinates of a place (fanned out when it sits on top of others). */
  pos(placeId: string): [number, number];
}

export const MIN_LEVEL = 8;
export const MAX_LEVEL = 17;
export const RADIUS = 36; // px
export const FAN_GAP = 44; // px between neighbours of a fanned-out group at MAX_LEVEL
const TILE = 512;

const mx = (lng: number) => (lng + 180) / 360;
const my = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const lngOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => {
  const n = Math.PI - 2 * Math.PI * y;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

interface W { x: number; y: number; places: Place[] }

export function buildClusters(places: Place[]): ClusterIndex {
  const ps = [...places].sort(byId);
  const pts = ps.map((p) => ({ p, x: mx(p.lng), y: my(p.lat) }));

  // groups of places within RADIUS px of each other at MAX_LEVEL get display coordinates on a ring
  const size17 = TILE * 2 ** MAX_LEVEL;
  const par = pts.map((_, i) => i);
  const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++)
      if (Math.hypot((pts[i].x - pts[j].x) * size17, (pts[i].y - pts[j].y) * size17) <= RADIUS) par[find(j)] = find(i);
  const groups = new Map<number, number[]>();
  pts.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  const display = new Map<string, [number, number]>();
  for (const g of groups.values()) {
    if (g.length === 1) {
      display.set(pts[g[0]].p.id, [pts[g[0]].p.lng, pts[g[0]].p.lat]);
      continue;
    }
    const cx = g.reduce((s, i) => s + pts[i].x, 0) / g.length;
    const cy = g.reduce((s, i) => s + pts[i].y, 0) / g.length;
    const r = FAN_GAP / 2 / Math.sin(Math.PI / g.length) / size17;
    g.forEach((i, k) => {
      const a = -Math.PI / 2 + (2 * Math.PI * k) / g.length;
      display.set(pts[i].p.id, [lngOf(cx + r * Math.cos(a)), latOf(cy + r * Math.sin(a))]);
    });
  }

  const levels: CNode[][] = [];
  const owner: Map<string, CNode>[] = [];
  const finish = (ws: W[], level: number) => {
    const m = new Map<string, CNode>();
    levels[level] = ws.map((w) => {
      const sorted = [...w.places].sort(byId);
      const single = sorted.length === 1;
      const [lng, lat] = single ? display.get(sorted[0].id)! : [lngOf(w.x), latOf(w.y)];
      const n: CNode = { id: single ? sorted[0].id : 'c:' + sorted.map((p) => p.id).join(','), lng, lat, places: sorted };
      for (const p of sorted) m.set(p.id, n);
      return n;
    });
    owner[level] = m;
  };

  let cur: W[] = pts.map((q) => ({ x: q.x, y: q.y, places: [q.p] }));
  finish(cur, MAX_LEVEL);
  for (let z = MAX_LEVEL - 1; z >= MIN_LEVEL; z--) {
    const size = TILE * 2 ** z;
    const out: W[] = [];
    for (const w of cur) {
      const o = out.find((c) => Math.hypot((c.x - w.x) * size, (c.y - w.y) * size) <= RADIUS);
      if (o) {
        const a = o.places.length;
        const b = w.places.length;
        o.x = (o.x * a + w.x * b) / (a + b);
        o.y = (o.y * a + w.y * b) / (a + b);
        o.places = o.places.concat(w.places);
      } else out.push({ x: w.x, y: w.y, places: [...w.places] });
    }
    cur = out;
    finish(cur, z);
  }

  const clamp = (l: number) => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(l)));
  return {
    nodesAt: (level) => levels[clamp(level)],
    nodeOf: (level, id) => owner[clamp(level)].get(id),
    splitLevel(node) {
      for (let l = MIN_LEVEL; l <= MAX_LEVEL; l++) {
        const first = owner[l].get(node.places[0].id);
        if (node.places.some((p) => owner[l].get(p.id) !== first)) return l;
      }
      return MAX_LEVEL;
    },
    pos: (id) => display.get(id) ?? [0, 0],
  };
}

#!/usr/bin/env node
// Warsaw metro (M1, M2), SKM (S1, S2, S3, S4, S40) and two train corridors from OpenStreetMap (Overpass)
// -> public/data/transit.json, the data of the optional "Metro & rail" map overlay.
//
// Usage:  node scripts/fetch-transit.mjs        (or: npm run transit)
//
// One OSM direction per line is used for the geometry (the opposite one would only double the track) and for
// the station list; the other direction is fetched to cross-check the station-name sets (differences are printed).
// The KM trains Ursus..Wschodnia (R1) and Zachodnia..Wschodnia (RE1) share the SKM corridor, so they get no line of
// their own: the clipped geometry is only checked to lie within 100 m of the SKM track, and their stations are
// marked "KM" in `lines`.
// Validation (relation missing, gap > 300 m, wrong station counts) exits non-zero WITHOUT touching the old file.
// Plain Node >= 20 ESM, built-in fetch only. Data © OpenStreetMap contributors (ODbL).

import { writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'data', 'transit.json');
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const UA = 'randomka-transit/1.0 (personal project; occasional line geometry lookup)';

const SIMPLIFY_M = 10; // Douglas-Peucker tolerance
const DEDUPE_M = 12; // an edge of a later line this close to an earlier line is not drawn again
const MAX_GAP_M = 300;

// [mode, ref, relation used, opposite direction (cross-check only)]. Ids from OSM (route=subway / light_rail / train).
const LINES = [
  ['metro', 'M1', 4236800, 4236801], // Młociny => Kabaty
  ['metro', 'M2', 4232533, 4232534], // Bródno -> Bemowo
  ['skm', 'S1', 6747861, 6747862], // Pruszków => Otwock
  ['skm', 'S2', 77728, 2569256], // Sulejówek Miłosna => Lotnisko Chopina
  ['skm', 'S3', 6931732, 15328677], // Lotnisko Chopina => Legionowo
  ['skm', 'S4', 15538905, 15538907], // Zegrze Południowe => Piaseczno
  ['skm', 'S40', 15538906, 15538908], // Radzymin => Warszawa Gdańska => Piaseczno
];
// Trains (Koleje Mazowieckie), clipped to a stop range by position along the stitched geometry:
//  (a) R1 Skierniewice => Warszawa Wschodnia: Ursus -> Włochy -> Zachodnia -> Ochota -> Śródmieście -> Powiśle -> Stadion -> Wschodnia
//      (suburban tracks via Warszawa Śródmieście); 13248899 is the opposite direction.
//  (b) RE1 Warszawa Wschodnia => Skierniewice: Wschodnia -> Centralna -> Zachodnia on the long-distance tracks;
//      17718470 is the opposite direction (RE1 Skierniewice => Wschodnia).
const RAIL = [
  { ref: 'R1', id: 13248898, other: 13248899, from: 'Warszawa Ursus', to: 'Warszawa Wschodnia' },
  { ref: 'RE1', id: 13249295, other: 17718470, from: 'Warszawa Zachodnia', to: 'Warszawa Wschodnia' },
];
const COUNTS = { M1: (n) => n === 21, M2: (n) => n >= 18 };
const STOP_ROLES = new Set(['stop', 'stop_entry_only', 'stop_exit_only']);

const die = (m) => {
  process.stderr.write('error: ' + m + '\n');
  process.exit(1);
};
const log = (m) => process.stdout.write(m + '\n');

// ---------- geometry helpers (all in metres on a local plane) ----------
const LAT0 = 52.2;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const KY = 110574;
const toM = (p) => [p.lon * KX, p.lat * KY];
const dist = (a, b) => Math.hypot((a.lon - b.lon) * KX, (a.lat - b.lat) * KY);
const keyOf = (p) => p.lat.toFixed(6) + ',' + p.lon.toFixed(6);
const lenOf = (c) => c.reduce((s, p, i) => (i ? s + dist(c[i - 1], p) : 0), 0);

/** Position of p along chain c: segment index + fraction, plus the distance to the line. */
function locate(c, p) {
  const [px, py] = toM(p);
  let best = { pos: 0, d: Infinity };
  for (let i = 0; i + 1 < c.length; i++) {
    const [ax, ay] = toM(c[i]);
    const [bx, by] = toM(c[i + 1]);
    const vx = bx - ax, vy = by - ay;
    const l2 = vx * vx + vy * vy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
    const d = Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
    if (d < best.d) best = { pos: i + t, d };
  }
  return best;
}
function slice(c, p0, p1) {
  const at = (pos) => {
    const i = Math.min(Math.floor(pos), c.length - 2), t = pos - i;
    return { lat: c[i].lat + (c[i + 1].lat - c[i].lat) * t, lon: c[i].lon + (c[i + 1].lon - c[i].lon) * t };
  };
  const a = Math.min(p0, p1), b = Math.max(p0, p1);
  const out = [at(a)];
  for (let i = Math.floor(a) + 1; i <= Math.ceil(b) - 1; i++) out.push(c[i]);
  out.push(at(b));
  return out;
}

/** Stitch ways (arrays of {lat,lon}) into chains by exact end-point matches. */
function stitch(segs) {
  const used = segs.map(() => false);
  const chains = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let c = [...segs[i]];
    for (let go = true; go; ) {
      go = false;
      for (let k = 0; k < segs.length; k++) {
        if (used[k]) continue;
        const s = segs[k], end = keyOf(c[c.length - 1]), st = keyOf(c[0]);
        if (keyOf(s[0]) === end) c = c.concat(s.slice(1));
        else if (keyOf(s[s.length - 1]) === end) c = c.concat([...s].reverse().slice(1));
        else if (keyOf(s[s.length - 1]) === st) c = s.concat(c.slice(1));
        else if (keyOf(s[0]) === st) c = [...s].reverse().concat(c.slice(1));
        else continue;
        used[k] = true;
        go = true;
        break;
      }
    }
    chains.push(c);
  }
  return chains;
}
/** Join leftover chains end to end (nearest end points first); a gap over MAX_GAP_M is fatal. */
function joinChains(chains, label) {
  chains = chains.map((c) => [...c]);
  while (chains.length > 1) {
    let best = null;
    for (let i = 0; i < chains.length; i++)
      for (let j = 0; j < chains.length; j++) {
        if (i === j) continue;
        for (const [ri, rj] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
          // ri: reverse i before, rj: reverse j before => connect end of i to start of j
          const ei = ri ? chains[i][0] : chains[i][chains[i].length - 1];
          const sj = rj ? chains[j][chains[j].length - 1] : chains[j][0];
          const d = dist(ei, sj);
          if (!best || d < best.d) best = { d, i, j, ri, rj };
        }
      }
    if (best.d > MAX_GAP_M) throw new Error(`${label}: gap of ${Math.round(best.d)} m between track pieces`);
    const a = best.ri ? [...chains[best.i]].reverse() : chains[best.i];
    const b = best.rj ? [...chains[best.j]].reverse() : chains[best.j];
    const joined = a.concat(best.d < 1 ? b.slice(1) : b);
    chains = chains.filter((_, k) => k !== best.i && k !== best.j);
    chains.push(joined);
  }
  return chains[0];
}

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const P = pts.map(toM);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let md = 0, mi = -1;
    const [ax, ay] = P[a], [bx, by] = P[b];
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
    for (let i = a + 1; i < b; i++) {
      const t = l2 ? Math.max(0, Math.min(1, ((P[i][0] - ax) * vx + (P[i][1] - ay) * vy) / l2)) : 0;
      const d = Math.hypot(P[i][0] - (ax + t * vx), P[i][1] - (ay + t * vy));
      if (d > md) (md = d), (mi = i);
    }
    if (mi >= 0 && md > tol) {
      keep[mi] = 1;
      stack.push([a, mi], [mi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Spatial index of already drawn track (sampled every ~4 m) to skip edges of later lines that lie on it. */
class Drawn {
  constructor() {
    this.cells = new Map();
  }
  cell(x, y) {
    return Math.floor(x / 25) + ',' + Math.floor(y / 25);
  }
  addPoint(p) {
    const [x, y] = toM(p);
    const k = this.cell(x, y);
    (this.cells.get(k) ?? this.cells.set(k, []).get(k)).push([x, y]);
  }
  addRun(run) {
    for (let i = 0; i + 1 < run.length; i++) {
      const n = Math.max(1, Math.ceil(dist(run[i], run[i + 1]) / 4));
      for (let s = 0; s <= n; s++) this.addPoint({ lat: run[i].lat + ((run[i + 1].lat - run[i].lat) * s) / n, lon: run[i].lon + ((run[i + 1].lon - run[i].lon) * s) / n });
    }
  }
  near(p) {
    const [x, y] = toM(p);
    const cx = Math.floor(x / 25), cy = Math.floor(y / 25);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const q of this.cells.get(cx + i + ',' + (cy + j)) ?? []) if (Math.hypot(q[0] - x, q[1] - y) <= DEDUPE_M) return true;
    return false;
  }
}
/** Split a chain into runs of edges not yet drawn. */
function novelRuns(chain, drawn) {
  const runs = [];
  let cur = null;
  for (let i = 0; i + 1 < chain.length; i++) {
    const a = chain[i], b = chain[i + 1];
    const mid = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
    const covered = drawn.near(a) && drawn.near(b) && drawn.near(mid);
    if (covered) cur = null;
    else {
      if (!cur) runs.push((cur = [a]));
      cur.push(b);
    }
  }
  return runs;
}

// ---------- Overpass ----------
async function overpass(query) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const url of ENDPOINTS) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query) });
        const txt = await r.text();
        if (!r.ok) throw new Error(`${url} HTTP ${r.status}`);
        return JSON.parse(txt);
      } catch (e) {
        last = e;
      }
    }
    await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
  }
  throw last;
}

const stopName = (n) => (n?.tags?.name ?? '').replace(/\s+peron\s*\d+.*$/i, '').trim();
const stripWarszawa = (n) => (/^Warszawa\s+\S/.test(n) ? n.replace(/^Warszawa\s+/, '') : n);
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

async function main() {
  const ids = [...LINES.flatMap((l) => [l[2], l[3]]), ...RAIL.flatMap((r) => [r.id, r.other])];
  const data = await overpass(`[out:json][timeout:180];rel(id:${ids.join(',')})->.r;.r out geom;node(r.r);out body;`);
  const rels = new Map(), nodes = new Map();
  for (const e of data.elements) (e.type === 'relation' ? rels : nodes).set(e.id, e);
  for (const id of ids) if (!rels.has(id)) die('relation missing: ' + id);

  /** stops of a relation, in order: [{name, lat, lon}] */
  const stopsOf = (rel) =>
    rel.members
      .filter((m) => m.type === 'node' && STOP_ROLES.has(m.role))
      .map((m) => ({ name: stopName(nodes.get(m.ref)), lat: m.lat ?? nodes.get(m.ref)?.lat, lon: m.lon ?? nodes.get(m.ref)?.lon }))
      .filter((s) => {
        if (!s.name || s.lat == null) log(`  warning: unnamed stop in relation ${rel.id}`);
        return s.name && s.lat != null;
      });
  const chainsOf = (rel) => stitch(rel.members.filter((m) => m.type === 'way' && m.role === '' && m.geometry).map((m) => m.geometry));
  const diff = (label, a, b) => {
    const nn = (n) => n.toLowerCase().replace(/[-\s]+/g, " ");
    const A = new Set(a.map(nn)), B = new Set(b.map(nn));
    const x = [...A].filter((n) => !B.has(n)), y = [...B].filter((n) => !A.has(n));
    if (x.length || y.length) log(`  DIFFERENCE ${label}: only in used direction [${x.join(', ')}], only in other [${y.join(', ')}]`);
  };

  const drawn = new Drawn();
  const lineFeatures = [];
  const stations = []; // {name, mode, ref, lat, lon}
  const report = {};
  const skmChains = [];
  const addLine = (mode, ref, chain) => {
    // leftovers shorter than 150 m are junction artefacts of the de-duplication
    const runs = novelRuns(chain, mode === 'metro' ? new Drawn() : drawn).filter((r) => mode === 'metro' || lenOf(r) >= 150);
    for (const r of runs) if (mode !== 'metro') drawn.addRun(r);
    const coords = runs.map((r) => simplify(r, SIMPLIFY_M)).filter((r) => r.length > 1).map((r) => r.map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)]));
    if (!coords.length) return;
    lineFeatures.push({
      type: 'Feature',
      properties: { type: 'line', mode, ref },
      geometry: coords.length === 1 ? { type: 'LineString', coordinates: coords[0] } : { type: 'MultiLineString', coordinates: coords },
    });
  };

  // metro + SKM: whole relations
  for (const [mode, ref, id, other] of LINES) {
    log(`${ref} (relation ${id})`);
    const rel = rels.get(id);
    const stops = stopsOf(rel);
    const chains = chainsOf(rel);
    if (!chains.length) die(`${ref}: no track geometry`);
    let chain;
    try {
      chain = joinChains(chains, ref);
    } catch (e) {
      die(e.message);
    }
    const names = stops.map((s) => s.name);
    if (COUNTS[ref] && !COUNTS[ref](new Set(names).size)) die(`${ref}: ${new Set(names).size} stations, unexpected`);
    if (new Set(names).size < 5) die(`${ref}: only ${new Set(names).size} stations`);
    diff(ref, names, stopsOf(rels.get(other)).map((s) => s.name));
    log(`  ${chains.length} piece(s), ${(lenOf(chain) / 1000).toFixed(1)} km, ${names.length} stops`);
    report[ref] = names.map(stripWarszawa);
    for (const s of stops) stations.push({ ...s, mode, ref });
    if (mode === 'skm') skmChains.push(chain);
    addLine(mode, ref, chain);
  }

  // rail: clipped by stop position along the stitched geometry
  for (const r of RAIL) {
    log(`${r.ref} (relation ${r.id}) ${r.from} -> ${r.to}`);
    const rel = rels.get(r.id);
    const stops = stopsOf(rel);
    const a = stops.find((s) => s.name === r.from), b = stops.find((s) => s.name === r.to);
    if (!a || !b) die(`${r.ref}: stop ${r.from} or ${r.to} missing`);
    const chains = chainsOf(rel);
    // the chain that carries both end stops; otherwise try to join the pieces
    let chain = chains.find((c) => locate(c, a).d < 150 && locate(c, b).d < 150);
    if (!chain)
      try {
        chain = joinChains(chains, r.ref);
      } catch (e) {
        die(e.message);
      }
    const la = locate(chain, a), lb = locate(chain, b);
    if (la.d > 150 || lb.d > 150) die(`${r.ref}: end stops are ${Math.round(la.d)} / ${Math.round(lb.d)} m from the track`);
    const lo = Math.min(la.pos, lb.pos), hi = Math.max(la.pos, lb.pos);
    const clipped = slice(chain, lo, hi);
    const inside = stops.filter((s) => {
      const l = locate(chain, s);
      return l.d < 300 && l.pos >= lo - 0.5 && l.pos <= hi + 0.5;
    });
    const names = inside.map((s) => s.name);
    const full = stops.map((s) => s.name);
    const otherNames = stopsOf(rels.get(r.other)).map((s) => s.name);
    // cross-check only the clipped range, from the other direction's own stop order
    const ia = otherNames.indexOf(r.from), ib = otherNames.indexOf(r.to);
    if (ia < 0 || ib < 0) log(`  DIFFERENCE ${r.ref}: other direction lacks ${r.from} or ${r.to}`);
    else diff(r.ref, names, otherNames.slice(Math.min(ia, ib), Math.max(ia, ib) + 1));
    log(`  ${(lenOf(clipped) / 1000).toFixed(1)} km, stops ${full.length}, kept ${names.length}`);
    if (lenOf(clipped) < 1000) die(`${r.ref}: clipped line is implausibly short`);
    report[r.ref] = names.map(stripWarszawa);
    for (const s of inside) stations.push({ ...s, mode: 'rail', ref: r.ref });
    // the corridor must be covered by SKM track: sample every ~50 m
    let maxD = 0;
    const total = lenOf(clipped);
    for (let d = 0; d <= total; d += 50) {
      let acc = 0, pt = clipped[0];
      for (let i = 1; i < clipped.length; i++) {
        const l = dist(clipped[i - 1], clipped[i]);
        if (acc + l >= d) {
          const t = l ? (d - acc) / l : 0;
          pt = { lat: clipped[i - 1].lat + (clipped[i].lat - clipped[i - 1].lat) * t, lon: clipped[i - 1].lon + (clipped[i].lon - clipped[i - 1].lon) * t };
          break;
        }
        acc += l;
      }
      maxD = Math.max(maxD, Math.min(...skmChains.map((c) => locate(c, pt).d)));
    }
    log(`  max distance to SKM track: ${Math.round(maxD)} m`);
    if (maxD > 100) die(`${r.ref}: corridor is ${Math.round(maxD)} m from the SKM track (limit 100 m)`);
  }

  // stations: merge by name within a mode; rail stops that are also SKM stops become the SKM point
  const byMode = { metro: new Map(), skm: new Map() };
  for (const s of stations) {
    const m = byMode[s.mode === 'rail' ? 'skm' : s.mode];
    (m.get(s.name) ?? m.set(s.name, []).get(s.name)).push(s);
  }
  const stationFeatures = [];
  for (const [mode, m] of Object.entries(byMode)) {
    for (const [name, group] of m) {
      // KM stops only add their marker; a stop without any SKM stop keeps its own position
      const pos = group.some((g) => g.mode !== 'rail') ? group.filter((g) => g.mode !== 'rail') : group;
      const lat = pos.reduce((s, g) => s + g.lat, 0) / pos.length;
      const lon = pos.reduce((s, g) => s + g.lon, 0) / pos.length;
      const far = Math.max(...pos.map((g) => dist(g, { lat, lon })));
      if (far > 400) log(`  warning: "${name}" (${mode}) stops are ${Math.round(far)} m from their average`);
      const refs = [...new Set(group.filter((g) => g.mode !== 'rail').map((g) => g.ref))].sort(natural);
      if (group.some((g) => g.mode === 'rail')) refs.push('KM');
      stationFeatures.push({
        type: 'Feature',
        properties: { type: 'station', name: stripWarszawa(name), mode, lines: refs.join(' · ') },
        geometry: { type: 'Point', coordinates: [+lon.toFixed(5), +lat.toFixed(5)] },
      });
    }
  }
  if (stationFeatures.length < 80) die('only ' + stationFeatures.length + ' stations in total');
  const order = { skm: 1, metro: 2 };
  lineFeatures.sort((x, y) => order[x.properties.mode] - order[y.properties.mode]);
  const out = JSON.stringify({ type: 'FeatureCollection', features: [...lineFeatures, ...stationFeatures] });

  // keep the previous file intact unless everything validated; write atomically
  const tmp = OUT + '.tmp';
  await writeFile(tmp, out);
  await rename(tmp, OUT);
  log(`\nStations per line, in order:`);
  for (const [ref, names] of Object.entries(report)) log(`${ref}: ${names.join(' > ')}`);
  log(`\nwrote ${path.relative(ROOT, OUT)}: ${lineFeatures.length} lines, ${stationFeatures.length} stations, ${(out.length / 1024).toFixed(1)} KB`);
}

main().catch((e) => die(e?.message ?? String(e)));

#!/usr/bin/env node
// Warsaw dzielnica (admin_level 9) boundaries from OpenStreetMap (Overpass) -> public/data/districts.json
//
// Usage:  node scripts/fetch-districts.mjs [out.json] [--tolerance 0.0003]
// Defaults to public/data/districts.json. Output is simplified GeoJSON (Douglas-Peucker),
// coordinates rounded to 5 decimals. Plain Node >= 20 ESM, built-in fetch only.
// Boundary data is not personal data (© OpenStreetMap contributors, ODbL).

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const tolIdx = args.indexOf('--tolerance');
const TOL = tolIdx >= 0 ? Number(args[tolIdx + 1]) : 0.0003;
const outArg = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--tolerance');
const OUT = outArg ? path.resolve(outArg) : path.join(ROOT, 'public', 'data', 'districts.json');
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const UA = 'randomka-districts/1.0 (one-off boundary fetch)';

// bbox query (the public servers' area index is unreliable); filtered to the 18 dzielnice below
const QUERY = `[out:json][timeout:90];
rel["boundary"="administrative"]["admin_level"="9"](52.08,20.80,52.38,21.30);
out geom;`;
const DZIELNICE = new Set(['Bemowo', 'Białołęka', 'Bielany', 'Mokotów', 'Ochota', 'Praga-Południe', 'Praga-Północ', 'Rembertów', 'Targówek', 'Ursus', 'Ursynów', 'Wawer', 'Wesoła', 'Wilanów', 'Włochy', 'Wola', 'Śródmieście', 'Żoliborz']);

async function overpass() {
  let last;
  for (const url of [...ENDPOINTS, ...ENDPOINTS]) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(QUERY),
      });
      if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
      const txt = await r.text();
      try { return JSON.parse(txt); } catch { throw new Error(url + ' -> non-JSON: ' + txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200)); }
    } catch (e) {
      last = e;
      console.error('warning:', e.message);
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  throw last;
}

const key = (p) => `${p[0]},${p[1]}`;

/** Join way segments (arrays of [lng,lat]) into closed rings. */
function assemble(segs) {
  const rings = [];
  const pool = segs.filter((s) => s.length > 1).map((s) => s.slice());
  while (pool.length) {
    let ring = pool.pop();
    let guard = true;
    while (guard && key(ring[0]) !== key(ring[ring.length - 1])) {
      guard = false;
      for (let i = 0; i < pool.length; i++) {
        const s = pool[i];
        const head = key(ring[0]), tail = key(ring[ring.length - 1]);
        if (key(s[0]) === tail) ring = ring.concat(s.slice(1));
        else if (key(s[s.length - 1]) === tail) ring = ring.concat(s.slice(0, -1).reverse());
        else if (key(s[s.length - 1]) === head) ring = s.concat(ring.slice(1));
        else if (key(s[0]) === head) ring = s.slice(1).reverse().concat(ring);
        else continue;
        pool.splice(i, 1);
        guard = true;
        break;
      }
    }
    if (key(ring[0]) === key(ring[ring.length - 1]) && ring.length >= 4) rings.push(ring);
  }
  return rings;
}

function perpDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (!dx && !dy) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function dp(pts, tol) {
  if (pts.length < 3) return pts;
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > max) { max = d; idx = i; }
  }
  if (max <= tol) return [pts[0], pts[pts.length - 1]];
  return dp(pts.slice(0, idx + 1), tol).slice(0, -1).concat(dp(pts.slice(idx), tol));
}
const round = (p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5];
function simplifyRing(r) {
  // split at the farthest point so a closed ring is simplified properly
  let far = 0, fd = 0;
  for (let i = 1; i < r.length - 1; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > fd) { fd = d; far = i; } }
  const a = dp(r.slice(0, far + 1), TOL), b = dp(r.slice(far), TOL);
  let out = a.slice(0, -1).concat(b).map(round);
  out = out.filter((p, i) => i === 0 || key(p) !== key(out[i - 1]));
  if (key(out[0]) !== key(out[out.length - 1])) out.push(out[0]);
  return out.length >= 4 ? out : null;
}
const area = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; };

const json = await overpass();
const features = [];
for (const rel of json.elements.filter((e) => e.type === 'relation')) {
  const name = rel.tags?.name;
  if (!name || !DZIELNICE.has(name)) continue;
  const mk = (role) => assemble(rel.members.filter((m) => m.type === 'way' && m.role === role && m.geometry).map((m) => m.geometry.map((g) => [g.lon, g.lat])));
  const outers = mk('outer').map(simplifyRing).filter(Boolean);
  const inners = mk('inner').map(simplifyRing).filter(Boolean);
  if (!outers.length) { console.error('warning: no outer ring for', name); continue; }
  // GeoJSON rings: outer counter-clockwise, holes clockwise; assign each hole to the outer containing its first point
  const fix = (r, ccw) => ((area(r) > 0) === ccw ? r : r.slice().reverse());
  const inside = (pt, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { if ((ring[i][1] > pt[1]) !== (ring[j][1] > pt[1]) && pt[0] < ((ring[j][0] - ring[i][0]) * (pt[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; } return c; };
  const polys = outers.map((o) => [fix(o, true)]);
  for (const h of inners) { const host = polys.find((p) => inside(h[0], p[0])); if (host) host.push(fix(h, false)); }
  features.push({
    type: 'Feature',
    properties: { name },
    geometry: polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys },
  });
}
features.sort((a, b) => a.properties.name.localeCompare(b.properties.name, 'pl'));
if (features.length < 18) { console.error(`error: only ${features.length} districts returned, refusing to write`); process.exit(1); }
const text = JSON.stringify({ type: 'FeatureCollection', features });
await writeFile(OUT, text + '\n');
console.log(`${features.length} districts -> ${OUT} (${(text.length / 1024).toFixed(1)} KB)`);
console.log(features.map((f) => f.properties.name).join(', '));

#!/usr/bin/env node
// Opening hours from OpenStreetMap (Overpass) for places in public/data/places.json.
//
// Usage:  node scripts/fetch-hours.mjs <report.json> [--write] [--batch 12] [--delay 6000] [--limit N]
//
// DEFAULT IS A DRY RUN: places.json is only read; matches are written to <report.json>, which must be
// OUTSIDE the repo (it contains your place list). Only with --write are `hours` added to places.json
// (existing `hours` are never overwritten; file is re-read just before writing).
// Matching: an OSM element with an opening_hours tag within 75 m whose name matches the place name.
// Polite: one POST per batch of places, a pause between batches, identifying User-Agent.
// Plain Node >= 20 ESM, built-in fetch only. Data © OpenStreetMap contributors (ODbL).

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLACES_PATH = path.join(ROOT, 'public', 'data', 'places.json');
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const UA = 'randomka-hours/1.0 (personal project; one-off opening_hours lookup)';
const RADIUS_M = 75;

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? Number(argv[i + 1]) : d; };
const WRITE = flag('--write');
const BATCH = opt('--batch', 12);
const DELAY = opt('--delay', 6000);
const LIMIT = opt('--limit', Infinity);
const reportArg = argv.find((a, i) => !a.startsWith('--') && !['--batch', '--delay', '--limit'].includes(argv[i - 1]));
const die = (m) => { process.stderr.write('error: ' + m + '\n'); process.exit(1); };
if (!reportArg) die('usage: node scripts/fetch-hours.mjs <report.json> [--write]');
const REPORT = path.resolve(reportArg);
const rel = path.relative(ROOT, REPORT);
if (!rel.startsWith('..') && !path.isAbsolute(rel)) die('report path must be outside the repo: ' + REPORT);

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function nameMatch(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const tx = new Set(x.split(' ').filter((w) => w.length > 2)), ty = y.split(' ').filter((w) => w.length > 2);
  const common = ty.filter((w) => tx.has(w)).length;
  return common > 0 && common >= Math.min(tx.size, ty.length) / 2 + 0.01;
}
function distM(a, b) {
  const R = 6371000, rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function overpass(query) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const url of ENDPOINTS) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query) });
        const txt = await r.text();
        if (!r.ok) throw new Error(`${url} HTTP ${r.status}`);
        return JSON.parse(txt);
      } catch (e) { last = e; process.stderr.write('warning: ' + e.message + '\n'); await sleep(DELAY); }
    }
  }
  throw last;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const file = JSON.parse(await readFile(PLACES_PATH, 'utf8'));
const todo = file.places.filter((p) => !p.hours && Number.isFinite(p.lat) && Number.isFinite(p.lng)).slice(0, LIMIT);
console.log(`${todo.length} places without hours; ${Math.ceil(todo.length / BATCH)} Overpass request(s); mode: ${WRITE ? 'WRITE' : 'dry run'}`);

const matches = [], unmatched = [];
for (let i = 0; i < todo.length; i += BATCH) {
  const batch = todo.slice(i, i + BATCH);
  const q = '[out:json][timeout:60];\n(\n' + batch.map((p) => `  nwr["opening_hours"](around:${RADIUS_M},${p.lat},${p.lng});`).join('\n') + '\n);\nout center tags;';
  const json = await overpass(q);
  const els = json.elements.map((e) => ({ name: e.tags?.name ?? '', hours: e.tags?.opening_hours, lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, osm: `${e.type}/${e.id}` })).filter((e) => e.hours && Number.isFinite(e.lat));
  for (const p of batch) {
    const cands = els.filter((e) => e.name && nameMatch(p.name, e.name)).map((e) => ({ ...e, d: distM(p, e) })).filter((e) => e.d < RADIUS_M).sort((a, b) => a.d - b.d);
    if (cands.length) matches.push({ id: p.id, name: p.name, osmName: cands[0].name, osm: cands[0].osm, distanceM: Math.round(cands[0].d), hours: cands[0].hours });
    else unmatched.push({ id: p.id, name: p.name });
  }
  console.log(`batch ${i / BATCH + 1}: ${matches.length} matched so far`);
  if (i + BATCH < todo.length) await sleep(DELAY);
}

await writeFile(REPORT, JSON.stringify({ generatedAt: new Date().toISOString(), matched: matches.length, unmatched: unmatched.length, matches, unmatched }, null, 2) + '\n');
console.log(`report: ${REPORT} (${matches.length} matched, ${unmatched.length} unmatched)`);

if (!WRITE) { console.log('dry run: places.json untouched. Re-run with --write to apply.'); process.exit(0); }
const fresh = JSON.parse(await readFile(PLACES_PATH, 'utf8'));
const byId = new Map(matches.map((m) => [m.id, m.hours]));
let n = 0;
for (const p of fresh.places) if (!p.hours && byId.has(p.id)) { p.hours = byId.get(p.id); n++; }
await writeFile(PLACES_PATH, JSON.stringify(fresh, null, 2) + '\n');
console.log(`wrote hours for ${n} places`);

#!/usr/bin/env node
// Opening hours from OpenStreetMap (Overpass) for places in public/data/places.json.
//
// Usage:  node scripts/fetch-hours.mjs <report.json> [--write] [--fresh] [--batch 12] [--delay 10000] [--limit N]
//
// DEFAULT IS A DRY RUN: places.json is only read; matches are written to <report.json>, which must be
// OUTSIDE the repo (it contains your place list). Only with --write are `hours` added to places.json
// (existing `hours` are never overwritten; file is re-read just before writing).
// Matching: an OSM element with an opening_hours tag within 75 m whose name matches the place name.
// Only complete, readable weeks are accepted (see checkHours); the rest go to `rejected` in the report.
// Polite and strict: one POST at a time to overpass-api.de, 90 s timeout, a random pause (DELAY..2*DELAY)
// between batches, identifying User-Agent. NO retries: any failure (429, error, timeout, partial result)
// stops the run at once. Progress is saved after each batch; rerun with the same report to resume
// (--fresh ignores an existing report).
// --write is refused from 20 Dec to 6 Jan (Warsaw time): never copy hours in a holiday week.
// Needs Node >= 22.18 (imports the TypeScript parser directly). Data © OpenStreetMap contributors (ODbL).

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseOpeningHours } from '../src/lib/openingHours.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLACES_PATH = path.join(ROOT, 'public', 'data', 'places.json');
const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const UA = 'randomka-hours/1.0 (personal project; one-off opening_hours lookup)';
const RADIUS_M = 75;
const TIMEOUT_MS = 90000;

export const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function nameMatch(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const tx = new Set(x.split(' ').filter((w) => w.length > 2)), ty = y.split(' ').filter((w) => w.length > 2);
  const common = ty.filter((w) => tx.has(w)).length;
  return common > 0 && common >= Math.min(tx.size, ty.length) / 2 + 0.01;
}
export function distM(a, b) {
  const R = 6371000, rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_RE = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)';

/** Weekdays (0 = Mo) named explicitly by a rule; `off` counts, PH/SH do not, no selector or 24/7 = all. */
function coveredDays(raw) {
  const covered = new Set();
  const all = () => { for (let d = 0; d < 7; d++) covered.add(d); };
  if (raw.trim() === '24/7') { all(); return covered; }
  for (const rule of raw.split(';')) {
    const r = rule.trim();
    if (!r) continue;
    const segs = [];
    for (const piece of r.split(new RegExp(`,\\s*(?=${DAY_RE}\\b)`))) {
      if (segs.length && !/\d|off|closed|open/i.test(segs[segs.length - 1])) segs[segs.length - 1] += ',' + piece;
      else segs.push(piece);
    }
    for (const seg of segs) {
      const m = new RegExp(`^((?:${DAY_RE}(?:\\s*-\\s*${DAY_RE})?(?:\\s*,\\s*)?)*)\\s*(.*)$`).exec(seg.trim());
      if (!m) continue;
      const sel = m[1].replace(/,\s*$/, '').trim();
      if (!sel) { all(); continue; }
      for (const part of sel.split(',')) {
        const d = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(part.trim());
        if (!d) continue; // PH / SH
        const a = DAYS.indexOf(d[1]), b = d[2] ? DAYS.indexOf(d[2]) : a;
        for (let i = a; ; i = (i + 1) % 7) { covered.add(i); if (i === b) break; }
      }
    }
  }
  return covered;
}

/** Accept only a readable, complete week that is open at least one day. */
export function checkHours(raw) {
  const s = typeof raw === 'string' ? parseOpeningHours(raw) : undefined;
  if (!s) return { ok: false, reason: 'unreadable' };
  if (coveredDays(raw).size < 7) return { ok: false, reason: 'incomplete' };
  if (s.every((d) => d.length === 0)) return { ok: false, reason: 'closed' };
  return { ok: true };
}

/** true from 20 Dec to 6 Jan inclusive, by the calendar date in Warsaw. */
export function isHolidayWindow(date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', month: 'numeric', day: 'numeric' }).formatToParts(date);
  const get = (t) => +parts.find((p) => p.type === t).value;
  const m = get('month'), d = get('day');
  return (m === 12 && d >= 20) || (m === 1 && d <= 6);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One POST, no retries. Throws a readable Error on anything but a complete, clean JSON answer. */
export async function overpass(query, { fetch: doFetch = globalThis.fetch, timeoutMs = TIMEOUT_MS, url = ENDPOINT } = {}) {
  let json;
  try {
    const r = await doFetch(url, {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}${r.status === 429 ? ' (rate limited)' : ''}`);
    json = JSON.parse(await r.text());
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new Error(`Overpass request failed: ${timedOut ? `timed out after ${timeoutMs / 1000} s` : e.message}`);
  }
  if (!json || typeof json !== 'object' || !Array.isArray(json.elements)) throw new Error('Overpass request failed: unexpected response');
  if (typeof json.remark === 'string' && /error|timed out/i.test(json.remark)) throw new Error('Overpass returned partial results: ' + json.remark);
  return json;
}

/** Name-matched candidates within RADIUS_M, nearest first. */
export function candidatesFor(place, els) {
  return els.filter((e) => e.name && nameMatch(place.name, e.name)).map((e) => ({ ...e, d: distM(place, e) })).filter((e) => e.d < RADIUS_M).sort((a, b) => a.d - b.d);
}

const die = (m) => { process.stderr.write('error: ' + m + '\n'); process.exit(1); };

function parseArgs(argv) {
  const valued = ['--batch', '--delay', '--limit'];
  const known = [...valued, '--write', '--fresh'];
  const num = (n, d, int) => {
    const i = argv.indexOf(n);
    if (i < 0) return d;
    const v = Number(argv[i + 1]);
    if (argv[i + 1] === undefined || !Number.isFinite(v) || v <= 0 || (int && !Number.isInteger(v))) die(`${n} needs a positive number${int ? ' (integer)' : ''}`);
    return v;
  };
  const bad = argv.find((a) => a.startsWith('--') && !known.includes(a));
  if (bad) die('unknown option ' + bad);
  const reportArg = argv.find((a, i) => !a.startsWith('--') && !valued.includes(argv[i - 1]));
  if (!reportArg) die('usage: node scripts/fetch-hours.mjs <report.json> [--write] [--fresh]');
  return { WRITE: argv.includes('--write'), FRESH: argv.includes('--fresh'), BATCH: num('--batch', 12, true), DELAY: num('--delay', 10000), LIMIT: num('--limit', Infinity, true), reportArg };
}

async function loadReport(file, fresh) {
  const empty = { matches: [], rejected: [], unmatched: [] };
  if (fresh) return empty;
  let txt;
  try { txt = await readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return empty; throw e; }
  let r;
  try { r = JSON.parse(txt); } catch { die('existing report is not valid JSON (use --fresh to overwrite): ' + file); }
  if (!r || !Array.isArray(r.matches) || !Array.isArray(r.unmatched) || (r.rejected !== undefined && !Array.isArray(r.rejected))) die('existing report has an unexpected shape (use --fresh to overwrite): ' + file);
  return { matches: r.matches, rejected: r.rejected ?? [], unmatched: r.unmatched };
}

const saveReport = (file, rep) => writeFile(file, JSON.stringify({ generatedAt: new Date().toISOString(), matched: rep.matches.length, rejected: rep.rejected.length, unmatched: rep.unmatched.length, ...rep }, null, 2) + '\n');

async function main(argv) {
  const { WRITE, FRESH, BATCH, DELAY, LIMIT, reportArg } = parseArgs(argv);
  const REPORT = path.resolve(reportArg);
  const rel = path.relative(ROOT, REPORT);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) die('report path must be outside the repo: ' + REPORT);
  if (WRITE && isHolidayWindow(new Date())) die('--write is not allowed from 20 Dec to 6 Jan (holiday hours); a dry run is fine');

  const rep = await loadReport(REPORT, FRESH);
  const done = new Set([...rep.matches, ...rep.rejected, ...rep.unmatched].map((x) => x.id));
  const file = JSON.parse(await readFile(PLACES_PATH, 'utf8'));
  const todo = file.places.filter((p) => !p.hours && !done.has(p.id) && Number.isFinite(p.lat) && Number.isFinite(p.lng)).slice(0, LIMIT);
  console.log(`${todo.length} places to look up (${done.size} already in report); ${Math.ceil(todo.length / BATCH)} Overpass request(s); mode: ${WRITE ? 'WRITE' : 'dry run'}`);

  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    const q = '[out:json][timeout:60];\n(\n' + batch.map((p) => `  nwr["opening_hours"](around:${RADIUS_M},${p.lat},${p.lng});`).join('\n') + '\n);\nout center tags;';
    let json;
    try { json = await overpass(q); } catch (e) { die(`${e.message}. Stopped; progress so far is in ${REPORT}, rerun the same command to resume.`); }
    const els = json.elements.map((e) => ({ name: e.tags?.name ?? '', hours: e.tags?.opening_hours, lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, osm: `${e.type}/${e.id}` })).filter((e) => e.hours && Number.isFinite(e.lat));
    const fetchedAt = new Date().toISOString();
    for (const p of batch) {
      const cands = candidatesFor(p, els);
      const info = (c) => ({ id: p.id, name: p.name, osm: c.osm, osmName: c.name, distanceM: Math.round(c.d), hours: c.hours });
      const good = cands.find((c) => checkHours(c.hours).ok);
      if (good) rep.matches.push({ ...info(good), fetchedAt });
      else if (cands.length) rep.rejected.push({ ...info(cands[0]), reason: checkHours(cands[0].hours).reason });
      else rep.unmatched.push({ id: p.id, name: p.name });
    }
    await saveReport(REPORT, rep);
    console.log(`batch ${i / BATCH + 1}: ${rep.matches.length} matched, ${rep.rejected.length} rejected so far`);
    if (i + BATCH < todo.length) await sleep(DELAY + Math.random() * DELAY);
  }

  await saveReport(REPORT, rep);
  console.log(`report: ${REPORT} (${rep.matches.length} matched, ${rep.rejected.length} rejected, ${rep.unmatched.length} unmatched)`);

  if (!WRITE) { console.log('dry run: places.json untouched. Re-run with --write to apply.'); return; }
  const fresh = JSON.parse(await readFile(PLACES_PATH, 'utf8'));
  const ok = rep.matches.filter((m) => checkHours(m.hours).ok);
  const eligible = ok.filter((m) => m.fetchedAt && !isHolidayWindow(new Date(m.fetchedAt)));
  const skipped = ok.length - eligible.length;
  const byId = new Map(eligible.map((m) => [m.id, m.hours]));
  let n = 0;
  for (const p of fresh.places) if (!p.hours && byId.has(p.id)) { p.hours = byId.get(p.id); n++; }
  await writeFile(PLACES_PATH, JSON.stringify(fresh, null, 2) + '\n');
  console.log(`wrote hours for ${n} places` + (skipped ? `; skipped ${skipped} match(es) fetched in the 20 Dec - 6 Jan window or without fetchedAt; look them up again with --fresh` : ''));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch((e) => die(e.message));
}

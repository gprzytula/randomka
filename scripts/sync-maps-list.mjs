#!/usr/bin/env node
// Google Maps shared-list (getlist JSON) -> new places in public/data/places.json
//
// Usage:  node scripts/sync-maps-list.mjs <getlist.json> --category <id> [--write] [--no-district]
// Default is a dry run (prints a summary); places.json is only touched with --write.
// See docs/MAPS-LIST-SYNC.md. Plain Node >= 20 ESM, built-in fetch only.

import { readFile, writeFile } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PLACES_PATH = path.resolve(SCRIPT_DIR, '..', 'public', 'data', 'places.json');

// Keep in sync with src/lib/geo.ts BBOX and scripts/import-takeout.mjs
const BBOX = { south: 51.98, west: 20.40, north: 52.55, east: 21.36 };
const NOMINATIM_UA = 'randomka-sync/1.0';
const NOMINATIM_DELAY_MS = 1100;
const ALPHANUM = 'abcdefghijklmnopqrstuvwxyz0123456789';

const log = (m) => process.stdout.write(m + '\n');
const warn = (m) => process.stderr.write('warning: ' + m + '\n');
const die = (m) => {
  process.stderr.write('error: ' + m + '\n');
  process.exit(1);
};

// ---------------------------------------------------------------- helpers (copied from import-takeout.mjs)

function inWarsaw(lat, lng) {
  return lat >= BBOX.south && lat <= BBOX.north && lng >= BBOX.west && lng <= BBOX.east;
}

function slugify(input) {
  const s = String(input)
    .replace(/ł/g, 'l').replace(/Ł/g, 'L')
    .replace(/ø/g, 'o').replace(/Ø/g, 'O')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return s || 'item';
}

function randomSuffix() {
  let out = '';
  for (let i = 0; i < 4; i++) out += ALPHANUM[randomInt(ALPHANUM.length)];
  return out;
}

function makePlaceId(name, existingIds) {
  let id;
  do id = `${slugify(name)}-${randomSuffix()}`;
  while (existingIds.has(id));
  existingIds.add(id);
  return id;
}

/** Normalized name for duplicate checks: no diacritics/case/punctuation. */
function normName(name) {
  return slugify(name).replace(/-/g, '');
}

let lastNominatimAt = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function nominatimDistrict(lat, lng) {
  const wait = lastNominatimAt + NOMINATIM_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastNominatimAt = Date.now();
  const params = new URLSearchParams({
    format: 'jsonv2', zoom: '14', addressdetails: '1', lat: String(lat), lon: String(lng),
  });
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    headers: { 'User-Agent': NOMINATIM_UA, 'Accept-Language': 'pl', Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const a = (await res.json())?.address;
  return a ? (a.city_district ?? a.suburb ?? a.borough ?? undefined) : undefined;
}

// ---------------------------------------------------------------- getlist parsing

/** Accept raw response text (with optional `)]}'` XSSI prefix) or plain JSON. */
function parseGetlist(text) {
  text = text.replace(/^\uFEFF/, '').replace(/^\)\]\}'\s*/, '');
  let d;
  try {
    d = JSON.parse(text);
  } catch (e) {
    die(`input is not valid JSON (${e.message})`);
  }
  const items = d?.[0]?.[8] ?? (Array.isArray(d?.[8]) ? d[8] : undefined);
  if (!Array.isArray(items)) die('could not find the item array at d[0][8] - is this a getlist response?');
  return items;
}

/** CID from x[1][6][1] (decimal string/number) or from a "0x..:0x.." feature id in x[1][6][0]. */
function extractCid(x) {
  const info = x?.[1]?.[6];
  const candidates = [info?.[1], info?.[0]];
  for (const c of candidates) {
    if (c == null) continue;
    try {
      const s = String(c);
      if (s.includes(':')) return BigInt.asUintN(64, BigInt(s.split(':')[1])).toString();
      if (/^\d+$/.test(s)) return s;
    } catch {
      /* try next */
    }
  }
  return undefined;
}

function parseItem(x) {
  const name = typeof x?.[2] === 'string' ? x[2].trim() : '';
  const lat = Number(x?.[1]?.[5]?.[2]);
  const lng = Number(x?.[1]?.[5]?.[3]);
  const note = typeof x?.[3] === 'string' ? x[3].trim() : '';
  const address = typeof x?.[1]?.[4] === 'string' ? x[1][4].trim() : '';
  const cid = extractCid(x);
  return { name, lat, lng, note, address, cid };
}

// ---------------------------------------------------------------- main

async function main() {
  const argv = process.argv.slice(2);
  const WRITE = argv.includes('--write');
  const NO_DISTRICT = argv.includes('--no-district');
  const ci = argv.indexOf('--category');
  const category = ci >= 0 ? argv[ci + 1] : undefined;
  const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--category');

  if (!file || !category) die('usage: node scripts/sync-maps-list.mjs <getlist.json> --category <id> [--write] [--no-district]');

  const data = JSON.parse(await readFile(PLACES_PATH, 'utf8'));
  if (!data.categories.some((c) => c.id === category)) {
    die(`unknown category "${category}". Known: ${data.categories.map((c) => c.id).join(', ')}`);
  }

  const items = parseGetlist(await readFile(file, 'utf8'));
  const knownNames = new Set(data.places.map((p) => normName(p.name)));
  const knownUrls = new Set(data.places.map((p) => p.googleUrl).filter(Boolean));
  const ids = new Set(data.places.map((p) => p.id));

  const added = [];
  const dup = [];
  const outside = [];
  const invalid = [];

  for (const x of items) {
    const it = parseItem(x);
    if (!it.name || !Number.isFinite(it.lat) || !Number.isFinite(it.lng)) {
      invalid.push(it.name || '(no name)');
      continue;
    }
    const url = it.cid ? `https://maps.google.com/?cid=${it.cid}` : undefined;
    const key = normName(it.name);
    if ((url && knownUrls.has(url)) || knownNames.has(key)) {
      dup.push(it.name);
      continue;
    }
    if (!inWarsaw(it.lat, it.lng)) {
      outside.push(`${it.name} (${it.lat}, ${it.lng})`);
      continue;
    }
    let district;
    if (WRITE && !NO_DISTRICT) {
      try {
        district = await nominatimDistrict(it.lat, it.lng);
      } catch (e) {
        warn(`${it.name}: district lookup failed (${e.message})`);
      }
    }
    const place = {
      id: makePlaceId(it.name, ids),
      name: it.name,
      category,
      tags: [],
      lat: it.lat,
      lng: it.lng,
    };
    if (it.address) place.address = it.address;
    if (district) place.district = district;
    if (url) place.googleUrl = url;
    place.status = 'want';
    if (it.note) place.notes = it.note;
    place.visits = [];
    place.addedAt = new Date().toISOString();

    added.push(place);
    knownNames.add(key); // also dedupe within the list itself
    if (url) knownUrls.add(url);
  }

  log(`${WRITE ? 'WRITE' : 'DRY RUN'}: ${items.length} items in list -> category "${category}"`);
  log(`\nNew (${added.length}):`);
  for (const p of added) log(`  + ${p.name}  [${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}]${p.district ? ' ' + p.district : ''}${p.googleUrl ? '' : ' (no CID)'}`);
  log(`\nSkipped as duplicates (${dup.length}):`);
  for (const n of dup) log(`  = ${n}`);
  log(`\nSkipped outside Warsaw bbox (${outside.length}):`);
  for (const n of outside) log(`  ! ${n}`);
  if (invalid.length) {
    log(`\nSkipped invalid items (${invalid.length}):`);
    for (const n of invalid) log(`  ? ${n}`);
  }

  if (!WRITE) {
    log('\nDry run only. Re-run with --write to update places.json (districts are looked up via Nominatim then).');
    return;
  }
  if (!added.length) {
    log('\nNothing to write.');
    return;
  }
  data.places.push(...added);
  await writeFile(PLACES_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');
  log(`\nWrote ${added.length} places to ${path.relative(process.cwd(), PLACES_PATH)}.`);
}

main().catch((err) => die(err.stack || String(err)));

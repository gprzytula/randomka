#!/usr/bin/env node
// One-time import: Google Takeout "Saved" CSVs -> public/data/places.json
//
// Usage:  node scripts/import-takeout.mjs <folder-with-takeout-csvs> [--dry-run]
// Env:    GOOGLE_MAPS_API_KEY (optional) - uses Places API (New) Text Search first.
//
// Plain Node >= 20 ESM, built-in fetch only. See DESIGN.md §7.

import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PLACES_PATH = path.resolve(SCRIPT_DIR, '..', 'public', 'data', 'places.json');
const UNRESOLVED_PATH = path.resolve(SCRIPT_DIR, 'unresolved.json');

const BBOX = { south: 52.0977, west: 20.8516, north: 52.3681, east: 21.2711 };
const NOMINATIM_UA = 'randomka-import/1.0';
const NOMINATIM_DELAY_MS = 1100;
const PALETTE = ['#D7263D', '#F4B942', '#2E86AB', '#3BB273', '#8E44AD', '#E67E22', '#16A085', '#7F8C8D'];
const ALPHANUM = 'abcdefghijklmnopqrstuvwxyz0123456789';

const GOOGLE_KEY = process.env.GOOGLE_MAPS_API_KEY || '';

// ---------------------------------------------------------------- helpers

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const positional = args.filter((a) => !a.startsWith('--'));

function log(msg) {
  process.stdout.write(msg + '\n');
}

function warn(msg) {
  process.stderr.write('warning: ' + msg + '\n');
}

function inWarsaw(lat, lng) {
  return lat >= BBOX.south && lat <= BBOX.north && lng >= BBOX.west && lng <= BBOX.east;
}

/** Lowercase, strip Polish diacritics and other accents, non-alphanumerics → '-'. */
export function slugify(input) {
  const s = String(input)
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .replace(/ø/g, 'o')
    .replace(/Ø/g, 'O')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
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
  do {
    id = `${slugify(name)}-${randomSuffix()}`;
  } while (existingIds.has(id));
  existingIds.add(id);
  return id;
}

/** Guess an emoji from the category name. Matching is done on the slugified name. */
export function guessEmoji(name) {
  const s = slugify(name);
  const rules = [
    [/restaur|food|jedzen/, '🍝'],
    [/kaw|coffee/, '☕'],
    [/bar|drink|piw/, '🍻'],
    [/date|randk/, '💕'],
    [/ski|narty|winter|zima|lyzw/, '⛷️'],
    [/summer|lato|kajak|plaz/, '☀️'],
  ];
  for (const [re, emoji] of rules) if (re.test(s)) return emoji;
  return '📍';
}

// ---------------------------------------------------------------- CSV (RFC 4180)

/**
 * Parse CSV text into an array of rows (arrays of strings).
 * Handles quoted fields, "" escapes, embedded commas/newlines, CRLF and LF,
 * and a leading UTF-8 BOM. Empty lines are skipped.
 */
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false; // whether the current row has any content so far

  const endField = () => {
    row.push(field);
    field = '';
    fieldStarted = true;
  };
  const endRow = () => {
    endField();
    // skip rows that are completely empty (a single empty field)
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
    fieldStarted = false;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      endField();
    } else if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else if (c === '\n') {
      endRow();
    } else {
      field += c;
    }
  }
  if (inQuotes) warn('unterminated quoted field at end of CSV; keeping what was read');
  if (field !== '' || row.length > 0 || fieldStarted) endRow();
  return rows;
}

/** Map lowercased, trimmed header names to column indexes. */
function headerIndex(headerRow) {
  const map = new Map();
  headerRow.forEach((h, i) => {
    const key = h.trim().toLowerCase();
    if (key && !map.has(key)) map.set(key, i);
  });
  return map;
}

function cell(row, idx, name) {
  const i = idx.get(name);
  if (i === undefined) return '';
  return (row[i] ?? '').trim();
}

// ---------------------------------------------------------------- Nominatim (throttled)

let lastNominatimAt = 0;

async function nominatimGet(url) {
  const wait = lastNominatimAt + NOMINATIM_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastNominatimAt = Date.now();
  const res = await fetch(url, {
    headers: { 'User-Agent': NOMINATIM_UA, 'Accept-Language': 'pl', Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  return res.json();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function nominatimSearch(query) {
  const { west, north, east, south } = BBOX;
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
    countrycodes: 'pl',
    bounded: '1',
    viewbox: `${west},${north},${east},${south}`,
    q: query,
  });
  const results = await nominatimGet(`https://nominatim.openstreetmap.org/search?${params}`);
  for (const r of results) {
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    if (Number.isFinite(lat) && Number.isFinite(lng) && inWarsaw(lat, lng)) {
      return { lat, lng, address: r.display_name, district: districtFromAddress(r.address) };
    }
  }
  return null;
}

async function nominatimDistrict(lat, lng) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    zoom: '14',
    addressdetails: '1',
    lat: String(lat),
    lon: String(lng),
  });
  const r = await nominatimGet(`https://nominatim.openstreetmap.org/reverse?${params}`);
  return districtFromAddress(r?.address);
}

function districtFromAddress(addr) {
  if (!addr) return undefined;
  return addr.city_district ?? addr.suburb ?? addr.borough ?? undefined;
}

// ---------------------------------------------------------------- Google Places (optional)

async function googleSearchText(query) {
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_KEY,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location',
    },
    body: JSON.stringify({
      textQuery: query,
      languageCode: 'pl',
      maxResultCount: 1,
      locationRestriction: {
        rectangle: {
          low: { latitude: BBOX.south, longitude: BBOX.west },
          high: { latitude: BBOX.north, longitude: BBOX.east },
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`Google Places HTTP ${res.status}`);
  const data = await res.json();
  const p = data?.places?.[0];
  if (!p?.location) return null;
  const lat = p.location.latitude;
  const lng = p.location.longitude;
  if (!inWarsaw(lat, lng)) return null;
  return {
    lat,
    lng,
    address: p.formattedAddress,
    googlePlaceId: p.id,
  };
}

// ---------------------------------------------------------------- places.json

async function loadPlacesFile() {
  try {
    const text = await readFile(PLACES_PATH, 'utf8');
    const data = JSON.parse(text);
    return {
      version: 1,
      categories: Array.isArray(data.categories) ? data.categories : [],
      places: Array.isArray(data.places) ? data.places : [],
    };
  } catch (err) {
    if (err.code === 'ENOENT') return { version: 1, categories: [], places: [] };
    throw err;
  }
}

async function listCsvFiles(folder) {
  const entries = await readdir(folder);
  const csvs = [];
  for (const name of entries.sort()) {
    if (!name.toLowerCase().endsWith('.csv')) continue;
    const full = path.join(folder, name);
    const st = await stat(full);
    if (st.isFile()) csvs.push(full);
  }
  return csvs;
}

// ---------------------------------------------------------------- main

async function main() {
  const folderArg = positional[0];
  if (!folderArg) {
    log('Usage: node scripts/import-takeout.mjs <folder-with-takeout-csvs> [--dry-run]');
    process.exit(1);
  }
  const folder = path.resolve(folderArg);
  const csvFiles = await listCsvFiles(folder);
  if (csvFiles.length === 0) {
    log(`No *.csv files found in ${folder}`);
    process.exit(1);
  }

  log(`Mode: ${GOOGLE_KEY ? 'Google Places API, Nominatim fallback' : 'Nominatim only (no GOOGLE_MAPS_API_KEY)'}`);
  if (DRY_RUN) log('Dry run: nothing will be written.');

  const data = await loadPlacesFile();
  const categoryById = new Map(data.categories.map((c) => [c.id, c]));
  const placeIds = new Set(data.places.map((p) => p.id));
  const knownUrls = new Set(data.places.map((p) => p.googleUrl).filter(Boolean));

  let added = 0;
  let skipped = 0;
  let unresolvedCount = 0;
  const unresolved = [];
  let rowNo = 0;
  let totalRows = 0;

  // First pass: parse everything so we can print [i/N] progress.
  const files = [];
  for (const file of csvFiles) {
    const text = await readFile(file, 'utf8');
    const rows = parseCsv(text);
    if (rows.length === 0) {
      warn(`${path.basename(file)} is empty`);
      continue;
    }
    const idx = headerIndex(rows[0]);
    if (!idx.has('title')) {
      warn(`${path.basename(file)} has no "Title" column; skipped`);
      continue;
    }
    const base = path.basename(file, path.extname(file));
    const catId = slugify(base);
    const dataRows = rows.slice(1);
    totalRows += dataRows.length;
    files.push({ base, catId, idx, dataRows });
  }

  for (const f of files) {
    // Category: reuse existing id, otherwise create one.
    if (!categoryById.has(f.catId)) {
      const used = new Set(data.categories.map((c) => c.color));
      const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[data.categories.length % PALETTE.length];
      const cat = { id: f.catId, name: f.base, emoji: guessEmoji(f.base), color };
      data.categories.push(cat);
      categoryById.set(f.catId, cat);
      log(`+ category "${cat.name}" (${cat.id}) ${cat.emoji} ${cat.color}`);
    } else {
      log(`= category "${categoryById.get(f.catId).name}" (${f.catId}) reused`);
    }

    log(`\n${path.basename(f.base)}.csv: ${f.dataRows.length} rows`);

    for (const row of f.dataRows) {
      rowNo++;
      const title = cell(row, f.idx, 'title');
      const prefix = `[${rowNo}/${totalRows}]`;
      if (!title) {
        skipped++;
        log(`${prefix} (no title) skipped`);
        continue;
      }
      const url = cell(row, f.idx, 'url') || undefined;
      if (url && knownUrls.has(url)) {
        skipped++;
        log(`${prefix} ${title}: already imported, skipped`);
        continue;
      }

      // ---- resolve location
      let loc = null;
      let source = '';
      try {
        if (GOOGLE_KEY) {
          loc = await googleSearchText(title);
          if (loc) source = 'google';
        }
        if (!loc) {
          loc = await nominatimSearch(title);
          if (loc) source = 'nominatim';
        }
      } catch (err) {
        warn(`${prefix} ${title}: lookup failed (${err.message})`);
        loc = null;
      }

      if (!loc) {
        unresolvedCount++;
        unresolved.push({ title, category: f.catId, url, note: cell(row, f.idx, 'note') || undefined });
        log(`${prefix} ${title}: UNRESOLVED`);
        continue;
      }

      // ---- district (reverse geocode)
      let district;
      try {
        district = await nominatimDistrict(loc.lat, loc.lng);
      } catch (err) {
        warn(`${prefix} ${title}: reverse geocode failed (${err.message})`);
      }

      const note = cell(row, f.idx, 'note');
      const comment = cell(row, f.idx, 'comment');
      const notes = [note, comment].filter(Boolean).join('\n') || undefined;
      const tags = [
        ...new Set(
          cell(row, f.idx, 'tags')
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean),
        ),
      ];

      const place = {
        id: makePlaceId(title, placeIds),
        name: title,
        category: f.catId,
        tags,
        lat: loc.lat,
        lng: loc.lng,
      };
      if (loc.address) place.address = loc.address;
      if (district) place.district = district;
      if (url) place.googleUrl = url;
      if (loc.googlePlaceId) place.googlePlaceId = loc.googlePlaceId;
      place.status = 'want';
      if (notes) place.notes = notes;
      place.visits = [];
      place.addedAt = new Date().toISOString();

      data.places.push(place);
      if (url) knownUrls.add(url);
      added++;
      log(
        `${prefix} ${title}: ${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)} via ${source}` +
          (district ? ` [${district}]` : ' [no district]'),
      );
    }
  }

  // ---- summary + output
  log('\n=== Summary ===');
  log(`Added:      ${added}`);
  log(`Skipped:    ${skipped}`);
  log(`Unresolved: ${unresolvedCount}`);
  for (const u of unresolved) log(`  - ${u.title} (${u.category})`);

  if (DRY_RUN) {
    log('\nDry run: places.json and unresolved.json were NOT written.');
    return;
  }

  await mkdir(path.dirname(PLACES_PATH), { recursive: true });
  await writeFile(PLACES_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');
  log(`\nWrote ${path.relative(process.cwd(), PLACES_PATH)} (${data.places.length} places total)`);

  if (unresolved.length > 0) {
    await writeFile(UNRESOLVED_PATH, JSON.stringify(unresolved, null, 2) + '\n', 'utf8');
    log(`Wrote ${path.relative(process.cwd(), UNRESOLVED_PATH)} (${unresolved.length} entries)`);
  }
}

main().catch((err) => {
  // Never print the API key: error messages here do not include request headers.
  process.stderr.write(`error: ${err.message}\n`);
  process.exit(1);
});

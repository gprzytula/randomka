// Applies a "[randomka] ..." GitHub issue to public/data/places.json.
// Used by .github/workflows/apply-change.yml. Plain Node, no dependencies.
//
// The issue body holds exactly one fenced block:
//   ```randomka-change
//   { "v": 1, "by": "name", "ops": [ ... ] }
//   ```
// Everything in the issue is untrusted input: it is only ever read from the
// event file and validated here; it is never interpolated into a shell.
// Only accounts listed in .github/change-authors.txt are served.

import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

// Keep in sync with src/lib/geo.ts and scripts/sync-maps-list.mjs.
export const BBOX = { south: 51.98, west: 20.40, north: 52.55, east: 21.36 };

export const TITLE_PREFIX = '[randomka] ';
const MAX_JSON_BYTES = 50 * 1024;
const MAX_OPS = 100;
const MAX_PUBLIC_OPS = 20; // more than this from an untrusted account waits for approval
const MAX_VISITS = 1000;
const MAX_PLACES = 5000;
const TRUSTED_ASSOCIATIONS = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const PUBLIC_OPS = ['add-place', 'rate'];
const ALL_OPS = ['add-place', 'update-place', 'delete-place', 'rate', 'visit', 'set-categories', 'set-modes'];

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}
/** Valid change, but the author is not allowed to make it without approval. */
export class ApprovalError extends ValidationError {}

const fail = (msg) => {
  throw new ValidationError(msg);
};

// ---------- primitives ----------

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const CONTROL = /[\u0000-\u001f\u007f]/;
const CONTROL_ML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/; // allows \t \n \r
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function str(v, label, max, { multiline = false, min = 1 } = {}) {
  if (typeof v !== 'string') fail(`${label} must be a string.`);
  const s = v.trim();
  if (s.length < min) fail(`${label} must not be empty.`);
  if (s.length > max) fail(`${label} is too long (max ${max} characters).`);
  if ((multiline ? CONTROL_ML : CONTROL).test(s)) fail(`${label} contains control characters.`);
  return s;
}

function intIn(v, label, lo, hi) {
  if (!Number.isInteger(v) || v < lo || v > hi) fail(`${label} must be an integer ${lo}-${hi}.`);
  return v;
}

function oneOf(v, label, options) {
  if (!options.includes(v)) fail(`${label} must be one of: ${options.join(', ')}.`);
  return v;
}

function strList(v, label, maxItems, maxLen) {
  if (!Array.isArray(v)) fail(`${label} must be an array.`);
  if (v.length > maxItems) fail(`${label} has too many items (max ${maxItems}).`);
  return [...new Set(v.map((x, i) => str(x, `${label}[${i}]`, maxLen)))];
}

function coord(v, label, lo, hi) {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${label} must be a number.`);
  if (v < lo || v > hi) fail(`${label} is outside the Warsaw area.`);
  return v;
}

function checkKeys(obj, allowed, label) {
  if (!isObj(obj)) fail(`${label} must be an object.`);
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) fail(`${label}: unknown field "${k}".`);
  }
}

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

const normName = (s) => slugify(s).replace(/-/g, '');

function randSuffix() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const b = randomBytes(4);
  return [...b].map((x) => chars[x % chars.length]).join('');
}

// ---------- place field validators ----------

const SETTINGS = ['indoor', 'outdoor', 'both'];
const SEASONS = ['summer', 'winter'];
const REVISIT_MONTHS = [1, 3, 6, 12, 24];
const GOOGLE_URL = /^https:\/\/maps\.google\.com\/\?cid=\d{1,25}$/;
const SHORT_GOOGLE_URL = /^https:\/\/maps\.app\.goo\.gl\/[A-Za-z0-9_-]{4,40}$/;
const PLACE_ID_RE = /^[A-Za-z0-9_-]{1,200}$/;
const PLACE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{4}$/;

/** Validators for fields shared by add-place and update-place (not coords). */
const FIELD = {
  name: (v) => str(v, 'name', 100),
  tags: (v) => strList(v, 'tags', 20, 40),
  address: (v) => str(v, 'address', 200),
  district: (v) => str(v, 'district', 60),
  googleUrl: (v) => {
    const raw = str(v, 'googleUrl', 200);
    if (GOOGLE_URL.test(raw)) return raw;
    // Short share links can't be resolved to a cid in the browser: accept them, minus tracking query/hash.
    const short = raw.replace(/[?#].*$/, '').replace(/\/$/, '');
    if (SHORT_GOOGLE_URL.test(short)) return short;
    return fail('googleUrl must look like https://maps.google.com/?cid=<digits> or https://maps.app.goo.gl/<id>.');
  },
  googlePlaceId: (v) => {
    const s = str(v, 'googlePlaceId', 200);
    if (!PLACE_ID_RE.test(s)) fail('googlePlaceId has invalid characters.');
    return s;
  },
  price: (v) => intIn(v, 'price', 1, 4),
  description: (v) => str(v, 'description', 200),
  notes: (v) => str(v, 'notes', 500, { multiline: true }),
  setting: (v) => oneOf(v, 'setting', SETTINGS),
  seasons: (v) => {
    if (!Array.isArray(v)) fail('seasons must be an array.');
    return [...new Set(v.map((s) => oneOf(s, 'seasons[]', SEASONS)))];
  },
  revisitMonths: (v) => {
    if (!REVISIT_MONTHS.includes(v)) fail('revisitMonths must be one of 1, 3, 6, 12, 24.');
    return v;
  },
  hours: (v) => str(v, 'hours', 200),
};

const ADD_KEYS = [
  'id', 'name', 'category', 'tags', 'lat', 'lng', 'address', 'district', 'googleUrl',
  'googlePlaceId', 'status', 'price', 'description', 'notes', 'setting', 'seasons', 'revisitMonths', 'hours',
  'visits', 'addedAt', 'addedBy',
];
const UPDATE_KEYS = [
  'name', 'category', 'tags', 'lat', 'lng', 'address', 'district', 'googleUrl',
  'googlePlaceId', 'status', 'price', 'description', 'notes', 'setting', 'seasons', 'revisitMonths', 'hours',
];
// Fields that may be removed by `unset` (required ones may not).
const UNSETTABLE = [
  'address', 'district', 'googleUrl', 'googlePlaceId', 'price', 'description', 'notes', 'setting',
  'seasons', 'revisitMonths', 'hours',
];

function checkNoDuplicate(places, { name, googleUrl }, exceptId) {
  const n = name !== undefined ? normName(name) : null;
  for (const p of places) {
    if (p.id === exceptId) continue;
    if (n && normName(p.name) === n) fail(`"${p.name}" is already on the list (same name).`);
    if (googleUrl && p.googleUrl === googleUrl) fail(`"${p.name}" is already on the list (same Google Maps link).`);
  }
}

// ---------- ops ----------

function opAddPlace(file, op, ctx) {
  checkKeys(op, ['op', 'place'], 'add-place');
  const p = op.place;
  checkKeys(p, ADD_KEYS, 'place');
  if (file.places.length >= MAX_PLACES) fail('The list is full.');

  const out = {};
  const name = FIELD.name(p.name);
  const category = str(p.category, 'category', 40);
  if (!file.categories.some((c) => c.id === category)) fail(`Unknown category "${category}".`);
  if (p.lat === undefined || p.lng === undefined) fail('lat and lng are required.');
  const lat = coord(p.lat, 'lat', BBOX.south, BBOX.north);
  const lng = coord(p.lng, 'lng', BBOX.west, BBOX.east);

  // id: slug(name)-xxxx; a missing/odd id is regenerated, a collision gets a fresh suffix.
  let id = typeof p.id === 'string' && PLACE_ID.test(p.id) && p.id.length <= 70 ? p.id : `${slugify(name)}-${randSuffix()}`;
  while (file.places.some((x) => x.id === id)) id = `${slugify(name)}-${randSuffix()}`;

  const googleUrl = p.googleUrl !== undefined ? FIELD.googleUrl(p.googleUrl) : undefined;
  checkNoDuplicate(file.places, { name, googleUrl }, null);

  out.id = id;
  out.name = name;
  out.category = category;
  out.tags = p.tags !== undefined ? FIELD.tags(p.tags) : [];
  out.lat = lat;
  out.lng = lng;
  for (const k of ['address', 'district']) if (p[k] !== undefined) out[k] = FIELD[k](p[k]);
  if (googleUrl) out.googleUrl = googleUrl;
  if (p.googlePlaceId !== undefined) out.googlePlaceId = FIELD.googlePlaceId(p.googlePlaceId);
  // `status` is legacy: accepted in old issues but ignored.
  for (const k of ['price', 'description', 'notes', 'setting', 'seasons', 'revisitMonths', 'hours']) if (p[k] !== undefined) out[k] = FIELD[k](p[k]);
  out.visits = [];
  out.addedAt = ctx.now;
  if (ctx.by) out.addedBy = ctx.by;

  file.places.push(out);
  return `added "${name}"`;
}

function findPlace(file, id) {
  const i = typeof id === 'string' ? file.places.findIndex((p) => p.id === id) : -1;
  if (i < 0) fail(`No place with id "${String(id).slice(0, 80)}".`);
  return i;
}

function opUpdatePlace(file, op) {
  checkKeys(op, ['op', 'id', 'set', 'unset'], 'update-place');
  const i = findPlace(file, op.id);
  const cur = file.places[i];
  const set = op.set === undefined ? {} : op.set;
  checkKeys(set, UPDATE_KEYS, 'set');
  const unset = op.unset === undefined ? [] : op.unset;
  if (!Array.isArray(unset)) fail('unset must be an array.');
  for (const k of unset) {
    if (!UNSETTABLE.includes(k)) fail(`Field "${String(k).slice(0, 40)}" cannot be unset.`);
    if (k in set) fail(`Field "${k}" is both set and unset.`);
  }
  if (!Object.keys(set).length && !unset.length) fail('update-place changes nothing.');

  const next = { ...cur };
  for (const [k, v] of Object.entries(set)) {
    if (k === 'category') {
      const c = str(v, 'category', 40);
      if (!file.categories.some((x) => x.id === c)) fail(`Unknown category "${c}".`);
      next.category = c;
    } else if (k === 'lat') next.lat = coord(v, 'lat', BBOX.south, BBOX.north);
    else if (k === 'lng') next.lng = coord(v, 'lng', BBOX.west, BBOX.east);
    else if (k === 'status') { /* legacy, ignored */ }
    else next[k] = FIELD[k](v);
  }
  for (const k of unset) delete next[k];
  checkNoDuplicate(file.places, { name: set.name, googleUrl: set.googleUrl }, cur.id);
  file.places[i] = next;
  return `updated "${cur.name}" (${[...Object.keys(set), ...unset.map((k) => `-${k}`)].join(', ')})`;
}

function opDeletePlace(file, op) {
  checkKeys(op, ['op', 'id'], 'delete-place');
  const i = findPlace(file, op.id);
  const [gone] = file.places.splice(i, 1);
  return `deleted "${gone.name}"`;
}

function opRate(file, op, ctx) {
  checkKeys(op, ['op', 'id', 'who', 'rating'], 'rate');
  const i = findPlace(file, op.id);
  const who = str(op.who, 'who', 40);
  if (FORBIDDEN_KEYS.has(who)) fail('Invalid "who".');
  const place = file.places[i];
  // `who` is only a typed name, so an untrusted account may add a rating but not touch one that is already saved.
  if (!ctx.trusted && ctx.savedRating(place.id, who)) {
    throw new ApprovalError(`Changing or removing ${who}'s rating of "${place.name}" needs maintainer approval (add label \`approved\`). Nothing was applied.`);
  }
  if (op.rating === null) {
    if (place.ratings && Object.prototype.hasOwnProperty.call(place.ratings, who)) {
      delete place.ratings[who];
      if (!Object.keys(place.ratings).length) delete place.ratings;
    }
    return `removed ${who}'s rating of "${place.name}"`;
  }
  checkKeys(op.rating, ['rating', 'note'], 'rating');
  const entry = { rating: intIn(op.rating.rating, 'rating.rating', 1, 5) };
  if (op.rating.note !== undefined && op.rating.note !== '') {
    entry.note = str(op.rating.note, 'rating.note', 300, { multiline: true });
  }
  place.ratings = { ...(place.ratings || {}), [who]: entry };
  return `${who} rated "${place.name}" ${entry.rating}/5`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A visit on one date (per-date ops let two people's visits merge). */
function opVisit(file, op, ctx) {
  checkKeys(op, ['op', 'id', 'date', 'remove'], 'visit');
  const i = findPlace(file, op.id);
  if (typeof op.date !== 'string' || !DATE_RE.test(op.date)) fail('date must look like YYYY-MM-DD.');
  const [y, m, d] = op.date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) fail('date is not a real calendar date.');
  if (y < 2000) fail('date is too far in the past (year 2000 or later).');
  const tomorrow = new Date(Date.parse(ctx.now) + 86400000).toISOString().slice(0, 10);
  if (op.date > tomorrow) fail('date is in the future.');
  if (op.remove !== undefined && op.remove !== true) fail('remove must be true when present.');
  const place = file.places[i];
  const cur = Array.isArray(place.visits) ? place.visits : [];
  const set = new Set(cur);
  if (op.remove) set.delete(op.date);
  else set.add(op.date);
  if (set.size > MAX_VISITS) fail(`Too many visits (max ${MAX_VISITS}).`);
  place.visits = [...set].sort().reverse();
  return `${op.remove ? 'removed' : 'added'} visit ${op.date} ${op.remove ? 'from' : 'to'} "${place.name}"`;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const SLUG_ID = /^[a-z0-9][a-z0-9-]{0,29}$/;

function opSetCategories(file, op) {
  checkKeys(op, ['op', 'categories'], 'set-categories');
  const list = op.categories;
  if (!Array.isArray(list) || !list.length) fail('categories must be a non-empty array.');
  if (list.length > 40) fail('Too many categories (max 40).');
  const seen = new Set();
  const cats = list.map((c, i) => {
    const label = `categories[${i}]`;
    checkKeys(c, ['id', 'name', 'emoji', 'color', 'kind', 'setting'], label);
    const id = str(c.id, `${label}.id`, 30);
    if (!SLUG_ID.test(id)) fail(`${label}.id must be lowercase letters, digits and dashes.`);
    if (seen.has(id)) fail(`Duplicate category id "${id}".`);
    seen.add(id);
    const out = { id, name: str(c.name, `${label}.name`, 40), emoji: str(c.emoji, `${label}.emoji`, 16) };
    const color = str(c.color, `${label}.color`, 7);
    if (!HEX.test(color)) fail(`${label}.color must be like #D7263D.`);
    out.color = color;
    out.kind = oneOf(c.kind, `${label}.kind`, ['food', 'activity']);
    if (c.setting !== undefined) out.setting = oneOf(c.setting, `${label}.setting`, SETTINGS);
    return out;
  });
  for (const old of file.categories) {
    if (seen.has(old.id)) continue;
    const used = file.places.filter((p) => p.category === old.id).length;
    if (used) fail(`Category "${old.id}" is still used by ${used} place(s) and cannot be removed.`);
    const m = (file.modes || []).find((x) => x.categories.includes(old.id));
    if (m) fail(`Category "${old.id}" is still used by mode "${m.name}" and cannot be removed.`);
  }
  file.categories = cats;
  return `set ${cats.length} categories`;
}

function opSetModes(file, op) {
  checkKeys(op, ['op', 'modes'], 'set-modes');
  const list = op.modes;
  if (!Array.isArray(list)) fail('modes must be an array.');
  if (list.length > 30) fail('Too many modes (max 30).');
  const seen = new Set();
  const modes = list.map((m, i) => {
    const label = `modes[${i}]`;
    checkKeys(m, ['id', 'name', 'categories', 'prices', 'tags'], label);
    const id = str(m.id, `${label}.id`, 40);
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) fail(`${label}.id has invalid characters.`);
    if (seen.has(id)) fail(`Duplicate mode id "${id}".`);
    seen.add(id);
    const categories = strList(m.categories, `${label}.categories`, 40, 30);
    for (const c of categories) if (!file.categories.some((x) => x.id === c)) fail(`${label}: unknown category "${c}".`);
    if (!Array.isArray(m.prices) || m.prices.length > 4) fail(`${label}.prices must be an array of 1-4.`);
    const prices = [...new Set(m.prices.map((x) => intIn(x, `${label}.prices[]`, 1, 4)))];
    return { id, name: str(m.name, `${label}.name`, 40), categories, prices, tags: strList(m.tags, `${label}.tags`, 20, 40) };
  });
  file.modes = modes;
  return `set ${modes.length} mode(s)`;
}

// ---------- public API ----------

/**
 * Validate and apply a parsed change to a places file.
 * @param file   parsed places.json (not mutated)
 * @param change parsed randomka-change JSON
 * @param opts   { trusted: boolean, now?: string }
 * @returns {{file: object, summary: string}}
 * @throws ValidationError (ApprovalError when only authorization is missing)
 */
export function applyChange(file, change, { trusted = false, now } = {}) {
  if (!isObj(change)) fail('The change must be a JSON object.');
  checkKeys(change, ['v', 'by', 'ref', 'ops'], 'change');
  if (change.v !== 1) fail('Unsupported change version (expected "v": 1).');
  // `ref` is an opaque client-side id so the app can find its issue again; it is not stored.
  if (change.ref !== undefined && !/^[a-z0-9]{6,16}$/.test(String(change.ref))) fail('"ref" must be 6-16 lowercase letters or digits.');
  let by = '';
  if (change.by !== undefined && change.by !== '') by = str(change.by, 'by', 40);
  if (!Array.isArray(change.ops) || !change.ops.length) fail('"ops" must be a non-empty array.');
  if (change.ops.length > MAX_OPS) fail(`Too many ops (max ${MAX_OPS}).`);
  for (const op of change.ops) {
    if (!isObj(op) || !ALL_OPS.includes(op.op)) fail(`Unknown op "${isObj(op) ? String(op.op).slice(0, 40) : typeof op}".`);
  }
  if (!trusted) {
    const bad = [...new Set(change.ops.map((o) => o.op).filter((o) => !PUBLIC_OPS.includes(o)))];
    if (bad.length) {
      throw new ApprovalError(`Op(s) ${bad.join(', ')} need maintainer approval (add label \`approved\`). Nothing was applied.`);
    }
    if (change.ops.length > MAX_PUBLIC_OPS) {
      throw new ApprovalError(`More than ${MAX_PUBLIC_OPS} changes at once need maintainer approval (add label \`approved\`). Nothing was applied.`);
    }
  }

  const work = structuredClone(file);
  if (!Array.isArray(work.places) || !Array.isArray(work.categories)) fail('places.json is malformed.');
  const savedRating = (id, who) => {
    const ratings = file.places.find((p) => p.id === id)?.ratings;
    return !!ratings && Object.prototype.hasOwnProperty.call(ratings, who);
  };
  const ctx = { now: now || new Date().toISOString(), by, trusted, savedRating };
  const handlers = {
    'add-place': (o) => opAddPlace(work, o, ctx),
    'update-place': (o) => opUpdatePlace(work, o),
    'delete-place': (o) => opDeletePlace(work, o),
    rate: (o) => opRate(work, o, ctx),
    visit: (o) => opVisit(work, o, ctx),
    'set-categories': (o) => opSetCategories(work, o),
    'set-modes': (o) => opSetModes(work, o),
  };
  const parts = change.ops.map((o, i) => {
    try {
      return handlers[o.op](o);
    } catch (e) {
      if (e instanceof ApprovalError) throw e;
      if (e instanceof ValidationError) throw new ValidationError(`Op #${i + 1} (${o.op}): ${e.message}`);
      throw e;
    }
  });
  assertNoNulls(work);
  const summary = parts.join('; ');
  return { file: work, summary };
}

function assertNoNulls(v, path = '$') {
  if (v === null || v === undefined) fail(`Internal check: null/undefined at ${path}.`);
  if (Array.isArray(v)) v.forEach((x, i) => assertNoNulls(x, `${path}[${i}]`));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) assertNoNulls(x, `${path}.${k}`);
}

/** Extract the single randomka-change block from an issue body. */
export function extractChange(body) {
  if (typeof body !== 'string') fail('The issue has no body.');
  const re = /^[ \t]*```randomka-change[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gm;
  const blocks = [...body.matchAll(re)];
  if (blocks.length !== 1) fail(`Expected exactly one \`randomka-change\` block, found ${blocks.length}.`);
  const raw = blocks[0][1];
  if (Buffer.byteLength(raw, 'utf8') > MAX_JSON_BYTES) fail(`Change is too large (max ${MAX_JSON_BYTES / 1024} KB).`);
  try {
    return JSON.parse(raw);
  } catch (e) {
    return fail(`The randomka-change block is not valid JSON (${e.message.slice(0, 120)}).`);
  }
}

// ---------- event wiring ----------

/** Neutralise @mentions and cap length so messages are safe to post. */
const safeMsg = (s) => String(s).replace(/@/g, '@\u200b').slice(0, 1500);
const oneLine = (s) => safeMsg(s).replace(/\s+/g, ' ').trim().slice(0, 150);

/** Parse .github/change-authors.txt: one numeric account ID per line; blank and # lines are ignored. */
export function approvedIds(text) {
  const ids = new Set();
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (!/^\d+$/.test(line)) throw new Error(`Bad line in the authors file: "${line.slice(0, 40)}".`);
    ids.add(Number(line));
  }
  return ids;
}

/**
 * Process an issues event. Returns a result and (when applied) the new file text.
 * status: skipped | applied | nochange | needs-approval | rejected
 * @param event    the issues event payload
 * @param fileText current text of places.json
 * @param {Set<number>} approved account IDs that may be served; both the author and the sender must be in it
 */
export function processEvent(event, fileText, approved) {
  const issue = event && event.issue;
  if (!issue || typeof issue.title !== 'string' || !issue.title.startsWith(TITLE_PREFIX)) {
    return { status: 'skipped', message: 'Not a randomka issue.' };
  }
  const isApproved = (id) => approved instanceof Set && approved.has(id);
  if (!isApproved(issue.user?.id) || !isApproved(event.sender?.id)) {
    return { status: 'skipped', message: 'Not an approved account.' };
  }
  if (issue.state && issue.state !== 'open') return { status: 'skipped', message: 'Issue is not open.' };
  if (event.action === 'labeled' && !(event.label && event.label.name === 'approved')) {
    return { status: 'skipped', message: 'Irrelevant label.' };
  }
  if (event.action !== 'opened' && event.action !== 'labeled') {
    return { status: 'skipped', message: 'Irrelevant action.' };
  }
  const labels = Array.isArray(issue.labels) ? issue.labels.map((l) => l && l.name) : [];
  const trusted = TRUSTED_ASSOCIATIONS.includes(issue.author_association) || labels.includes('approved');

  try {
    const change = extractChange(issue.body);
    const { file, summary } = applyChange(JSON.parse(fileText), change, { trusted });
    const text = JSON.stringify(file, null, 2) + '\n';
    if (text === fileText) return { status: 'nochange', message: 'The change did not alter anything.', summary: 'no changes' };
    return { status: 'applied', summary: oneLine(summary), message: safeMsg(`Applied: ${summary}.`), text };
  } catch (e) {
    if (e instanceof ApprovalError) return { status: 'needs-approval', message: safeMsg(e.message) };
    if (e instanceof ValidationError) return { status: 'rejected', message: safeMsg(e.message) };
    throw e;
  }
}

function setOutput(name, value) {
  const f = process.env.GITHUB_OUTPUT;
  if (!f) return;
  // Single-line values only.
  appendFileSync(f, `${name}=${String(value).replace(/[\r\n]+/g, ' ')}\n`);
}

function main() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) throw new Error('GITHUB_EVENT_PATH is not set.');
  const placesPath = process.env.PLACES_PATH || 'public/data/places.json';
  const outDir = process.env.RESULT_DIR || process.env.RUNNER_TEMP || '.';
  const authorsPath = process.env.AUTHORS_PATH || '.github/change-authors.txt';
  const event = JSON.parse(readFileSync(eventPath, 'utf8'));
  const fileText = readFileSync(placesPath, 'utf8');

  const r = processEvent(event, fileText, approvedIds(readFileSync(authorsPath, 'utf8')));
  if (r.status === 'applied') writeFileSync(placesPath, r.text);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'randomka-message.md'), `${r.message}\n`);
  writeFileSync(join(outDir, 'randomka-commit.txt'), `issue #${event.issue?.number}: ${r.summary || ''}\n`);
  setOutput('status', r.status);
  setOutput('message_file', join(outDir, 'randomka-message.md'));
  setOutput('commit_file', join(outDir, 'randomka-commit.txt'));
  console.log(`${r.status}: ${r.message}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

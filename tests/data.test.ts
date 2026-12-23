import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { knownTags } from '../src/i18n';
import { BBOX as GEO_BBOX, inWarsaw } from '../src/lib/geo';
import { parseOpeningHours } from '../src/lib/openingHours';
import { BBOX as ACTION_BBOX } from '../scripts/apply-change.mjs';
import type { PlacesFile } from '../src/types';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
// git may check the file out with CRLF (core.autocrlf on Windows); the repo format is LF.
const text = read('../public/data/places.json').replace(/\r\n/g, '\n');
const file = JSON.parse(text) as PlacesFile;
const catIds = new Set(file.categories.map((c) => c.id));
const groupIds = new Set((file.groups ?? []).map((g) => g.id));
const dupes = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i);

describe('places.json', () => {
  it('has the expected shape and formatting (2-space indent, trailing newline)', () => {
    expect(file.version).toBe(1);
    expect(file.places.length).toBeGreaterThan(0);
    expect(text).toBe(JSON.stringify(file, null, 2) + '\n');
  });
  it('has unique place ids in slug-xxxx form', () => {
    expect(dupes(file.places.map((p) => p.id))).toEqual([]);
    for (const p of file.places) expect(p.id, p.name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{4}$/);
  });
  it('has no duplicate Google links', () => {
    expect(dupes(file.places.map((p) => p.googleUrl).filter((u): u is string => !!u))).toEqual([]);
  });
  it('has unique category ids, and each category has a kind', () => {
    expect(dupes(file.categories.map((c) => c.id))).toEqual([]);
    for (const c of file.categories) expect(['food', 'activity'], c.id).toContain(c.kind);
  });
  it('uses only known categories', () => {
    for (const p of file.places) expect(catIds.has(p.category), `${p.name}: ${p.category}`).toBe(true);
  });
  it('uses only known groups', () => {
    expect(dupes((file.groups ?? []).map((g) => g.id))).toEqual([]);
    for (const p of file.places) if (p.group) expect(groupIds.has(p.group), `${p.name}: ${p.group}`).toBe(true);
  });
  it('has coordinates inside the Warsaw bbox', () => {
    for (const p of file.places) expect(inWarsaw(p.lat, p.lng), `${p.name} (${p.lat}, ${p.lng})`).toBe(true);
  });
  it('uses valid optional values and never null', () => {
    for (const p of file.places) {
      if (p.price !== undefined) expect([1, 2, 3, 4], p.name).toContain(p.price);
      if (p.revisitMonths !== undefined) expect([1, 3, 6, 12, 24], p.name).toContain(p.revisitMonths);
      if (p.setting !== undefined) expect(['indoor', 'outdoor', 'both'], p.name).toContain(p.setting);
      for (const s of p.seasons ?? []) expect(['summer', 'winter'], p.name).toContain(s);
      expect(Array.isArray(p.visits), p.name).toBe(true);
      expect(Number.isNaN(Date.parse(p.addedAt)), p.name).toBe(false);
      expect(Object.values(p).includes(null as never), p.name).toBe(false);
    }
  });
});

// These checks are NOT guaranteed by scripts/apply-change.mjs: it accepts free-text `hours`, any tag, any text in a
// description, and a delete-place that leaves a group with one member (then the group simply has no effect).
// A valid issue, even a stranger's add-place, could therefore make them fail and block every later deploy, so they run locally only.
describe.skipIf(process.env.CI)('data quality (local only)', () => {
  it('has parseable opening hours', () => {
    for (const p of file.places) if (p.hours !== undefined) expect(parseOpeningHours(p.hours), `${p.name}: ${p.hours}`).toBeDefined();
  });
  it('has a Polish label for every tag', () => {
    const known = new Set(knownTags.map(([id]) => id));
    const missing = [...new Set(file.places.flatMap((p) => p.tags))].filter((t) => !known.has(t));
    expect(missing).toEqual([]);
  });
  it('contains no secrets or e-mail addresses (public repo)', () => {
    expect(text).not.toMatch(/ghp_|github_pat_|AIza/);
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
  });
  it('has 2+ places in every defined group', () => {
    for (const id of groupIds) expect(file.places.filter((p) => p.group === id).length, id).toBeGreaterThanOrEqual(2);
  });
});

describe('BBOX copies', () => {
  const fromSource = (path: string) => {
    const m = /BBOX\s*=\s*\{([^}]*)\}/.exec(read(path));
    expect(m, path).not.toBeNull();
    return Object.fromEntries([...m![1].matchAll(/(\w+)\s*:\s*(-?[\d.]+)/g)].map(([, k, v]) => [k, Number(v)]));
  };
  const expected = { south: 51.98, west: 20.4, north: 52.55, east: 21.36 };
  it('are the documented Warsaw metro box', () => {
    expect(GEO_BBOX).toEqual(expected);
    expect(ACTION_BBOX).toEqual(expected);
  });
  it('match in src/lib/geo.ts, scripts/apply-change.mjs and scripts/sync-maps-list.mjs (read from source)', () => {
    expect(fromSource('../src/lib/geo.ts')).toEqual(expected);
    expect(fromSource('../scripts/apply-change.mjs')).toEqual(expected);
    expect(fromSource('../scripts/sync-maps-list.mjs')).toEqual(expected);
  });
});

describe('weather defaults on the real data', () => {
  it('no food category falls back to anything but indoor unless it sets its own', async () => {
    const { settingOf } = await import('../src/lib/weather');
    for (const c of file.categories.filter((c) => c.kind === 'food' && !c.setting)) {
      const probe = { id: 'x', name: 'x', category: c.id, tags: [], lat: 52.2, lng: 21, visits: [], addedAt: '' };
      expect(settingOf(probe, file.categories), c.id).toBe('indoor');
    }
  });
});

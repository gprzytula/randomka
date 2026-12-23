import { describe, expect, it } from 'vitest';
import { applyOps, diffToOps, isReflected, type Op } from '../src/lib/changes';
import type { PlacesFile } from '../src/types';
import { CATEGORIES, mkFile, mkPlace } from './helpers';

const clone = <T,>(v: T): T => structuredClone(v);

function before(): PlacesFile {
  return mkFile(
    [
      mkPlace({
        id: 'trattoria-aaaa',
        name: 'Trattoria',
        price: 2,
        description: 'Old text',
        tags: ['pizza'],
        visits: ['2026-02-01', '2025-12-24'],
        ratings: { Ala: { rating: 4, note: 'ok' }, Bob: { rating: 3 } },
        photo: { url: 'https://upload.wikimedia.org/x.jpg', page: 'https://commons.wikimedia.org/x', credit: 'Someone, CC BY' },
        group: 'chain-1',
      }),
      mkPlace({ id: 'pierogi-bbbb', name: 'Pierogi', category: 'polish', hours: 'Mo-Su 12:00-20:00' }),
      mkPlace({ id: 'park-cccc', name: 'Park', category: 'outdoor', seasons: ['summer'], revisitMonths: 3 }),
    ],
    { modes: [{ id: 'cheap', name: 'Tanio', categories: ['italian'], prices: [1], tags: [] }], groups: [{ id: 'chain-1', name: 'Chain', type: 'chain' }] },
  );
}

function after(): PlacesFile {
  const f = clone(before());
  const [t, pierogi, park] = f.places;
  t.name = 'Trattoria Roma';
  t.price = 3; // changed
  delete t.description; // removed
  t.tags = ['pizza', 'wine']; // changed
  t.visits = ['2026-06-01', '2026-02-01']; // added one, removed one
  t.ratings = { Ala: { rating: 5 }, Cezary: { rating: 2, note: 'meh' } }; // changed, removed Bob, added
  pierogi.hours = 'Mo-Fr 12:00-20:00'; // changed
  pierogi.district = 'Wola'; // added
  delete park.seasons;
  park.revisitMonths = 12;
  f.places.splice(2, 1); // delete the park
  f.places.push(
    mkPlace({ id: 'new-one-dddd', name: 'New One', category: 'games', price: 1, visits: ['2026-05-05', '2026-04-04'], ratings: { Ala: { rating: 5, note: 'wow' } } }),
  );
  f.categories = [...CATEGORIES, { id: 'cafes', name: 'Kawiarnie', emoji: '☕', color: '#C2338A', kind: 'food' }];
  f.modes = [{ id: 'cheap', name: 'Tanio', categories: ['italian', 'cafes'], prices: [1, 2], tags: [] }];
  return f;
}

describe('diffToOps / applyOps', () => {
  it('produces no ops for identical files', () => {
    expect(diffToOps(before(), before())).toEqual([]);
  });

  it('describes a field edit as one update-place op', () => {
    const a = before();
    a.places[0].price = 3;
    delete a.places[0].description;
    expect(diffToOps(before(), a)).toEqual<Op[]>([{ op: 'update-place', id: 'trattoria-aaaa', set: { price: 3 }, unset: ['description'] }]);
  });

  it('turns visit and rating changes into per-item ops', () => {
    const a = before();
    a.places[0].visits = ['2026-06-01', '2026-02-01'];
    a.places[0].ratings = { Ala: { rating: 4, note: 'ok' } };
    expect(diffToOps(before(), a)).toEqual<Op[]>([
      { op: 'visit', id: 'trattoria-aaaa', date: '2026-06-01' },
      { op: 'visit', id: 'trattoria-aaaa', date: '2025-12-24', remove: true },
      { op: 'rate', id: 'trattoria-aaaa', who: 'Bob', rating: null },
    ]);
  });

  it('applying the diff to the old file gives the new file (realistic mix of edits)', () => {
    const b = before();
    const a = after();
    const ops = diffToOps(b, a);
    expect(ops.map((o) => o.op)).toEqual(expect.arrayContaining(['update-place', 'add-place', 'delete-place', 'visit', 'rate', 'set-categories', 'set-modes']));
    expect(applyOps(b, ops)).toEqual(a);
  });

  it('round-trips a category removal (places move first, the category goes last)', () => {
    const b = before();
    const a = clone(b);
    a.places[1].category = 'italian';
    a.categories = a.categories.filter((c) => c.id !== 'polish');
    const ops = diffToOps(b, a);
    expect(ops.at(-1)?.op).toBe('set-categories');
    expect(applyOps(b, ops)).toEqual(a);
  });

  it('does not mutate its input', () => {
    const b = before();
    const snapshot = clone(b);
    applyOps(b, diffToOps(b, after()));
    expect(b).toEqual(snapshot);
  });

  it('is idempotent: applying the same ops twice changes nothing more', () => {
    const b = before();
    const ops = diffToOps(b, after());
    const once = applyOps(b, ops);
    expect(applyOps(once, ops)).toEqual(once);
  });

  it('keeps hand-maintained photo and group when a place is edited', () => {
    const b = before();
    const a = clone(b);
    a.places[0].name = 'Renamed';
    const out = applyOps(b, diffToOps(b, a));
    expect(out.places[0].photo).toEqual(b.places[0].photo);
    expect(out.places[0].group).toBe('chain-1');
  });

  it('never sends photo or group for a new place', () => {
    const b = before();
    const a = clone(b);
    a.places.push(mkPlace({ id: 'x-eeee', name: 'X', photo: { url: 'u', page: 'p', credit: 'c' }, group: 'chain-1' }));
    const add = diffToOps(b, a).find((o) => o.op === 'add-place');
    expect(add && add.op === 'add-place' && 'photo' in add.place).toBe(false);
    expect(add && add.op === 'add-place' && 'group' in add.place).toBe(false);
  });

  it('applyOps edge cases: unknown ids are skipped, unset cannot remove id', () => {
    const b = before();
    const out = applyOps(b, [
      { op: 'delete-place', id: 'nope' },
      { op: 'visit', id: 'nope', date: '2026-01-01' },
      { op: 'update-place', id: 'park-cccc', unset: ['id', 'revisitMonths'] },
    ]);
    expect(out.places).toHaveLength(3);
    expect(out.places[2].id).toBe('park-cccc');
    expect(out.places[2].revisitMonths).toBeUndefined();
  });
});

describe('isReflected', () => {
  const f = before();
  it('recognises ops whose effect is already in the file', () => {
    expect(isReflected(f, { op: 'visit', id: 'trattoria-aaaa', date: '2026-02-01' })).toBe(true);
    expect(isReflected(f, { op: 'visit', id: 'trattoria-aaaa', date: '2026-07-07' })).toBe(false);
    expect(isReflected(f, { op: 'delete-place', id: 'gone-zzzz' })).toBe(true);
    expect(isReflected(f, { op: 'rate', id: 'trattoria-aaaa', who: 'Bob', rating: { rating: 3 } })).toBe(true);
    expect(isReflected(f, { op: 'rate', id: 'trattoria-aaaa', who: 'Bob', rating: null })).toBe(false);
    expect(isReflected(f, { op: 'update-place', id: 'pierogi-bbbb', set: { hours: 'Mo-Su 12:00-20:00' } })).toBe(true);
    expect(isReflected(f, { op: 'update-place', id: 'pierogi-bbbb', set: { price: 2 } })).toBe(false);
  });
});

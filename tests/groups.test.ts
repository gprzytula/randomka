import { describe, expect, it } from 'vitest';
import { buildGroups, expandIds, groupKey, groupOf, groupRestingUntil, groupVisits, membersOf, shortAddress } from '../src/lib/groups';
import type { PlaceGroup } from '../src/types';
import { mkPlace } from './helpers';

const GROUPS: PlaceGroup[] = [
  { id: 'uki', name: 'UKI UKI', type: 'chain' },
  { id: 'skating', name: 'Łyżwy', type: 'activity' },
  { id: 'lonely', name: 'Only one', type: 'chain' },
];
const u1 = mkPlace({ id: 'u1-aaaa', group: 'uki', visits: ['2026-03-01', '2026-01-10'] });
const u2 = mkPlace({ id: 'u2-aaaa', group: 'uki', visits: ['2026-02-05'] });
const s1 = mkPlace({ id: 's1-aaaa', group: 'skating' });
const lone = mkPlace({ id: 'l1-aaaa', group: 'lonely' });
const ghost = mkPlace({ id: 'g1-aaaa', group: 'undefined-group' });
const plain = mkPlace({ id: 'p1-aaaa' });
const gi = buildGroups([u1, u2, s1, lone, ghost, plain], GROUPS);

describe('groups', () => {
  it('a group only takes effect with 2+ places', () => {
    expect([...gi.members.keys()]).toEqual(['uki']);
    expect(groupOf(gi, u1)?.id).toBe('uki');
    expect(groupOf(gi, s1)).toBeNull();
    expect(groupOf(gi, lone)).toBeNull();
  });
  it('ignores a group id with no definition', () => {
    expect(groupOf(gi, ghost)).toBeNull();
    expect(groupKey(gi, ghost)).toBe('g1-aaaa');
  });
  it('members of a group count as one draw slot', () => {
    expect(groupKey(gi, u1)).toBe('uki');
    expect(groupKey(gi, u2)).toBe('uki');
    expect(groupKey(gi, plain)).toBe('p1-aaaa');
    expect(groupKey(gi, s1)).toBe('s1-aaaa'); // a lone group member acts as ungrouped
  });
  it('membersOf returns the whole group, or just the place', () => {
    expect(membersOf(gi, u1)).toEqual([u1, u2]);
    expect(membersOf(gi, plain)).toEqual([plain]);
  });
  it('expandIds adds every location of a touched group', () => {
    expect([...expandIds(gi, ['u2-aaaa'])].sort()).toEqual(['u1-aaaa', 'u2-aaaa']);
    expect([...expandIds(gi, ['p1-aaaa', 's1-aaaa'])].sort()).toEqual(['p1-aaaa', 's1-aaaa']);
  });
  it('groupVisits merges the visits of the group, newest first', () => {
    expect(groupVisits(gi, u2)).toEqual(['2026-03-01', '2026-02-05', '2026-01-10']);
    expect(groupVisits(gi, s1)).toEqual(s1.visits);
  });
  it('groupRestingUntil takes the latest break end among the members', () => {
    const a = mkPlace({ id: 'a-aaaa', group: 'uki', revisitMonths: 3, visits: ['2026-01-10'] }); // until 10 Apr
    const b = mkPlace({ id: 'b-aaaa', group: 'uki', revisitMonths: 6, visits: ['2026-02-05'] }); // until 5 Aug
    const c = mkPlace({ id: 'c-aaaa', group: 'uki' }); // no break
    const g = buildGroups([a, b, c], GROUPS);
    const until = groupRestingUntil(g, a, new Date(2026, 2, 1))!;
    expect([until.getFullYear(), until.getMonth(), until.getDate()]).toEqual([2026, 7, 5]);
    expect(groupRestingUntil(g, a, new Date(2026, 7, 5))).toBeNull(); // drawable on that day
  });
});

describe('shortAddress', () => {
  it('drops postcode and city', () => {
    expect(shortAddress('Puławska 34, 02-512 Warszawa')).toBe('Puławska 34');
    expect(shortAddress('Złota 59, Warszawa')).toBe('Złota 59');
    expect(shortAddress(undefined)).toBe('');
  });
});

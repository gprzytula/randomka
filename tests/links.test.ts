import { describe, expect, it } from 'vitest';
import { googleComboLink } from '../src/lib/links';
import { mkPlace } from './helpers';

const withId = (name: string, id?: string) => mkPlace({ name, address: 'Street 1', ...(id ? { googlePlaceId: id } : {}) });
const params = (u: string) => new URL(u).searchParams;

describe('googleComboLink', () => {
  it('two stops: the first is a waypoint, the second the destination', () => {
    const u = googleComboLink([withId('Food', 'F1'), withId('Act', 'A1')]);
    expect(u).toBe('https://www.google.com/maps/dir/?api=1&travelmode=driving&waypoints=Food&destination=Act&destination_place_id=A1&waypoint_place_ids=F1');
  });
  it('three stops: two waypoints joined with |, the last is the destination', () => {
    const p = params(googleComboLink([withId('Food', 'F1'), withId('Act', 'A1'), withId('Cafe', 'C1')]));
    expect(p.get('waypoints')).toBe('Food|Act');
    expect(p.get('destination')).toBe('Cafe');
    expect(p.get('destination_place_id')).toBe('C1');
    expect(p.get('waypoint_place_ids')).toBe('F1|A1');
  });
  it('emits waypoint_place_ids only when every waypoint has an id', () => {
    const p = params(googleComboLink([withId('Food', 'F1'), withId('Act'), withId('Cafe', 'C1')]));
    expect(p.has('waypoint_place_ids')).toBe(false);
    expect(p.get('destination_place_id')).toBe('C1');
  });
  it('omits destination_place_id when the destination has none', () => {
    const p = params(googleComboLink([withId('Food', 'F1'), withId('Act')]));
    expect(p.has('destination_place_id')).toBe(false);
    expect(p.get('waypoint_place_ids')).toBe('F1');
  });
  it('strips | from waypoint text', () => {
    const p = params(googleComboLink([withId('A|B', 'F1'), withId('Act'), withId('Cafe')]));
    expect(p.get('waypoints')?.split('|')).toHaveLength(2);
  });
});

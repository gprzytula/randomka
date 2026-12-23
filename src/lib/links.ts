import type { Place } from '../types';

const enc = encodeURIComponent;

export function googlePlaceLink(p: Place): string {
  if (p.googleUrl) return p.googleUrl;
  let u = `https://www.google.com/maps/search/?api=1&query=${enc(`${p.name}, ${p.address ?? 'Warszawa'}`)}`;
  if (p.googlePlaceId) u += `&query_place_id=${enc(p.googlePlaceId)}`;
  return u;
}

/** Name/address/coords target for a Maps directions parameter. */
function target(p: Place): { q: string; id?: string } {
  if (p.googlePlaceId) return { q: p.name, id: p.googlePlaceId };
  if (p.address) return { q: `${p.name}, ${p.address}` };
  return { q: `${p.lat},${p.lng}` };
}

function dir(p: Place, mode: 'driving' | 'walking'): string {
  const base = `https://www.google.com/maps/dir/?api=1&travelmode=${mode}&destination=`;
  if (p.googlePlaceId) return `${base}${enc(p.name)}&destination_place_id=${enc(p.googlePlaceId)}`;
  if (p.address) return base + enc(`${p.name}, ${p.address}`);
  return `${base}${p.lat},${p.lng}`;
}

export const googleDriveLink = (p: Place) => dir(p, 'driving');
export const googleWalkLink = (p: Place) => dir(p, 'walking');

export function jakdojadeLink(p: Place): string {
  return `https://jakdojade.pl/warszawa/trasa/?tc=${p.lat}:${p.lng}&tn=${enc(p.name)}`;
}

/** Driving route from the user's position through the stops in order; the last one is the destination. */
export function googleComboLink(stops: Place[]): string {
  const ts = stops.map(target);
  const a = ts[ts.length - 1];
  const ws = ts.slice(0, -1);
  const wq = ws.map((w) => w.q.replace(/\|/g, ' ')).join('|');
  let u = `https://www.google.com/maps/dir/?api=1&travelmode=driving&waypoints=${enc(wq)}&destination=${enc(a.q)}`;
  if (a.id) u += `&destination_place_id=${enc(a.id)}`;
  if (ws.length && ws.every((w) => w.id)) u += `&waypoint_place_ids=${enc(ws.map((w) => w.id).join('|'))}`;
  return u;
}

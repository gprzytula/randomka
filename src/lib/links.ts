import type { Place } from '../types';

const enc = encodeURIComponent;

export function googlePlaceLink(p: Place): string {
  if (p.googleUrl) return p.googleUrl;
  let u = `https://www.google.com/maps/search/?api=1&query=${enc(`${p.name}, ${p.address ?? 'Warszawa'}`)}`;
  if (p.googlePlaceId) u += `&query_place_id=${enc(p.googlePlaceId)}`;
  return u;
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

import { locale } from '../i18n';

export const BBOX = { south: 51.98, west: 20.40, north: 52.55, east: 21.36 };
export const CENTER: [number, number] = [21.0122, 52.2297];
export const MAX_BOUNDS: [[number, number], [number, number]] = [
  [BBOX.west - 0.03, BBOX.south - 0.03],
  [BBOX.east + 0.03, BBOX.north + 0.03],
];

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Walking time for a straight-line distance: x1.3 detour at 4.8 km/h, whole minutes, at least 1. */
export function walkMinutes(km: number): number {
  return Math.max(1, Math.round((km * 1.3 / 4.8) * 60));
}

export function inWarsaw(lat: number, lng: number): boolean {
  return lat >= BBOX.south && lat <= BBOX.north && lng >= BBOX.west && lng <= BBOX.east;
}

/**
 * Snaps a point to a fixed grid (about 500 m). A grid, not random noise, so saving repeatedly
 * reveals nothing more. At most ~400 m off.
 */
export function coarsePoint(p: { lat: number; lng: number }): { lat: number; lng: number } {
  return {
    lat: Number((Math.round(p.lat / 0.005) * 0.005).toFixed(3)),
    lng: Number((Math.round(p.lng / 0.008) * 0.008).toFixed(3)),
  };
}

const nf1 = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });

export function formatKm(km: number): string {
  if (km < 1) return km < 0.05 ? '< 100 m' : `${Math.round(km * 10) * 100} m`;
  return `${(km < 10 ? nf1 : nf0).format(km)} km`;
}

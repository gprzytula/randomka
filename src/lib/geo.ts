export const BBOX = { south: 51.98, west: 20.55, north: 52.42, east: 21.36 };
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

export function inWarsaw(lat: number, lng: number): boolean {
  return lat >= BBOX.south && lat <= BBOX.north && lng >= BBOX.west && lng <= BBOX.east;
}

export function formatKm(km: number): string {
  return km < 1 ? `${Math.round(km * 10) * 100} m`.replace(/^0 m$/, '< 100 m') : `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

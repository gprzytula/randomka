/** Warsaw metro, SKM and train lines + stations (public/data/transit.json, built by `npm run transit`; © OpenStreetMap contributors, ODbL). Lazy, cached. */
let p: Promise<any | null> | null = null;
export function loadTransit(): Promise<any | null> {
  return (p ??= fetch(import.meta.env.BASE_URL + 'data/transit.json')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((v) => {
      if (!v) p = null; // allow a retry after a failure
      return v;
    }));
}

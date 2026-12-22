/** Warsaw dzielnica boundaries (public/data/districts.json; © OpenStreetMap contributors, ODbL, simplified). Lazy, cached. */
let p: Promise<any | null> | null = null;
export function loadDistricts(): Promise<any | null> {
  return (p ??= fetch(import.meta.env.BASE_URL + 'data/districts.json')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((v) => {
      if (!v) p = null; // allow a retry after a failure
      return v;
    }));
}

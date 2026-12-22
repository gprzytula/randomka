export interface ParsedShare {
  name?: string;
  address?: string;
  url?: string;
  lat?: number;
  lng?: number;
}

const URL_RE = /https?:\/\/[^\s<>"']+/gi;

function pickUrl(urls: string[]): string | undefined {
  return (
    urls.find((u) => /maps\.app\.goo\.gl|goo\.gl\/maps|google\.[a-z.]+\/maps/i.test(u)) ?? urls[0]
  );
}

export function coordsFromUrl(url: string): { lat: number; lng: number } | undefined {
  let s = url;
  try {
    s = decodeURIComponent(url);
  } catch {
    /* keep raw */
  }
  // Prefer the place pin (!3d..!4d..) over the viewport centre (@lat,lng)
  const pin = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  const at = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  const m = pin ?? at;
  if (!m) return undefined;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
}

/** The place name in a long Google URL: `/maps/place/Hala+Koszyki/@52.2,21.0,17z/…` → "Hala Koszyki". */
export function nameFromUrl(url: string): string | undefined {
  const m = url.match(/\/maps\/place\/([^/@?#]+)/i);
  if (!m) return undefined;
  const raw = m[1].replace(/\+/g, ' ');
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  name = name.trim();
  return name && !/^-?\d+(?:\.\d+)?\s*,\s*-?\d/.test(name) ? name : undefined; // a coordinate pair is not a name
}

/**
 * Pure: turns Android share-target params into a prefill for the Add screen.
 *
 * Examples:
 *  parseShare({ title: 'Hala Koszyki', text: 'Koszykowa 63, Warszawa\nhttps://maps.app.goo.gl/abc123' })
 *    → { name: 'Hala Koszyki', address: 'Koszykowa 63, Warszawa', url: 'https://maps.app.goo.gl/abc123' }
 *  parseShare({ text: 'Pizzeria Montana\nMarszałkowska 1\nhttps://maps.app.goo.gl/xyz' })
 *    → { name: 'Pizzeria Montana', address: 'Marszałkowska 1', url: 'https://maps.app.goo.gl/xyz' }
 *  parseShare({ url: 'https://www.google.com/maps/place/Foo/@52.2297,21.0122,17z/data=!3d52.23!4d21.01' })
 *    → { url: '…', lat: 52.23, lng: 21.01 }   // !3d!4d beats @; coordinates skip geocoding
 *  parseShare({ title: 'https://maps.app.goo.gl/q', text: '' })
 *    → { url: 'https://maps.app.goo.gl/q' }   // a URL title is never used as the name
 */
export function parseShare(params: { title?: string | null; text?: string | null; url?: string | null }): ParsedShare {
  const title = (params.title ?? '').trim();
  const strings = [params.title, params.text, params.url].filter((s): s is string => !!s && !!s.trim());
  const all = strings.join('\n');
  const urls = (all.match(URL_RE) ?? []).map((u) => u.replace(/[.,;)]+$/, ''));
  const url = pickUrl(urls);

  const lines = strings
    .join('\n')
    .replace(URL_RE, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: ParsedShare = {};
  if (url) out.url = url;

  const titleIsUrl = /^https?:\/\//i.test(title);
  let rest = lines;
  if (title && !titleIsUrl) {
    out.name = title;
    rest = lines.filter((l) => l !== title);
  } else if (lines.length) {
    out.name = lines[0];
    rest = lines.slice(1);
  }
  if (rest.length) out.address = rest.join(', ');

  if (url) {
    if (!out.name) {
      const n = nameFromUrl(url);
      if (n) out.name = n;
    }
    const c = coordsFromUrl(url);
    if (c) Object.assign(out, c);
  }
  return out;
}

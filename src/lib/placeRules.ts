import type { Place } from '../types';

/**
 * Client copies of the server's naming rules (slugify / normName / checkNoDuplicate in scripts/apply-change.mjs).
 * Keep them in sync: the server rejects the whole batch when a new place repeats a name (ignoring case,
 * accents, spaces and punctuation, over the first 60 characters) or a Google link.
 */
export function slugify(input: string): string {
  const s = String(input)
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .replace(/ø/g, 'o')
    .replace(/Ø/g, 'O')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return s || 'item';
}
export const normName = (s: string) => slugify(s).replace(/-/g, '');

/** The existing place that has the same normalized name or the same Google link, if any. */
export function findDuplicate(places: Place[], { name, googleUrl }: { name?: string; googleUrl?: string }): Place | null {
  const n = name?.trim() ? normName(name) : null;
  for (const p of places) {
    if (n && normName(p.name) === n) return p;
    if (googleUrl && p.googleUrl === googleUrl) return p;
  }
  return null;
}

/** `slug(name)-xxxx`: the slug is at most 40 characters and never ends in a dash; the suffix is exactly 4 of [a-z0-9]. */
export function makeId(name: string, taken: { id: string }[]): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const slug = slugify(name).slice(0, 40).replace(/-+$/, '') || 'place';
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    const id = `${slug}-${Array.from(bytes, (b) => chars[b % chars.length]).join('')}`;
    if (!taken.some((p) => p.id === id)) return id;
  }
}

import { knownTags, tagLabel } from '../i18n';
import { norm } from './norm';

export const MAX_TAG = 40;

/** Does a tag id match a search query (matches the label and the id, accent-insensitive)? */
export function tagMatches(id: string, query: string): boolean {
  const q = norm(query.trim().replace(/^#/, ''));
  return !q || norm(id).includes(q) || norm(tagLabel(id)).includes(q);
}

/** Typed text → tag id: a known label or id maps to the existing id, anything else becomes a new hyphenated tag. */
export function tagFromInput(raw: string, existing: string[] = []): string {
  const text = raw.trim().replace(/^#/, '');
  const n = norm(text).replace(/[\s-]+/g, ' ');
  if (!n) return '';
  const same = (a: string) => norm(a).replace(/[\s-]+/g, ' ') === n;
  const known = knownTags.find(([id, label]) => same(label) || same(id));
  if (known) return known[0];
  const have = existing.find((id) => same(id) || same(tagLabel(id)));
  if (have) return have;
  return text.toLowerCase().replace(/\s+/g, '-').slice(0, MAX_TAG);
}

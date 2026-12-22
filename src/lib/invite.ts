import type { Place } from '../types';
import { showToast } from '../state';
import { googlePlaceLink } from './links';
import { t } from '../i18n';

/** The invitation: where we go and a Maps link per place. No app link, no user or home location. */
export function inviteText(places: Place[]): string {
  const [a, b] = places;
  if (!b) return [t.invite.one(a.name), a.district, googlePlaceLink(a)].filter(Boolean).join('\n');
  return [t.invite.two(a.name, b.name), googlePlaceLink(a), googlePlaceLink(b)].join('\n');
}

/** Share through the system menu, else copy. Call straight from a click (share needs the user gesture). */
export async function invite(places: Place[]): Promise<void> {
  if (!places.length) return;
  const text = inviteText(places);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text }); // text only: Android joins text and url inconsistently
      return;
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return; // the user cancelled
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast(t.invite.copied);
  } catch {
    showToast(t.invite.failed, 'err');
  }
}

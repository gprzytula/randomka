import type { Category, Place } from '../types';
import { renderInviteCard } from './inviteCard';
import { showToast } from '../state';
import { googlePlaceLink } from './links';
import { t } from '../i18n';

/** The invitation: where we go and a Maps link per place. No app link, no user or home location. */
export function inviteText(places: Place[]): string {
  const [a, b, c] = places;
  if (!b) return [t.invite.one(a.name), a.district, googlePlaceLink(a)].filter(Boolean).join('\n');
  if (c) return [t.invite.three(a.name, b.name, c.name), ...[a, b, c].map(googlePlaceLink)].join('\n');
  return [t.invite.two(a.name, b.name), googlePlaceLink(a), googlePlaceLink(b)].join('\n');
}

let sharing = false;
const sleep = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));

/** Share the image card plus text through the system menu, else text, else copy. Call straight from a click (share needs the user gesture). */
export async function invite(places: Place[], categories: Category[] = []): Promise<void> {
  if (!places.length || sharing) return; // a second navigator.share while one is open throws
  sharing = true;
  try {
    const text = inviteText(places);
    if (typeof navigator.share === 'function') {
      // activation lasts ~5 s: give the card 2 s, then fall back to text
      const file = await Promise.race([renderInviteCard(places, categories), sleep(2000)]);
      try {
        if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text });
        else await navigator.share({ text }); // text only: Android joins text and url inconsistently
        return;
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return; // the user cancelled
      }
      if (file) {
        try {
          await navigator.share({ text });
          return;
        } catch (e) {
          if ((e as DOMException)?.name === 'AbortError') return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast(t.invite.copied);
    } catch {
      showToast(t.invite.failed, 'err');
    }
  } finally {
    sharing = false;
  }
}

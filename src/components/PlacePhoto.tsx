import { useEffect, useState } from 'preact/hooks';
import type { Place } from '../types';
import { t } from '../i18n';

const okUrl = (u: unknown, host: string) => {
  if (typeof u !== 'string') return false;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.hostname === host;
  } catch {
    return false;
  }
};

/** Wikimedia photo (hotlinked) with its credit. Renders nothing when missing, suspicious or offline. */
export function PlacePhoto({ place }: { place: Place }) {
  const [failed, setFailed] = useState(false);
  const p = place.photo;
  useEffect(() => setFailed(false), [p?.url]);
  if (!p || failed || !okUrl(p.url, 'upload.wikimedia.org') || !okUrl(p.page, 'commons.wikimedia.org')) return null;
  return (
    <figure class="place-photo">
      <div class="place-photo-img">
        <img src={p.url} alt={place.name} loading="lazy" referrerpolicy="no-referrer" decoding="async" onError={() => setFailed(true)} />
      </div>
      <figcaption>
        <a href={p.page} target="_blank" rel="noopener noreferrer">{t.invite.photoBy}: {p.credit}</a>
      </figcaption>
    </figure>
  );
}

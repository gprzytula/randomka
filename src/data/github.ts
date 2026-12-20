import type { PlacesFile, Settings } from '../types';
import { t } from '../i18n';

const FILE_PATH = 'public/data/places.json';
const API = 'https://api.github.com';

export function utf8ToBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(bin);
}

export function base64ToUtf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export class GithubError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function headers(s: Settings): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${s.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export function isConfigured(s: Settings): boolean {
  return !!(s.token && s.owner && s.repo);
}

function contentsUrl(s: Settings): string {
  return `${API}/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${FILE_PATH}`;
}

export async function getFile(s: Settings): Promise<{ data: PlacesFile; sha: string }> {
  const r = await fetch(`${contentsUrl(s)}?ref=${encodeURIComponent(s.branch)}`, {
    headers: headers(s),
    cache: 'no-store',
  });
  if (!r.ok) throw new GithubError(r.status, `GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return { data: JSON.parse(base64ToUtf8(j.content)) as PlacesFile, sha: j.sha as string };
}

export async function putFile(
  s: Settings,
  data: PlacesFile,
  sha: string,
  message: string,
): Promise<void> {
  const body = JSON.stringify({
    message,
    content: utf8ToBase64(JSON.stringify(data, null, 2) + '\n'),
    sha,
    branch: s.branch,
  });
  const r = await fetch(contentsUrl(s), {
    method: 'PUT',
    headers: { ...headers(s), 'Content-Type': 'application/json' },
    body,
  });
  if (!r.ok) throw new GithubError(r.status, `GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export async function getLogin(s: Settings): Promise<string> {
  const r = await fetch(`${API}/user`, { headers: headers(s) });
  if (!r.ok) throw new GithubError(r.status, r.status === 401 ? t.settings_.invalidToken : `GitHub ${r.status}`);
  return (await r.json()).login as string;
}

/**
 * Read-modify-write with retry on sha conflict (409/422).
 * Returns the saved data.
 */
export async function mutatePlaces(
  s: Settings,
  message: string,
  fn: (current: PlacesFile) => PlacesFile,
): Promise<PlacesFile> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, sha } = await getFile(s);
    const next = fn(data);
    try {
      await putFile(s, next, sha, message);
      return next;
    } catch (e) {
      lastErr = e;
      if (e instanceof GithubError && (e.status === 409 || e.status === 422)) continue;
      throw e;
    }
  }
  throw lastErr;
}

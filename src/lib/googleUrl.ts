/**
 * Turn a pasted Google Maps link into the form the server accepts (see FIELD.googleUrl in
 * scripts/apply-change.mjs), or undefined. A link the server would reject must never be stored: it would
 * make the whole batch of changes fail.
 *
 *  https://maps.google.com/?cid=123                       → same
 *  https://maps.app.goo.gl/AbC123?g_st=ic#x               → https://maps.app.goo.gl/AbC123
 *  https://www.google.com/maps/place/X/data=!1s0x47:0xa1  → https://maps.google.com/?cid=<0xa1 as decimal>
 */
const CID_URL = /^https:\/\/maps\.google\.com\/\?cid=\d{1,25}$/;
const SHORT_URL = /^https:\/\/maps\.app\.goo\.gl\/[A-Za-z0-9_-]{4,40}$/;
const GOOGLE_HOST = /^(?:[a-z0-9-]+\.)*google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;
const FEATURE_ID = /0x[0-9a-f]+:0x([0-9a-f]{1,32})/i;

export function normalizeGoogleUrl(raw: string): string | undefined {
  const s = raw.trim();
  if (!s || s.length > 2000) return undefined;
  if (CID_URL.test(s)) return s;
  const short = s.replace(/[?#].*$/, '').replace(/\/$/, '');
  if (SHORT_URL.test(short)) return short;
  let u: URL;
  try { u = new URL(s); } catch { return undefined; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
  if (!GOOGLE_HOST.test(u.hostname)) return undefined;
  if (!u.pathname.startsWith('/maps') && u.hostname.split('.')[0] !== 'maps') return undefined;
  const cid = u.searchParams.get('cid');
  if (cid !== null) return /^\d{1,25}$/.test(cid) ? `https://maps.google.com/?cid=${cid}` : undefined;
  let decoded = s;
  try { decoded = decodeURIComponent(s); } catch { /* keep raw */ }
  const m = decoded.match(FEATURE_ID);
  return m ? `https://maps.google.com/?cid=${BigInt.asUintN(64, BigInt('0x' + m[1])).toString()}` : undefined;
}

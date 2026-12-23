import type { Category, Place } from '../types';
import { t } from '../i18n';
import { priceLabel } from './price';

const W = 1080;
const H = 1350;
const FONT = '"Nunito Variable", system-ui, sans-serif';
const INK = '#1F1A15';
const MUTED = '#6B6159';
const ACCENT = '#D7263D';
const BG = '#FBF7F2';

type RGB = [number, number, number];
function rgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = parseInt(m ? m[1] : '888888', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** `a` over `b` at `p` (0..1), as a plain rgb() string canvas always parses. */
function mix(a: string, b: string, p: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `rgb(${[0, 1, 2].map((i) => Math.round(x[i] * p + y[i] * (1 - p))).join(',')})`;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** Wrap by measured width; a single word wider than the line is broken by characters. */
function wrap(c: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let cur = '';
  const push = () => { if (cur) lines.push(cur); cur = ''; };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? cur + ' ' + word : word;
    if (c.measureText(next).width <= maxW) { cur = next; continue; }
    push();
    if (c.measureText(word).width <= maxW) { cur = word; continue; }
    for (const ch of word) { // Array of code points: never splits a surrogate pair
      if (cur && c.measureText(cur + ch).width > maxW) push();
      cur += ch;
    }
  }
  push();
  return lines;
}

function clamp(c: CanvasRenderingContext2D, lines: string[], max: number, maxW: number): string[] {
  if (lines.length <= max) return lines;
  const out = lines.slice(0, max);
  let last = out[max - 1];
  while (last && c.measureText(last + '…').width > maxW) last = [...last].slice(0, -1).join('');
  out[max - 1] = last.trimEnd() + '…';
  return out;
}

interface Layout { nameLines: string[]; nameSize: number; metaSize: number; descLines: string[]; descSize: number; emoji: number; height: number }

function layoutCard(c: CanvasRenderingContext2D, p: Place, meta: string, maxW: number, maxH: number, big: boolean): Layout {
  const emoji = big ? 200 : 110;
  const metaSize = big ? 38 : 30;
  const descSize = big ? 36 : 28;
  const gap = big ? 28 : 14;
  const descMax = big ? 3 : 2;
  c.font = `500 ${descSize}px ${FONT}`;
  const descLines = p.description ? clamp(c, wrap(c, p.description, maxW), descMax, maxW) : [];
  const fixed = emoji + gap + (meta ? metaSize * 1.3 + gap : 0) + (descLines.length ? descLines.length * descSize * 1.35 + gap : 0);
  const start = big ? 92 : 56;
  const min = big ? 40 : 28;
  let size = start;
  for (;;) {
    c.font = `800 ${size}px ${FONT}`;
    const raw = wrap(c, p.name, maxW);
    const lines = raw.length > 3 && size > min ? raw : clamp(c, raw, 3, maxW);
    const height = fixed + lines.length * size * 1.15 + gap;
    if ((raw.length <= 3 && height <= maxH) || size <= min) {
      return { nameLines: lines, nameSize: size, metaSize, descLines, descSize, emoji, height };
    }
    size -= 2;
  }
}

function cardBg(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.save();
  c.shadowColor = 'rgba(31,26,21,0.14)';
  c.shadowBlur = 70;
  c.shadowOffsetY = 24;
  c.fillStyle = '#ffffff';
  roundRect(c, x, y, w, h, 56);
  c.fill();
  c.restore();
}

/** Tinted circle of diameter `d` centred at (cx, cy) with the category emoji. */
function emojiCircle(c: CanvasRenderingContext2D, cx: number, cy: number, d: number, color: string, emoji: string) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = mix(color, '#ffffff', 0.18);
  c.beginPath();
  c.arc(cx, cy, d / 2, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = INK;
  c.font = `${Math.round(d * 0.52)}px ${FONT}, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"`;
  c.fillText(emoji, cx, cy + d * 0.04);
}

const metaOf = (p: Place, cat: Category | undefined) => [cat?.name, p.district, p.price ? priceLabel(p.price) : ''].filter(Boolean).join(' · ');

/** Compact row card (emoji left, text right) for three places. */
function drawRow(c: CanvasRenderingContext2D, p: Place, cat: Category | undefined, x: number, y: number, w: number, h: number) {
  const color = cat?.color ?? '#888888';
  const meta = metaOf(p, cat);
  cardBg(c, x, y, w, h);
  const d = 130;
  const padL = 48;
  emojiCircle(c, x + padL + d / 2, y + h / 2, d, color, cat?.emoji ?? '📍');

  const tx = x + padL + d + 36;
  const maxW = x + w - 40 - tx;
  const metaSize = 28;
  const descSize = 28;
  c.font = `500 ${descSize}px ${FONT}`;
  const desc = p.description ? clampOne(c, p.description, maxW) : '';
  const rest = (meta ? metaSize * 1.3 + 8 : 0) + (desc ? descSize * 1.35 + 8 : 0);
  let size = 52;
  let lines: string[];
  for (;;) {
    c.font = `800 ${size}px ${FONT}`;
    const raw = wrap(c, p.name, maxW);
    lines = clamp(c, raw, 2, maxW);
    if ((raw.length <= 2 && lines.length * size * 1.15 + rest <= h - 50) || size <= 30) break;
    size -= 2;
  }
  let cy = y + (h - (lines.length * size * 1.15 + rest)) / 2;
  c.textAlign = 'left';
  c.textBaseline = 'top';
  c.fillStyle = INK;
  for (const line of lines) { c.fillText(line, tx, cy); cy += size * 1.15; }
  cy += 8;
  if (meta) {
    c.font = `700 ${metaSize}px ${FONT}`;
    c.fillStyle = mix(color, INK, 0.45);
    c.fillText(clampOne(c, meta, maxW), tx, cy);
    cy += metaSize * 1.3 + 8;
  }
  if (desc) {
    c.font = `500 ${descSize}px ${FONT}`;
    c.fillStyle = MUTED;
    c.fillText(desc, tx, cy);
  }
}

function drawCard(c: CanvasRenderingContext2D, p: Place, cat: Category | undefined, x: number, y: number, w: number, h: number, big: boolean) {
  const color = cat?.color ?? '#888888';
  const meta = metaOf(p, cat);
  const padX = big ? 64 : 48;
  const L = layoutCard(c, p, meta, w - padX * 2, h - (big ? 100 : 60), big);
  cardBg(c, x, y, w, h);

  const gap = big ? 28 : 14;
  let cy = y + (h - L.height) / 2 + gap / 2;
  const cx = x + w / 2;
  emojiCircle(c, cx, cy + L.emoji / 2, L.emoji, color, cat?.emoji ?? '📍');
  cy += L.emoji + gap;

  c.textBaseline = 'top';
  c.font = `800 ${L.nameSize}px ${FONT}`;
  c.fillStyle = INK;
  for (const line of L.nameLines) { c.fillText(line, cx, cy); cy += L.nameSize * 1.15; }
  cy += gap;
  if (meta) {
    c.font = `700 ${L.metaSize}px ${FONT}`;
    c.fillStyle = mix(color, INK, 0.45);
    c.fillText(clampOne(c, meta, w - padX * 2), cx, cy);
    cy += L.metaSize * 1.3 + gap;
  }
  c.font = `500 ${L.descSize}px ${FONT}`;
  c.fillStyle = MUTED;
  for (const line of L.descLines) { c.fillText(line, cx, cy); cy += L.descSize * 1.35; }
}

function clampOne(c: CanvasRenderingContext2D, s: string, maxW: number): string {
  return clamp(c, wrap(c, s, maxW), 1, maxW)[0] ?? '';
}

function loadMascot(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 1200);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.width = 256;
    img.height = 256;
    img.src = import.meta.env.BASE_URL + 'icon.svg';
  });
}

/** 1080x1350 invitation card (always the light palette). Null on any failure: it only decorates the text. */
export async function renderInviteCard(places: Place[], categories: Category[]): Promise<File | null> {
  try {
    const list = places.slice(0, 3);
    if (!list.length) return null;
    const sample = [t.invite.cardHeading, 'randomka', ...list.flatMap((p) => [p.name, p.description ?? '', p.district ?? ''])].join('');
    if (document.fonts?.load) {
      await Promise.all(['500', '700', '800'].map((w) => document.fonts.load(`${w} 40px "Nunito Variable"`, sample).catch(() => [])));
    }
    const mascot = await loadMascot();
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d');
    if (!c) return null;

    const cat = (p: Place) => categories.find((x) => x.id === p.category);
    const base = cat(list[0])?.color ?? '#888888';
    c.fillStyle = BG;
    c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W / 2, H * 0.28, 0, W / 2, H * 0.28, H * 0.72);
    g.addColorStop(0, mix(base, '#ffffff', 0.18));
    g.addColorStop(1, BG);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = ACCENT;
    c.font = `800 46px ${FONT}`;
    c.fillText(clampOne(c, t.invite.cardHeading, W - 160), W / 2, 120);

    const cardX = 80;
    const cardW = W - cardX * 2;
    if (list.length === 1) {
      drawCard(c, list[0], cat(list[0]), cardX, 200, cardW, 880, true);
    } else if (list.length === 3) {
      const rh = 290;
      list.forEach((p, i) => drawRow(c, p, cat(p), cardX, 190 + i * (rh + 45), cardW, rh));
    } else {
      const ch = 410;
      drawCard(c, list[0], cat(list[0]), cardX, 190, cardW, ch, false);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = ACCENT;
      c.font = `800 64px ${FONT}`;
      c.fillText('+', W / 2, 190 + ch + 40);
      drawCard(c, list[1], cat(list[1]), cardX, 190 + ch + 80, cardW, ch, false);
    }

    const fy = H - 120;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.font = `800 52px ${FONT}`;
    const tw = c.measureText('randomka').width;
    const icon = 88;
    const total = (mascot ? icon + 20 : 0) + tw;
    let fx = (W - total) / 2;
    if (mascot) {
      c.save();
      roundRect(c, fx, fy - icon / 2, icon, icon, 22);
      c.clip();
      c.drawImage(mascot, fx, fy - icon / 2, icon, icon);
      c.restore();
      fx += icon + 20;
    }
    c.fillStyle = ACCENT;
    c.fillText('randomka', fx, fy + 2);

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    return blob ? new File([blob], 'randomka.png', { type: 'image/png' }) : null;
  } catch {
    return null;
  }
}

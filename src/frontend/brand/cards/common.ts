// What the packs' share cards have in common: pictures, color, light, words and the facts every card says. Canvas 2D only,
// and no canvas `filter` or `letterSpacing` (older WebKit has neither), so the Mac app and a browser draw the same picture.
import { inApp } from '../../../platform/host.js';
import type { CardStop, G, LineCardData, PassCardData, PassStamp, StampData, StubCardData, YearCardData } from './types.js';

export const W = 1200, H = 675;
const BODY = '"Zen Kaku Gothic New", system-ui, sans-serif';
/** The faces. The packs' own title fonts are Latin only: Japanese comes from Zen Kaku Gothic New at weight 900. */
export const F = {
  body: BODY, dot: '"DotGothic16", monospace',
  dela: '"Dela Gothic One", "Zen Kaku Gothic New", sans-serif', // has its own Japanese
  maru: '"Zen Maru Gothic", "Zen Kaku Gothic New", sans-serif',
  antique: '"Zen Antique", "Zen Kaku Gothic New", sans-serif',
};

// ---- pictures and fonts ----
/** A picture a canvas may draw, or null: a missing one shouldn't stop the card. */
export const pic = (src: string | null | undefined): Promise<HTMLImageElement | null> => new Promise(res => {
  if (!src) { res(null); return; }
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => res(null);
  // The Mac app fetches pictures itself and serves them from its own origin (AniList refuses CORS to animetro://).
  if (inApp && /^https:/.test(src)) return void (i.src = `__image?u=${encodeURIComponent(src)}`);
  i.crossOrigin = 'anonymous';
  // The page already showed this picture without CORS, and Chrome reuses that cached copy, which a canvas
  // may not read. A query string gives the card its own CORS copy (AniList's image server ignores it).
  i.src = /^https:/.test(src) ? `${src}${src.includes('?') ? '&' : '?'}card` : src;
});
/** One of a pack's own pictures. */
export const art = (id: string, name: string): Promise<HTMLImageElement | null> => pic(`packs/${id}/${name}`);

/** Asks for the fonts a card is about to use, with the very characters it will write: a font no element uses is never
 *  asked for otherwise, and Japanese comes in many files. title is the pack's own font, at weight 900. */
export async function fonts(title: string, data: unknown): Promise<void> {
  const set = document.fonts as FontFaceSet | undefined, text = `A再${YEAR_JP}${JSON.stringify(data)}`;
  if (!set) return;
  await Promise.all([`900 24px ${title}`, ...[500, 700, 900].map(w => `${w} 24px ${BODY}`), `24px ${F.dot}`].map(f => set.load(f, text).catch(() => [])));
}

/** A drawing surface w × h, at s times the size so it stays sharp. */
export function sheet(w = W, h = H, s = 2): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d');
  if (!g) throw new Error("this browser can't draw on a canvas");
  g.scale(s, s);
  return [c, g];
}

// ---- color ----
type RGB = [number, number, number];
/** The same random numbers every time for the same seed, so a card drawn twice is the same card. */
export const rng = (s: number) => (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
/** #rgb or #rrggbb as numbers; the app's yellow for anything else (a show without a color). */
export function hx(h: string | null | undefined): RGB {
  const c = h && /^#([0-9a-f]{3}){1,2}$/i.test(h) ? h : '#ffd23f', s = c.length === 4 ? c.replace(/[^#]/g, '$&$&') : c;
  return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
}
const hex = (a: number[]): string => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const mix = (a: string | null | undefined, b: string, t: number): string => { const x = hx(a), y = hx(b); return hex(x.map((v, i) => v + ((y[i] ?? v) - v) * t)); };
export const rgba = (c: string, a: number): string => `rgba(${hx(c).join(',')},${a})`;
/** How light a color is, 0 to 1 (WCAG's relative luminance). */
export function lum(c: string): number {
  const [r, g, b] = hx(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }) as RGB;
  return .2126 * r + .7152 * g + .0722 * b;
}
export const ratio = (a: string, b: string): number => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
/** Push a show's color until it reads on a ground: toward dark on paper, toward light at night. */
export function reads(c: string, ground: string, min = 4.5, to = lum(ground) > .4 ? '#0d1030' : '#ffffff'): string {
  let t = 0, o = c;
  while (ratio(o, ground) < min && t < 1) { t += .04; o = mix(c, to, t); }
  return o;
}
/** Keep a color out of the mud and out of the glare, so near-black and cream shows still have one. */
export function lively(c: string | null | undefined, lo = .09, hi = .55): string {
  let o = hex(hx(c));
  for (let n = 0; lum(o) < lo && n < 20; n++) o = mix(o, '#7f93ff', .1);
  for (let n = 0; lum(o) > hi && n < 20; n++) o = mix(o, '#8a5a12', .08);
  return o;
}

// ---- shapes ----
export type Point = readonly [x: number, y: number];
export type Fill = string | CanvasGradient | CanvasPattern;
const TAU = Math.PI * 2;
/** Where a gradient has which color: [0 to 1, color]. */
export type Stops = readonly (readonly [at: number, color: string])[];
function stopped(m: CanvasGradient, stops: Stops): CanvasGradient { for (const [at, c] of stops) m.addColorStop(at, c); return m; }
export const linear = (g: G, x0: number, y0: number, x1: number, y1: number, stops: Stops): CanvasGradient => stopped(g.createLinearGradient(x0, y0, x1, y1), stops);
/** From radius r0 to r1 around one point. */
export const radial = (g: G, x: number, y: number, r0: number, r1: number, stops: Stops): CanvasGradient => stopped(g.createRadialGradient(x, y, r0, x, y, r1), stops);
export function rect(g: G, x: number, y: number, w: number, h: number, f: Fill): void { g.fillStyle = f; g.fillRect(x, y, w, h); }
/** Nothing outside this box is drawn until the next restore(). */
export function clip(g: G, x: number, y: number, w: number, h: number): void { g.beginPath(); g.rect(x, y, w, h); g.clip(); }
export function poly(g: G, points: readonly Point[]): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}
export function disc(g: G, x: number, y: number, r: number, f: Fill): void { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = f; g.fill(); }
export function ring(g: G, r: number, w: number): void { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
/** Fills the box with the picture, like CSS object-fit: cover (what sticks out isn't clipped). */
export function fill(g: G, im: HTMLImageElement, x: number, y: number, w: number, h: number): void {
  const s = Math.max(w / im.width, h / im.height), a = im.width * s, b = im.height * s;
  g.drawImage(im, x + (w - a) / 2, y + (h - b) / 2, a, b);
}
/** The same, clipped to the box, with round corners if r. */
export function cover(g: G, im: HTMLImageElement, x: number, y: number, w: number, h: number, r = 0): void {
  g.save(); g.beginPath();
  if (r) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  g.clip(); fill(g, im, x, y, w, h); g.restore();
}
/** The outline of her head, ears up, about s from its middle to each side. Adds to the current path. */
export function catHead(g: G, x: number, y: number, s: number): void {
  g.moveTo(x - s, y + s * .1); g.lineTo(x - s * .98, y - s * 1.15); g.lineTo(x - s * .42, y - s * .66);
  g.lineTo(x + s * .42, y - s * .66); g.lineTo(x + s * .98, y - s * 1.15); g.lineTo(x + s, y + s * .1);
  g.quadraticCurveTo(x + s, y + s * .9, x, y + s * .92); g.quadraticCurveTo(x - s, y + s * .9, x - s, y + s * .1);
  g.closePath();
}
export function pawAt(g: G, x: number, y: number, s: number, angle: number, color: string): void {
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(s, s); g.fillStyle = color;
  g.beginPath(); g.ellipse(0, 7, 12, 9, 0, 0, TAU); g.fill();
  for (const [u, v, r] of [[-14, -4, -.4], [-5.4, -12, -.1], [5.4, -12, .1], [14, -4, .4]] as const) { g.beginPath(); g.ellipse(u, v, 4.6, 6.6, r, 0, TAU); g.fill(); }
  g.restore();
}

// ---- light, without filters ----
const BELL = [[0, 1], [.15, .94], [.3, .78], [.45, .55], [.6, .32], [.75, .13], [.88, .035], [1, 0]] as const;
/** A soft pool of light: a gradient with a bell-shaped falloff, squashed to an ellipse. */
export function glow(g: G, x: number, y: number, rx: number, ry: number, color: string, a = 1): void {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  const m = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  for (const [o, k] of BELL) m.addColorStop(o, rgba(color, k * a));
  g.fillStyle = m; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
}
/** Something out of focus: drawn k times smaller, then enlarged. */
export function soft(g: G, x: number, y: number, w: number, h: number, k: number, draw: (q: G) => void): void {
  const [c, q] = sheet(w / k, h / k, 1);
  q.scale(1 / k, 1 / k); q.translate(-x, -y); draw(q);
  g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, x, y, w, h); g.restore();
}
/** A picture's shape in one color. */
export function tint(im: CanvasImageSource, color: string, w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h, 2);
  g.drawImage(im, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h);
  return c;
}
/** Puts a finished layer on the card, turned by rot, with its shadow. */
export function drop(g: G, layer: HTMLCanvasElement, x: number, y: number, w: number, h: number, rot: number, blur = 38, dy = 18, a = .55): void {
  g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot);
  g.shadowColor = `rgba(0,0,0,${a})`; g.shadowBlur = blur * 2; g.shadowOffsetY = dy * 2;
  g.drawImage(layer, -w / 2, -h / 2, w, h); g.restore();
}

// ---- words ----
type Align = 'left' | 'center' | 'right';
const last = <T>(a: readonly T[]): T | undefined => a[a.length - 1];
/** How wide the text is in this font, with ls between its letters. */
export function wide(g: G, t: string | number, font: string, ls = 0): number { g.font = font; return g.measureText(String(t)).width + ls * [...String(t)].length; }
export function txt(g: G, t: string | number, x: number, y: number, font: string, color: Fill, align: Align = 'left', ls = 0): void {
  g.font = font; g.fillStyle = color;
  if (!ls) { g.textAlign = align; g.fillText(String(t), x, y); g.textAlign = 'left'; return; }
  // spaced letters, set one by one
  const ch = [...String(t)], total = wide(g, t, font, ls) - ls, x0 = x - (align === 'right' ? total : align === 'center' ? total / 2 : 0);
  g.textAlign = 'left';
  ch.forEach((c, i) => g.fillText(c, x0 + (i ? g.measureText(ch.slice(0, i).join('')).width + ls * i : 0), y));
}

// Japanese has no spaces, so a line may break between words there too, but never before a closing mark or a lone
// particle, or after an opening mark.
const CJK = /[\u3005-\u30ff\u3400-\u9fff\uf900-\ufaff\uff01-\uffef]/;
const NO_START = /^[、。，．・：；？！゛゜ヽヾゝゞ々ー」』）】〕〉》’”ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ〜…‥%:;,.!?)\]]/, NO_END = /[「『（【〔〈《‘“([]$/;
let segmenter: Intl.Segmenter | null | undefined;
function segments(w: string): string[] {
  segmenter ??= (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  if (segmenter) return [...segmenter.segment(w)].map(s => s.segment);
  const out: string[] = []; // without a segmenter: between any two Japanese letters, never inside a Latin word
  for (const c of w) { const p = last(out); if (p && !CJK.test(c) && !CJK.test(p)) out[out.length - 1] = p + c; else out.push(c); }
  return out;
}
/** What a line may break between: each piece, and whether it starts after a space. */
function units(text: string): [piece: string, spaced: boolean][] {
  const out: [string, boolean][] = [];
  for (const w of text.split(' ')) {
    (CJK.test(w) ? segments(w) : [w]).forEach((s, i) => {
      const p = last(out);
      if (i && p && (NO_START.test(s) || /^[ぁ-ん]$/.test(s) || NO_END.test(p[0]) || (!CJK.test(s) && !CJK.test(p[0])))) p[0] += s;
      else out.push([s, !i]);
    });
  }
  return out;
}
/** Wraps to max wide: the lines, and whether a word had to be broken because it is wider than a whole line. */
export function wrap(g: G, text: string, max: number): [lines: string[], broke: boolean] {
  const out: string[] = [], fits = (t: string) => g.measureText(t).width <= max;
  let cur = '', broke = false;
  for (const [u, spaced] of units(text)) {
    const t = cur ? cur + (spaced ? ' ' : '') + u : u;
    if (fits(t)) { cur = t; continue; }
    if (cur) out.push(cur);
    let rest = [...u]; // letters, so a character outside the BMP isn't split in half
    while (rest.length > 1 && !fits(rest.join(''))) {
      broke = true;
      let i = 1;
      while (i < rest.length - 1 && fits(rest.slice(0, i + 1).join(''))) i++;
      out.push(rest.slice(0, i).join(''));
      rest = rest.slice(i);
    }
    cur = rest.join('');
  }
  out.push(cur);
  return [out, broke];
}
/** The start of the text that fits with an ellipsis after it, in the font that is set. */
function cutTo(g: G, text: string, w: number): string {
  const t = [...text];
  while (t.length && g.measureText(t.join('').trimEnd() + '…').width > w) t.pop();
  return t.join('').trimEnd() + '…';
}

interface TitleStyle { lh?: number; weight?: number | ''; stroke?: number; valign?: 'top' | 'mid'; align?: Align; step?: number; dry?: boolean; most?: number }
export interface TitleBox { size: number; bottom: number; lines: number; cut: boolean; width: number }
/** The largest size, from max down to min, at which the whole title fits its box. It's only cut when even the smallest
 *  can't hold it. most caps the lines. dry measures without drawing. */
export function title(g: G, text: string, face: string, x: number, top: number, w: number, h: number, max: number, min: number, color: Fill,
  { lh = 1.16, weight = '', stroke = 0, valign = 'top', align = 'left', step = 1, dry = false, most = Infinity }: TitleStyle = {}): TitleBox {
  const fit = (px: number) => {
    g.font = `${weight} ${px}px ${face}`;
    const [lines, broke] = wrap(g, text, w);
    return { lines, broke, room: Math.max(1, Math.min(most, Math.floor((h + px * (lh - 1)) / (px * lh)))) };
  };
  let size = max, at = fit(size);
  while (size > min && (at.lines.length > at.room || at.broke)) { size = Math.max(min, size - step); at = fit(size); }
  const { broke, room } = at;
  let { lines } = at;
  const cut = lines.length > room;
  if (cut) { lines = lines.slice(0, room); lines[room - 1] = cutTo(g, lines[room - 1] ?? '', w); }
  if (lines.length > 1 && !broke && !cut) { // even lines, no lonely last word
    const n = lines.length;
    for (let b = w - 8; b > w * .45; b -= 8) {
      const [narrower, split] = wrap(g, text, b);
      if (narrower.length > n || split) break;
      lines = narrower;
    }
  }
  const y0 = valign === 'mid' ? top + (h - lines.length * size * lh) / 2 : top;
  if (!dry) {
    g.fillStyle = color; g.textAlign = align;
    lines.forEach((t, i) => {
      const y = y0 + size * .88 + i * size * lh;
      g.fillText(t, x, y);
      if (stroke) { g.lineWidth = size * stroke; g.strokeStyle = color; g.lineJoin = 'round'; g.strokeText(t, x, y); }
    });
    g.textAlign = 'left';
  }
  return { size, bottom: y0 + lines.length * size * lh - size * (lh - 1), lines: lines.length, cut, width: Math.max(...lines.map(t => g.measureText(t).width)) };
}
/** One line: a size down at a time, then cut by letters. */
export function line1(g: G, text: string, face: string, x: number, y: number, w: number, max: number, min: number, color: Fill, { weight = '', align = 'left' }: Pick<TitleStyle, 'weight' | 'align'> = {}): { size: number; width: number } {
  let size = max;
  const font = () => `${weight} ${size}px ${face}`;
  while (size > min && wide(g, text, font()) > w) size--;
  const t = wide(g, text, font()) > w ? cutTo(g, text, w) : text;
  txt(g, t, x, y, font(), color, align);
  return { size, width: g.measureText(t).width };
}
/** Letters around a circle of radius r at the origin, centered at the top, or at the bottom and upright (inside). */
export function arcText(g: G, t: string, r: number, font: string, inside = false, ls = 0): void {
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ch = [...t].map(c => ({ c, half: (g.measureText(c).width + ls) / 2 / r })), dir = inside ? -1 : 1;
  let a = -dir * ch.reduce((sum, { half }) => sum + half, 0);
  for (const { c, half } of ch) {
    a += dir * half;
    g.save(); g.rotate(a); g.translate(0, inside ? r : -r); g.fillText(c, 0, 0); g.restore();
    a += dir * half;
  }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}

// ---- paper and ink ----
let noiseTile: HTMLCanvasElement | undefined;
function noise(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const [c, g] = sheet(320, 320, 1), d = g.createImageData(320, 320), R = rng(99);
  for (let i = 0; i < d.data.length; i += 4) d.data.set([60, 44, 30, R() > .5 ? R() * 26 : 0], i);
  g.putImageData(d, 0, 0);
  return (noiseTile = c);
}
export function paperGrain(g: G, x: number, y: number, w: number, h: number, a = 1, fibres = 60, seed = 5): void {
  g.save(); g.globalAlpha = a; g.fillStyle = g.createPattern(noise(), 'repeat') ?? 'transparent';
  g.scale(.5, .5); g.fillRect(x * 2, y * 2, w * 2, h * 2); g.restore();
  const R = rng(seed);
  g.save(); g.lineWidth = .7;
  for (let i = 0; i < fibres; i++) {
    const X = x + R() * w, Y = y + R() * h, q = R() * 6;
    g.strokeStyle = `rgba(110,84,60,${.08 + R() * .16})`;
    g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + 6 + R() * 8, Y + (R() - .5) * 10, X + 10 + R() * 16, Y + (R() - .5) * 12 + q); g.stroke();
  }
  g.restore();
}
/** An inked impression: drawn once in one color, then worn, with dry patches and uneven pressure (wear 0: none). */
export function impression(size: number, color: string, draw: (q: G) => void, seed = 7, wear = 1): HTMLCanvasElement {
  const [c, g] = sheet(size, size, 2);
  g.translate(size / 2, size / 2); g.fillStyle = g.strokeStyle = '#000'; draw(g); g.setTransform(2, 0, 0, 2, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'destination-out';
  const R = rng(seed), worn = g.createLinearGradient(0, 0, size, size * .7);
  worn.addColorStop(0, `rgba(0,0,0,${.36 * wear})`); worn.addColorStop(.45, 'rgba(0,0,0,0)');
  g.fillStyle = worn; g.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 5 * wear; i++) {
    g.fillStyle = `rgba(0,0,0,${.25 + R() * .75})`;
    const q = R() ** 3 * 2.1 + .3;
    g.beginPath(); g.arc(R() * size, R() * size, q, 0, TAU); g.fill();
  }
  for (let i = 0; i < 9 * wear; i++) {
    const x = R() * size, y = R() * size, q = size * (.04 + R() * .09), m = g.createRadialGradient(x, y, 0, x, y, q);
    m.addColorStop(0, `rgba(0,0,0,${.3 + R() * .3})`); m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  return c;
}

// ---- what every card says ----
const s = (n: number): string => (n === 1 ? '' : 's'); // a plural's ending
export const num = (n: number): string => n.toLocaleString('en-US');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A date as the app writes it ('3 Feb 2026', 'Aug 2024' or '2024'), in parts, for the packs that print them apart. */
export function day(t: string | null | undefined): { y: number; m: number | null; d: number | null } | null {
  if (!t) return null;
  const [y, m, d] = t.split(' ').reverse();
  return { y: Number(y), m: m ? MONTHS.indexOf(m) + 1 : null, d: d ? Number(d) : null };
}
export const kda = (t: Pick<StubCardData, 'no'>): string => `KDA-${t.no}`;
export const daysOf = (t: StubCardData): string => (t.days ? `in ${t.days} day${s(t.days)}` : '');
export const three = (t: StubCardData): [label: string, value: string, extra: string][] => [['Boarded', t.boarded || '—', ''], ['Arrived', t.arrived || '—', ''], ['Ride time', t.ride || '—', daysOf(t)]];
export const stampTop = (t: StampData): string => (t.single ? 'End credits' : 'Terminus');
export const stampDate = (t: StampData): string => t.arrived || 'Date unknown';
/** How many stops a ticket shows, for the packs that punch a hole for each. */
export const stopsOf = (t: StubCardData): number => t.stops || Number(/(\d+) stops?/.exec(t.kind)?.[1]) || 12;
/** The score from 1 to 10, whichever way the rider scores, for the packs that draw it. */
export function score10(t: StubCardData): number | null {
  if (!t.score) return null;
  const { text, out } = t.score, faces: Record<string, number> = { '🙂': 9, '😐': 6, '🙁': 3 };
  const n = /^[★☆]/.test(text) ? [...text].filter(c => c === '★').length * 2 : faces[text] ?? Number(text) / (out === '/100' ? 10 : 1);
  return Math.max(1, Math.min(10, n));
}
export function scoreSize(g: G, t: StubCardData, face: string, max: number, w: number, weight: number | '' = ''): number {
  let z = max;
  while (wide(g, t.score ? t.score.text : '—', `${weight} ${z}px ${face}`) > w && z > 14) z--;
  return z;
}
/** In place of a cover: "18+" for one that is hidden, "?" for one that is missing. */
export function noCover(g: G, t: StubCardData, x: number, y: number, w: number, h: number, bg: string, ink: string, face: string, mark: HTMLImageElement | null): void {
  g.fillStyle = bg; g.fillRect(x, y, w, h);
  if (mark) { g.save(); g.globalAlpha = .16; g.drawImage(mark, x + w * .08, y + h * .5 - w * .42, w * .84, w * .84); g.restore(); }
  const hidden = t.cover === null && t.adult;
  txt(g, hidden ? '18+' : '?', x + w / 2, y + h / 2 + w * .02, `900 ${w * .26}px ${face}`, ink, 'center');
  if (hidden) txt(g, 'cover hidden', x + w / 2, y + h / 2 + w * .15, `700 ${w * .085}px ${F.body}`, ink, 'center');
}
/** The strip under every card: who made it, and whose it is. */
export function foot(g: G, note: string, face: string, color: string, dim: string, mark: HTMLImageElement | null, markColor: string): void {
  const f = `900 21px ${face}`, x = mark ? 110 : 70;
  if (mark) g.drawImage(tint(mark, markColor, 34, 34), 66, H - 61, 34, 34);
  g.textBaseline = 'middle';
  txt(g, 'Animetro', x, H - 43, f, color);
  txt(g, 'Anime watch orders as train lines', x + wide(g, 'Animetro', f) + 16, H - 42, `500 15px ${F.body}`, dim);
  txt(g, note, W - 70, H - 42, `700 16px ${F.body}`, dim, 'right');
  g.textBaseline = 'alphabetic';
}
export const ticketNote = (t: StubCardData): string => `${t.rider}'s ${t.nth} completed show`;
export const daysNote = (y: YearCardData): string => `${y.days} day${s(y.days)} on the rails`;
/** 再 ("again") and how many times, for a rewatch. draw makes the shape around it. */
export function again(g: G, x: number, y: number, r: number, color: string, t: StubCardData, face: string, draw: (q: G, r: number) => void): void {
  const z = r * 2 + 12, stamp = impression(z, color, q => {
    draw(q, r);
    q.textAlign = 'center';
    q.font = `900 ${r * .92}px ${face}`; q.fillText('再', 0, r * .2);
    q.font = `700 ${r * .33}px ${F.body}`; q.fillText(t.rewatch ?? '', 0, r * .62);
  }, 23, .5);
  g.save(); g.translate(x, y); g.rotate(.12); g.drawImage(stamp, -z / 2, -z / 2, z, z); g.restore();
}

// ---- watch orders ----
/** Every stop ridden to its end: only then is a line complete, whatever the percentage rounds to. */
export const finished = (l: LineCardData): boolean => l.stops.length > 0 && l.stops.every(p => p.state === 'done');
export function lineNote(l: LineCardData): string {
  if (l.progress == null) return '';
  const pct = finished(l) ? l.progress : Math.min(99, l.progress);
  return `${l.rider || 'I'} ${l.rider ? 'has' : 'have'} ridden ${l.approx ? 'about ' : ''}${pct}% of the line`;
}
/** Where she stands: your stop, or the last one you've ridden, or the first when nobody is signed in. */
export function hereOf(l: LineCardData): number {
  const i = l.stops.findIndex(p => p.state === 'here');
  return i >= 0 ? i : Math.max(0, l.stops.findLastIndex(p => p.state === 'done'));
}
/** "Series: Second Departure" on the Series line is just "Second Departure". */
export const tidy = (l: LineCardData): LineCardData => ({ ...l, stops: l.stops.map(p => ({ ...p, name: p.name.startsWith(`${l.name}: `) ? p.name.slice(l.name.length + 2) : p.name })) });
export const kindOf = (p: CardStop, i: number): string => (p.state === 'soon' ? 'Coming soon' : p.kind || `Stop ${i + 1}`);
/** The same on a line of more than 8, where a stop goes by its number. */
export const numberOf = (p: CardStop, i: number, soon = ', coming soon'): string => `Stop ${i + 1}${p.state === 'soon' ? soon : ''}`;
/** The mark there of a stop that isn't out yet, as few names are written: a ring of six dashes, one at 3 o'clock. Each takes this share of its sixth. */
export function soonRing(g: G, x: number, y: number, r: number, width: number, color: string, share: number): void {
  const sixth = Math.PI * 2 * r / 6;
  g.save(); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'butt'; g.setLineDash([sixth * share, sixth * (1 - share)]); g.lineDashOffset = sixth * share / 2;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.restore();
}
export const rode = (p: CardStop): boolean => p.state === 'done' || p.state === 'here';
/** Whether a stop's name is written: a line of more than 8 names its ends and where you are. */
export const shown = (l: LineCardData, i: number): boolean => l.stops.length <= 8 || i === 0 || i === l.stops.length - 1 || i === hereOf(l);
/** Left edges for labels that would like to start at x: in order, at least gap apart, and between x0 and x1 when they fit there. */
export function apart(labels: readonly { x: number; w: number }[], x0: number, x1: number, gap = 16): number[] {
  const out: number[] = [];
  let edge = x0;
  for (const { x, w } of labels) { const X = Math.max(x, edge); out.push(X); edge = X + w + gap; }
  edge = x1;
  return labels.map((_, i) => labels.length - 1 - i).map(i => { // from the last one back
    const w = labels[i]?.w ?? 0, X = Math.min(out[i] ?? x0, edge - w);
    edge = X - gap;
    return X;
  }).reverse();
}
/** Whether labels like those would touch, or leave the row, where they'd like to be. */
export const crowded = (labels: readonly { x: number; w: number }[], x0: number, x1: number, gap = 16): boolean =>
  labels.some(({ x, w }, i) => { const last = labels[i - 1]; return x < x0 - .5 || x + w > x1 + .5 || (last != null && x < last.x + last.w + gap); });
export const facts = (l: LineCardData): string => l.facts.join('   ');

// ---- pass ----
export const pointsText = (p: PassCardData): string => `${num(p.points)} ride point${s(p.points)}`;
export const nextText = (p: PassCardData): string => (p.next ? `${num(p.next.at - p.points)} to ${p.next.name}` : 'Top rank');
export const stampsText = (p: PassCardData): string => `${p.stamps[0]} of ${p.stamps[1]} station stamps`;
/** Calls draw for each stamp with its place: two rows when there are more than 16. */
export function stampRow(p: PassCardData, x0: number, x1: number, y: number, dy: number, draw: (s: PassStamp, x: number, y: number, i: number) => void): void {
  const n = p.stampList.length, per = n > 16 ? Math.ceil(n / 2) : 16, step = (x1 - x0) / (per - 1);
  p.stampList.forEach((stamp, i) => draw(stamp, x0 + (i % per) * step, y + Math.floor(i / per) * dy, i));
}

// ---- year ----
export const YEAR_TITLE = 'Year on the rails', YEAR_JP = '年間乗車記録';
export const yearStats = (y: YearCardData): [value: string, label: string, extra: string][] => [
  [num(y.eps), `episode${s(y.eps)}`, ''], [y.time, 'on board', ''],
  [`${y.streak.days} day${s(y.streak.days)}`, 'longest streak', y.streak.text || ''], [String(y.completed), `show${s(y.completed)} completed`, ''],
];
export const busiestText = (y: YearCardData): [name: string, detail: string] => (y.busiest
  ? [y.busiest.name, `${num(y.busiest.eps)} episode${s(y.busiest.eps)}, ${y.busiest.time}`] : ['No episodes logged', 'Only completions this year']);
export const districtsText = (y: YearCardData): string => (y.districts.length ? y.districts.join(', ') : 'Every studio was an old friend');

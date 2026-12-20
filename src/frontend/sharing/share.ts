// Share cards: a watch-order line, your pass, a ticket stub or your year, drawn on a canvas as a 1200x675 image you can save,
// copy, or share. No libraries; AniList's image server allows canvas export (it sends CORS headers;
// the Mac app proxies pictures instead, see img below). The line and the stub are journey cards (docs/brand.md): Kodama
// pointing down the line, in Animetro's own colors or the rider's livery.
import { safeFilename } from '../shell/escape.js';
import { count, plural } from '../shell/labels.js';
import { toast } from '../shell/messages.js';
import { inApp } from '../../platform/host.js';
import { saveImage, saveImageLabel } from '../../platform/save-image.js';
import type { ScoreText } from '../../backend/history/index.js';

// What each card draws. The pages build these from what they show.
export type CardStopState = 'done' | 'here' | 'todo' | 'soon';
export interface LineCardData { name: string; stops: { name: string; state: CardStopState }[]; facts: string[]; progress: number | null; approx?: boolean; rider?: string | null }
export interface PassCardData {
  name: string; avatar: string | null | undefined; banner: string | null | undefined; color: string; since: string | number;
  tier: { name: string; jp: string; c: string }; points: number; next: { at: number; name: string } | null | undefined; pct: number;
  persona: string; stats: [value: string, label: string][]; stamps: [got: number, total: number]; stampList: { k: string; got: boolean; c: string }[];
}
export interface StubCardData {
  no: string; name: string; kind: string; single: boolean; ride: string | null; score: Pick<ScoreText, 'text' | 'out'> | null; rider: string;
}
export interface YearCardData {
  year: number; rider: string; span: string; eps: number; time: string; days: number; streak: { days: number; text: string | null };
  busiest: { name: string; color: string | null; eps: number; time: string } | null; months: number[]; busiestMonth: number | null;
  monthNames: string[]; completed: number; covers: string[]; districts: string[];
}

const W = 1200, H = 675;
const C = { night: '#131833', tunnel: '#1c2346', rail: '#2d3768', ink: '#eef1fa', dim: '#9aa3c7', platform: '#ffd23f' };
export const TAGLINE = 'Anime watch orders as train lines.';

// A journey card's paints: Animetro's own, the same on every page, or the rider's livery as it is when they share.
export type Look = 'animetro' | 'livery';
interface Paint { bg: string; ink: string; dim: string; accent: string; perf: string }
const FIXED: Paint = { bg: '#131833', ink: '#eef1fa', dim: '#9aa3c7', accent: '#ff94b5', perf: '#2d3768' };
function paint(look: Look): Paint {
  if (look === 'animetro') return FIXED;
  const css = getComputedStyle(document.documentElement), hex = (name: string, or: string) => {
    const v = css.getPropertyValue(name).trim();
    return /^#[0-9a-f]{6}$/i.test(v) ? v : or; // every livery sets its tokens as hex (style.css)
  };
  return { bg: hex('--night', FIXED.bg), ink: hex('--ink', FIXED.ink), dim: hex('--dim', FIXED.dim), accent: hex('--platform', FIXED.accent), perf: hex('--rail', FIXED.perf) };
}
const DISPLAY = '"Dela Gothic One", "Zen Kaku Gothic New", system-ui, sans-serif';
const BODY = '"Zen Kaku Gothic New", system-ui, sans-serif';
const DOT = '"DotGothic16", ui-monospace, monospace';

const img = (src: string | null | undefined): Promise<HTMLImageElement | null> => new Promise(res => {
  if (!src) { res(null); return; }
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => res(null); // a missing picture shouldn't stop the card
  // The Mac app fetches pictures itself and serves them from its own origin (AniList refuses CORS to animetro://).
  if (inApp && /^https:/.test(src)) return void (i.src = `__image?u=${encodeURIComponent(src)}`);
  i.crossOrigin = 'anonymous';
  // The page already showed this picture without CORS, and Chrome reuses that cached copy, which a canvas
  // may not read. A query string gives the card its own CORS copy (AniList's image server ignores it).
  i.src = /^https:/.test(src) ? `${src}${src.includes('?') ? '&' : '?'}card` : src;
});

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = W * 2; c.height = H * 2; // drawn at 2x so it stays sharp
  const g = c.getContext('2d');
  if (!g) throw new Error("this browser can't draw on a canvas");
  g.scale(2, 2);
  return [c, g];
}

type G = CanvasRenderingContext2D;
function cover(g: G, im: HTMLImageElement | null, x: number, y: number, w: number, h: number): void { // like CSS object-fit: cover
  if (!im) return;
  const s = Math.max(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s;
  g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function rrect(g: G, x: number, y: number, w: number, h: number, r: number): void { g.beginPath(); g.roundRect(x, y, w, h, r); }

// Word-wrap into at most n lines, with an ellipsis. A word wider than a whole line is broken between letters, as the
// pages do (overflow-wrap: anywhere), so it stays on the card; a line that is one word is cut by letters, not emptied.
function lines(g: G, text: string, max: number, n: number): string[] {
  const fits = (t: string) => g.measureText(t).width <= max;
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const t = cur ? cur + ' ' + word : word;
    if (fits(t)) { cur = t; continue; }
    if (cur) out.push(cur);
    let rest = [...word]; // letters, so a character outside the BMP isn't split in half
    while (rest.length > 1 && !fits(rest.join(''))) {
      let i = 1;
      while (i < rest.length - 1 && fits(rest.slice(0, i + 1).join(''))) i++;
      out.push(rest.slice(0, i).join(''));
      rest = rest.slice(i);
    }
    cur = rest.join('');
  }
  out.push(cur);
  if (out.length > n) {
    out.length = n;
    const last = out[n - 1] ?? '';
    const cut = [...(last.includes(' ') ? last.replace(/\s*\S*$/, '') : last)];
    while (cut.length > 1 && !fits(cut.join('') + '…')) cut.pop();
    out[n - 1] = cut.join('') + '…';
  }
  return out;
}

// The brand's pictures, from the app's own files (so a canvas may export them).
const cab = () => img('img/brand/mark-32.svg');
const pointing = () => img('img/brand/kodama-point-540@2x.png'); // the 1080 px drawing, for the 2x canvas

// The pass and the year poster: the cab, the name and the tagline along the bottom.
function footer(g: G, mark: HTMLImageElement | null): void {
  if (mark) g.drawImage(mark, 52, H - 60, 32, 32);
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = C.ink; g.font = `20px ${DISPLAY}`; g.fillText('Animetro', 94, H - 43);
  g.fillStyle = C.dim; g.font = `500 15px ${BODY}`; g.fillText(TAGLINE, 212, H - 42);
}

// The fonts, with the very characters the card will draw, before anything is measured.
async function ready(text = ''): Promise<void> {
  const fonts = document.fonts as FontFaceSet | undefined;
  if (!fonts) return;
  const sample = `${text}${TAGLINE}Animetro0123456789`;
  await Promise.all([`34px ${DISPLAY}`, `500 26px ${BODY}`, `700 26px ${BODY}`, `25px ${DOT}`].map(f => fonts.load(f, sample).catch(() => [])));
  await fonts.ready;
}
// Tracking where the canvas can space letters (it ignores it elsewhere, and the text is only a little wider).
const track = (g: G, em: number, px: number) => { if ('letterSpacing' in g) g.letterSpacing = `${em * px}px`; };

// ---- journey cards: a watch-order line, a ticket stub ------------------------------------
// The same layout for both (docs/brand.md): the cab and the name, the serial, a status, the title, the facts, the route,
// Kodama pointing down the line on the right, and the rider and the tagline along the foot.
interface Journey { serial: string; status: string; done: boolean; title: string; facts: string[]; route: CardStopState[]; rider: string | null }
const ROUTE_X = 65, ROUTE_END = 488, FACTS = '  ·  ';
async function journeyCard(j: Journey, look: Look): Promise<HTMLCanvasElement> {
  await ready(`${j.serial}${j.status}${j.title}${j.facts.join(' · ')}@${j.rider ?? ''}`);
  const p = paint(look);
  const [c, g] = canvas();
  const [mark, kodama] = await Promise.all([cab(), pointing()]);
  g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
  if (kodama) g.drawImage(kodama, 632, 85, 540, 540);

  // top row: the cab, the name, the serial; the rule under it
  if (mark) g.drawImage(mark, 48, 36, 54, 54);
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = p.ink; g.font = `34px ${DISPLAY}`; g.fillText('Animetro', 118, 63);
  g.fillStyle = p.accent; g.font = `25px ${DOT}`; track(g, .09, 25); g.textAlign = 'right';
  g.fillText(j.serial, 1152, 63);
  g.textAlign = 'left';
  g.fillRect(48, 116, 1104, 4);

  // status, title (two lines at most), facts
  g.fillText(j.done ? '✓' : '▶', 48, 184); g.fillText(j.status, 113, 184); // a check only for a journey that is over
  track(g, 0, 0);
  g.fillStyle = p.ink; g.font = `76px ${DISPLAY}`; track(g, -.025, 76);
  lines(g, j.title, 560, 2).forEach((t, i) => g.fillText(t, 48, 222 + 43.7 + i * 87.4));
  track(g, 0, 0);
  g.fillStyle = p.dim; g.font = `700 26px ${BODY}`;
  // two lines at most, broken between facts, never inside one; then the route moves down to make room
  const rows: string[] = [];
  for (const f of j.facts) {
    const at = rows.length - 1, joined = at >= 0 ? `${rows[at]}${FACTS}${f}` : f;
    if (at >= 0 && (g.measureText(joined).width <= 560 || rows.length === 2)) rows[at] = joined; else rows.push(f);
  }
  rows.forEach((t, i) => g.fillText(lines(g, t, 560, 1)[0] ?? '', 48, 427.2 + i * 36.4));
  const y = rows.length > 1 ? 519 : 495;

  // the route, a ring for each stop: ridden in the accent, to come in the rail, not out yet dashed. Where the rider is
  // (or, for a journey that is over, its last stop) is the filled stop with a double ring.
  // A line of one stop has it at the end of the route.
  const n = j.route.length, at = (i: number) => (n === 1 ? ROUTE_END : ROUTE_X + i * (ROUTE_END - ROUTE_X) / (n - 1));
  const end = j.done ? n - 1 : j.route.indexOf('here');
  const reached = Math.max(end, j.route.lastIndexOf('done'));
  g.fillStyle = p.perf; g.fillRect(52, y - 4, 449, 8);
  if (reached >= 0) { g.fillStyle = p.accent; g.fillRect(52, y - 4, at(reached) - 52, 8); }
  for (let i = 0; i < n; i++) {
    const x = at(i), state = j.route[i] ?? 'todo';
    const circle = (r: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    if (i === end && state !== 'soon') { circle(17, p.accent); circle(13, p.bg); circle(11, p.accent); circle(8, p.bg); circle(6, p.accent); }
    else if (state === 'soon') {
      circle(13, p.bg);
      g.strokeStyle = p.perf; g.lineWidth = 4; g.setLineDash([5, 4]);
      g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    } else { circle(13, state === 'todo' ? p.perf : p.accent); circle(7, p.bg); }
  }

  // foot: a dashed rule, the rider on the left, the tagline on the right
  g.strokeStyle = p.perf; g.lineWidth = 3; g.setLineDash([6, 6]);
  g.beginPath(); g.moveTo(48, 577.5); g.lineTo(1152, 577.5); g.stroke(); g.setLineDash([]);
  g.font = `700 26px ${BODY}`; g.fillStyle = p.ink;
  g.textAlign = 'right'; g.fillText(TAGLINE, 1152, 619.2);
  const room = 1104 - g.measureText(TAGLINE).width - 40;
  g.textAlign = 'left';
  if (j.rider) g.fillText(lines(g, `@${j.rider}`, room, 1)[0] ?? '', 48, 619.2);
  return c;
}

// line: { name, stops: [{ name, state: 'done'|'here'|'todo'|'soon' }], facts: [..], progress: 0-100 | null, rider }
const ROUTE_MAX = 12; // stops a watch-order card draws, each 26 px across, before it draws fewer
export function lineCard(line: LineCardData, look: Look = 'animetro'): Promise<HTMLCanvasElement> {
  // Complete only when every stop is ridden (the share rounds: 999 of 1,000 episodes is 100%). Everything out ridden,
  // with a stop still to air, is caught up.
  const states = line.stops.map(s => s.state), done = states.length > 0 && states.every(s => s === 'done');
  const caughtUp = !done && states.includes('soon') && states.every(s => s === 'done' || s === 'soon');
  // a long line keeps its count in the facts and draws a shorter route: 12 stops, in proportion, keeping where you are
  let route = states;
  if (states.length > ROUTE_MAX) {
    const pick = Array.from({ length: ROUTE_MAX }, (_, i) => Math.round(i * (states.length - 1) / (ROUTE_MAX - 1)));
    const here = states.indexOf('here');
    if (here >= 0 && !pick.includes(here)) {
      const near = pick.reduce((a, b, i) => (Math.abs(b - here) < Math.abs((pick[a] ?? 0) - here) ? i : a), 0);
      pick[near] = here;
    }
    route = pick.map(i => states[i] ?? 'todo');
  }
  return journeyCard({
    serial: 'WATCH ORDER', title: line.name, facts: line.facts, route, rider: line.rider ?? null, done,
    status: done ? 'JOURNEY COMPLETE' : caughtUp ? 'CAUGHT UP' : line.progress ? `${line.approx ? 'ABOUT ' : ''}${Math.min(line.progress, 99)}% RIDDEN` : 'ALL ABOARD',
  }, look);
}

// ---- my pass ---------------------------------------------------------------
// pass: { name, avatar, color, since, tier: { name, jp, c }, points, next, pct, persona, stats: [[value, label]], stamps: [got, total] }
export async function passCard(p: PassCardData): Promise<HTMLCanvasElement> {
  await ready();
  const [c, g] = canvas();
  const [avatar, banner, mark] = await Promise.all([img(p.avatar), img(p.banner), cab()]);
  g.fillStyle = C.night; g.fillRect(0, 0, W, H);

  // the IC card on the left
  const cx = 60, cy = 70, cw = 560, ch = 353;
  const grad = g.createLinearGradient(cx, cy, cx + cw, cy + ch);
  grad.addColorStop(0, p.color); grad.addColorStop(1, '#1c2346');
  g.fillStyle = grad; rrect(g, cx, cy, cw, ch, 26); g.fill();
  g.save(); rrect(g, cx, cy, cw, ch, 26); g.clip();
  if (banner) { // the AniList profile banner, faded like the card on My pass
    cover(g, banner, cx, cy, cw, ch);
    const tintFade = g.createLinearGradient(cx, cy, cx + cw * .55, cy + ch);
    tintFade.addColorStop(0, p.color); tintFade.addColorStop(.5, 'transparent');
    g.globalAlpha = .45; g.fillStyle = tintFade; g.fillRect(cx, cy, cw, ch); g.globalAlpha = 1;
    const dark = g.createLinearGradient(cx, cy, cx + cw * .55, cy + ch);
    dark.addColorStop(0, 'rgba(0,0,0,.1)'); dark.addColorStop(.45, 'rgba(0,0,0,.3)'); dark.addColorStop(1, 'rgba(0,0,0,.7)');
    g.fillStyle = dark; g.fillRect(cx, cy, cw, ch);
  }
  g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 38; g.beginPath(); g.arc(cx + cw - 10, cy + 20, 150, 0, Math.PI * 2); g.stroke();
  g.restore();
  g.fillStyle = '#fff'; g.font = `22px ${DISPLAY}`; g.fillText('Animetro pass', cx + 30, cy + 52);
  g.fillStyle = '#e9c45a'; rrect(g, cx + cw - 90, cy + 26, 56, 42, 9); g.fill();
  if (avatar) {
    g.save(); g.beginPath(); g.arc(cx + 80, cy + 170, 48, 0, Math.PI * 2); g.clip(); cover(g, avatar, cx + 32, cy + 122, 96, 96); g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(cx + 80, cy + 170, 48, 0, Math.PI * 2); g.stroke();
  }
  g.fillStyle = '#fff'; g.font = `38px ${DISPLAY}`;
  g.fillText(lines(g, p.name, cw - 190, 1)[0] ?? '', cx + 150, cy + 168);
  g.font = `500 18px ${BODY}`; g.globalAlpha = .85; g.fillText(`Rider since ${p.since}`, cx + 150, cy + 198); g.globalAlpha = 1;
  p.stats.forEach(([v, l], i) => {
    const x = cx + 30 + i * ((cw - 60) / p.stats.length);
    g.fillStyle = '#fff'; g.font = `22px ${DISPLAY}`; g.fillText(v, x, cy + ch - 46);
    g.font = `500 15px ${BODY}`; g.globalAlpha = .85; g.fillText(l, x, cy + ch - 22); g.globalAlpha = 1;
  });

  // rank and personality on the right
  const rx = 670;
  g.fillStyle = p.tier.c; g.font = `700 18px ${BODY}`; g.fillText(p.tier.jp, rx, 110);
  g.fillStyle = C.ink; g.font = `52px ${DISPLAY}`; g.fillText(lines(g, p.tier.name, W - rx - 60, 1)[0] ?? '', rx, 168);
  g.fillStyle = C.dim; g.font = `500 20px ${BODY}`;
  g.fillText(`${count(p.points, 'ride point')}${p.next ? `, ${(p.next.at - p.points).toLocaleString()} to ${p.next.name}` : ''}`, rx, 204);
  g.fillStyle = C.rail; rrect(g, rx, 222, W - rx - 60, 14, 7); g.fill();
  g.fillStyle = p.tier.c; rrect(g, rx, 222, Math.max(14, (W - rx - 60) * p.pct), 14, 7); g.fill();
  g.fillStyle = C.dim; g.font = `500 18px ${BODY}`; g.fillText('Anime personality', rx, 300);
  g.fillStyle = C.ink; g.font = `34px ${DISPLAY}`;
  lines(g, p.persona, W - rx - 60, 2).forEach((t, i) => g.fillText(t, rx, 344 + i * 42));
  g.fillStyle = C.dim; g.font = `500 20px ${BODY}`; g.fillText(`${p.stamps[0]} of ${p.stamps[1]} station stamps collected`, rx, 430);

  // a row of stamp circles under the card
  // up to two rows of stamp circles (19 a row fit across the card)
  const perRow = p.stampList.length > 16 ? Math.ceil(p.stampList.length / 2) : 16, gap = Math.min(66, (W - 2 * 92) / Math.max(1, perRow - 1));
  p.stampList.forEach((s, i) => {
    const x = 92 + (i % perRow) * gap, y = 490 + Math.floor(i / perRow) * 58;
    g.beginPath(); g.arc(x, y, 24, 0, Math.PI * 2);
    g.setLineDash(s.got ? [] : [5, 5]); g.lineWidth = s.got ? 4 : 2.5; g.strokeStyle = s.got ? s.c : C.rail; g.stroke(); g.setLineDash([]);
    g.fillStyle = s.got ? s.c : C.rail; g.font = `20px ${DISPLAY}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(s.k, x, y + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  });
  footer(g, mark);
  return c;
}

// ---- ticket stub -------------------------------------------------------------
// stub: { no, name, kind: 'TV · 12 stops', single, ride, score: { text, out } | null, rider }. no is the printed serial ('0455').
export function stubCard(s: StubCardData, look: Look = 'animetro'): Promise<HTMLCanvasElement> {
  return journeyCard({
    serial: `KDA-${s.no}   /   乗車券`, status: 'JOURNEY COMPLETE', done: true, title: s.name, rider: s.rider,
    facts: [...s.kind.split(' · '), ...(s.ride ? [s.ride] : []), ...(s.score ? [`${s.score.text}${s.score.out}`] : [])],
    route: s.single ? ['done', 'done'] : ['done', 'done', 'done'],
  }, look);
}

// mix a #rrggbb color toward another, like CSS color-mix (canvas can't be trusted to parse color-mix itself)
function mix(a: string, b: string, t: number): string {
  const n = (h: string): number[] => (h.length === 4 ? [...h.slice(1)].map(c => parseInt(c + c, 16)) : [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
  const [x, y] = [n(a), n(b)];
  return `rgb(${x.map((v, i) => Math.round(v + ((y[i] ?? v) - v) * t)).join(',')})`;
}

// ---- year on the rails ---------------------------------------------------------
// y: { year, rider, span, eps, time, days, streak: { days, text }, busiest: { name, color, eps, time } | null,
//   months: [12 episode counts], busiestMonth, monthNames: [12], completed, covers: [urls], districts: [names] }
// covers leaves out 18+ covers while they're blurred. busiest is null in a year with completions but no episodes logged.
export async function yearCard(y: YearCardData): Promise<HTMLCanvasElement> {
  await ready();
  const [c, g] = canvas();
  const [pics, mark] = await Promise.all([Promise.all(y.covers.slice(0, 5).map(img)).then(l => l.filter((p): p is HTMLImageElement => !!p)), cab()]);
  const b = y.busiest;
  const base = b?.color && /^#([0-9a-f]{3}){1,2}$/i.test(b.color) ? b.color : C.platform;
  g.fillStyle = C.night; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(980, 110, 30, 980, 110, 640);
  glow.addColorStop(0, mix(base, C.night, .45)); glow.addColorStop(1, C.night);
  g.globalAlpha = .6; g.fillStyle = glow; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  // a December night over the line: the same sky every time for the same year
  let seed = y.year * 7919;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#fff';
  for (let i = 0; i < 90; i++) {
    const sx = rnd() * W, sy = rnd() * 360, r = .6 + rnd() * 1.6;
    g.globalAlpha = .12 + rnd() * .35; g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;

  // the shows finished this year, fanned out like stubs on a table; without any, the year itself in outline
  if (pics.length) {
    const cw = 90, ch = 128, step = 52, x0 = W - 70 - cw - (pics.length - 1) * step;
    pics.forEach((p, i) => {
      g.save();
      g.translate(x0 + i * step + cw / 2, 52 + ch / 2); g.rotate([-.09, .05, -.04, .08, -.06][i] ?? 0);
      g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 22; g.shadowOffsetY = 8;
      g.fillStyle = '#f3eee0'; rrect(g, -cw / 2 - 5, -ch / 2 - 5, cw + 10, ch + 10, 9); g.fill();
      g.shadowColor = 'transparent';
      g.save(); rrect(g, -cw / 2, -ch / 2, cw, ch, 6); g.clip(); cover(g, p, -cw / 2, -ch / 2, cw, ch); g.restore();
      g.restore();
    });
  } else {
    // kept to the corner the covers would use, clear of the title and the numbers
    g.save(); g.font = `120px ${DISPLAY}`; g.textAlign = 'right'; g.lineWidth = 2; g.strokeStyle = mix(base, C.night, .4);
    g.strokeText(String(y.year), W - 60, 180); g.restore();
  }

  // header
  g.textBaseline = 'middle';
  g.font = `700 16px ${BODY}`;
  const pill = g.measureText('YEAR ON THE RAILS').width + 36;
  g.fillStyle = C.platform; rrect(g, 60, 44, pill, 34, 17); g.fill();
  g.fillStyle = C.night; g.fillText('YEAR ON THE RAILS', 78, 62);
  g.fillStyle = '#ffa53c'; g.font = `20px ${DOT}`; g.fillText('年間乗車記録', 60 + pill + 16, 62);
  g.textBaseline = 'alphabetic';
  const room = pics.length ? W - 70 - 90 - (pics.length - 1) * 52 - 100 : W - 120 - 440;
  g.fillStyle = C.ink; g.font = `66px ${DISPLAY}`;
  g.fillText(String(y.year), 60, 154);
  const yw = g.measureText(String(y.year)).width;
  g.font = `34px ${DISPLAY}`; g.fillStyle = C.dim;
  // a long username steps down a size, then is cut by letters (cutting by words could leave only the ellipsis)
  const who = `${y.rider}'s ride`, wroom = room - yw - 20;
  let t = who;
  for (const px of [34, 28, 22]) { g.font = `${px}px ${DISPLAY}`; if (g.measureText(who).width <= wroom) break; }
  if (g.measureText(t).width > wroom) { while (t.length > 1 && g.measureText(t + '…').width > wroom) t = t.slice(0, -1); t += '…'; }
  g.fillText(t, 60 + yw + 20, 154);
  g.fillStyle = C.dim; g.font = `500 21px ${BODY}`; g.fillText(y.span, 60, 190);

  // the big numbers, each under a metro line color
  const stats: [value: string, label: string, color: string, sub?: string | null][] = [
    [y.eps.toLocaleString(), plural(y.eps, 'EPISODE', 'EPISODES'), '#f39700'],
    [y.time, 'ON BOARD', '#e60012'],
    [`${y.streak.days} ${y.streak.days === 1 ? 'day' : 'days'}`, 'LONGEST STREAK', '#00a7db', y.streak.text],
    [String(y.completed), y.completed === 1 ? 'SHOW COMPLETED' : 'SHOWS COMPLETED', '#00a650'],
  ];
  const sw = (W - 120) / stats.length;
  stats.forEach(([v, k, col, sub], i) => {
    const sx = 60 + i * sw;
    g.fillStyle = col; rrect(g, sx, 224, 44, 6, 3); g.fill();
    g.fillStyle = C.ink; g.font = `44px ${DISPLAY}`; g.fillText(lines(g, v, sw - 24, 1)[0] ?? '', sx, 280);
    g.fillStyle = C.dim; g.font = `700 15px ${BODY}`; g.fillText(k, sx, 306);
    if (sub) { g.font = `500 15px ${BODY}`; g.fillText(sub, sx, 327); }
  });

  // busiest line and new districts
  g.fillStyle = C.dim; g.font = `700 15px ${BODY}`;
  g.fillText('BUSIEST LINE', 60, 374); g.fillText(plural(y.districts.length, 'NEW DISTRICT OPENED', 'NEW DISTRICTS OPENED'), 660, 374);
  g.beginPath(); g.arc(84, 410, 19, 0, Math.PI * 2); g.fillStyle = C.night; g.fill(); g.lineWidth = 8;
  if (b) {
    g.strokeStyle = base; g.stroke();
    g.fillStyle = C.ink; g.font = `15px ${DISPLAY}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((b.name.match(/[A-Za-z]/)?.[0] || 'A').toUpperCase(), 84, 411);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    // a long name gets two lines, a size down, before it's cut short
    g.font = `28px ${DISPLAY}`;
    if (lines(g, b.name, 480, 3).length > 1) g.font = `22px ${DISPLAY}`;
    const name = lines(g, b.name, 480, 2);
    name.forEach((t, i) => g.fillText(t, 120, (name.length > 1 ? 400 : 406) + i * 27));
    g.fillStyle = C.dim; g.font = `500 18px ${BODY}`;
    g.fillText(`${b.eps.toLocaleString()} ${b.eps === 1 ? 'episode' : 'episodes'} · ${b.time}`, 120, name.length > 1 ? 456 : 434);
  } else { // no episodes logged, only completions: an empty station, no line
    g.strokeStyle = C.rail; g.setLineDash([6, 6]); g.stroke(); g.setLineDash([]);
    g.fillStyle = C.ink; g.font = `28px ${DISPLAY}`; g.fillText('No episodes logged', 120, 406);
    g.fillStyle = C.dim; g.font = `500 18px ${BODY}`; g.fillText('only completions this year', 120, 434);
  }
  g.fillStyle = C.ink; g.font = `40px ${DISPLAY}`; g.fillText(String(y.districts.length), 660, 420);
  const dw = g.measureText(String(y.districts.length)).width + 18;
  g.font = `600 18px ${BODY}`;
  if (y.districts.length) {
    g.fillStyle = C.ink;
    lines(g, y.districts.join(' · '), W - 60 - 660 - dw, 2).forEach((t, i) => g.fillText(t, 660 + dw, 404 + i * 25));
  } else { g.fillStyle = C.dim; g.fillText('every studio was an old friend', 660 + dw, 414); }

  // the year as a line: twelve stations, a bar of episodes over each, the busiest month lit up
  const x0 = 96, x1 = W - 96, ty = 556, step = (x1 - x0) / 11, most = Math.max(1, ...y.months);
  g.lineCap = 'round';
  g.strokeStyle = '#0d1129'; g.lineWidth = 18; g.beginPath(); g.moveTo(x0, ty); g.lineTo(x1, ty); g.stroke();
  g.strokeStyle = mix(base, C.rail, .35); g.lineWidth = 9; g.stroke();
  y.months.forEach((n, i) => {
    const x = x0 + i * step, top = i === y.busiestMonth;
    if (n) {
      const h = Math.max(4, 44 * n / most);
      g.fillStyle = top ? base : mix(base, C.rail, .55); rrect(g, x - 9, ty - 16 - h, 18, h, 4); g.fill();
      g.fillStyle = top ? C.ink : C.dim; g.font = `${top ? 17 : 14}px ${DOT}`; g.textAlign = 'center';
      g.fillText(n.toLocaleString(), x, ty - 24 - h);
    }
    g.beginPath(); g.arc(x, ty, top ? 12 : 8, 0, Math.PI * 2);
    g.fillStyle = n ? '#fff' : C.night; g.fill();
    g.lineWidth = top ? 6 : 4; g.strokeStyle = n ? base : '#5b6594'; g.stroke();
    g.fillStyle = n ? C.ink : C.dim; g.font = `600 13px ${BODY}`; g.textAlign = 'center';
    g.fillText((y.monthNames[i] ?? '').toUpperCase(), x, ty + 32);
    g.textAlign = 'left';
  });

  footer(g, mark);
  g.fillStyle = C.dim; g.font = `500 17px ${BODY}`; g.textAlign = 'right'; g.textBaseline = 'middle';
  g.fillText(`${y.days} ${y.days === 1 ? 'day' : 'days'} on the rails`, W - 70, H - 42);
  g.textAlign = 'left';
  return c;
}

// ---- show it ----------------------------------------------------------------
// A preview with Copy, Share and Save. A journey card (looks: true) can also be drawn in the rider's livery: the
// dialog then offers both, Animetro's colors first, and redraws the card when the choice changes.
export async function showCard(make: (look: Look) => Promise<HTMLCanvasElement>, name: string, { looks = false } = {}): Promise<void> {
  const filename = safeFilename(name);
  toast('Drawing your card…');
  const draw = async (look: Look): Promise<Blob | null> => {
    let c: HTMLCanvasElement;
    try { c = await make(look); } catch (e) { toast(`Couldn't draw the card: ${e instanceof Error ? e.message : String(e)}`); return null; }
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
    if (!blob) toast("Couldn't save the card in this browser.");
    return blob;
  };
  const first = await draw('animetro');
  if (!first) return;
  let blob: Blob = first, url = URL.createObjectURL(first), file = new File([first], filename, { type: 'image/png' });
  let shown: Look = 'animetro', asked = 0; // the colors on the card now, and the latest pick
  const d = document.createElement('dialog');
  d.className = 'gate share-dialog';
  d.innerHTML = `<form method="dialog">
    <img src="${url}" alt="Share card preview">
    ${looks ? `<div class="tiers card-look" role="radiogroup" aria-label="Card colors">
      <label class="tier"><input type="radio" name="look" value="animetro" checked><span>Animetro colors</span></label>
      <label class="tier"><input type="radio" name="look" value="livery"><span>My livery</span></label>
    </div>` : ''}
    <div class="gate-actions">
      <button class="btn ghost" value="close">Close</button>
      ${navigator.clipboard && 'ClipboardItem' in window ? '<button class="btn ghost" type="button" data-copy>Copy image</button>' : ''}
      ${navigator.canShare?.({ files: [file] }) ? '<button class="btn ghost" type="button" data-share>Share…</button>' : ''}
      <button class="btn" type="button" data-save>${saveImageLabel()}</button>
    </div></form>`;
  document.body.append(d);
  d.addEventListener('close', () => { URL.revokeObjectURL(url); d.remove(); });
  // A pick redraws the card. Until the latest pick is drawn, copy, share and save wait (they'd send the old colors),
  // and an earlier pick that finishes later is dropped. If the drawing fails, the pick goes back to what is shown.
  const actions = () => d.querySelectorAll<HTMLButtonElement>('[data-copy], [data-share], [data-save]');
  d.querySelector('.card-look')?.addEventListener('change', e => void (async () => {
    const look: Look = (e.target as HTMLInputElement).value === 'livery' ? 'livery' : 'animetro', mine = ++asked;
    actions().forEach(b => (b.disabled = true));
    const next = await draw(look);
    if (mine !== asked || !d.isConnected) return;
    actions().forEach(b => (b.disabled = false));
    if (!next) {
      const back = d.querySelector<HTMLInputElement>(`.card-look input[value="${shown}"]`);
      if (back) back.checked = true;
      return;
    }
    URL.revokeObjectURL(url);
    shown = look; blob = next; url = URL.createObjectURL(next); file = new File([next], filename, { type: 'image/png' });
    const preview = d.querySelector<HTMLImageElement>('img');
    if (preview) preview.src = url;
  })());
  d.querySelector('[data-copy]')?.addEventListener('click', () =>
    void navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => toast('Image copied.'), () => toast("Couldn't copy. Save it instead.")));
  d.querySelector('[data-share]')?.addEventListener('click', () => void navigator.share({ files: [file] }).catch(() => {}));
  // a download in a browser, the Save dialog in the Mac app (src/platform/save-image.ts)
  d.querySelector('[data-save]')?.addEventListener('click', () => void saveImage(blob, filename).catch(() => toast("Couldn't save the image.")));
  d.showModal();
}

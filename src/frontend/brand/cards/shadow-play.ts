// Shadow Play: black paper, a knife, and two lamps behind. Nothing is printed: words and stamps are cut out, or stand in
// the way of the light.
import type { CardStop, G, LineCardData, PassCardData, StampData, StampInk, StubCardData, YearCardData } from './types.js';
import {
  W, H, F, YEAR_JP, YEAR_TITLE, again, apart, arcText, art, busiestText, clip, cover, daysNote, disc, districtsText, drop, facts, fill, fonts, foot, glow, hereOf, kda, kindOf,
  line1, linear, lineNote, lively, mix, nextText, noCover, pic, pointsText, poly, radial, reads, rect, rgba, rng, rode, scoreSize, sheet, shown, soft, stampDate, soonRing, stampRow, stampTop,
  stampsText, three, ticketNote, tidy, title, txt, wide, yearStats, type Fill, type Point,
} from './common.js';

const ID = 'shadow-play', FT = F.antique;
const BLACK = '#0c0716', LIT = '#fff3e2', PINK = '#ff8fc0', GREEN = '#7df3e0', DIM = '#c3b0ea', WALL = '#100722', GLASS = '#3a2a55', NIGHT = '#24123f', FOOT = '#c9b9ec';
const f9 = (px: number): string => `900 ${px}px ${FT}`, b7 = (px: number): string => `700 ${px}px ${F.body}`, dots = (px: number): string => `${px}px ${F.dot}`;

// ---- the theatre ----
/** Two lamps behind the box throw their colors on the wall. */
function lamps(g: G, base: string, y = 300): void {
  rect(g, 0, 0, W, H, WALL);
  glow(g, 250, y, 430, 345, mix('#ff3f92', base, .35), .8);
  glow(g, 950, y, 430, 345, mix('#16cfc4', base, .3), .8);
}
/** Rolling ground through these heights, filled down to y1. */
function hills(g: G, heights: readonly number[], w: number, y1: number, color: string): void {
  const step = (w + 80) / (heights.length - 1);
  g.beginPath(); g.moveTo(-40, y1); g.lineTo(-40, heights[0] ?? y1);
  heights.slice(1).forEach((h, i) => {
    const x = -40 + step * i;
    g.bezierCurveTo(x + step / 2, heights[i] ?? h, x + step / 2, h, x + step, h);
  });
  g.lineTo(w + 40, y1); g.closePath(); g.fillStyle = color; g.fill();
}
/** Layers of black card with a lit edge, and ears cut over the panel between e0 and e1. */
function box(q: G, w: number, h: number, e0: number, e1: number): void {
  const shape = (): void => {
    q.beginPath(); q.moveTo(0, 10);
    if (e0 > 20) { q.quadraticCurveTo(0, 0, 10, 0); q.lineTo(e0, 0); } else q.lineTo(0, 6);
    q.lineTo(e0 + 12, -62); q.lineTo(e0 + 84, 0); q.lineTo(e1 - 86, 0); q.lineTo(e1 - 14, -62); q.lineTo(e1, e1 >= w ? 6 : 0);
    if (e1 < w) { q.lineTo(w - 10, 0); q.quadraticCurveTo(w, 0, w, 10); }
    q.lineTo(w, h - 10); q.quadraticCurveTo(w, h, w - 10, h); q.lineTo(10, h); q.quadraticCurveTo(0, h, 0, h - 10);
    q.closePath();
  };
  for (let i = 12; i > 0; i--) { // the edges of the sheets
    q.save(); q.translate(i * .9, i); shape();
    q.fillStyle = i % 4 === 0 ? '#5b4488' : i % 2 ? '#241545' : '#170c30'; q.fill(); q.restore();
  }
  shape();
  q.fillStyle = linear(q, 0, 0, w, h, [[0, '#1b1036'], [1, BLACK]]); q.fill();
  q.strokeStyle = linear(q, 0, 0, w, 0, [[0, PINK], [.55, PINK], [.75, GREEN]]); q.lineWidth = 2; q.stroke();
  poly(q, [[e0 + 16, -4], [e0 + 20, -40], [e0 + 62, -4]]); q.fillStyle = PINK; q.fill();
  poly(q, [[e1 - 64, -4], [e1 - 22, -40], [e1 - 14, -4]]); q.fillStyle = GREEN; q.fill();
}
/** The lit screen, in the show's color, brightest at lx, ly. */
function screen(q: G, x: number, y: number, w: number, h: number, base: string, lx = 250, ly = 130): void {
  rect(q, x, y, w, h, mix(base, '#ffffff', .55));
  rect(q, x, y, w, h, radial(q, x + lx, y + ly, 30, w * .78, [[0, '#fffaf0'], [.5, mix(base, '#fff6ec', .8)], [1, mix(base, '#ffffff', .3)]]));
}
/** The frame's shadow on the screen's top and left edges. */
function frameShade(q: G, x: number, y: number, w: number, h: number): void {
  rect(q, x, y, w, 16, linear(q, 0, y, 0, y + 16, [[0, 'rgba(12,7,22,.55)'], [1, 'rgba(12,7,22,0)']]));
  rect(q, x, y, 14, h, linear(q, x, 0, x + 14, 0, [[0, 'rgba(12,7,22,.5)'], [1, 'rgba(12,7,22,0)']]));
}
/** A whole card lit from one lamp at hx, hy, darker toward the ground: the wall of the line and year cards. */
function litWall(g: G, base: string, hx: number, hy: number, reach: number, dusk: number, top: number, ground: number, deep: number): void {
  rect(g, 0, 0, W, H, mix(base, '#ffffff', .5));
  rect(g, 0, 0, W, H, radial(g, hx, hy, 30, reach, [[0, '#fffaf0'], [.35, mix(base, '#fff6ec', .78)], [1, mix(base, '#ffffff', dusk)]]));
  rect(g, 0, top, W, ground - top, linear(g, 0, top, 0, ground, [[0, rgba(base, 0)], [1, rgba(base, deep)]]));
}

const WINDOWS = [LIT, '#ffc86b', LIT] as const;
/** Black card carriages, k times their size; x is the nose, y the rails. */
function train(g: G, x: number, y: number, k: number, cars: number): void {
  g.save(); g.translate(x, y); g.scale(k, k);
  for (let i = 0; i < cars; i++) {
    const a = -210 - i * 214;
    g.fillStyle = BLACK; g.beginPath();
    if (i) g.roundRect(a, -88, 206, 88, [10, 10, 2, 2]);
    else {
      g.moveTo(a, 0); g.lineTo(a, -78); g.quadraticCurveTo(a, -88, a + 10, -88); g.lineTo(a + 160, -88);
      g.quadraticCurveTo(a + 192, -84, a + 202, -48); g.lineTo(a + 208, -12); g.lineTo(a + 206, 0);
    }
    g.closePath(); g.fill();
    g.fillRect(a + 18, 0, 48, 12); g.fillRect(a + 140, 0, 48, 12); g.fillRect(a - 8, -14, 10, 7);
    for (let j = 0; j < 4; j++) {
      g.fillStyle = g.shadowColor = WINDOWS[(i + j) % 3] ?? LIT; g.shadowBlur = 14;
      g.fillRect(a + 16 + j * 38, -70, 28, 28);
      g.shadowBlur = 0;
    }
    if (!i) { poly(g, [[a + 170, -70], [a + 181, -70], [a + 190, -42], [a + 170, -42]]); g.fillStyle = '#fff6e4'; g.fill(); }
  }
  g.restore();
}
/** A station board on two legs, from x to the right or (end) to the left. Returns its free edge. */
function board(q: G, x: number, ground: number, label: string, name: string, end = false, max = 27): number {
  const font = f9(name.length > 9 ? Math.min(max, 21) : max), w = Math.max(98, wide(q, name, font) + 34, wide(q, label, b7(13)) + 24), a = end ? x - w : x;
  q.fillStyle = BLACK;
  q.fillRect(a + 16, ground - 22, 6, 30); q.fillRect(a + w - 22, ground - 22, 6, 30); q.fillRect(a, ground - 82, w, 64);
  rect(q, a + 5, ground - 77, w - 10, 54, LIT);
  txt(q, label, a + w / 2, ground - 60, b7(13), GLASS, 'center');
  txt(q, name, a + w / 2, ground - 32, font, BLACK, 'center');
  return end ? a : a + w;
}
/** Text cut out with light behind it. The glow comes from a solid fill, with a gradient on top: Safari doesn't cast the
 *  same shadow from text filled with a gradient. */
function litText(q: G, t: string | number, x: number, y: number, font: string, color: Fill = LIT, align: 'left' | 'center' = 'left', blur = 12): void {
  q.save(); q.shadowColor = '#ffb68a'; q.shadowBlur = blur; txt(q, t, x, y, font, typeof color === 'string' ? color : LIT, align); q.restore();
  if (typeof color !== 'string') txt(q, t, x, y, font, color, align);
}
const signature = (g: G, note: string, mark: HTMLImageElement | null): void => foot(g, note, FT, '#fff', FOOT, mark, PINK);

/** A stencil: cut right through the black card, so both lamps shine out of it. Bridges hold the ring in place, as in any
 *  stencil. The show's color plays no part. */
export function stamp(q: G, x: number, y: number, r: number, s: StampData, { mark }: StampInk): void {
  const size = r * 2 + 24, [c, g] = sheet(size, size), quarter = Math.PI / 2;
  g.translate(size / 2, size / 2); g.scale(r / 66, r / 66); g.strokeStyle = g.fillStyle = '#000'; g.lineWidth = 5;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(0, 0, 62, (i + .5) * quarter + .05, (i + 1.5) * quarter - .05); g.stroke(); }
  disc(g, 0, 0, 38, '#000');
  if (mark) { g.globalCompositeOperation = 'destination-out'; g.drawImage(mark, -33, -37, 66, 66); g.globalCompositeOperation = 'source-over'; }
  arcText(g, stampTop(s), 49.5, f9(13), false, 1.1); arcText(g, stampDate(s), 49.5, b7(12.5), true, .9);
  for (const side of [-1, 1]) disc(g, side * 49.5, 0, 3, '#000');
  g.globalCompositeOperation = 'source-in';
  rect(g, -90, -90, 180, 180, linear(g, -60, -20, 60, 20, [[0, '#ff9ccb'], [.42, '#fff4e6'], [.6, '#fdfff2'], [1, '#7ff5e2']]));
  q.save(); q.translate(x, y); q.rotate(-.12);
  glow(q, -r * .5, 0, r * 1.25, r * 1.25, '#ff5fae', .34); glow(q, r * .5, 0, r * 1.25, r * 1.25, '#1fe0d0', .28);
  q.shadowColor = '#ffb0d2'; q.shadowBlur = 14; q.drawImage(c, -size / 2, -size / 2, size, size); q.restore();
}

// ---- ticket: a pocket theatre, its cover end under the ears ----
const BW = 1072, EARS = 66; // the box's width, and the room above it for the ears
export async function ticket(s: StubCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, s);
  const [c, g] = sheet(), [picture, mark, cat] = await Promise.all([pic(s.cover), art(ID, 'mark.svg'), art(ID, 'cat-line.webp')]);
  const base = lively(s.color, .1, .42), deep = mix(base, '#2a1660', .35), h = 492, side = 800; // side: where the cover end starts
  lamps(g, base);
  const [layer, q] = sheet(BW + 20, h + EARS + 20);
  q.translate(0, EARS); box(q, BW, h, side + 8, BW);

  // the screen, and hills far and near
  const sx = 26, sy = 26, sw = side - 40, sh = 352, bottom = sy + sh, ground = bottom - 34, x = sx + 26, right = sx + sw;
  q.save(); clip(q, sx, sy, sw, sh); screen(q, sx, sy, sw, sh, base);
  rect(q, sx, sy, sw, sh, linear(q, 0, bottom - 150, 0, bottom, [[0, rgba(base, 0)], [1, rgba(base, .85)]]));
  soft(q, sx - 40, 200, sw + 80, 200, 6, o => { o.translate(sx, 0); hills(o, [292, 268, 300, 262, 290, 270], sw, bottom + 9, rgba(deep, .32)); });
  soft(q, sx - 40, 280, sw + 80, 120, 3, o => { o.translate(sx, 0); hills(o, [330, 316, 336, 308, 328, 312], sw, bottom + 9, rgba(deep, .6)); });
  txt(q, 'Animetro', x, sy + 36, f9(26), BLACK);
  txt(q, s.kind, x + wide(q, 'Animetro', f9(26)) + 14, sy + 35, b7(16), GLASS);
  txt(q, kda(s), right - 26, sy + 36, dots(25), '#a80f55', 'right', 1);
  title(q, s.name, FT, x, sy + 52, sw - 52 - (s.rewatch ? 108 : 0), 138, 60, 23, BLACK, { weight: 900, lh: 1.13, valign: 'mid' });
  if (s.rewatch) again(q, right - 72, sy + 118, 44, '#a80f55', s, FT, (k, r) => {
    const head: Point[] = [[-r, r * .8], [-r * .94, -r], [-r * .4, -r * .72], [r * .4, -r * .72], [r * .94, -r], [r, r * .8]];
    k.lineWidth = 5; poly(k, head); k.stroke();
  });

  // near layer: ground, wire, station boards, train
  q.shadowColor = 'rgba(12,7,22,.45)'; q.shadowBlur = 8; rect(q, sx, ground, sw, 60, BLACK);
  const poles = [sx + 176, right - 176] as const;
  for (const X of poles) { q.fillRect(X - 3, ground - 128, 6, 130); q.fillRect(X - 26, ground - 120, 52, 5); }
  q.strokeStyle = BLACK; q.lineWidth = 3.4; q.beginPath(); q.moveTo(sx - 10, ground - 104);
  q.quadraticCurveTo(sx + 80, ground - 96, poles[0], ground - 118); q.quadraticCurveTo(sx + sw / 2, ground - 92, poles[1], ground - 118);
  q.quadraticCurveTo(right - 80, ground - 96, right + 10, ground - 104); q.stroke(); q.shadowBlur = 0;
  const from = board(q, sx + 20, ground, 'From', s.origin), to = board(q, right - 20, ground, 'To', s.terminus, true);
  const cars = s.single ? 1 : 2, k = Math.min(.8, (to - from - 30) / (cars * 214));
  if (k > 0) train(q, (from + to) / 2 + cars * 107 * k, ground - 8 * k, k, cars);
  frameShade(q, sx, sy, sw, sh); q.restore();

  // facts: slits in the black, lit from behind. The stamp has the right end of the strip to itself
  three(s).forEach(([label, value, extra], i) => {
    const X = sx + 4 + i * 206;
    txt(q, label, X, 412, b7(14), DIM); litText(q, value, X, 443, dots(26));
    if (extra) txt(q, extra, X, 466, b7(14), DIM);
  });
  txt(q, 'K.D.A.', sx + 4, 470, b7(12), '#a08dca');
  stamp(q, right - 64, 420, 64, s, { mark, color: base });

  // the end with ears: a transparency of the cover, then the score
  const cw = 208, ch = 299, cx = side + (BW - side - cw) / 2, cy = 30, mid = cx + cw / 2;
  q.save(); q.shadowColor = mix(base, '#ffffff', .3); q.shadowBlur = 26; rect(q, cx - 4, cy - 4, cw + 8, ch + 8, LIT); q.restore();
  q.save(); clip(q, cx, cy, cw, ch);
  if (picture) {
    fill(q, picture, cx, cy, cw, ch); q.globalCompositeOperation = 'overlay';
    rect(q, cx, cy, cw, ch, linear(q, cx, 0, cx + cw, 0, [[0, 'rgba(255,120,180,.22)'], [1, 'rgba(90,255,230,.22)']]));
  } else noCover(q, s, cx, cy, cw, ch, mix(base, LIT, .6), BLACK, FT, mark);
  q.restore();
  txt(q, 'Your score', mid, 362, b7(14), DIM, 'center');
  litText(q, s.score ? s.score.text : '—', mid, 434, f9(scoreSize(q, s, FT, 78, 200, 900)), linear(q, mid - 80, 0, mid + 80, 0, [[0, '#ffd0e4'], [.5, '#fffaf0'], [1, '#c9fff4']]), 'center', 20);
  txt(q, s.score ? s.score.out : 'not rated', mid, 466, b7(17), DIM, 'center');

  drop(g, layer, (W - BW) / 2, 72 - EARS, BW + 20, h + EARS + 20, .006, 26, 18, .6);
  if (cat) { // she walks along the top edge, with a light behind her that the box hides
    const z = .155, w = 860 * z, X = 548;
    g.save(); clip(g, X - 90, 0, w + 180, 77); glow(g, X + w / 2, 40, 135, 110, '#ffd08c', .6); g.restore();
    g.drawImage(cat, X, 84 - 516 * z, w, 630 * z);
  }
  signature(g, ticketNote(s), mark);
  return c;
}

// ---- watch order: she walks the wire over the line, lamps come on behind her, and the train follows underneath ----
export async function line(data: LineCardData): Promise<HTMLCanvasElement> {
  const l = tidy(data), n = l.stops.length, here = hereOf(l), few = n <= 8;
  await fonts(FT, l);
  const [c, g] = sheet(), [mark, cat] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'cat-line.webp')]);
  const base = lively(l.color, .1, .42), deep = mix(base, '#2a1660', .35), ground = 474, wire = 344;
  const x0 = 88, x1 = W - (n < 5 ? 330 : few ? 180 : 88), at = (i: number): number => x0 + (x1 - x0) * i / Math.max(1, n - 1), hx = at(here);
  litWall(g, base, hx, 210, 820, .25, 260, ground, .9);
  soft(g, -40, 320, W + 80, 170, 8, o => hills(o, [400, 366, 410, 360, 398, 372, 402], W, ground + 9, rgba(deep, .3)));
  soft(g, -40, 390, W + 80, 100, 3, o => hills(o, [440, 420, 446, 412, 436, 420, 440], W, ground + 9, rgba(deep, .6)));
  const name = title(g, l.name, FT, 62, 34, 1070, 96, 78, 30, BLACK, { weight: 900, lh: 1.1 });
  txt(g, facts(l), 64, name.bottom + 34, b7(20), NIGHT);

  // the wire from pole to pole, one pole a stop, and the ground
  g.save(); g.shadowColor = 'rgba(12,7,22,.4)'; g.shadowBlur = 8; g.strokeStyle = BLACK; g.lineWidth = 4; g.beginPath(); g.moveTo(-20, wire + 10);
  let before = x0 - (at(1) - x0);
  for (let i = 0; i <= n; i++) {
    const X = i < n ? at(i) : W + 40;
    g.quadraticCurveTo((before + X) / 2, wire + (few ? 24 : 8), X, wire);
    before = X;
  }
  g.stroke(); rect(g, 0, ground, W, H, BLACK);
  l.stops.forEach((_, i) => {
    const X = at(i);
    g.fillRect(X - (few ? 3.5 : 2), wire - 6, few ? 7 : 4, ground - wire + 10);
    if (few) g.fillRect(X - 26, wire + 7, 52, 5);
  });
  g.restore();
  const k = few ? .66 : .5;
  train(g, Math.max(428 * k + 20, hx - (few ? 26 : 14)), ground - 8 * k, k, 2);

  // a lamp on every pole, lit when you've ridden there; on a line of many stops, one that isn't out yet is only an outline
  const lamp = (p: CardStop): string => (p.state === 'here' ? '#ff5fae' : rode(p) ? '#fff6d8' : '#4b3a72');
  l.stops.forEach((p, i) => {
    const X = at(i), Y = wire + (few ? 34 : 18), r = few ? 13 : 7;
    if (rode(p)) glow(g, X, Y, r * 4.8, r * 4.8, '#ffdc8c', few ? .85 : .45);
    disc(g, X, Y, r * 1.5, BLACK);
    if (p.state === 'soon' && !few) soonRing(g, X, Y, 6, 2, '#a897d2', .6); else disc(g, X, Y, r, lamp(p));
  });
  if (cat) { const z = .285, w = 860 * z; g.drawImage(cat, Math.max(24, Math.min(hx - w * .52, W - w - 20)), wire - 596 * z + 3, w, 630 * z); }

  // names are cut out of the black and lit from behind; the last one of a long line ends at its pole
  const names = l.stops.flatMap((p, i) => {
    if (!shown(l, i)) return [];
    const on = rode(p), you = p.state === 'here', end = !few && i === n - 1, x = at(i) + (end ? 12 : -12);
    const label = you ? `${few && p.kind ? `${p.kind}  ` : ''}You are here` : few ? kindOf(p, i) : `Stop ${i + 1}${p.state === 'soon' ? ', coming soon' : ''}`;
    const room = few ? Math.min(420, W - x - 46, (x1 - x0) / Math.max(1, n - 1) - 18) : 330;
    const style = { weight: 900, lh: 1.14, step: .5, align: end ? 'right' : 'left' } as const, color = on ? LIT : end ? '#d8caf5' : '#cdbdf0';
    const own = (dry = false, X = x) => (end ? title(g, p.name, FT, X, ground + 60 - 22 * .88, room, 74, 22, 13.5, color, { ...style, dry }) : title(g, p.name, FT, X, ground + 38, room, 76, 24, 13.5, color, { ...style, dry }));
    const even = (max: number, min: number, dry = false, X = x) => title(g, p.name, FT, X, ground + 38, room, 76, max, min, color, { ...style, step: 1, most: 3, dry });
    return [{ x, on, you, end, own, even, wide: (w: number) => Math.max(w, wide(g, label, b7(14))), label }];
  });
  // When three names would touch, they share one size, and yours moves to the nearest place with room.
  const place = (width: (p: (typeof names)[number]) => number) => names.map(p => { const w = p.wide(width(p)); return { x: p.end ? p.x - w : p.x, w }; });
  const crowded = !few && place(p => p.own(true).width).some((p, i, all) => { const next = all[i + 1]; return next && p.x + p.w + 16 > next.x; });
  const size = crowded ? Math.min(...names.map(p => p.even(22, 13, true).size)) : 0;
  const spots = crowded ? place(p => p.even(size, size, true).width) : [], left = apart(spots, x0 - 12, x1 + 12);
  names.forEach(({ x, on, you, end, own, even, label }, i) => {
    const X = end ? x : left[i] ?? x;
    g.save(); if (on) { g.shadowColor = '#ff9a6a'; g.shadowBlur = 12; }
    txt(g, label, X, ground + 32, b7(14), you ? '#ff9ccb' : DIM, end ? 'right' : 'left');
    if (crowded) even(size, size, false, X); else own(false, X);
    g.restore();
  });
  signature(g, lineNote(l), mark);
  return c;
}

// ---- pass: the rider's own theatre. Their picture wears the ears, and the train is as far along as they are to the next rank ----
export async function pass(p: PassCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, p);
  const [c, g] = sheet(), [avatar, banner, mark] = await Promise.all([pic(p.avatar), pic(p.banner), art(ID, 'mark.svg')]);
  const base = lively(p.color, .1, .42), h = 500, end = 268; // end: where the portrait's panel ends
  lamps(g, base);
  const [layer, q] = sheet(BW + 20, h + EARS + 20);
  q.translate(0, EARS); box(q, BW, h, 0, end);

  // their picture, between the ears
  const cx = end / 2, a = 104;
  q.save(); q.shadowColor = mix(base, '#ffffff', .3); q.shadowBlur = 26; rect(q, cx - a - 4, 26, a * 2 + 8, a * 2 + 8, LIT); q.restore();
  if (avatar) cover(q, avatar, cx - a, 30, a * 2, a * 2);
  else {
    rect(q, cx - a, 30, a * 2, a * 2, mix(base, LIT, .55));
    if (mark) { q.save(); q.globalAlpha = .9; q.drawImage(mark, cx - 82, 50, 164, 164); q.restore(); }
  }
  txt(q, 'Rider since', cx, 272, b7(14), DIM, 'center'); litText(q, p.since, cx, 304, dots(28), LIT, 'center');

  // the screen: their banner, washed with light so black letters always read on it
  const sx = end + 6, sy = 26, sw = BW - sx - 26, sh = 232, ground = sy + sh - 22, x = sx + 26;
  q.save(); clip(q, sx, sy, sw, sh); screen(q, sx, sy, sw, sh, base, 260, 70);
  if (banner) {
    q.save(); q.globalAlpha = .5; fill(q, banner, sx, sy, sw, sh); q.restore();
    rect(q, sx, sy, sw, sh, linear(q, sx, 0, sx + sw, 0, [[0, 'rgba(255,250,240,.82)'], [.6, 'rgba(255,250,240,.6)'], [1, 'rgba(255,250,240,.35)']]));
  }
  txt(q, 'Animetro pass', x, sy + 38, f9(24), BLACK); line1(q, p.name, FT, x, sy + 100, sw - 52, 58, 30, BLACK, { weight: 900 });
  rect(q, sx, ground, sw, 60, BLACK);
  const from = board(q, x, ground, p.tier.jp, p.tier.name, false, 24);
  rect(q, x + 5, ground - 23, from - x - 10, 5, lively(p.tier.c, .2, .6));
  const to = p.next ? board(q, sx + sw - 26, ground, 'Next rank', p.next.name, true, 24) : sx + sw - 26;
  rect(q, from - 4, ground - 4, to - from + 8, 6, BLACK);
  const k = Math.min(.5, (to - from - 24) / (2 * 214 + 90)), length = 2 * 214 * k;
  if (k > 0) train(q, from + 14 + length + (to - from - 28 - length) * (p.next ? p.pct : 1), ground - 10, k, 2);
  frameShade(q, sx, sy, sw, sh); q.restore();

  // what the rider has done, cut out of the black
  txt(q, 'Anime personality', x, 298, b7(14), DIM); line1(q, p.persona, FT, x, 332, 430, 30, 20, LIT, { weight: 900 });
  txt(q, pointsText(p), sx + sw - 4, 302, dots(24), LIT, 'right'); txt(q, nextText(p), sx + sw - 4, 328, b7(15), DIM, 'right');
  p.stats.forEach(([value, label], i) => {
    const X = x + i * 188;
    litText(q, value, X, 376, f9(26)); txt(q, label, X + wide(q, value, f9(26)) + 9, 375, b7(14), DIM);
  });
  txt(q, stampsText(p).replace(' station stamps', ''), cx, 352, f9(24), LIT, 'center'); txt(q, 'station stamps', cx, 376, b7(14), DIM, 'center');

  // every stamp is a hole; the ones they've earned have light behind them
  stampRow(p, 40, BW - 40, 418, 48, (s, X, Y) => {
    const r = 20.5;
    if (s.got) {
      const color = lively(s.c, .16, .7);
      glow(q, X, Y, 38, 38, color, .42);
      disc(q, X, Y, r, radial(q, X, Y, 2, r, [[0, '#fffaf0'], [.62, mix(color, '#ffffff', .62)], [1, color]]));
      txt(q, s.k, X, Y + 7.5, b7(21), BLACK, 'center');
      return;
    }
    q.strokeStyle = '#4a3a72'; q.lineWidth = 2; q.setLineDash([4, 4]); q.beginPath(); q.arc(X, Y, r - 1, 0, Math.PI * 2); q.stroke(); q.setLineDash([]);
    txt(q, s.k, X, Y + 7, b7(19), '#7d6ba6', 'center');
  });
  drop(g, layer, 64, 70 - EARS, BW + 20, h + EARS + 20, .004, 26, 18, .6);
  signature(g, `${p.name}'s pass`, mark);
  return c;
}

// ---- year: a skyline. Each month is a building with a window for the episodes, and she sleeps on the tallest one ----
export async function year(y: YearCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, y);
  const [c, g] = sheet(), [mark, cat, ...pictures] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'cat-year.webp'), ...y.covers.slice(0, 5).map(pic)]);
  const covers = pictures.filter(p => p != null), base = lively(y.busiest?.color || '#7a5cc8', .1, .42), deep = mix(base, '#2a1660', .35), ground = 404, busy = y.busiestMonth;
  const x0 = 60, step = (W - 120) / 12, at = (i: number): number => x0 + step * (i + .5), hx = busy == null ? 600 : at(busy);
  const most = Math.max(1, ...y.months), tall = (n: number): number => (n ? 26 + 128 * n / most : 10), bw = step - 18;
  litWall(g, base, hx, 250, 900, .3, 210, ground, .85);
  soft(g, -40, 280, W + 80, 140, 7, o => { // a far city, the same one every time for the same year
    o.fillStyle = rgba(deep, .34);
    const R = rng(y.year);
    for (let X = -40; X < W + 40; X += 46) { const h = 34 + R() * 78; o.fillRect(X, ground - h, 48, h + 10); }
  });

  // covers pegged on a wire, like posters drying
  const sag = (X: number): number => 44 + 16 * Math.sin(Math.PI * Math.max(0, Math.min(1, (X - 690) / 500)));
  if (covers.length) {
    const a = W - 100 - covers.length * 90;
    g.strokeStyle = BLACK; g.lineWidth = 3; g.beginPath(); g.moveTo(a, sag(a));
    for (let X = a + 10; X <= W + 10; X += 10) g.lineTo(X, sag(X));
    g.stroke(); disc(g, a, sag(a), 5, BLACK);
  }
  covers.forEach((p, i) => {
    const cw = 76, ch = 108, mid = W - 62 - (covers.length - i) * (cw + 14) + cw / 2;
    g.save(); g.translate(mid, sag(mid) + 8); g.rotate([-.03, .025, -.02, .03, -.025][i] ?? 0);
    g.shadowColor = 'rgba(12,7,22,.4)'; g.shadowBlur = 16; g.shadowOffsetY = 8; rect(g, -cw / 2 - 4, -4, cw + 8, ch + 8, BLACK);
    g.shadowColor = 'transparent'; cover(g, p, -cw / 2, 0, cw, ch);
    rect(g, -20, -14, 6, 18, BLACK); rect(g, 14, -14, 6, 18, BLACK); g.restore();
  });

  // header
  const edge = (covers.length ? W - 62 - covers.length * 90 : 1100) - 40, after = 80 + wide(g, y.year, f9(76));
  txt(g, YEAR_TITLE, 62, 52, b7(17), NIGHT); txt(g, YEAR_JP, 76 + wide(g, YEAR_TITLE, b7(17)), 52, dots(18), '#7c0f45');
  txt(g, y.year, 60, 124, f9(76), BLACK); line1(g, `${y.rider}'s ride`, FT, after, 122, edge - after, 38, 20, BLACK, { weight: 900 });
  txt(g, y.span, 62, 158, b7(18), NIGHT);

  // the skyline
  g.save(); g.shadowColor = 'rgba(12,7,22,.4)'; g.shadowBlur = 8; rect(g, 0, ground, W, H, BLACK);
  y.months.forEach((n, i) => {
    const X = at(i), h = tall(n);
    g.fillRect(X - bw / 2, ground - h, bw, h + 4);
    if (n && i % 3 === 0) g.fillRect(X - bw / 2 + 8, ground - h - 12, 16, 14); // a water tank
    if (n && i % 3 === 1 && i !== busy) g.fillRect(X + bw / 4, ground - h - 20, 3.5, 22); // an antenna
  });
  g.restore();
  y.months.forEach((n, i) => {
    const X = at(i), h = tall(n), R = rng(i * 31 + 7), top = i === busy, rows = Math.floor((h - 12) / 16);
    for (let r = 0; r < rows; r++) for (let k = 0; k < 4; k++) {
      const on = R() < (top ? .92 : .55);
      rect(g, X - bw / 2 + 11 + k * (bw - 18) / 4, ground - h + 10 + r * 16, (bw - 22) / 4 - 3, 9, on ? (top ? '#ffd45e' : WINDOWS[(r + k) % 3] ?? LIT) : '#2a1a4c');
    }
    if (n && !top) txt(g, n, X, ground - h - ([18, 26, 8][i % 3] ?? 8), dots(17), BLACK, 'center');
  });
  if (cat && busy == null) { glow(g, 600, ground - 34, 130, 90, '#fff0c8', .8); g.drawImage(cat, 538, ground - 73, 124, 76); }
  if (cat && busy != null) { const h = tall(y.months[busy] ?? 0); glow(g, hx, ground - h - 34, 110, 76, '#fff0c8', .85); g.drawImage(cat, hx - 62, ground - h - 65, 124, 76); }
  y.monthNames.forEach((m, i) => {
    const n = y.months[i] ?? 0;
    if (i !== busy) { txt(g, m, at(i), ground + 26, b7(15), n ? LIT : '#8f7cba', 'center'); return; }
    const w = wide(g, m, b7(15)) + 7, X = at(i) - (w + wide(g, n, dots(22))) / 2;
    litText(g, m, X, ground + 26, b7(15), '#ffd45e'); litText(g, n, X + w, ground + 27, dots(22), '#ffd45e');
  });

  // the numbers, lit from behind
  yearStats(y).forEach(([value, label, extra], i) => {
    const X = 62 + i * 274;
    line1(g, value, FT, X, 494, 250, 44, 26, LIT, { weight: 900 }); txt(g, label, X, 516, b7(15), DIM);
    if (extra) txt(g, extra, X, 534, `500 14px ${F.body}`, DIM);
  });
  rect(g, 62, 545, W - 124, 1.5, '#3b2a63');
  const y2 = 568, n = y.districts.length, [name, detail] = busiestText(y);
  disc(g, 69, y2 - 5, 7, reads(y.busiest?.color || '#8f7cba', BLACK, 3));
  txt(g, 'Busiest line', 84, y2, b7(14), DIM); txt(g, detail, 96 + wide(g, 'Busiest line', b7(14)), y2, `500 14px ${F.body}`, DIM);
  title(g, name, FT, 62, y2 + 7, 500, 36, 22, 14, LIT, { weight: 900, lh: 1.16 });
  txt(g, `${n} new ${n === 1 ? 'district' : 'districts'}`, 610, y2, b7(14), DIM);
  title(g, districtsText(y), F.body, 610, y2 + 7, W - 62 - 610, 36, 18, 13, LIT, { weight: 700, lh: 1.24 });
  signature(g, daysNote(y), mark);
  return c;
}

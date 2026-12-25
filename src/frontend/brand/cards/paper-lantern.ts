// Paper Lantern: folded paper with a light inside. Stamps are pressed into the paper, so the lamp shines through where
// it's thinnest.
import type { G, LineCardData, PassCardData, StampData, StampInk, StubCardData, YearCardData } from './types.js';
import {
  W, H, F, YEAR_JP, YEAR_TITLE, again, apart, arcText, art, busiestText, catHead, clip, cover, crowded, daysNote, disc, districtsText, facts, fill, fonts, foot, glow,
  hereOf, kda, kindOf, line1, lineNote, linear, lively, mix, nextText, noCover, numberOf, paperGrain, pic, pointsText, poly, radial, reads, rect, rode, score10, scoreSize,
  sheet, shown, soonRing, stampDate, stampRow, stampTop, stampsText, stopsOf, three, ticketNote, tidy, title, txt, wide, yearStats, type Point,
} from './common.js';

const ID = 'paper-lantern', FT = F.maru, TAU = Math.PI * 2;
const INK = '#2a1410', DIM = '#6a3a1c', GOLD = '#ffb65c', WHITE = '#ffffff', NOTE = '#cfe0dc', RULE = 'rgba(90,40,12,.35)';
const f9 = (px: number): string => `900 ${px}px ${FT}`, b7 = (px: number): string => `700 ${px}px ${F.body}`, dots = (px: number): string => `${px}px ${F.dot}`;

/** The room the lamp stands in, lightest around x, y. */
function room(g: G, base: string, x: number, y: number): void {
  rect(g, 0, 0, W, H, radial(g, x, y, 60, 760, [[0, mix('#5c5a42', base, .2)], [.45, '#183a42'], [1, '#08171c']]));
}
const signature = (g: G, note: string, mark: HTMLImageElement | null): void => foot(g, note, FT, WHITE, '#b7cfcd', mark, GOLD);

// ---- the lamp: two walls of a paper box, meeting at a fold ----
/** One wall: its left edge, its width, and how much it leans (down per unit right). draw works in the wall's own
 *  coordinates; the lamp behind it is at light, and reaches as far as its third number. */
interface Wall { x: number; w: number; lean: number; light: readonly [x: number, y: number, reach: number]; draw: () => void }
/** The left wall has the ears. Returns the top of the fold, where the right wall starts. */
function lantern(g: G, base: string, top: number, h: number, left: Wall, right: Wall): number {
  const fold = top + left.w * left.lean, end = right.x + right.w, endTop = fold + right.w * right.lean, edge = mix('#f0a050', base, .25);
  glow(g, 580, fold + h + 30, 640, 92, '#ffbe6e', .75);
  g.save(); g.shadowColor = 'rgba(255,200,120,.75)'; g.shadowBlur = 110; g.fillStyle = '#ffc878';
  poly(g, [[left.x, top], [right.x, fold], [end, endTop], [end, endTop + h], [right.x, fold + h], [left.x, top + h]]); g.fill(); g.restore();

  // the inside of the two far walls, seen over the top edge
  const back = [left.x + right.w * .93, top - 38] as const;
  poly(g, [[left.x, top], back, [end, endTop], [right.x, fold]]); g.fillStyle = linear(g, 0, top - 56, 0, top + 34, [[0, '#fff8dc'], [1, '#ffbf62']]); g.fill();
  poly(g, [back, [end, endTop], [end - 40, endTop + 4], [back[0] - 4, back[1] + 10]]); g.fillStyle = 'rgba(160,70,20,.28)'; g.fill();

  // her ears, on the left wall: from a to b, the tip at t
  g.save(); g.transform(1, left.lean, 0, 1, left.x, top);
  for (const [a, b, t] of [[0, 98, 12], [left.w - 98, left.w, left.w - 12]] as const) {
    const second = a > 0, m = (a + b) / 2;
    poly(g, [[a, 2], [t, -86], [b, 2]]); g.fillStyle = linear(g, 0, -86, 0, 4, [[0, mix(edge, '#7a2c10', .25)], [1, '#ffb45c']]); g.fill();
    poly(g, [[a + (second ? 26 : 10), 2], [t + (m - t) * .12, -60], [b - (second ? 10 : 26), 2]]); g.fillStyle = mix(base, '#5a1c10', .35); g.fill();
    g.strokeStyle = '#fff2c4'; g.lineWidth = 2; g.beginPath(); g.moveTo(second ? a : b, 2); g.lineTo(t, -86); g.stroke();
  }
  g.restore();

  const wall = (p: Wall, y: number): void => {
    const first = p === left;
    g.save(); g.transform(1, p.lean, 0, 1, p.x, y); clip(g, 0, 0, p.w + .6, h);
    rect(g, 0, 0, p.w + 1, h, radial(g, p.light[0], p.light[1], 20, p.light[2], [[0, '#fffbe8'], [.42, '#ffeebb'], [.78, mix('#ffd38a', base, .1)], [1, mix('#f0a050', base, .3)]]));
    // one crease across it
    poly(g, [[0, h], [p.w, h * .18], [p.w, h]]); g.fillStyle = 'rgba(150,62,18,.09)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, h); g.lineTo(p.w, h * .18); g.stroke();
    p.draw();
    paperGrain(g, 0, 0, p.w, h, .55, 90, p.w);
    if (first) rect(g, 0, 0, p.w + 1, h, 'rgba(120,44,10,.07)');
    // the frame's shadow, and light along the fold
    g.fillStyle = 'rgba(120,48,14,.34)'; g.fillRect(0, 0, p.w, 9); g.fillRect(0, h - 11, p.w, 11); g.fillRect(first ? 0 : p.w - 9, 0, 9, h);
    rect(g, first ? p.w - 2 : 0, 0, 2.4, h, 'rgba(255,250,225,.95)'); g.restore();
  };
  wall(left, top); wall(right, fold);
  return fold;
}
interface Hole { x: number; y: number; r: number; cat?: boolean }
/** Holes in a wall that starts at y: the only places where you see the lamp itself. */
function holesOn(g: G, wall: Wall, y: number, holes: readonly Hole[]): void {
  const cut = (h: Hole): void => { g.beginPath(); if (h.cat) catHead(g, h.x, h.y, h.r); else g.arc(h.x, h.y, h.r, 0, TAU); g.fill(); };
  g.save(); g.transform(1, wall.lean, 0, 1, wall.x, y);
  for (const h of holes) {
    g.save(); g.translate(-1.2, -1.4); g.fillStyle = 'rgba(90,30,6,.5)'; cut(h); g.restore(); // the paper's edge
    g.fillStyle = '#fffef6'; cut(h);
  }
  g.globalCompositeOperation = 'lighter';
  for (const h of holes) {
    const far = h.r * (h.cat ? 3.4 : 3);
    rect(g, h.x - far, h.y - far, far * 2, far * 2, radial(g, h.x, h.y, h.r * .4, far, [[0, 'rgba(255,240,190,.55)'], [1, 'rgba(255,190,90,0)']]));
  }
  g.restore();
}

/** Pressed in, not printed. Pressed paper is thinner: the lamp behind makes the face glow, and the rim throws a small
 *  shadow. The show's color plays no part. */
export function stamp(g: G, x: number, y: number, r: number, s: StampData, { mark }: StampInk): void {
  const size = r * 2 + 16, [relief, q] = sheet(size, size);
  q.translate(size / 2, size / 2); q.scale(r / 66, r / 66); q.fillStyle = q.strokeStyle = '#000';
  for (const [radius, w] of [[62, 3.6], [39, 1.8]] as const) { q.lineWidth = w; q.beginPath(); q.arc(0, 0, radius, 0, TAU); q.stroke(); }
  if (mark) q.drawImage(mark, -32, -35.5, 64, 64);
  arcText(q, stampTop(s), 50, f9(13.5), false, 1); arcText(q, stampDate(s), 50, f9(13), true, .7);
  for (const side of [-1, 1]) disc(q, side * 50, 0, 2.8, '#000');
  const pressed = (color: string, dx: number, dy: number): void => {
    const [t, o] = sheet(size, size);
    o.drawImage(relief, 0, 0, size, size); o.globalCompositeOperation = 'source-in'; rect(o, 0, 0, size, size, color);
    g.drawImage(t, -size / 2 + dx, -size / 2 + dy, size, size);
  };
  g.save(); g.translate(x, y); g.rotate(-.1);
  const face = g.createRadialGradient(0, 4, 4, 0, 0, r);
  for (const [at, color] of [[0, '#fffef6'], [.62, '#fff8dc'], [.93, '#ffeeb8'], [1, 'rgba(255,226,150,.9)']] as const) face.addColorStop(at, color);
  disc(g, 0, 0, r, face);
  // the lip of the pressed disc: shadow on the lamp's side, light on the other
  g.lineWidth = 2.4;
  g.strokeStyle = 'rgba(122,52,14,.55)'; g.beginPath(); g.arc(0, 0, r, Math.PI * .85, Math.PI * 1.85); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(0, 0, r, -Math.PI * .15, Math.PI * .85); g.stroke();
  pressed('rgba(255,255,255,.95)', 1.1, 1.3); pressed('#9a4a18', 0, 0); g.restore();
}

// ---- ticket: a lamp with the cover on the short wall and the ride on the long one ----
export async function ticket(s: StubCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, s);
  const [c, g] = sheet(), [picture, mark] = await Promise.all([pic(s.cover), art(ID, 'mark.svg')]), base = lively(s.color, .1, .5), h = 404, holes: Hole[] = [];
  room(g, base, 560, 330);

  const ride: Wall = { x: 382, w: 726, lean: -.052, light: [726 * .36, h * .51, 640], draw: () => {
    const x = 34, panel = 566, right = panel - 26, w = right - x; // panel: where the end with the score starts
    txt(g, 'Animetro', x, 48, f9(26), INK); txt(g, s.kind, right, 47, b7(16), DIM, 'right');
    title(g, s.name, FT, x, 64, w - (s.rewatch ? 104 : 0), 140, 60, 22, INK, { weight: 900, lh: 1.13, valign: 'mid' });
    if (s.rewatch) again(g, panel - 74, 132, 42, '#a02a14', s, FT, (k, r) => { k.lineWidth = 5; k.beginPath(); k.roundRect(-r, -r, r * 2, r * 2, 14); k.stroke(); });

    // the line: one hole a stop, up to 26, then evenly shared
    const y = 262, a = x + 13, b = panel - 40, n = s.single ? 2 : Math.max(2, Math.min(26, stopsOf(s)));
    txt(g, 'From', x, y - 32, b7(14), DIM); txt(g, s.origin, x + 44, y - 30, f9(24), INK);
    txt(g, s.terminus, right, y - 30, f9(24), INK, 'right'); txt(g, 'To', right - 10 - wide(g, s.terminus, f9(24)), y - 32, b7(14), DIM, 'right');
    g.lineCap = 'round'; g.strokeStyle = reads(mix(base, '#8a2f12', .2), '#ffe9b0', 4.6, '#2a0f06'); g.lineWidth = 17; if (s.single) g.setLineDash([22, 26]);
    g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
    for (let i = 0; i < n; i++) holes.push({ x: a + (b - a) * i / (n - 1), y, r: i === 0 || i === n - 1 ? 9.5 : n > 16 ? 4.6 : 5.6 });

    three(s).forEach(([label, value, extra], i) => {
      const X = x + i * (w / 3 + 6);
      if (i) rect(g, X - 16, 298, 1.5, 62, RULE);
      txt(g, label, X, 311, b7(14), DIM); txt(g, value, X, 341, dots(25), INK);
      if (extra) txt(g, extra, X, 362, b7(14), DIM);
    });

    // the end panel: score, the ten boxes a conductor would punch, then the stamp
    for (let Y = 22; Y < h - 20; Y += 11) rect(g, panel - 1, Y, 2, 6, RULE);
    const middle = panel + (726 - 10 - panel) / 2, score = score10(s);
    txt(g, 'Your score', middle, 45, b7(14), DIM, 'center');
    txt(g, s.score ? s.score.text : '—', middle, 110, f9(scoreSize(g, s, FT, 66, 128, 900)), INK, 'center');
    txt(g, s.score ? s.score.out : 'not rated', middle, 135, b7(16), DIM, 'center');
    for (let i = 0; i < 10; i++) {
      const X = middle - 65 + (i % 5) * 26, Y = 152 + Math.floor(i / 5) * 27;
      g.strokeStyle = 'rgba(90,40,12,.45)'; g.lineWidth = 1.2; g.strokeRect(X, Y, 26, 27);
      if (score != null && Math.round(score) === i + 1) holes.push({ x: X + 13, y: Y + 14.5, r: 9, cat: true });
      else txt(g, i + 1, X + 13, Y + 18.5, b7(13), DIM, 'center');
    }
    stamp(g, middle, 300, 67, s, { mark, color: base });
  } };

  const front: Wall = { x: 92, w: 290, lean: .085, light: [290 * .8, h * .52, 420], draw: () => {
    const x = 27, y = 26, cw = 236, ch = 318;
    g.save(); clip(g, x, y, cw, ch);
    if (picture) {
      fill(g, picture, x, y, cw, ch); g.globalCompositeOperation = 'soft-light';
      rect(g, x - 3, y, cw + 4, ch, radial(g, 189.2, 210, 10, 300, [[0, 'rgba(255,238,180,.75)'], [1, 'rgba(120,40,0,.25)']]));
    } else noCover(g, s, x, y, cw, ch, mix(base, '#fff3cf', .62), INK, FT, mark);
    g.restore(); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x, y, cw, ch);
    txt(g, kda(s), 26, 377, dots(25), INK); txt(g, 'K.D.A.', 263, 376, b7(12), DIM, 'right');
  } };

  holesOn(g, ride, lantern(g, base, 116, h, front, ride), holes);
  signature(g, ticketNote(s), mark);
  return c;
}

// ---- watch order: she opens to the length of the line. Every fold is a stop, lit once it's ridden ----
export async function line(data: LineCardData): Promise<HTMLCanvasElement> {
  const l = tidy(data), n = l.stops.length, here = hereOf(l), few = n <= 8;
  await fonts(FT, l);
  const [c, g] = sheet(), [mark, cat] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'cat-line.webp')]), base = lively(l.color, .1, .5);
  const y = 384, x0 = 198, x1 = 900, bays = Math.max(1, n), bay = (x1 - x0) / bays, at = (i: number): number => x0 + bay * (i + .5), hx = at(here), light = (x0 + hx) / 2, reach = (hx - x0) / 2;
  room(g, base, light, y); glow(g, light + 40, y + 206, reach + 220, 58, '#ffbe64', .6); glow(g, light, y, reach + 170, 190, '#ffbe64', .5);
  const name = title(g, l.name, FT, 62, 38, 1060, 96, 74, 30, WHITE, { weight: 900, lh: 1.12 });
  txt(g, facts(l), 64, name.bottom + 34, b7(20), NOTE);

  // cat-line.webp holds three pieces side by side: hind legs and tail, forelegs, head
  const piece = (i: number, x: number): void => { if (cat) { const w = cat.width / 3; g.drawImage(cat, w * i, 0, w, cat.height, x, y - 322, 490, 560); } };
  piece(0, x0 - 293); piece(1, x1 - 66);
  poly(g, [[x1 - 2, y - 62], [x1 + 60, y - 82], [x1 + 120, y - 60], [x1 + 120, y + 40], [x1 + 60, y + 78], [x1 - 2, y + 62]]); g.fillStyle = linear(g, x1, 0, x1 + 110, 0, [[0, '#a85a2c'], [1, '#ffc56a']]); g.fill(); // her neck
  poly(g, [[x1 + 60, y - 82], [x1 + 120, y - 60], [x1 + 120, y + 40], [x1 + 60, y + 78]]); g.fillStyle = 'rgba(120,48,14,.2)'; g.fill();

  // each stop is one fold of her body; with only two, one or none, a bay gets extra folds, so she never looks like a plank
  const tall = few ? 88 : 80, pinch = few ? 14 : 8, extra = bays === 1 ? 5 : bays === 2 ? 3 : 1, folds = bays * extra, fw = bay / extra, seam = (i: number): number => tall - pinch - (i === 0 || i === folds ? 12 : 0);
  for (let j = 0; j < folds; j++) {
    const p = l.stops[Math.floor(j / extra)];
    const on = !!p && rode(p), you = p?.state === 'here', a = x0 + j * fw, m = a + fw / 2, b = a + fw + .6;
    for (const half of [0, 1]) { // up to the fold's ridge, and down from it
      const [xa, xb, ha, hb] = half ? [m, b, tall, seam(j + 1)] : [a, m + .6, seam(j), tall];
      poly(g, [[xa, y - ha], [xb, y - hb], [xb, y + hb], [xa, y + ha]]);
      g.fillStyle = radial(g, m, y, 6, few ? 130 : 96, on ? [[0, you ? '#ffffff' : '#fff8dc'], [.5, you ? '#ffeaa4' : '#ffdf96'], [1, half ? '#f29a45' : '#ffb45c']] : [[0, half ? '#5c3a2c' : '#6b4634'], [1, half ? '#3b251f' : '#4a2f26']]); g.fill();
      if (half) { g.fillStyle = on ? 'rgba(200,90,30,.10)' : 'rgba(0,0,0,.14)'; g.fill(); }
      poly(g, [[xa, y + ha - 15], [xb, y + hb - 15], [xb, y + hb - 5], [xa, y + ha - 5]]); g.fillStyle = on ? mix(base, '#ffb45c', .12) : mix(base, '#2a1410', .55); g.fill(); // the line's color along the bottom
    }
    g.strokeStyle = on ? 'rgba(150,62,18,.55)' : 'rgba(0,0,0,.45)'; g.lineWidth = few ? 2.5 : 1.6; g.beginPath(); g.moveTo(a, y - seam(j)); g.lineTo(a, y + seam(j)); g.stroke();
    if (few) {
      g.strokeStyle = on ? 'rgba(255,255,255,.5)' : 'rgba(255,220,180,.08)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(m, y - tall); g.lineTo(m, y - tall + 20); g.moveTo(m, y + tall - 28); g.lineTo(m, y + tall - 16); g.stroke();
    }
    g.strokeStyle = on ? '#fff0c0' : 'rgba(255,190,130,.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(a, y - seam(j)); g.lineTo(m, y - tall); g.lineTo(b, y - seam(j + 1)); g.stroke();
  }
  l.stops.forEach((p, i) => {
    const on = rode(p), x = at(i);
    if (few) {
      txt(g, kindOf(p, i), x, y - 44, b7(13.5), on ? DIM : '#d9b698', 'center');
      title(g, p.name, FT, x, y - 34, bay - 18, 88, 22, 13, on ? INK : '#f3d8be', { weight: 900, lh: 1.16, align: 'center', valign: 'mid', step: .5 });
      return;
    }
    if (p.state === 'soon') { soonRing(g, x, y, 6.5, 2, '#d9b698', .58); return; }
    disc(g, x, y, p.state === 'here' ? 9 : 5.5, on ? '#fffef6' : '#2a1812'); g.strokeStyle = on ? '#8a3a14' : '#a47a5c'; g.lineWidth = 2; g.stroke();
  });
  piece(2, x1 - 66);

  // a paper tag hangs from the fold you're in; long lines hang one at each end too, with the stop's name
  const Y = y + tall + 20, tag = (x: number, X: number, w: number, h: number, label: string, hot: boolean): void => {
    const to = x < X ? X + 12 : x > X + w ? X + w - 12 : x; // a tag that moved aside hangs by its nearest corner
    g.strokeStyle = hot ? '#ffdf96' : '#b58a66'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y + tall - 2); g.lineTo(to, Y + 2); g.stroke();
    g.fillStyle = hot ? '#fff1c9' : '#4a2f26'; g.beginPath(); g.roundRect(X, Y, w, h, 4); g.fill();
    txt(g, label, X + w / 2, Y + 20, b7(13), hot ? DIM : '#e5c4a6', 'center');
  };
  if (few) l.stops.forEach((p, i) => { if (p.state === 'here') { const w = wide(g, 'You are here', b7(13)) + 26; tag(at(i), at(i) - w / 2, w, 30, 'You are here', true); } });
  else {
    const x2 = at(0) - 16, x3 = at(n - 1) + 16, style = { weight: 900, lh: 1.14, most: 3 };
    const place = (max: number, height: number, size = 19, floor = 13) => l.stops.map((p, i) => ({ p, i })).filter(({ i }) => shown(l, i)).map(({ p, i }) => {
      const label = p.state === 'here' ? `You are here, stop ${i + 1}` : numberOf(p, i), box = title(g, p.name, FT, 0, 0, max, height, size, floor, INK, { ...style, dry: true });
      const w = Math.max(wide(g, label, b7(13)), box.width) + 26;
      return { p, label, stop: at(i), max, height, box, w, x: i === 0 ? x2 : i === n - 1 ? x3 - w : at(i) - w / 2 };
    });
    let labels = place(Infinity, 30), lefts = labels.map(({ x }) => x);
    if (crowded(labels, x2, x3)) {
      const m = labels.length, max = (x3 - x2 - 16 * (m - 1)) / m - 26, size = Math.min(...place(max, 66).map(({ box }) => box.size)); // one size for them all
      labels = place(max, 66, size, size); lefts = apart(labels, x2, x3);
    }
    const h = 35 + Math.max(...labels.map(({ box }) => box.bottom)); // all as tall as the tallest
    labels.forEach(({ p, label, stop, max, height, box, w, x }, i) => {
      const X = lefts[i] ?? x, on = rode(p);
      tag(stop, X, w, h, label, on);
      title(g, p.name, FT, X + w / 2, Y + 26.28 + (h - 35 - box.bottom) / 2, max, height, box.size, box.size, on ? INK : WHITE, { ...style, align: 'center' });
    });
  }
  signature(g, lineNote(l), mark);
  return c;
}

// ---- small lanterns on a string ----
/** One lantern, w × h, its top middle at x, y; with her ears for the busiest month. */
function lamp(g: G, x: number, y: number, w: number, h: number, color: string, on: boolean, ears = false): void {
  if (on) glow(g, x, y + h / 2, w * 1.25, h * .5 + w * .7, '#ffc06a', .42);
  g.fillStyle = on ? '#1d4a55' : '#17363d'; g.fillRect(x - w * .28, y - 5, w * .56, 5); g.fillRect(x - w * .28, y + h, w * .56, 5);
  if (ears) for (const [fillStyle, foot, base, tip, high, inner] of [['#ffb45c', .5, 8, .46, .42, .06], [mix(color, '#5a1c10', .3), .42, 1, .41, .28, .16]] as const) {
    for (const side of [-1, 1]) { poly(g, [[x + side * w * foot, y + base], [x + side * w * tip, y - w * high], [x + side * w * inner, y]]); g.fillStyle = fillStyle; g.fill(); }
  }
  const ribs = Math.max(2, Math.round(h / 17)), left: Point[] = [], right: Point[] = [];
  for (let i = 0; i < ribs; i++) for (const [half, down] of [[.5, i + .5], [i === ribs - 1 ? .3 : .44, i + 1]] as const) {
    left.unshift([x - w * half, y + h * down / ribs]); right.push([x + w * half, y + h * down / ribs]);
  }
  poly(g, [[x - w * .3, y], [x + w * .3, y], ...right, ...left]);
  g.fillStyle = linear(g, x - w / 2, 0, x + w / 2, 0, on ? [[0, '#f6a955'], [.45, '#fff6d6'], [1, '#f0994a']] : [[0, '#22424a'], [.45, '#33565e'], [1, '#1f3d45']]); g.fill();
  g.strokeStyle = on ? 'rgba(150,62,18,.32)' : 'rgba(0,0,0,.3)'; g.lineWidth = 1.2;
  for (let i = 0; i < ribs; i++) { const Y = y + h * (i + .5) / ribs; g.beginPath(); g.moveTo(x - w / 2, Y); g.lineTo(x + w / 2, Y); g.stroke(); }
}
/** The string they hang on, from x0 to x1 in n even swags. */
function string(g: G, x0: number, x1: number, y: number, sag: number, n: number): void {
  const step = (x1 - x0) / n;
  g.strokeStyle = '#7fa39b'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y);
  for (let i = 0; i < n; i++) g.quadraticCurveTo(x0 + step * (i + .5), y + sag * 2, x0 + step * (i + 1), y);
  g.stroke();
}

// ---- pass: the rider's own lamp, lit. Every stamp is a little lantern on the string under it ----
export async function pass(p: PassCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, p);
  const [c, g] = sheet(), [avatar, banner, mark, cat] = await Promise.all([pic(p.avatar), pic(p.banner), art(ID, 'mark.svg'), art(ID, 'cat-pass.webp')]);
  const base = lively(p.color, .1, .5), tier = reads(p.tier.c, '#ffe9b0', 4.6, '#2a0f06'), h = 282, holes: Hole[] = [];
  room(g, base, 560, 280);

  const portrait: Wall = { x: 72, w: 250, lean: .07, light: [200, h * .52, 420], draw: () => {
    const x = 27, y = 28, size = 196;
    g.save(); clip(g, x, y, size, size);
    if (avatar) { fill(g, avatar, x, y, size, size); g.globalCompositeOperation = 'soft-light'; rect(g, x, y, size, size, 'rgba(255,220,150,.45)'); }
    else { rect(g, x, y, size, size, mix(base, '#fff3cf', .62)); if (mark) { g.globalAlpha = .85; g.drawImage(mark, 45, 46, 160, 160); } }
    g.restore(); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x, y, size, size);
    txt(g, 'Rider since', x, 256, b7(14), DIM); txt(g, p.since, x + size, 257, dots(25), INK, 'right');
  } };
  const ride: Wall = { x: 322, w: 800, lean: -.03, light: [288, h * .51, 640], draw: () => {
    if (banner) {
      g.save(); g.globalAlpha = .34; g.globalCompositeOperation = 'multiply'; clip(g, 0, 0, 800, 130); fill(g, banner, 0, 0, 800, 130); g.restore();
      rect(g, 0, 0, 800, 134, linear(g, 0, 20, 0, 132, [[0, 'rgba(255,240,200,.35)'], [1, 'rgba(255,240,196,1)']]));
    }
    const x = 32, right = 766;
    txt(g, 'Animetro pass', x, 46, f9(22), INK); line1(g, p.name, FT, x, 104, 470, 54, 26, INK, { weight: 900 });
    txt(g, p.tier.jp, right, 46, b7(17), tier, 'right'); line1(g, p.tier.name, FT, right, 82, 236, 34, 20, INK, { weight: 900, align: 'right' });

    // rank: a groove to the next one, with a hole for every step on the way
    const y = 146, a = x + 12, b = right - 12, now = a + (b - a) * (p.next ? Math.max(.012, p.pct) : 1), steps = 14;
    g.lineCap = 'round'; g.lineWidth = 15;
    for (const [end, color] of [[b, 'rgba(120,60,20,.28)'], [now, tier]] as const) { g.strokeStyle = color; g.beginPath(); g.moveTo(a, y); g.lineTo(end, y); g.stroke(); }
    g.lineCap = 'butt';
    for (let i = 0; i <= steps; i++) { const X = a + (b - a) * i / steps; if (X <= now + 1) holes.push({ x: X, y, r: i % steps ? 4.6 : 7.5 }); }
    txt(g, pointsText(p), x, 184, dots(23), INK); txt(g, nextText(p), right, 183, b7(16), DIM, 'right'); rect(g, x, 200, right - x, 1.5, RULE);

    txt(g, 'Anime personality', x, 224, b7(14), DIM); line1(g, p.persona, FT, x, 256, 352, 27, 17, INK, { weight: 900 });
    p.stats.forEach(([value, label], i) => { const X = 408 + i * 92; line1(g, value, FT, X, 246, 82, 25, 16, INK, { weight: 900 }); txt(g, label, X, 266, b7(13), DIM); });
  } };
  holesOn(g, ride, lantern(g, base, 98, h, portrait, ride), holes);

  txt(g, stampsText(p), 64, 444, b7(15), NOTE); string(g, 30, W - 30, 456, 5, 6); string(g, 30, W - 30, 526, 5, 6);
  stampRow(p, 74, W - 74, 474, 70, (s, x, y) => {
    lamp(g, x, y, 42, 38, s.c, s.got);
    txt(g, s.k, x, y + 26.5, `900 21px ${F.body}`, s.got ? reads(s.c, '#fff0c4', 4.5, '#3a1206') : '#8fb0b0', 'center');
  });
  if (cat) g.drawImage(cat, 1093, 512, 74, 74);
  signature(g, `${p.name}'s pass`, mark);
  return c;
}

// ---- year: twelve lanterns on a string, each as long as its month. The busiest one has her ears ----
export async function year(y: YearCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, y);
  const [c, g] = sheet(), [mark, cat, ...pictures] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'cat-year.webp'), ...y.covers.slice(0, 5).map(pic)]);
  const covers = pictures.filter(p => p != null), base = lively(y.busiest?.color || '#e8a04c', .1, .5), busy = y.busiestMonth, most = Math.max(1, ...y.months);
  room(g, base, 560, 380);

  // header
  const edge = (covers.length ? W - 60 - covers.length * 84 : 1140) - 36, after = 80 + wide(g, y.year, f9(72));
  txt(g, YEAR_TITLE, 62, 50, b7(17), WHITE); txt(g, YEAR_JP, 76 + wide(g, YEAR_TITLE, b7(17)), 50, dots(18), GOLD);
  txt(g, y.year, 60, 118, f9(72), WHITE); line1(g, `${y.rider}'s ride`, FT, after, 116, edge - after, 38, 19, WHITE, { weight: 900 });
  txt(g, y.span, 62, 148, b7(17), NOTE);
  covers.forEach((p, i) => { // a folding screen of lit covers
    const cw = 72, ch = 103;
    g.save(); g.transform(1, i % 2 ? -.05 : .05, 0, 1, W - 48 - (covers.length - i) * 84, 36);
    g.shadowColor = 'rgba(255,190,100,.55)'; g.shadowBlur = 26; rect(g, -5, -5, cw + 10, ch + 10, '#ffeebb'); g.shadowColor = 'transparent';
    cover(g, p, 0, 0, cw, ch); g.restore();
  });

  // the months
  const step = (W - 120) / 12, hang = 176;
  string(g, 0, W, hang, 7, 6);
  y.months.forEach((n, i) => {
    const x = 60 + step * (i + .5), top = i === busy, h = n ? 38 + 128 * n / most : 30, Y = hang + (top ? 34 : 16);
    g.strokeStyle = '#7fa39b'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, hang + 3); g.lineTo(x, Y); g.stroke();
    lamp(g, x, Y, top ? 64 : 54, h, base, n > 0, top);
    if (n) txt(g, n, x, Y + h / 2 + 7, dots(top ? 24 : 19), INK, 'center');
    txt(g, y.monthNames[i] ?? '', x, Y + h + 26, b7(15), top ? '#ffd98a' : n ? WHITE : '#9db9b8', 'center');
  });

  // what the year came to, on one long slip of lit paper, with her curled at the end
  const top = 428, h = 156, w = W - 120;
  g.save(); g.shadowColor = 'rgba(255,200,120,.5)'; g.shadowBlur = 60; rect(g, 60, top, w, h, linear(g, 0, top, 0, top + h, [[0, '#fff6d6'], [1, '#ffd793']])); g.restore();
  g.fillStyle = 'rgba(120,48,14,.3)'; g.fillRect(60, top, w, 6); g.fillRect(60, top + h - 7, w, 7); paperGrain(g, 60, top, w, h, .5, 90, 5);
  yearStats(y).forEach(([value, label, extra], i) => {
    const X = 86 + i * 214;
    line1(g, value, FT, X, top + 50, 196, 38, 22, INK, { weight: 900 }); txt(g, label, X, top + 70, b7(14), DIM);
    if (extra) txt(g, extra, X, top + 87, b7(12.5), DIM);
  });
  const [name, detail] = busiestText(y), y2 = top + 107, n = y.districts.length;
  txt(g, 'Busiest line', 86, y2, b7(14), DIM); txt(g, detail, 98 + wide(g, 'Busiest line', b7(14)), y2, b7(13), DIM);
  title(g, name, FT, 86, y2 + 5, 404, 30, 23, 12.5, INK, { weight: 900, lh: 1.14, step: .5 });
  txt(g, `${n} new ${n === 1 ? 'district' : 'districts'}`, 514, y2, b7(14), DIM);
  title(g, districtsText(y), F.body, 514, y2 + 5, 400, 30, 17, 12.5, INK, { weight: 700, lh: 1.18, step: .5 });
  if (cat) g.drawImage(cat, 930, 408, 215, 201.5);
  signature(g, daysNote(y), mark);
  return c;
}

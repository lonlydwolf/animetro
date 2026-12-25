// Night Network: after the last train the map stays lit, and it turns out to be a cat. Dark card, punched holes, neon.
import type { G, LineCardData, PassCardData, StampData, StampInk, StubCardData, YearCardData } from './types.js';
import {
  W, H, F, YEAR_JP, YEAR_TITLE, apart, arcText, art, busiestText, catHead, clip, cover, crowded, day, daysNote, daysOf, disc, districtsText, facts, fill, fonts, foot,
  glow, hereOf, kda, kindOf, line1, lineNote, linear, lively, mix, nextText, noCover, numberOf, paperGrain, pic, pointsText, poly, radial, reads, rect, rgba, rode,
  score10, scoreSize, sheet, shown, soonRing, stampDate, stampRow, stampTop, stampsText, stopsOf, ticketNote, tidy, title, txt, wide, yearStats,
} from './common.js';

const ID = 'night-network', FT = F.maru, TAU = Math.PI * 2;
const SKY = '#04060e', CARD = '#11173a', DARK = '#0a0f28', INK = '#d5dcff', DIM = '#a3aee2', WHITE = '#ffffff', YELLOW = '#ffd23f', WARM = '#fff0b8', OFF = '#6473bd', SOFT = '#c6cff6', NOTE = '#b9c4f2', UNLIT = '#9aa6d8', RAIL = '#3a4684';
const f9 = (px: number): string => `900 ${px}px ${FT}`, b7 = (px: number): string => `700 ${px}px ${F.body}`, dots = (px: number): string => `${px}px ${F.dot}`;

// ---- neon ----
/** A lit tube along the path: glow, color, white-hot core. k is how bright the glow is. */
function tube(g: G, path: () => void, color: string, w: number, k = 1): void {
  g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color; g.lineWidth = w; g.shadowColor = rgba(color, .9 * k);
  g.shadowBlur = w * 5; path(); g.stroke();
  g.shadowBlur = w * 2; path(); g.stroke();
  g.shadowColor = 'transparent'; g.strokeStyle = mix(color, WHITE, .82); g.lineWidth = w * .36; path(); g.stroke(); g.restore();
}
const straight = (g: G, x0: number, x1: number, y: number) => (): void => { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); };
/** A stop with its light on. */
function lit(g: G, x: number, y: number, color: string, r: number): void { glow(g, x, y, r * 3, r * 3, color, .6); disc(g, x, y, r * 1.3, color); disc(g, x, y, r * .72, WHITE); }
/** One the train hasn't reached. */
function unlit(g: G, x: number, y: number, r: number): void {
  disc(g, x, y, r, '#0c1128');
  g.strokeStyle = OFF; g.lineWidth = r * .44; g.beginPath(); g.arc(x, y, r * .8, 0, TAU); g.stroke();
}
/** One of her two lit eyes, w × h, its top left corner at x, y. */
function eye(g: G, x: number, y: number, w: number, h: number, r: number, blur: number): void {
  g.fillStyle = WARM; g.shadowColor = YELLOW; g.shadowBlur = blur; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.shadowBlur = 0;
}
// her head as one closed line with map corners: each corner, and how round it is
const HEAD = [[-176, -40, 40], [-176, -232, 12], [-84, -140, 26], [84, -140, 26], [176, -232, 12], [176, 48, 60], [92, 132, 60], [-92, 132, 60], [-176, 48, 60]] as const;
function headPath(g: G, x: number, y: number, k: number): void {
  g.beginPath(); g.moveTo(x - 176 * k, y + 4 * k); // halfway up her left cheek
  HEAD.forEach(([a, b, r], i) => {
    const [c, d] = HEAD[(i + 1) % HEAD.length] ?? HEAD[0];
    g.arcTo(x + a * k, y + b * k, x + c * k, y + d * k, r * k);
  });
  g.closePath();
}

// ---- the night, and cards in it ----
/** The night, with a faint map in it, and a light at x, y. */
function night(g: G, x: number, y: number): void {
  rect(g, 0, 0, W, H, SKY); glow(g, x, y, 900, 760, '#1a2456', .95);
  g.strokeStyle = 'rgba(120,140,220,.1)'; g.lineWidth = 5; g.lineJoin = 'round';
  for (const [Y, a, b] of [[60, 300, 900], [180, 500, 700], [300, 250, 1000], [560, 400, 800], [640, 200, 940]] as const) {
    g.beginPath(); g.moveTo(0, Y); g.lineTo(a, Y); g.lineTo(a + 60, Y + 60); g.lineTo(b, Y + 60); g.lineTo(b + 50, Y + 10); g.lineTo(W, Y + 10); g.stroke();
  }
}
const CUT = 44; // the clipped corner
/** A dark card w × h with one corner clipped, a faint map under everything and a lit edge. draw works inside its outline. */
function card(q: G, w: number, h: number, draw: () => void): void {
  poly(q, [[0, 0], [w - CUT, 0], [w, CUT], [w, h], [0, h]]);
  q.fillStyle = linear(q, 0, 0, w, h, [[0, '#1c2556'], [.6, '#131a40'], [1, '#0e1331']]); q.fill();
  q.save(); q.clip(); q.strokeStyle = rgba(INK, .06); q.lineWidth = 4;
  for (let x = -360; x < 1440; x += 90) { q.beginPath(); q.moveTo(x, 0); q.lineTo(x + 150, 150); q.lineTo(x + 150, 330); q.lineTo(x + 320, h); q.stroke(); }
  draw(); q.restore();
  q.strokeStyle = 'rgba(190,204,255,.4)'; q.lineWidth = 1.5;
  q.beginPath(); q.moveTo(1, h); q.lineTo(1, 1); q.lineTo(w - CUT, 1); q.lineTo(w - 1, CUT); q.stroke();
}
/** The lamp behind a card, as a halo round its edge. */
function backlight(g: G, x: number, y: number, w: number, h: number, neon: string): void {
  g.save(); g.fillStyle = '#131a40'; g.shadowColor = mix(neon, WARM, .35);
  for (const blur of [110, 40]) { g.shadowBlur = blur; g.fillRect(x + 14, y + 12, w - 28, h - 24); }
  g.restore();
}
/** Puts the finished card on the picture, its middle at W / 2, y, turned by rot. over draws on it in the same position. */
function lay(g: G, layer: HTMLCanvasElement, w: number, h: number, y: number, rot: number, over?: () => void): void {
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 50; g.shadowOffsetY = 20;
  g.translate(W / 2, y); g.rotate(rot); g.drawImage(layer, -w / 2, -h / 2, w, h); g.shadowColor = 'transparent';
  over?.(); g.restore();
}
const signature = (g: G, note: string, mark: HTMLImageElement | null, dim = '#a9b4e6'): void => foot(g, note, FT, WHITE, dim, mark, YELLOW);

/** A neon sign: the line you rode runs on out of the ticket's last stop and lights it. */
export function stamp(q: G, x: number, y: number, r: number, s: StampData, { color }: StampInk): void {
  const k = r / 66, neon = reads(color, CARD, 4.6);
  q.save(); q.translate(x, y);
  disc(q, 3 * k, 5 * k, r + 2 * k, 'rgba(0,0,0,.45)'); disc(q, 0, 0, r, '#080c22');
  q.strokeStyle = 'rgba(174,188,255,.35)'; q.lineWidth = 1.5; q.beginPath(); q.arc(0, 0, r, 0, TAU); q.stroke();
  for (const a of [.7, 2.44, 3.84, 5.58]) disc(q, Math.cos(a) * (r - 3 * k), Math.sin(a) * (r - 3 * k), 1.9 * k, '#8f9bd6'); // screws
  tube(q, () => { q.beginPath(); q.arc(0, 0, 59.5 * k, -.02, TAU - .1); }, neon, 3.8 * k);
  tube(q, () => headPath(q, 0, 4 * k, .152 * k), YELLOW, 3.6 * k);
  for (const side of [-1, 1]) eye(q, (side * 12 - 4) * k, 0, 8 * k, 11 * k, 3 * k, 12);
  q.shadowColor = neon; q.shadowBlur = 10; q.fillStyle = mix(neon, WHITE, .72);
  arcText(q, stampTop(s), 47.5 * k, f9(12.5 * k), false, .9 * k);
  if (!s.arrived) { q.shadowBlur = 0; q.fillStyle = DIM; } // no date: that half of the sign is off
  arcText(q, stampDate(s), 47.5 * k, f9(12 * k), true, .7 * k); q.restore();
}

// ---- ticket: a dark card with real holes, and a lamp behind them ----
interface Hole { x: number; y: number; r: number; cat?: boolean }
const punch = (g: G, { x, y, r, cat }: Hole): void => { g.beginPath(); if (cat) catHead(g, x, y + 1, r); else g.arc(x, y, r, 0, TAU); g.fill(); };
export async function ticket(s: StubCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, s);
  const [c, g] = sheet(), [picture, mark] = await Promise.all([pic(s.cover), art(ID, 'mark.svg')]);
  const base = lively(s.color, .12, .7), neon = reads(base, CARD, 4.6), w = 1072, h = 500, top = 44, holes: Hole[] = [];
  const [layer, q] = sheet(w, h), x = 40, right = 770, room = right - x;
  rect(g, 0, 0, W, H, SKY); backlight(g, (W - w) / 2, top, w, h, neon);

  card(q, w, h, () => {
    txt(q, 'Animetro', x, 54, f9(28), WHITE); txt(q, s.kind, x + wide(q, 'Animetro', f9(28)) + 16, 53, b7(17), DIM); txt(q, kda(s), right, 54, dots(25), YELLOW, 'right', 1);
    title(q, s.name, FT, x, 72, room - (s.rewatch ? 108 : 0), 122, 56, 23, WHITE, { weight: 900, lh: 1.12, valign: 'mid' });

    // the line: one hole a stop (up to 26, then evenly shared), all punched, because you finished it
    const y = 262, a = x + 14, b = right - 14, n = s.single ? 2 : Math.max(2, Math.min(26, stopsOf(s)));
    txt(q, 'From', x, y - 40, b7(14), DIM); txt(q, s.origin, x + 44, y - 38, f9(25), WHITE);
    txt(q, s.terminus, right, y - 38, f9(25), WHITE, 'right'); txt(q, 'To', right - wide(q, s.terminus, f9(25)) - 10, y - 40, b7(14), DIM, 'right');
    q.lineCap = 'round'; q.strokeStyle = neon; q.lineWidth = 15; if (s.single) q.setLineDash([26, 26]);
    straight(q, a, b, y)(); q.stroke(); q.setLineDash([]); q.lineCap = 'butt';
    for (let i = 0; i < n; i++) holes.push({ x: a + (b - a) * i / (n - 1), y, r: i === 0 || i === n - 1 ? 9.5 : 5 });

    // two calendars and a row of scores, punched the way a conductor marks a paper ticket
    const wide2 = 283, x2 = x + wide2 + 18;
    const cell = (X: number, Y: number, i: number, cw: number, ch: number, on: boolean, px: number): void => {
      q.strokeStyle = rgba(INK, .22); q.lineWidth = 1; q.strokeRect(X + i * cw, Y, cw, ch);
      if (on) holes.push({ x: X + (i + .5) * cw, y: Y + ch / 2, r: 8.4, cat: true });
      else txt(q, i + 1, X + (i + .5) * cw, Y + ch / 2 + 4.4, b7(px), rgba(INK, .85), 'center');
    };
    const calendar = (X: number, label: string, date: string | null | undefined): void => {
      const d = day(date), days = wide2 / 16;
      txt(q, label, X, 318, b7(14), DIM); txt(q, date || 'not logged', X + wide2, 318, dots(date ? 23 : 18), date ? WHITE : DIM, 'right');
      for (let i = 0; i < 12; i++) cell(X, 330, i, wide2 / 12, 25, d?.m === i + 1, 12);
      for (let i = 0; i < 31; i++) {
        const second = i > 15; // the second row starts over at the left, with the numbers going on
        const X2 = X + (second ? -16 * days : 0);
        cell(X2, second ? 385 : 360, i, days, 25, d?.d === i + 1, 11);
      }
    };
    calendar(x, 'Boarded', s.boarded); calendar(x2, 'Arrived', s.arrived);
    const ride = s.ride || '—', score = score10(s);
    txt(q, 'Ride time', x, 452, b7(14), DIM); txt(q, ride, x + 74, 454, dots(24), WHITE);
    if (s.days) txt(q, daysOf(s), x + 86 + wide(q, ride, dots(24)), 452, b7(14), DIM);
    txt(q, 'Score', x2, 452, b7(14), DIM); for (let i = 0; i < 10; i++) cell(x2 + 45, 434, i, 23.8, 26, score != null && Math.round(score) === i + 1, 12);
    txt(q, 'Punched on arrival. K.D.A.', x, 484, `500 12px ${F.body}`, DIM);

    // the current runs on from the last stop into the sign
    tube(q, () => { q.beginPath(); q.moveTo(b, y + 4); q.lineTo(b, 300); q.quadraticCurveTo(b, 322, right - 28, 334); }, neon, 3, .7);
    stamp(q, right - 63, 390, 64, s, { mark, color: neon });

    // the cover is a transparency in a window, lit from behind; the score is under it
    const cw = 208, ch = 299, cx = 830, cy = 60, middle = cx + cw / 2;
    rect(q, cx - 8, cy - 8, cw + 16, ch + 16, '#080b1e');
    q.save(); clip(q, cx, cy, cw, ch);
    if (picture) {
      fill(q, picture, cx, cy, cw, ch); q.globalCompositeOperation = 'overlay';
      const light = q.createRadialGradient(cx + cw * .3, cy + ch * .4, 10, middle, cy + ch / 2, ch * .75);
      light.addColorStop(0, 'rgba(255,245,205,.45)'); light.addColorStop(1, 'rgba(0,0,30,.22)');
      rect(q, cx, cy, cw, ch, light);
    } else noCover(q, s, cx, cy, cw, ch, mix(base, '#131a40', .55), WHITE, FT, mark);
    q.restore(); q.strokeStyle = neon; q.lineWidth = 3; q.strokeRect(cx - 4, cy - 4, cw + 8, ch + 8);
    txt(q, s.score ? s.score.text : '—', middle, 436, f9(scoreSize(q, s, FT, 66, 190, 900)), WHITE, 'center');
    txt(q, !s.score ? 'not rated' : s.score.out ? `out of ${s.score.out.slice(1)}` : 'your score', middle, 466, b7(16), DIM, 'center');

    if (s.rewatch) { // a loop line round 再
      const X = right - 54, Y = 130;
      q.strokeStyle = neon; q.lineWidth = 5; q.beginPath(); q.arc(X, Y, 44, .5, TAU - .1); q.stroke();
      poly(q, [[X + 56, Y - 10], [X + 32, Y - 6], [X + 48, Y + 14]]); q.fillStyle = neon; q.fill();
      txt(q, '再', X, Y + 10, f9(40), WHITE, 'center'); txt(q, s.rewatch, X, Y + 29, f9(15), neon, 'center');
    }
    paperGrain(q, 0, 0, w, h, .7, 60, 8);
  });

  q.globalCompositeOperation = 'destination-out';
  for (const hole of holes) punch(q, hole);
  lay(g, layer, w, h, top + h / 2, -.008, () => { // the lamp behind, seen through each hole, and the light that spills round it
    g.translate(-w / 2, -h / 2);
    for (const hole of holes) {
      const { x: X, y: Y, r } = hole, m = g.createRadialGradient(X, Y + r * .3, 0, X, Y, r * 1.3);
      m.addColorStop(0, '#fffdf0'); m.addColorStop(.6, '#ffeeb0'); m.addColorStop(1, '#ffc65a');
      g.fillStyle = m; punch(g, hole);
    }
    g.globalCompositeOperation = 'lighter';
    for (const { x: X, y: Y, r, cat } of holes) {
      const far = r * (cat ? 4.6 : 4);
      rect(g, X - far, Y - far, far * 2, far * 2, radial(g, X, Y, r * .5, far, [[0, 'rgba(255,226,150,.5)'], [.4, 'rgba(255,190,90,.16)'], [1, 'rgba(255,170,60,0)']]));
    }
  });
  signature(g, ticketNote(s), mark);
  return c;
}

// ---- watch order: she is exactly as long as the line, and lit as far as you've ridden ----
export async function line(data: LineCardData): Promise<HTMLCanvasElement> {
  const l = tidy(data), n = l.stops.length, here = hereOf(l), few = n <= 8;
  await fonts(FT, l);
  const [c, g] = sheet(), [mark, cat] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'cat-line.webp')]);
  const neon = reads(lively(l.color, .14, .7), DARK, 5);
  night(g, 560, 420);
  const name = title(g, l.name, FT, 62, 46, 770, 132, 72, 32, WHITE, { weight: 900, lh: 1.1 });
  txt(g, facts(l), 64, name.bottom + 36, b7(20), NOTE);

  const y = 404, x0 = 216, x1 = 800, at = (i: number): number => x0 + (x1 - x0) * i / Math.max(1, n - 1), r = few ? 14 : 7;
  if (cat) g.drawImage(cat, -24, y - 330, W, 560);
  tube(g, straight(g, x0 - 6, at(here), y), YELLOW, 13);
  l.stops.forEach((p, i) => {
    if (rode(p)) lit(g, at(i), y, YELLOW, r);
    else if (few || p.state !== 'soon') unlit(g, at(i), y, r);
    else { disc(g, at(i), y, 9, '#0c1128'); soonRing(g, at(i), y, 6.5, 2, '#9aa6d8', .58); }
  });

  if (few) for (const below of [0, 1]) { // names above and below in turn, set from her chest backwards, so none runs under her head or her legs
    const own = l.stops.map((p, i) => ({ p, i })).filter(({ i }) => i % 2 === below), first = own[0];
    if (!first) continue;
    const room = n === 2 && below ? 280 : (802 - at(first.i)) / own.length - 4, style = { weight: 900, lh: 1.12 };
    let limit = below ? 798 : 812;
    for (const { p, i } of own.reverse()) {
      const ridden = rode(p), x = at(i), you = p.state === 'here', label = you ? 'You are here' : kindOf(p, i);
      const box = title(g, p.name, FT, 0, 0, room, 58, 25, 14, WHITE, { ...style, dry: true });
      const X = Math.min(x - 12, limit - Math.max(box.width, wide(g, label, b7(15)))), Y = below ? y + 98 : y - 82 - box.bottom;
      limit = X - 16;
      rect(g, x - 1.5, below ? y + 22 : y - 70, 3, 48, ridden ? YELLOW : OFF);
      txt(g, label, X, Y - 6 + below * 2, b7(15), you ? YELLOW : ridden ? neon : UNLIT);
      title(g, p.name, FT, X, Y, room, 58, 25, 14, ridden ? WHITE : '#b3bdea', style);
    }
  } else {
    const named = l.stops.map((p, i) => ({ p, i, x: at(i), label: p.state === 'here' ? `You are here, stop ${i + 1}` : numberOf(p, i) })).filter(({ i }) => shown(l, i));
    const row = named.map(({ p, i, x, label }) => { const w = Math.max(wide(g, p.name, f9(20)), wide(g, label, b7(14))); return { w, x: i === 0 ? x : i === n - 1 ? x - w : x - w / 2 }; });
    if (!crowded(row, 204, 812)) for (const { p, i, x, label } of named) {
      const align = i === 0 ? 'left' : i === n - 1 ? 'right' : 'center';
      txt(g, label, x, y - 102, b7(14), p.state === 'here' ? YELLOW : UNLIT, align);
      txt(g, p.name, x, y - 78, f9(20), rode(p) ? WHITE : '#a9b4e2', align);
    } else { // long ones: the ends above her back, and yours below
      const style = { weight: 900, lh: 1.12, most: 3 }, room = 296; // half the row above her, less the gap
      const size = Math.min(...named.map(({ p }) => title(g, p.name, FT, 0, 0, room, 58, 20, 13, WHITE, { ...style, dry: true }).size)); // one size for them all
      for (const { p, i, x, label } of named) {
        const box = title(g, p.name, FT, 0, 0, room, 58, size, size, WHITE, { ...style, dry: true }), w = Math.max(box.width, wide(g, label, b7(15)));
        const below = i > 0 && i < n - 1, [x2, x3] = below ? [278, 798] : [204, 812], ridden = rode(p);
        const [X = x2] = apart([{ x: i === n - 1 ? x3 - w : x - 12, w }], x2, x3), Y = below ? y + 98 : y - 82 - box.bottom, foot = x < X ? X + 12 : x;
        if (foot === x) rect(g, x - 1.5, below ? y + 22 : y - 70, 3, 48, ridden ? YELLOW : OFF);
        else { // over her leg, so its stem goes aside before it drops
          const top = Math.min(y + 22, y + 70 - (foot - x));
          g.strokeStyle = ridden ? YELLOW : OFF; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, top); g.lineTo(foot, top + foot - x); g.lineTo(foot, y + 70); g.stroke();
        }
        txt(g, label, X, Y - (below ? 8 : 6), b7(15), p.state === 'here' ? YELLOW : ridden ? neon : UNLIT);
        title(g, p.name, FT, X, Y, room, 58, size, size, ridden ? WHITE : '#b3bdea', style);
      }
    }
  }
  signature(g, lineNote(l), mark, '#c3ccf4');
  return c;
}

// ---- pass: the rider is a station of their own. Their rank is a line to the next one, and the stamps are the stops on it ----
export async function pass(p: PassCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, p);
  const [c, g] = sheet(), [avatar, banner, mark, cat] = await Promise.all([pic(p.avatar), pic(p.banner), art(ID, 'mark.svg'), art(ID, 'cat-pass.webp')]);
  const neon = reads(lively(p.color, .14, .7), CARD, 4.6), tier = reads(p.tier.c, CARD, 4.6), w = 1072, h = 480, top = 82, [layer, q] = sheet(w, h);
  rect(g, 0, 0, W, H, SKY); backlight(g, (W - w) / 2, top, w, h, neon);

  card(q, w, h, () => {
    if (banner) {
      const low = 236;
      q.save(); clip(q, 0, 0, w, low); q.globalAlpha = .5; fill(q, banner, 0, 0, w, low); q.globalAlpha = 1;
      rect(q, 0, 0, w, low, linear(q, 0, 0, 0, low, [[0, 'rgba(18,25,62,.45)'], [1, 'rgba(18,25,62,1)']]));
      rect(q, 0, 0, w, low, linear(q, 0, 0, w, 0, [[0, 'rgba(18,25,62,.7)'], [1, 'rgba(18,25,62,.45)']])); q.restore();
    }
    // their picture inside her outline; without one, her eyes
    const ax = 138, ay = 134;
    q.save(); headPath(q, ax, ay, .5); q.fillStyle = DARK; q.fill(); q.clip();
    if (avatar) fill(q, avatar, ax - 92, ay - 80, 184, 184); else glow(q, ax, ay, 110, 110, neon, .5);
    q.restore();
    if (!avatar) for (const side of [-1, 1]) eye(q, ax + side * 40 - 14, ay - 14, 28, 40, 10, 24);
    tube(q, () => headPath(q, ax, ay, .5), YELLOW, 8);

    const x = 262;
    txt(q, 'Animetro pass', x, 52, f9(22), WHITE); txt(q, `Rider since ${p.since}`, x + wide(q, 'Animetro pass', f9(22)) + 16, 51, b7(16), SOFT);
    line1(q, p.name, FT, x, 118, 500, 56, 28, WHITE, { weight: 900 });
    txt(q, 'Anime personality', x, 156, b7(14), SOFT); line1(q, p.persona, FT, x, 188, 500, 29, 20, WHITE, { weight: 900 });
    p.stats.forEach(([value, label], i) => {
      const X = 806 + (i % 2) * 130, Y = 66 + Math.floor(i / 2) * 66;
      txt(q, value, X, Y + 26, f9(29), WHITE); txt(q, label, X, Y + 46, b7(14), SOFT);
    });

    // rank: a line with two stations
    const y = 262, a = 60, b = w - 60, now = a + (b - a) * (p.next ? p.pct : 1);
    q.strokeStyle = RAIL; q.lineWidth = 9; q.lineCap = 'round'; straight(q, a, b, y)(); q.stroke();
    if (now > a + 1) tube(q, straight(q, a, now, y), tier, 9);
    lit(q, a, y, tier, 12); if (p.next) unlit(q, b, y, 13); else lit(q, b, y, tier, 12);
    if (p.next && p.pct > .03 && p.pct < .97) lit(q, now, y, YELLOW, 9);
    txt(q, p.tier.name, a - 14, y + 44, f9(27), WHITE); txt(q, p.tier.jp, a - 2 + wide(q, p.tier.name, f9(27)), y + 42, b7(17), tier);
    if (p.next) txt(q, p.next.name, b + 14, y + 44, f9(22), SOFT, 'right');
    txt(q, pointsText(p), w / 2, y + 42, dots(23), WHITE, 'center'); txt(q, nextText(p), w / 2, y + 64, b7(14), DIM, 'center');

    // stamps: a stop for each, joined by one line that turns back at the end of the row
    const x0 = 52, x1 = w - 52, y0 = 376, dy = 56, last = x0 + (x1 - x0) / 18 * 17;
    txt(q, stampsText(p), x0 - 20, y0 - 30, b7(14), DIM);
    q.strokeStyle = '#2b3772'; q.lineWidth = 7; q.lineJoin = 'round';
    q.beginPath(); q.moveTo(x0, y0 + dy); q.lineTo(last, y0 + dy); q.lineTo(x1, y0 + 24); q.lineTo(x1, y0); q.lineTo(x0, y0); q.stroke();
    stampRow(p, x0, x1, y0, dy, (s, X, Y) => {
      const r = 19, round = (): void => { q.beginPath(); q.arc(X, Y, r - 1, 0, TAU); };
      if (s.got) {
        disc(q, X, Y, r + 1, DARK); tube(q, round, lively(s.c, .2, .72), 3.6, .8);
        txt(q, s.k, X, Y + 7, b7(19), WHITE, 'center');
      } else {
        disc(q, X, Y, r, '#10163a'); q.strokeStyle = '#4a5796'; q.lineWidth = 2; round(); q.stroke();
        txt(q, s.k, X, Y + 6.5, b7(18), '#7683c4', 'center');
      }
    });
  });
  lay(g, layer, w, h, top + h / 2, -.005);
  if (cat) g.drawImage(cat, 578, -6, 165, 95.7);
  signature(g, `${p.name}'s pass`, mark);
  return c;
}

// ---- year: it runs along her back. Twelve stops, a column of lights for the episodes, the busiest month in yellow ----
export async function year(y: YearCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, y);
  const [c, g] = sheet(), [mark, cat, ...pictures] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'cat-year.webp'), ...y.covers.slice(0, 5).map(pic)]);
  const covers = pictures.filter(p => p != null), neon = reads(lively(y.busiest?.color || '#6f8cff', .14, .7), DARK, 5), busy = y.busiestMonth;
  night(g, 520, 440);

  // header
  const edge = (covers.length ? W - 60 - covers.length * 82 : 1140) - 36, after = 80 + wide(g, y.year, f9(74));
  txt(g, YEAR_TITLE, 62, 52, b7(17), WHITE); txt(g, YEAR_JP, 76 + wide(g, YEAR_TITLE, b7(17)), 52, dots(18), YELLOW);
  txt(g, y.year, 60, 122, f9(74), WHITE); line1(g, `${y.rider}'s ride`, FT, after, 120, edge - after, 38, 19, WHITE, { weight: 900 });
  txt(g, y.span, 62, 154, b7(17), NOTE);
  covers.forEach((p, i) => { // posters in lit frames
    const cw = 72, ch = 103, X = W - 50 - (covers.length - i) * 82, Y = 38;
    g.save(); g.shadowColor = neon; g.shadowBlur = 22; rect(g, X - 3, Y - 3, cw + 6, ch + 6, '#080b1e'); g.restore();
    cover(g, p, X, Y, cw, ch); g.strokeStyle = neon; g.lineWidth = 2; g.strokeRect(X - 3, Y - 3, cw + 6, ch + 6);
  });
  yearStats(y).forEach(([value, label, extra], i) => {
    const X = 62 + i * 218;
    line1(g, value, FT, X, 201, 200, 38, 22, WHITE, { weight: 900 }); txt(g, label, X, 222, b7(15), NOTE);
    if (extra) txt(g, extra, X, 239, `500 13px ${F.body}`, NOTE);
  });

  // the months
  const back = 440, x0 = 196, x1 = 926, at = (i: number): number => x0 + (x1 - x0) * i / 11, most = Math.max(1, ...y.months);
  if (cat) g.drawImage(cat, 10, 170.8, 1176, 470.4);
  y.months.forEach((n, i) => {
    const x = at(i), top = i === busy, rows = n ? Math.max(1, Math.round(10 * n / most)) : 0;
    if (top) glow(g, x, back - 52 - rows * 5, 60, 30 + rows * 7, YELLOW, .32);
    for (let r = 0; r < rows; r++) { g.fillStyle = top ? '#fff3c0' : mix(neon, WHITE, .25 * r / 13); g.beginPath(); g.roundRect(x - 17, back - 52 - r * 10.5, 34, 6.5, 3); g.fill(); }
    if (n) txt(g, n, x, back - 58 - rows * 10.5, dots(top ? 20 : 16), top ? YELLOW : SOFT, 'center');
  });
  if (busy != null) tube(g, straight(g, x0 - 24, x1, back), neon, 8, .7);
  else { g.strokeStyle = RAIL; g.lineWidth = 8; straight(g, x0 - 24, x1, back)(); g.stroke(); }
  y.monthNames.forEach((m, i) => {
    const x = at(i), top = i === busy, n = y.months[i];
    if (n) lit(g, x, back, top ? YELLOW : neon, top ? 11 : 8); else unlit(g, x, back, 9);
    txt(g, m, x, back + 35, b7(14), top ? YELLOW : n ? WHITE : UNLIT, 'center');
  });

  // under her belly: the busiest line, and the studios met for the first time
  const [name, detail] = busiestText(y), y2 = 526, n = y.districts.length;
  txt(g, 'Busiest line', 262, y2, b7(14), NOTE); txt(g, detail, 274 + wide(g, 'Busiest line', b7(14)), y2, `500 14px ${F.body}`, NOTE);
  title(g, name, FT, 262, y2 + 10, 296, 44, 24, 14, WHITE, { weight: 900, lh: 1.2 });
  txt(g, `${n} new ${n === 1 ? 'district' : 'districts'}`, 590, y2, b7(14), NOTE);
  title(g, districtsText(y), F.body, 590, y2 + 10, 296, 44, 18, 13, WHITE, { weight: 700, lh: 1.24 });
  signature(g, daysNote(y), mark, '#c3ccf4');
  return c;
}

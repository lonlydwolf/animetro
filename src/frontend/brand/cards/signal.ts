// Signal: ink on board. The show's color is the ground, black slashes carry the light, and half of everything is the
// other way round.
import type { G, LineCardData, PassCardData, StampData, StampInk, StubCardData, YearCardData } from './types.js';
import {
  W, H, F, YEAR_JP, YEAR_TITLE, apart, arcText, art, busiestText, clip, cover, crowded, day, daysNote, disc, districtsText, drop, facts, fill, fonts, foot, hereOf,
  impression, kda, kindOf, line1, lineNote, linear, lively, lum, mix, nextText, noCover, numberOf, paperGrain, pic, pointsText, poly, ratio, reads, rect, rgba, ring, rode,
  scoreSize, sheet, shown, soonRing, stampDate, stampRow, stampTop, stampsText, three, ticketNote, tidy, tint, title, txt, wide, yearStats, type Fill, type Point,
  type TitleBox,
} from './common.js';

// Its own Latin letters come first: they're declared for every weight, so the browser never fakes a bold. Dela Gothic One
// adds the Japanese, at large sizes only.
const ID = 'signal', FT = `"Dela Latin", ${F.dela}`;
const INK = '#0b0b10', BOARD = '#f3eddd', RED = '#d8210f', HOT = '#ff3a24', GO = '#12d98b', DIM = '#4a463b', WHITE = '#ffffff', PALE = '#d9d5ca', FOOT = '#d8d4ca';
const f9 = (px: number): string => `${px}px ${FT}`, b9 = (px: number): string => `900 ${px}px ${F.body}`, b7 = (px: number): string => `700 ${px}px ${F.body}`, dots = (px: number): string => `${px}px ${F.dot}`;
/** Black or white, whichever reads better on this color. */
const against = (base: string): string => (ratio(INK, base) > ratio(WHITE, base) ? INK : WHITE);

/** The show's color, with a screen of ink dots that grow toward the floor. */
function ground(g: G, base: string, from = 0): void {
  rect(g, 0, 0, W, H, base);
  g.save(); g.globalAlpha = .19; g.fillStyle = INK; g.beginPath();
  for (let y = 0, row = 0; y < H; y += 11, row++) {
    const r = .5 + 3 * Math.max(0, (y - from) / H);
    for (let x = (row % 2) * 5.5; x < W; x += 11) { g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }
  }
  g.fill(); g.restore();
}
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
/** A small title. Dela Gothic One's Japanese fills in at these sizes, so a Japanese one is set in Zen Kaku Gothic New. */
function small(g: G, t: string, x: number, y: number, w: number, h: number, max: number, min: number, color: Fill, dry = false, most?: number): TitleBox {
  const jp = JAPANESE.test(t);
  return title(g, t, jp ? F.body : FT, x, y, w, h, max, min, color, { lh: 1.14, step: .5, weight: jp ? 900 : '', dry, ...(most && { most }) });
}
const signature = (g: G, note: string, mark: HTMLImageElement | null): void => foot(g, note, FT, WHITE, FOOT, mark, HOT);
/** The black strip under a card, and what it says. */
function strip(g: G, note: string, mark: HTMLImageElement | null): void { rect(g, 0, H - 74, W, 74, INK); signature(g, note, mark); }

const PAD = 16; // room around a board for its edges
/** A thick board, w × h, on a layer of its own. draw works inside its outline, which clips. */
function board(w: number, h: number, draw: (q: G) => void): [layer: HTMLCanvasElement, q: G] {
  const [layer, q] = sheet(w + PAD * 2, h + PAD * 2);
  q.translate(PAD, PAD);
  for (let i = 11; i > 0; i--) { q.fillStyle = i % 3 ? '#8f8371' : '#6f6455'; q.beginPath(); q.roundRect(i * .8, i, w, h, 9); q.fill(); }
  q.beginPath(); q.roundRect(0, 0, w, h, 9); q.fillStyle = BOARD; q.fill();
  q.save(); q.clip(); draw(q); q.restore();
  return [layer, q];
}

/** Ink, pressed by hand at the last station: never quite straight, never quite even. */
export function stamp(g: G, x: number, y: number, r: number, s: StampData, { mark, color }: StampInk): void {
  const size = r * 2 + 10, print = impression(size, reads(color, BOARD, 4.6), q => {
    q.scale(r / 80, r / 80); ring(q, 76, 6); ring(q, 51, 3);
    if (mark) q.drawImage(mark, -43, -44, 88, 88);
    arcText(q, stampTop(s), 63.5, f9(15.5), false, 1); arcText(q, stampDate(s), 63.5, f9(14.5), true, .8);
    for (const side of [-1, 1]) { q.beginPath(); q.arc(side * 63.5, 0, 3.4, 0, Math.PI * 2); q.fill(); }
  }, 41, .55);
  g.save(); g.translate(x, y); g.rotate(-.2); g.globalAlpha = .95; g.drawImage(print, -size / 2, -size / 2, size, size); g.restore();
}

// ---- ticket: thick board with a black end, punched with two ears ----
const TW = 1060, TH = 494, SIDE = 824; // SIDE: where the black end with the cover starts
const two = (n: number | null | undefined): string => (n ? String(n).padStart(2, '-') : '--');
export async function ticket(s: StubCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, s);
  const [c, g] = sheet(), [picture, mark, slashes] = await Promise.all([pic(s.cover), art(ID, 'mark.svg'), art(ID, 'ink-ticket.webp')]);
  const base = lively(s.color, .1, .6), ink = reads(base, BOARD, 4.6);
  ground(g, base);
  if (slashes) g.drawImage(slashes, -40, 60, 1290, 640);

  const [layer, q] = board(TW, TH, q => {
    if (mark) { // her head, all over the board
      const head = tint(mark, base, 40, 40);
      q.globalAlpha = .13;
      for (let y = -6, row = 0; y < TH; y += 34, row++) for (let x = (row % 2) * 25 - 10; x < TW; x += 50) q.drawImage(head, x, y, 38, 38);
      q.globalAlpha = 1;
    }
    // the black end with the name and the arrival date, the way a station prints it
    rect(q, 0, 0, 58, TH, INK);
    const d = day(s.arrived);
    q.save(); q.translate(40, TH - 22); q.rotate(-Math.PI / 2); txt(q, 'Animetro', 0, 0, f9(30), WHITE);
    txt(q, d ? `${String(d.y).slice(2)}.${two(d.m)}.${two(d.d)}` : '--.--.--', TH - 44, -1, dots(25), mix(base, WHITE, lum(base) < .3 ? .45 : .1), 'right', 2); q.restore();

    const x = 92, right = SIDE - 34, w = right - x;
    txt(q, s.kind, x, 48, b9(19), INK); txt(q, kda(s), right, 49, dots(27), RED, 'right', 1); rect(q, x, 62, w, 6, INK);
    title(q, s.name, FT, x, 80, w - (s.rewatch ? 116 : 0), 142, 66, 25, INK, { lh: 1.1, valign: 'mid' });

    // from, a thick arrow (in pieces for a movie), to
    const y = 306, px = Math.max(s.origin.length, s.terminus.length) > 7 ? 38 : 58, big = f9(px), mid = y - px * .34;
    txt(q, 'From', x, y - 58, b9(14), INK); txt(q, 'To', right, y - 58, b9(14), INK, 'right');
    txt(q, s.origin, x, y, big, INK); txt(q, s.terminus, right, y, big, INK, 'right');
    const a = x + wide(q, s.origin, big) + 22, b = right - wide(q, s.terminus, big) - 22;
    if (s.single) for (let i = a; i < b - 40; i += 30) rect(q, i, mid - 8, 20, 16, ink);
    else rect(q, a, mid - 8, b - a - 26, 16, ink);
    poly(q, [[b - 34, mid - 27], [b, mid], [b - 34, mid + 27]]); q.fillStyle = ink; q.fill();

    // the facts stop short of the stamp, which has the end of the row to itself
    rect(q, x, 334, w - 176, 3, INK);
    three(s).forEach(([label, value, extra], i) => {
      const X = x + i * 178;
      txt(q, label, X, 364, b9(14), INK); txt(q, value, X, 396, dots(26), INK);
      if (extra) txt(q, extra, X, 420, b7(15), '#3a382f');
    });
    txt(q, 'K.D.A.   Keep this ticket. It has already been punched.', x, TH - 24, b7(13), DIM);

    // the cover, and the score
    rect(q, SIDE, 0, TW - SIDE, TH, INK);
    const cw = 204, ch = 293, cx = SIDE + (TW - SIDE - cw) / 2, middle = SIDE + (TW - SIDE) / 2;
    q.save(); clip(q, cx, 18, cw, ch);
    if (picture) fill(q, picture, cx, 18, cw, ch); else noCover(q, s, cx, 18, cw, ch, base, ratio(INK, base) > 4.5 ? INK : WHITE, FT, mark);
    q.restore();
    txt(q, 'Your score', middle, 348, b9(14), PALE, 'center');
    txt(q, s.score ? s.score.text : '—', middle, 432, f9(scoreSize(q, s, FT, 84, 200)), WHITE, 'center');
    txt(q, s.score ? s.score.out : 'not rated', middle, 466, b9(19), mix(base, WHITE, lum(base) < .35 ? .5 : .15), 'center');

    paperGrain(q, 0, 0, TW, TH, 1, 160, 31);
    stamp(q, SIDE - 84, 404, 77, s, { mark, color: base });
    if (s.rewatch) {
      const count = s.rewatch, print = impression(128, RED, k => { // 再 cut out of a slanted block
        k.save(); k.transform(1, -.12, 0, 1, 0, 0); k.fillRect(-52, -46, 104, 92);
        k.globalCompositeOperation = 'destination-out'; k.textAlign = 'center';
        k.font = f9(62); k.fillText('再', 0, 14); k.font = f9(17); k.fillText(count, 0, 38); k.restore();
      }, 13);
      q.drawImage(print, SIDE - 92 - 64, 150 - 64, 128, 128);
    }
  });

  // the conductor's punch at the top: a bite with two ears
  const bite: Point[] = [[548, 26], [560, 10], [576, 10], [588, 26]];
  q.globalCompositeOperation = 'destination-out'; poly(q, [[548, -14], ...bite, [588, -14]]); q.fill();
  q.globalCompositeOperation = 'source-over'; q.strokeStyle = '#7d715f'; q.lineWidth = 2.5; q.beginPath(); q.moveTo(548, 0);
  for (const [X, Y] of [...bite, [588, 0] as const]) q.lineTo(X, Y);
  q.stroke();
  drop(g, layer, (W - TW) / 2 - PAD, 46 - PAD, TW + PAD * 2, TH + PAD * 2, -.02, 22, 14, .6);
  strip(g, ticketNote(s), mark);
  return c;
}

// ---- watch order: one brush stroke, rising, and she rides the roof of the train ----
export async function line(data: LineCardData): Promise<HTMLCanvasElement> {
  const l = tidy(data), n = l.stops.length, here = hereOf(l), few = n <= 8;
  await fonts(FT, l);
  const [c, g] = sheet(), [mark, slash, cat] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'ink-line.webp'), art(ID, 'cat-line.webp')]);
  const base = lively(l.color, .12, .55), on = against(base);
  ground(g, base, 120);
  const x0 = 92, x1 = W - (n < 5 ? 330 : 150), rise = (x: number): number => 438 - (x - 60) * .072, at = (i: number): number => x0 + (x1 - x0) * i / Math.max(1, n - 1), hx = at(here);
  if (slash) g.drawImage(slash, -40, 294, 1290, 222);
  const name = title(g, l.name, FT, 56, 38, 1080, few ? 104 : 108, few ? 88 : 60, 30, on, { lh: 1.08 });
  txt(g, facts(l), 58, name.bottom + 34, b9(20), on);
  if (cat) {
    const w = 292, h = w * .5656, mid = Math.min(Math.max(hx - w * .4, 10), W - w) + w / 2;
    g.save(); g.translate(mid, rise(mid) - 56); g.rotate(-.072); g.drawImage(cat, -w / 2, -h, w, h); g.restore();
  }

  // the line: solid as far as you've ridden, dashed from there
  g.save(); g.strokeStyle = WHITE;
  g.lineWidth = 9; g.beginPath(); g.moveTo(0, rise(0)); g.lineTo(hx, rise(hx)); g.stroke();
  g.lineWidth = 3; g.setLineDash([12, 9]); g.beginPath(); g.moveTo(hx, rise(hx)); g.lineTo(W, rise(W)); g.stroke(); g.restore();
  l.stops.forEach((p, i) => {
    const x = at(i), y = rise(x), r = few ? 19 : 11, ridden = rode(p), you = p.state === 'here';
    if (!few && p.state === 'soon') { disc(g, x, y, 14, INK); soonRing(g, x, y, 11, 3, WHITE, .52); return; }
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = you ? GO : ridden ? WHITE : INK; g.fill();
    g.lineWidth = r * .34; g.strokeStyle = WHITE; g.stroke();
    if (few && !you) txt(g, i + 1, x, y + 7, f9(18), ridden ? INK : WHITE, 'center');
  });

  // names on torn labels: white for ridden, black for still to come
  const x2 = 70, x3 = W - 40, max = few ? 0 : 250; // the row, and the widest label on a long line
  const place = (size = 22, floor = 12, most?: number) => l.stops.map((p, i) => ({ p, i })).filter(({ i }) => shown(l, i)).map(({ p, i }) => {
    const stop = at(i), you = p.state === 'here', room = max || Math.min(420, W - stop - 2, (x1 - x0) / Math.max(1, n - 1) - 14);
    const label = few ? (you ? 'You are here' : kindOf(p, i)) : `${numberOf(p, i, '  Coming soon')}${you ? '  You are here' : ''}`;
    const box = small(g, p.name, 0, 0, room - 22, 74, size, floor, WHITE, true, most), w = Math.min(room, Math.max(box.width, wide(g, label, b9(14))) + 26);
    return { p, you, label, stop, room, size, floor, most, box, w, x: i === n - 1 && !few ? Math.min(stop + 24, x3) - w : stop - 22 };
  });
  let labels = place(), lefts = labels.map(({ x }) => x);
  if (!few && crowded(labels, x2, x3)) {
    const size = Math.min(...place(22, 12, 3).map(({ box }) => box.size)); // one size for them all
    labels = place(size, size, 3); lefts = apart(labels, x2, x3);
  }
  labels.forEach(({ p, you, label, stop, room, size, floor, most, box, w, x }, i) => {
    const X = lefts[i] ?? x, Y = rise(X === x ? stop : X + 22) + (few ? 40 : 36), h = box.bottom + 36, ridden = rode(p); // one that moved still hangs just under the stroke
    poly(g, [[X, Y], [X + w, Y - 6], [X + w - 4, Y + h], [X + 5, Y + h + 3]]); g.fillStyle = ridden ? WHITE : INK; g.fill();
    small(g, p.name, X + 13, Y + 8, room - 22, 74, size, floor, ridden ? INK : WHITE, false, most);
    txt(g, label, X + 13, Y + box.bottom + 26, b9(14), you ? '#08734a' : ridden ? '#4a4a52' : '#d0d0d8');
  });
  strip(g, lineNote(l), mark);
  return c;
}

// ---- pass: the rider on white, their numbers on black, and she sits exactly on the join ----
export async function pass(p: PassCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, p);
  const [c, g] = sheet();
  const [avatar, banner, mark, cat, slashes] = await Promise.all([pic(p.avatar), pic(p.banner), art(ID, 'mark.svg'), art(ID, 'cat-pass.webp'), art(ID, 'ink-ticket.webp')]);
  const base = lively(p.color, .1, .6), tier = reads(p.tier.c, BOARD, 3), lit = reads(p.tier.c, INK, 4.6), w = 1076, h = 490;
  ground(g, base);
  if (slashes) g.drawImage(slashes, -40, 60, 1290, 640);

  const [layer] = board(w, h, q => {
    const m = 592, low = 326; // the join, and where the stamps begin
    if (banner) {
      q.save(); clip(q, 0, 0, m + 20, low); q.globalAlpha = .3; fill(q, banner, 0, 0, m + 20, low); q.restore();
      rect(q, 0, 0, m + 20, low, linear(q, 0, 0, 0, low, [[0, rgba(BOARD, .3)], [.75, BOARD]]));
    }
    // torn like the fur on her face
    poly(q, [[m + 6, -4], [m + 30, 42], [m - 4, 78], [m + 22, 126], [m - 12, 170], [m + 16, 214], [m - 14, 262], [m + 8, 300], [m - 6, low + 4], [w + 4, low + 4], [w + 4, -4]]);
    q.fillStyle = INK; q.fill();

    // the paper half
    const ax = 34, size = 184, x = 244, room = m - x - 26;
    rect(q, ax - 6, 28, size + 12, size + 12, INK);
    if (avatar) cover(q, avatar, ax, 34, size, size);
    else { rect(q, ax, 34, size, size, base); if (mark) q.drawImage(mark, ax + 22, 54, 140, 140); }
    txt(q, 'Rider since', ax - 4, 252, b9(14), INK); txt(q, p.since, ax + size + 4, 253, dots(27), RED, 'right');
    txt(q, 'Animetro pass', x, 48, f9(20), INK); rect(q, x, 60, room, 6, INK);
    line1(q, p.name, FT, x, 128, room, 54, 20, INK);
    txt(q, 'Anime personality', x, 178, b9(14), INK); title(q, p.persona, FT, x, 186, 236, 76, 28, 15, INK, { lh: 1.12 });
    // rank: a solid bar with an arrowhead, driven toward the next one
    const y = 296, a = ax - 6, b = m - 128, end = a + (b - a) * (p.next ? Math.max(.03, p.pct) : 1);
    rect(q, a, y - 8, b - a, 16, 'rgba(11,11,16,.18)'); rect(q, a, y - 8, end - a, 16, tier);
    poly(q, [[end - 2, y - 23], [end + 26, y], [end - 2, y + 23]]); q.fill();

    // the black half
    const left = m + 136, right = w - 34;
    txt(q, 'Rank', left, 48, b9(14), PALE); txt(q, p.tier.jp, right, 48, b9(16), lit, 'right');
    line1(q, p.tier.name, FT, left, 92, right - left, 40, 18, WHITE); rect(q, left, 106, right - left, 6, lit);
    p.stats.forEach(([value, label], i) => {
      const X = left + (i % 2) * 164, Y = 156 + Math.floor(i / 2) * 66;
      line1(q, value, FT, X, Y, 144, 32, 18, WHITE); txt(q, label, X, Y + 21, b9(14), PALE);
    });
    txt(q, pointsText(p), right, 290, dots(24), WHITE, 'right'); txt(q, nextText(p), right, 312, b9(14), PALE, 'right');

    // station stamps: inked where earned, a dotted ring where not
    rect(q, 0, low, w, 5, INK); txt(q, stampsText(p), 28, low + 30, b9(15), INK);
    stampRow(p, 50, w - 50, low + 64, 54, (s, X, Y) => {
      const r = 22, seed = s.k.codePointAt(0) ?? 0;
      if (!s.got) {
        q.strokeStyle = '#8f8878'; q.lineWidth = 1.8; q.setLineDash([3.5, 4]); q.beginPath(); q.arc(X, Y, r - 2, 0, Math.PI * 2); q.stroke(); q.setLineDash([]);
        txt(q, s.k, X, Y + 7.5, b7(20), '#8f8878', 'center');
        return;
      }
      const print = impression(r * 2 + 6, reads(s.c, BOARD, 4.6), k => {
        k.beginPath(); k.arc(0, 0, r, 0, Math.PI * 2); k.fill();
        k.globalCompositeOperation = 'destination-out'; k.textAlign = 'center'; k.font = b9(24); k.fillText(s.k, 0, 8.6); ring(k, r - 3.2, 1.6);
      }, 7 + seed % 40, .35);
      q.save(); q.translate(X, Y); q.rotate((seed % 9 - 4) * .035); q.drawImage(print, -r - 3, -r - 3, r * 2 + 6, r * 2 + 6); q.restore();
    });
    paperGrain(q, 0, 0, w, h, .8, 140, 17);
    if (cat) q.drawImage(cat, m + 6 - 101, 236 - 101, 202, 175.1);
  });
  drop(g, layer, (W - w) / 2 - PAD, 50 - PAD, w + PAD * 2, h + PAD * 2, .012, 22, 14, .6);
  strip(g, `${p.name}'s pass`, mark);
  return c;
}

// ---- year: twelve bars of ink, and she clears the busiest one ----
export async function year(y: YearCardData): Promise<HTMLCanvasElement> {
  await fonts(FT, y);
  const [c, g] = sheet();
  const [mark, leap, slash, wait, ...pictures] = await Promise.all([art(ID, 'mark.svg'), art(ID, 'cat-year.webp'), art(ID, 'ink-line.webp'), art(ID, 'cat-line.webp'), ...y.covers.slice(0, 5).map(pic)]);
  const covers = pictures.filter(p => p != null), base = lively(y.busiest?.color || HOT, .12, .55), busy = y.busiestMonth, on = against(base);
  ground(g, base, 120);

  const cw = 78, ch = 111, slot = cw + 13;
  covers.forEach((p, i) => {
    g.save(); g.translate(W - 52 - (covers.length - i) * slot + cw / 2, 30 + (i % 2) * 7 + ch / 2); g.rotate([-.045, .035, -.03, .045, -.035][i] ?? 0);
    rect(g, -cw / 2 - 1, -ch / 2 + 1, cw + 11, ch + 11, INK); rect(g, -cw / 2 - 5, -ch / 2 - 5, cw + 10, ch + 10, WHITE);
    cover(g, p, -cw / 2, -ch / 2, cw, ch); g.restore();
  });

  // header
  const edge = (covers.length ? W - 60 - covers.length * slot : 1140) - 30, after = 76 + wide(g, y.year, f9(84));
  txt(g, YEAR_TITLE, 58, 52, b9(18), on); txt(g, YEAR_JP, 72 + wide(g, YEAR_TITLE, b9(18)), 52, dots(18), on);
  txt(g, y.year, 54, 130, f9(84), on); title(g, `${y.rider}'s ride`, FT, after, 62, edge - after, 72, 38, 18, on, { lh: 1.08, valign: 'mid' });
  txt(g, y.span, 58, 162, b9(17), on);

  // the bars stand on the black. The busiest one is white, with her in the air above it
  const floor = 436, x0 = 56, step = (W - 112) / 12, at = (i: number): number => x0 + step * (i + .5), most = Math.max(1, ...y.months), tall = (n: number): number => (n ? 14 + 106 * n / most : 0);
  if (slash) g.drawImage(slash, -40, floor - 58, 1290, 200);
  rect(g, 0, floor, W, H, INK);
  y.months.forEach((n, i) => {
    const x = at(i), h = tall(n), half = (step - 20) / 2, top = i === busy;
    if (n) {
      if (top) { poly(g, [[x - half - 7, floor + 2], [x - half - 5, floor - h - 8], [x + half + 9, floor - h - 12], [x + half + 7, floor + 2]]); g.fillStyle = INK; g.fill(); }
      poly(g, [[x - half, floor + 1], [x - half + 2, floor - h], [x + half + 2, floor - h - 5], [x + half, floor + 1]]); g.fillStyle = top ? WHITE : INK; g.fill();
      if (h > 34) txt(g, n, x + 1, floor - h + 25, dots(22), top ? INK : WHITE, 'center');
      else { rect(g, x - 20, floor - h - 25, 40, 24, INK); txt(g, n, x, floor - h - 6, dots(20), WHITE, 'center'); }
    }
    txt(g, y.monthNames[i] ?? '', x, floor + 27, b9(16), top ? GO : n ? WHITE : '#8d8d99', 'center');
  });
  if (busy == null) { if (wait) g.drawImage(wait, 430, floor - 189, 340, 192.3); } // nothing logged: the train waits, and so does she
  else if (leap) {
    const w = 291.4, h = 143.35;
    g.save(); g.translate(Math.min(Math.max(at(busy), 170), W - 160), floor - tall(y.months[busy] ?? 0) - h / 2 - 2); g.rotate(-.05); g.drawImage(leap, -w * .52, -h / 2, w, h); g.restore();
  }

  // the numbers, in the black
  yearStats(y).forEach(([value, label, extra], i) => {
    const X = 58 + i * 274;
    line1(g, value, FT, X, 506, 252, 36, 22, WHITE); txt(g, label, X, 527, b9(15), FOOT);
    if (extra) txt(g, extra, X, 544, b7(13), FOOT);
  });
  rect(g, 58, 551, W - 116, 3, HOT);
  const [name, detail] = busiestText(y), y2 = 566, n = y.districts.length;
  txt(g, 'Busiest line', 58, y2 + 8, b9(14), WHITE); txt(g, detail, 70 + wide(g, 'Busiest line', b9(14)), y2 + 8, b7(14), FOOT);
  small(g, name, 58, y2 + 14, 500, 34, 22, 13, WHITE);
  txt(g, `${n} new ${n === 1 ? 'district' : 'districts'}`, 606, y2 + 8, b9(14), WHITE);
  title(g, districtsText(y), F.body, 606, y2 + 14, W - 58 - 606, 34, 18, 12.5, WHITE, { weight: 900, lh: 1.2, step: .5 });
  signature(g, daysNote(y), mark);
  return c;
}

// Signal's final poses. Her eyes are the signal: red shut and green open means go, green shut and red open means wait,
// both green means the line is clear, both shut means out of service, and both open means she has seen your ticket.
export * from './c.mjs'; import { BK, WH, HOT, GO, nib, wh, hatch, slash, speed, ehead, ecollar, teeth, nap, roofFig, inkTrain, size } from './c.mjs'; import { shape, ink, clip, g, rnd, r } from './ink.mjs';
// a leg from its two contours, front and back, each listed from the body down to the wrist (joints are where a contour turns), then the paw.
// Every pose shares one paw. 'stand' has the leg coming in from above, 'reach' from behind. flip mirrors it for a cat facing left
const PAW = { stand: [[34, -10], [62, -6], [80, 14], [72, 35], [44, 40], [-12, 40], [-29, 30], [-29, 6]], reach: [[14, -28], [48, -28], [78, -8], [80, 16], [58, 31], [18, 33], [-8, 28]] };
const leg = (front, back, [x, y, a = 0, kind = 'stand'], flip = 1) => {
  const A = a * Math.PI / 180, at = ([u, v]) => [x + (u * Math.cos(A) - v * Math.sin(A)) * flip, y + u * Math.sin(A) + v * Math.cos(A)], edge = [...front, ...PAW[kind].map(at), ...[...back].reverse()];
  const toes = (kind === 'stand' ? [[[40, 12], [45, 25], [41, 38]], [[60, 10], [65, 22], [61, 36]]] : [[[42, 2], [47, 16], [42, 30]], [[62, -2], [66, 11], [61, 27]]]).map(t => t.map(at));
  return { out: [[...edge[0].slice(0, 2), 1], ...edge.slice(1, -1), [...edge[edge.length - 1].slice(0, 2), 1]], edge, toes };
};
// a contour moved d into the leg, for a rim line that follows the form. d > 0 for a front contour, < 0 for a back one (swap when flipped)
const inset = (c, d) => c.map(([x, y, k], i) => { const p = c[Math.max(0, i - 1)], q = c[Math.min(c.length - 1, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], m = Math.hypot(dx, dy) || 1; return k ? [x - dy / m * d * 1.2, y + dx / m * d * 1.2, 1] : [x - dy / m * d, y + dx / m * d]; });
const white = (l, tone, w = 11) => shape(l.out, WH) + (tone ? clip(l.out, tone) : '') + nib(l.edge, w, { ends: [0, 0], belly: .55 }) + l.toes.map(t => nib(t, 6)).join('');
const black = (l, ...rims) => shape(l.out, BK) + rims.map(([pts, w = 7]) => wh(pts, w)).join('') + l.toes.map(t => wh(t, 5)).join('');
const tail = (c, tip = HOT) => { const l = limb2(c); return shape(l, BK) + wh(c.slice(0, -1).map(([x, y, w], i) => { const b = c[i + 1], dx = b[0] - x, dy = b[1] - y, m = Math.hypot(dx, dy); return [x + dy / m * w * .28, y - dx / m * w * .28]; }), 6) + clip(l, tipCut(c, tip)); };
const limb2 = c => { const n = c.length, L = [], R = []; c.forEach(([x, y, w], i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1; if (i === n - 1) return L.push([x, y, 1]); L.push([x - dy / m * w / 2, y + dx / m * w / 2]); R.unshift([x + dy / m * w / 2, y - dx / m * w / 2]); }); return [[...L[0], 1], ...L.slice(1), ...R.slice(0, -1), [...R[R.length - 1], 1]]; };
const tipCut = (c, col) => { const [a, b] = [c[c.length - 2], c[c.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy), u = [dx / m, dy / m], v = [-u[1], u[0]], p = (s, t) => [a[0] + dx * s + v[0] * t, a[1] + dy * s + v[1] * t, 1]; return shape([p(.1, -60), p(.34, -14), p(.12, 0), p(.36, 16), p(.1, 60), p(1.6, 60), p(1.6, -60)], col); };
const jag = (x, y0, y1, amp, n, seed = 3) => { const R = rnd(seed); return Array.from({ length: n + 1 }, (_, i) => [x(i / n) + (i % 2 ? amp : -amp) * (.6 + R() * .7), y0 + (y1 - y0) * i / n, 1]); };
const splat = (n, W, H, col, seed) => { const R = rnd(seed); return Array.from({ length: n }, () => `<circle cx="${r(R() * W)}" cy="${r(R() * H)}" r="${r(1.5 + R() ** 4 * 17)}" fill="${col}"/>`).join(''); };
const ground = (W, H, col) => `<rect width="${W}" height="${H}" fill="${col}"/><rect width="${W}" height="${H}" fill="url(#eTone2)" opacity=".16"/>`;
const streak = (x0, x1, y, w, col) => ink([[x0, y], [x0 + (x1 - x0) * .4, y - 3], [x1, y - 5]], w, col, { ends: [1, 0], belly: .01 });

// go: a long low trot, red eye shut, green eye wide open
export function trotFig() {
  const body = [[250, -120, 1], [150, -142], [20, -116], [-120, -122], [-240, -128], [-308, -70], [-300, 20], [-210, 62], [-70, 44], [60, 72], [180, 88], [262, 30]];
  // a walk: near hind planted under her, far hind pushing off, far fore carrying the weight, near fore about to land
  const hB = [[-309, -66], [-306, 6], [-282, 76], [-246, 126], [-232, 176, 1], [-194, 228]], hF = [[-62, 26], [-62, 78], [-86, 126], [-134, 164], [-154, 198], [-142, 236]], nearH = leg(hF, hB, [-158, 262]);
  const kB = [[-300, -40], [-322, 40], [-356, 104], [-404, 158, 1], [-420, 212]], kF = [[-160, 40], [-206, 110], [-268, 152], [-336, 182], [-362, 222]], farH = leg(kF, kB, [-388, 246, 20]);
  const farF = leg([[190, 40], [172, 110], [138, 180], [126, 236]], [[70, 40], [96, 96], [88, 170], [74, 232]], [98, 262]), nearF = leg([[262, 10], [276, 70], [310, 130], [352, 182]], [[118, 44], [152, 98], [210, 134], [262, 176], [304, 216]], [336, 214, -12]);  return tail([[-280, -92, 46], [-372, -120, 44], [-430, -196, 40], [-424, -300, 36], [-470, -384, 28], [-548, -418, 0]], WH) + black(farH, [inset(kB.slice(2), -9), 6]) + white(farF, `<rect x="-20" y="-60" width="300" height="420" fill="url(#eTone)"/>`, 9) +
    shape(body, WH) + clip(body, shape([[-400, -220, 1], ...jag(t => -12 - 26 * t, -170, 110, 20, 9), [-400, 160, 1]], BK) + shape([[-40, 50, 1], [60, 40, 1], [150, 56, 1], [280, 20, 1], [280, 120, 1], [-40, 120, 1]], 'url(#eTone)')) + nib([[-6, -120], [70, -124], [150, -142], [240, -122]], 11) + nib([[-30, 48], [60, 73], [180, 90], [240, 60]], 10) + nib([[-240, -128], [-308, -70], [-300, 20], [-210, 62], [-70, 44], [-24, 53]], 5, { ends: [.5, .5] }) + wh([[-292, -20], [-298, -74], [-238, -116], [-120, -110], [-40, -108]], 7) +
    black(nearH, [inset(hB, -10)], [[[-118, -46], [-88, 6], [-84, 70], [-108, 118]], 6]) + white(nearF, shape([[120, 90, 1], [200, 112, 1], [300, 180, 1], [340, 226, 1], [460, 220, 1], [460, 300, 1], [120, 260, 1]], 'url(#eTone2)')) + hatch([90, -90, 40, 1.2], [180, -96], 6, 6) + nib([[206, -30], [186, 20], [196, 66]], 6) +
    ecollar(276, -54, 176, -14) + g('translate(330 -176) rotate(3) scale(.74)', ehead({ eyes: ['shut', 'open'], look: 8, capRot: -13 }));
}
export function welcome() {
  const W = 1200, H = 1000; return ground(W, H, HOT) + slash(470, 700, 1300, 300, 430, BK, 11) + slash(-60, 170, 420, 60, 60, BK, 5) + streak(-20, 520, 420, 9, WH) + streak(-20, 330, 470, 6, BK) + streak(-20, 420, 560, 7, WH) + streak(-20, 250, 610, 10, BK) + splat(16, W, H, BK, 41) +
    // the rail she's on: two brush lines and a white-hot edge
    slash(-60, 862, 1260, 838, 62, BK, 6) + ink([[-20, 828], [500, 822], [1220, 808]], 12, WH, { ends: [.4, 0], belly: .3 }) + g('translate(560 524) scale(.98)', trotFig());
}
// wait: stretched out along the signal beam, green eye shut, one red eye on you
export function beamFig() {
  const body = [[-250, -70], [-190, -150], [-80, -172], [60, -160], [200, -182], [310, -140], [350, -50], [330, 4], [120, 8], [-120, 8], [-240, 0]];
  // hanging: the fore from the elbow, the hind from the knee, both at the beam's edge
  const farF = leg([[-190, -60], [-300, -44], [-380, -42]], [[-190, 20], [-300, 14], [-380, 14]], [-396, -16, 0, 'reach'], -1);
  const nearF = leg([[-206, -20], [-222, 50], [-218, 120], [-212, 176]], [[-84, -40], [-112, 34], [-138, 100], [-150, 158]], [-186, 200, 46], -1);
  const hF = [[62, -30], [80, 36], [112, 92], [134, 138], [138, 172]], hB = [[300, -20], [270, 40], [232, 88], [226, 142, 1], [201, 180]], nearH = leg(hF, hB, [166, 206, 40], -1);  return { under: tail([[318, -90, 46], [392, -30, 44], [404, 110, 40], [382, 260, 34], [330, 344, 28], [262, 326, 0]], WH) + white({ ...farF }, '', 9), over:
    shape(body, WH) + clip(body, shape([[420, -240, 1], ...jag(t => 24 + 10 * t, -200, 40, 20, 8, 7), [420, 40, 1]], BK) + shape([[-260, -40, 1], [-160, -50, 1], [-90, -70, 1], [40, -40, 1], [40, 40, 1], [-260, 40, 1]], 'url(#eTone)')) + nib([[-230, -110], [-190, -150], [-80, -172], [20, -164]], 11) + nib([[200, -182], [310, -140], [350, -50], [330, 4], [120, 8]], 5, { ends: [.5, .5] }) + wh([[60, -146], [200, -168], [300, -130], [336, -50]], 7) +
      black(nearH, [inset(hF, -10)], [[[196, -128], [132, -100], [92, -46]], 6]) + white(nearF, shape([[-120, -20, 1], [-140, 60, 1], [-160, 130, 1], [-150, 260, 1], [-60, 260, 1], [-40, -20, 1]], 'url(#eTone2)')) + hatch([-110, -140, 44, 1.9], [-20, -140], 6, 6) + ecollar(-226, -36, 150, 10) + g('translate(-300 -118) rotate(-5) scale(.8)', ehead({ eyes: ['open', 'shut'], look: -4, capRot: -8, grin: false })) };
}
export function loading() {
  const W = 1200, H = 1000, f = beamFig(), R = rnd(5), rays = (x, y, a, b, n, col) => Array.from({ length: n }, (_, i) => { const t = (i + R() * .5) / n * Math.PI * 2, q = b * (.75 + R() * .5); return `<path d="M${r(x + Math.cos(t - .035) * a)} ${r(y + Math.sin(t - .035) * a)}L${r(x + Math.cos(t) * q)} ${r(y + Math.sin(t) * q)}L${r(x + Math.cos(t + .035) * a)} ${r(y + Math.sin(t + .035) * a)}Z" fill="${col}"/>`; }).join('');
  return ground(W, H, HOT) + slash(-60, 640, 760, 190, 420, BK, 11) + slash(820, 960, 1280, 820, 90, BK, 5) + splat(12, W, H, BK, 23) + g('translate(620 452)', f.under) +
    // the signal: a beam, and under it the lamp that holds everyone here
    `<path d="M-20 462L1220 452V506L-20 514Z" fill="${WH}" stroke="${BK}" stroke-width="11"/>` + ink([[-20, 500], [600, 492], [1220, 492]], 16, BK, { ends: [.6, .6] }) + [60, 200, 1010, 1130].map(x => `<circle cx="${x}" cy="478" r="8" fill="${BK}"/>`).join('') +
    g('translate(4 10) translate(590 740) scale(.9 1) translate(-590 -740)', `<path d="M566 512H610V566H566Z" fill="${BK}"/>` + rays(588, 690, 176, 262, 30, WH) + `<path d="M470 566L706 560L710 912L476 916Z" fill="${BK}" stroke="${WH}" stroke-width="8" stroke-linejoin="round"/><circle cx="589" cy="664" r="82" fill="${HOT}" stroke="${WH}" stroke-width="9"/><path d="M533 640A62 62 0 0 1 600 602" stroke="${WH}" stroke-width="15" stroke-linecap="round" fill="none"/><path d="M500 640Q520 566 589 564Q660 564 678 640Q640 598 589 598Q536 598 500 640Z" fill="${BK}" stroke="${WH}" stroke-width="6"/><circle cx="592" cy="832" r="60" fill="#0f3a2b" stroke="${WH}" stroke-width="6"/><path d="M556 812A42 42 0 0 1 590 790" stroke="#5a8f7a" stroke-width="8" stroke-linecap="round" fill="none"/>`) + g('translate(620 452)', f.over);
}
// all clear: the big stretch at the end of the ride, both eyes green
export function stretchFig() {
  const body = [[-214, -206], [-120, -186], [-20, -84], [70, 26], [170, 80, 1], [250, 210, 1], [160, 268], [50, 252], [-40, 170], [-110, 70], [-190, 60], [-290, 20], [-318, -90], [-290, -176]];
  // planted and nearly straight, pushing the hips up
  const hB = [[-306, -70], [-298, 20], [-268, 100], [-250, 170, 1], [-220, 226]], hF = [[-88, 0], [-88, 70], [-102, 128], [-142, 170], [-162, 206], [-168, 232]], nearH = leg(hF, hB, [-188, 256]);
  const kB = [[-310, -100], [-336, 0], [-352, 90], [-362, 170, 1], [-346, 226]], kF = [[-190, 10], [-226, 96], [-278, 166], [-292, 230]], farH = leg(kF, kB, [-316, 256]);
  const farF = leg([[150, 130], [260, 206], [390, 222], [470, 222]], [[90, 230], [250, 266], [390, 270], [468, 276]], [474, 248, 0, 'reach']), nearF = leg([[130, 160], [190, 216], [300, 246], [398, 250]], [[30, 220], [110, 278], [220, 304], [396, 304]], [404, 276, 0, 'reach']), claws = l => { const [a, b] = l.toes.map(t => t[2]); return [[a[0] - 4, a[1] - 8], [b[0], b[1] - 9], [b[0] + 19, b[1] - 18]].map(([x, y]) => shape([[x, y - 6, 1], [x + 22, y + 7, 1], [x - 2, y + 6, 1]], BK)).join(''); };
  return tail([[-286, -150, 46], [-368, -250, 44], [-352, -366, 40], [-250, -424, 36], [-150, -396, 30], [-112, -320, 0]]) + black(farH, [inset(kB.slice(1), -9), 6]) + claws(farF) + white(farF, `<rect x="100" y="100" width="500" height="240" fill="url(#eTone2)"/>`, 9) +
    shape(body, WH) + clip(body, shape([[-420, -300, 1], [-60, -240, 1], [-30, -130, 1], [-62, -90, 1], [0, -56, 1], [-30, -14, 1], [30, 26, 1], [-14, 60, 1], [34, 104, 1], [-20, 130, 1], [10, 190, 1], [-60, 220, 1], [-420, 200, 1]], BK) + shape([[0, 200, 1], [90, 190, 1], [150, 216, 1], [260, 180, 1], [260, 300, 1], [0, 300, 1]], 'url(#eTone)')) + nib([[-14, -78], [70, 26], [160, 80]], 11) + nib([[-10, 200], [50, 252], [130, 268]], 11) + nib([[-14, 196], [-40, 170], [-110, 70], [-190, 60], [-290, 20], [-318, -90], [-290, -176], [-214, -206]], 5, { ends: [.5, .5] }) + wh([[-306, -60], [-306, -110], [-280, -168], [-210, -194], [-122, -172], [-60, -112]], 7) +
    black(nearH, [inset(hB, -10)], [[[-150, -92], [-116, -36], [-108, 40], [-128, 104]], 6]) + claws(nearF) + white(nearF, shape([[60, 244, 1], [200, 268, 1], [340, 286, 1], [500, 286, 1], [500, 340, 1], [60, 340, 1]], 'url(#eTone2)')) + hatch([40, 40, 44, 2.2], [120, 110], 6, 6) + ecollar(206, 124, 168, 22) + g('translate(262 66) rotate(9) scale(.76)', ehead({ eyes: ['go', 'open'], look: 6, capRot: -12 }));
}
export function complete() {
  const W = 1200, H = 1000; return ground(W, H, GO) + speed(330, 380, 46, 470, 1300, 30, WH, 8) + slash(420, 800, 1290, 500, 440, BK, 11) + slash(-60, 910, 1260, 880, 96, BK, 6) + splat(14, W, H, BK, 63) + ink([[-20, 866], [500, 858], [1220, 846]], 12, WH, { ends: [.4, 0], belly: .3 }) + g('translate(560 560) scale(1.02)', stretchFig());
}
// flat out in the air, for the year card
export function leapFig() {
  const body = [[240, -110, 1], [140, -112], [10, -60], [-110, -40], [-220, -48], [-300, 0], [-300, 66], [-220, 96], [-90, 72], [40, 52], [170, 40], [260, -10]];
  // everything at full reach: thigh, knee, hock and toes in one line behind, shoulder to paw in one line in front
  const hB = [[-296, 0], [-322, 48], [-368, 78], [-436, 90, 1], [-482, 105]], hF = [[-70, 60], [-170, 116], [-268, 146], [-360, 152], [-478, 166]], nearH = leg(hF, hB, [-494, 138, 176, 'reach']);
  const kB = [[-240, -30], [-340, -12], [-420, -4], [-482, -6, 1], [-528, 5]], kF = [[-240, 80], [-340, 70], [-430, 58], [-526, 62]], farH = leg(kF, kB, [-540, 36, 182, 'reach']);
  const farF = leg([[180, -70], [300, -56], [430, -66]], [[180, 40], [300, 4], [430, -12]], [446, -38, -10, 'reach']), nearF = leg([[230, -20], [300, 22], [400, 32]], [[86, 40], [140, 94], [178, 96], [280, 82], [396, 86]], [410, 60, 2, 'reach']);  return tail([[-280, 10, 44], [-380, -50, 42], [-490, -60, 36], [-590, -110, 28], [-650, -190, 0]]) + black(farH, [inset(kB.slice(0, 4), -14), 6]) + white(farF, `<rect x="60" y="-160" width="500" height="200" fill="url(#eTone2)"/>`, 9) + shape(body, WH) + clip(body, shape([[-400, -140, 1], ...jag(t => -20 - 20 * t, -130, 110, 18, 8), [-400, 160, 1]], BK) + shape([[-50, 40, 1], [60, 20, 1], [150, 6, 1], [280, -20, 1], [280, 90, 1], [-50, 100, 1]], 'url(#eTone)')) + nib([[-20, -52], [60, -84], [140, -112], [230, -112]], 11) + nib([[-40, 64], [40, 52], [170, 40]], 10) + nib([[-220, -48], [-300, 0], [-300, 66], [-220, 96], [-100, 74]], 5, { ends: [0, .5] }) + wh([[-292, 40], [-292, 4], [-216, -36], [-110, -28], [-50, -34]], 7) +
    black(nearH, [inset(hB.slice(0, 4), -14)], [[[-140, 2], [-116, 44], [-142, 92]], 6]) + white(nearF, '') + hatch([70, -66, 36, 1.4], [160, -84], 6, 6) + ecollar(262, -58, 160, -16) + g('translate(316 -168) rotate(2) scale(.72)', ehead({ eyes: 'open', look: 8, capRot: -14 }));
}
export const FINAL = [
  ['pose-welcome', [1200, 1000], welcome], ['pose-ticket', [1000, 1000], teeth], ['pose-loading', [1200, 1000], loading], ['pose-empty', size.nap, nap], ['pose-complete', [1200, 1000], complete],
  ['cat-line', [-620, -666, 1220, 690], () => g('translate(-10 -330)', roofFig()) + inkTrain(0, 0)], ['cat-year', [-680, -400, 1240, 610], leapFig], ['cat-pass', [-300, -310, 600, 520], () => ehead({ look: 0 })],
  ['ink-ticket', [-40, 60, 1290, 640], () => slash(-40, 560, 1320, 90, 330, BK, 11)], ['ink-line', [-40, 0, 1290, 222], () => slash(-20, 170, 1320, 74, 132, BK, 11).replace(/<circle[^>]*>/g, '')],
];

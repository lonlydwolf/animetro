// BD · Paper Lantern 行灯 — the fold and the glow: Kodama is a folded paper lamp with the last train's light inside her
import { d, shape, ink, clip, g, r, rnd, paw, st, pg, box, rad } from './ink2.mjs';
export const DK = '#10262c', SU = '#2a1410', HOTW = '#fff8dc', IDG = '#17424b';
const G = ['#fffbe6', '#ffeeb4', '#ffd27a', '#ffae55', '#ee7f3c', '#b9502c', '#7c3327'];
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const at = t => { const a = Math.max(0, Math.min(G.length - 1, t)), i = Math.floor(a), A = hx(G[i]), B = hx(G[Math.min(G.length - 1, i + 1)]); return `rgb(${A.map((v, k) => Math.round(v + (B[k] - v) * (a - i))).join(',')})`; };
let n = 0, used = []; export const flush = () => { const o = used.join(''); used = []; return o; };
export const defs = () => `<filter id="hb" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="46"/></filter><filter id="hs" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="14"/></filter><radialGradient id="halo"><stop offset="0" stop-color="#ffc56a" stop-opacity=".75"/><stop offset=".45" stop-color="#ff9a45" stop-opacity=".26"/><stop offset="1" stop-color="#ff8a35" stop-opacity="0"/></radialGradient>`;
// one lit panel. c = where the lamp is behind it [x, y, reach]; k = how many layers of paper the light has to cross
export function lit(k, pts, c, o = {}) {
  const i = `g${++n}`; used.push(`<radialGradient id="${i}" gradientUnits="userSpaceOnUse" cx="${c[0]}" cy="${c[1]}" r="${c[2]}"><stop offset="0" stop-color="${at(k)}"/><stop offset=".3" stop-color="${at(k + .8)}"/><stop offset=".65" stop-color="${at(k + 1.8)}"/><stop offset="1" stop-color="${at(k + 3)}"/></radialGradient>`);
  return `<path d="${pg(pts)}" fill="url(#${i})" stroke="url(#${i})" stroke-width="1.6" stroke-linejoin="round"/>` + (o.crease === 0 ? '' : crease([pts[0], pts[1]]));
}
export const crease = (p, w = 3.2, a = .85) => `<path d="${pg(p, false)}" fill="none" stroke="#fff6d2" stroke-opacity="${a}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
// a doubled edge, where the sheet folds back on itself, reads as a darker band
export const lap = (p, a = .22) => `<path d="${pg(p)}" fill="#8a2f12" opacity="${a}"/>`;
const m = p => p.map(([x, y]) => [-x, y]);
export const halo = (x, y, R) => `<circle cx="${x}" cy="${y}" r="${R}" fill="url(#halo)"/>`;
export function cap(x = 0, y = 0, rot = -6, s = 1) { // the one unlit thing: dark paper, with lamplight leaking round its band
  const f = (c, p) => `<path d="${pg(p)}" fill="${c}" stroke="${c}" stroke-width="1.5" stroke-linejoin="round"/>`;
  return g(`translate(${x} ${y}) rotate(${rot} 0 -140) scale(${s})`, f('#1d4a55', [[-104, -140], [-134, -196], [-50, -236], [-28, -156]]), f('#2b6472', [[-50, -236], [56, -240], [32, -156], [-28, -156]]), f('#143a44', [[56, -240], [136, -194], [104, -140], [32, -156]]), f('#0e2c34', [[-134, -196], [-50, -236], [56, -240], [136, -194], [0, -212]]),
    f('#ffcf73', [[-106, -146], [0, -164], [106, -146], [104, -118], [0, -134], [-104, -118]]), f('#123640', [[-108, -122], [0, -138], [0, -84], [-86, -78], [-128, -94]]), f('#0b252c', [[0, -138], [108, -122], [128, -94], [86, -78], [0, -84]]), crease([[-120, -99], [-86, -86], [0, -92], [86, -86], [120, -99]], 3, .5),
    `<path d="${pg([[0, -204], [17, -187], [0, -170], [-17, -187]])}" fill="#ffe6a0"/><path d="${pg([[0, -204], [17, -187], [0, -170]])}" fill="#ffae55"/>`);
}
export function head({ eyes = 'open', look = 0, noCap = false, lamp = [0, 70, 270], dim = 0 } = {}) {
  const k = dim, L = lamp, two = (t, p) => lit(t + k, p, L) + lit(t + k + .25, m(p), L);
  const hexa = [[-184, -40], [-196, 60], [-128, 138], [0, 168], [128, 138], [196, 60], [184, -40], [64, -130], [-64, -130]];
  const eye = q => { const c = 86 * q, f = p => p.map(([x, y, z]) => [c + x * q, y, z]);
    if (eyes === 'shut') return ink(f([[-44, 6], [-4, 32], [42, 12]]), 15, SU, { ends: [.3, .2] });
    if (eyes === 'half') return shape(f([[-44, 6, 1], [0, -2], [46, -2, 1], [34, 28], [2, 38], [-30, 30]]), SU) + clip(f([[-44, 6, 1], [0, -2], [46, -2, 1], [34, 28], [2, 38], [-30, 30]]), `<ellipse cx="${c + look}" cy="8" rx="27" ry="30" fill="${HOTW}"/><ellipse cx="${c + look}" cy="8" rx="10" ry="26" fill="${SU}"/>`) + ink(f([[-54, 10], [0, -8], [58, -6]]), 14, SU, { ends: [0, 0] });
    const s = f([[-46, 12, 1], [-26, -28], [14, -38], [48, -14, 1], [40, 26], [4, 44], [-32, 36]]); return shape(s, SU) + clip(s, `<ellipse cx="${c + look}" cy="4" rx="33" ry="36" fill="${HOTW}"/><ellipse cx="${c + look}" cy="15" rx="26" ry="20" fill="#ffd06a"/><ellipse cx="${c + look}" cy="4" rx="11" ry="29" fill="${SU}"/>`) + `<circle cx="${c + look - 13}" cy="-10" r="8" fill="#fff"/>`; };
  return two(1.6, [[-64, -130], [-160, -262], [-184, -40]]) + lit(2.9 + k, [[-82, -122], [-150, -216], [-166, -72]], L, { crease: 0 }) + lit(3.2 + k, m([[-82, -122], [-150, -216], [-166, -72]]), L, { crease: 0 }) +
    lit(.7 + k, [[-64, -130], [64, -130], [0, -30]], L) + two(.55, [[-64, -130], [0, -30], [-184, -40]]) + two(.15, [[-184, -40], [0, -30], [0, 60], [-196, 60]]) + two(.45, [[-196, 60], [0, 60], [-128, 138]]) + two(.0, [[0, 60], [-128, 138], [0, 168]]) +
    lap([[-196, 60], [-128, 138], [0, 168], [0, 152], [-120, 122], [-180, 56]]) + lap(m([[-196, 60], [-128, 138], [0, 168], [0, 152], [-120, 122], [-180, 56]]), .3) + lap([[-184, -40], [-64, -130], [-58, -116], [-168, -34]], .16) + lap(m([[-184, -40], [-64, -130], [-58, -116], [-168, -34]]), .22) +
    crease([[-196, 60], [-60, 60]], 2.4, .5) + crease([[196, 60], [60, 60]], 2.4, .4) + eye(-1) + eye(1) + `<path d="${pg([[-15, 58], [15, 58], [0, 74]])}" fill="#d8472b"/>` + ink([[0, 72], [-8, 92], [-34, 88]], 8, SU, { ends: [.7, .2] }) + ink([[0, 72], [8, 92], [34, 88]], 8, SU, { ends: [.7, .2] }) +
    [1, -1].map(q => ink([[126 * q, 72], [232 * q, 54]], 4.5, '#ffe2a6', { ends: [1, 0], belly: .1 }) + ink([[122 * q, 88], [226 * q, 98]], 4.5, '#ffe2a6', { ends: [1, 0], belly: .1 })).join('') + (noCap ? '' : cap());
}
export const headT = () => `<rect width="1000" height="1000" fill="${DK}"/>` + halo(500, 600, 640) + g('translate(500 560) scale(1.7)', head());

// ---- lantern bodies ----
// an upright concertina: bands of folded paper, each with a ridge and a valley, three faces wide
export function stack(x, y0, y1, N, wf, L, o = {}) {
  const K = N * 2, row = k => { const t = k / K, w = wf(t) * (k % 2 ? 1 : o.pinch || .88), y = y0 + (y1 - y0) * t, b = w * (o.bow ?? .1); return [[x - w, y - b * .5], [x - w * .44, y + b], [x + w * .44, y + b], [x + w, y - b * .5]]; }; let s = '';
  for (let k = 0; k < K; k++) { const a = row(k), b = row(k + 1), up = k % 2 === 0; for (const i of [0, 2, 1]) s += lit((up ? .1 : 1.15) + [.75, 0, .95][i] + (o.dim || 0), [a[i], a[i + 1], b[i + 1], b[i]], L, { crease: 0 }); if (!up || k === 0) s += ''; else s += crease(b, 2.6, .75); if (!up) s += `<path d="${pg(b, false)}" fill="none" stroke="#7c2d14" stroke-opacity=".45" stroke-width="3"/>`; }
  return s;
}
// the same fold following a curve
export function bellow(sp, wf, L, o = {}) {
  const n = sp.length, nr = j => { const a = sp[Math.max(0, j - 1)], b = sp[Math.min(n - 1, j + 1)], q = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / q, (b[0] - a[0]) / q]; }, row = i => { const v = nr(i), w = wf(i / (n - 1)) * (i % 2 ? 1 : o.pinch || .86), c = sp[i], z = o.ridge ?? -.15; return [[c[0] - v[0] * w, c[1] - v[1] * w], [c[0] + v[0] * w * z, c[1] + v[1] * w * z], [c[0] + v[0] * w, c[1] + v[1] * w]]; }; let s = '';
  for (let i = 0; i < n - 1; i++) { const a = row(i), b = row(i + 1), up = i % 2 === 0; s += lit((up ? .2 : 1.2) + (o.dim || 0), [a[0], b[0], b[1], a[1]], L, { crease: 0 }) + lit((up ? 1 : 2) + (o.dim || 0), [a[1], b[1], b[2], a[2]], L, { crease: 0 }); if (up) s += crease(b, 2.4, .7); else s += `<path d="${pg(b, false)}" fill="none" stroke="#7c2d14" stroke-opacity=".4" stroke-width="2.6"/>`; }
  return s;
}
export const arc = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
export const foot = (x, y, w, L, k = .8) => lit(k, [[x - w / 2, y], [x - w * .42, y - w * .3], [x - w * .1, y - w * .42], [x, y]], L) + lit(k + .8, [[x - w * .1, y - w * .42], [x + w * .34, y - w * .34], [x + w / 2, y], [x, y]], L) + `<path d="M${x - w * .14} ${y - 3}V${r(y - w * .17)}M${x + w * .16} ${y - 3}V${r(y - w * .17)}" stroke="${SU}" stroke-width="5" stroke-linecap="round"/>`;
const tip = (a, b, w, L) => { const q = Math.hypot(a[0] - b[0], a[1] - b[1]), u = [(a[0] - b[0]) / q, (a[1] - b[1]) / q], v = [-u[1], u[0]], P = (k, l) => [a[0] + v[0] * k + u[0] * l, a[1] + v[1] * k + u[1] * l]; return lit(1, [P(w, 0), P(w * 1.2, w * 1.1), P(0, w * 2.6), P(0, 0)], L) + lit(2.2, [P(-w, 0), P(-w * 1.2, w * 1.1), P(0, w * 2.6), P(0, 0)], L); };
export const bell = (x, y, s = 1) => g(`translate(${x} ${y}) scale(${s})`, Array.from({ length: 9 }, (_, i) => { const X = (i - 4) * 19, Y = -Math.pow(i - 4, 2) * 1.5; return `<path d="${pg([[X - 12, Y + 9], [X - 3, Y - 12], [X + 12, Y - 9], [X + 3, Y + 12]])}" fill="${i % 2 ? '#e9f3ec' : '#a9c4bd'}"/>`; }).join(''), `<path d="${pg([[-24, 26], [-17, 10], [0, 3], [17, 10], [24, 26], [17, 44], [0, 51], [-17, 44]])}" fill="#ffd45e" stroke="${SU}" stroke-width="5"/><path d="M-23 28H23M0 30V46" stroke="${SU}" stroke-width="5"/>`, paw(-2, 17, .28, '#7a3a10', -8));
export const pool = (x, y, w, h = 34, a = .55) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="#ffb765" opacity="${a}" filter="url(#hs)"/><ellipse cx="${x}" cy="${y}" rx="${w * .62}" ry="${h * .5}" fill="#ffe3a8" opacity="${a * .8}" filter="url(#hs)"/>`;
const wSit = t => 92 + 112 * Math.pow(Math.sin(Math.PI * Math.min(1, t * .62 + .08)), 1.6);
export function riseFig() {
  const L = [0, 380, 330], T = arc(186, 414, 138, 138, 128, -58, 14);
  return halo(0, 230, 390) + pool(20, 574, 330) + bellow(T, t => 34 - 8 * t, [150, 480, 360], { dim: .4 }) + tip(T[14], T[13], 25, [150, 480, 420]) + stack(0, 136, 560, 7, wSit, L) + foot(-72, 574, 116, [-40, 520, 220]) + foot(72, 574, 116, [40, 520, 220], 1) + g('translate(0 0)', head({ lamp: [0, 110, 300] })) + bell(0, 162);
}
export const rise = () => g('translate(480 330)', riseFig());
export function unfoldFig() { // flat for the post, open for the night
  const one = (h, s, eyes, w, N, y) => { const top = y - h; return pool(0, y + 6, w * 1.4, 22, .45) + stack(0, top, y, N, t => w * (.9 + .2 * Math.sin(Math.PI * t)), [0, (top + y) / 2, Math.max(150, h * .9)], { bow: .12, pinch: .9, dim: s }) + foot(-w * .45, y + 12, 74, [0, y, 200], 1 + s) + foot(w * .45, y + 12, 74, [0, y, 200], 1.3 + s) + g(`translate(0 ${top - 74}) scale(.6)`, head({ eyes, dim: s, lamp: [0, 110, 280] })); };
  const tk = halo(0, 360, 150) + pool(0, 440, 150, 20, .4) + g('translate(0 352) rotate(-5)', lit(1.2, [[-118, -66], [0, -66], [0, 66], [-118, 66]], [0, 0, 170]) + lit(1.8, [[0, -66], [118, -66], [118, 66], [0, 66]], [0, 0, 170]) + `<path d="M-80 4H80" stroke="${SU}" stroke-width="8"/>` + [-80, -40, 0, 40, 80].map(x => `<circle cx="${x}" cy="4" r="9" fill="#fffdf0" stroke="${SU}" stroke-width="4"/>`).join('') + `<text x="-98" y="50" font-family="DotGothic16" font-size="19" fill="${SU}">K.D.A.</text><text x="98" y="50" text-anchor="end" font-family="Zen Kaku Gothic New" font-weight="900" font-size="19" fill="#a8321a">子</text>`);
  return g('translate(170 0)', tk) + g('translate(330 0)', g('translate(200 0)', halo(0, 330, 176), one(46, 1.3, 'shut', 134, 3, 430)) + g('translate(620 0)', halo(0, 270, 236), one(140, .55, 'half', 122, 4, 430)) + g('translate(1060 0)', halo(0, 200, 205), one(262, 0, 'open', 112, 6, 430))) + [[330, 420], [700, 420], [1150, 420]].map(([x, y]) => `<path d="${pg([[x, y - 34], [x + 46, y - 12], [x, y + 10], [x + 12, y - 12]])}" fill="#ffc56a"/>`).join('');
}
export const unfold = () => g('translate(0 130)', unfoldFig());
const leg = (hip, knee, end, w, L, k) => { const seg = (a, b, w0, w1, q) => { const D = Math.hypot(b[0] - a[0], b[1] - a[1]), v = [-(b[1] - a[1]) / D, (b[0] - a[0]) / D]; return lit(k + q, [[a[0] - v[0] * w0, a[1] - v[1] * w0], [b[0] - v[0] * w1, b[1] - v[1] * w1], b, a], L) + lit(k + q + .8, [[a[0] + v[0] * w0, a[1] + v[1] * w0], [b[0] + v[0] * w1, b[1] + v[1] * w1], b, a], L, { crease: 0 }); }; return seg(hip, knee, w, w * .62, 0) + seg(knee, end, w * .62, w * .44, .5); };
export function strollFig() { // last one along the platform, carrying the tail lamp home
  const L = [40, 10, 420], S = Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [-250 + 470 * t, 6 - 22 * Math.sin(Math.PI * t) - 26 * t]; }), T = [...arc(-262, -150, 58, 150, 80, 178, 8), ...arc(-372, -150, 52, 74, 0, -150, 8).slice(1)];
  return halo(20, -10, 350) + pool(0, 292, 420, 28) + leg([-196, 60], [-272, 150], [-226, 262], 46, L, 2.4) + foot(-214, 290, 84, L, 2.6) + leg([170, 60], [146, 160], [92, 262], 36, L, 2.4) + foot(106, 290, 80, L, 2.6) +
    bellow(T, t => 30 - 9 * t, [-250, -60, 330], { dim: .3 }) + bellow(S, t => 98 - 14 * t + 12 * Math.sin(Math.PI * t), L) + leg([-190, 40], [-160, 158], [-222 + 100, 262], 56, L, .7) + foot(-106, 290, 92, L, .9) + leg([188, 40], [226, 150], [262, 226], 42, L, .5) + g('rotate(-24 286 252)', foot(288, 262, 84, L, .8)) +
    // the tail lamp
    `<path d="M-418 -186V-134" stroke="#8fb3ab" stroke-width="7"/>` + halo(-418, -86, 180) + lit(-.4, [[-460, -124], [-418, -110], [-418, -30], [-454, -44]], [-418, -70, 120]) + lit(.5, [[-418, -110], [-376, -124], [-382, -44], [-418, -30]], [-418, -70, 120]) + `<path d="${pg([[-468, -126], [-418, -148], [-368, -126], [-418, -106]])}" fill="#1d4a55"/><path d="${pg([[-458, -42], [-418, -28], [-378, -42], [-418, -20]])}" fill="#1d4a55"/>` +
    g('translate(290 -98) rotate(4) scale(.8)', head({ look: 9, lamp: [-10, 80, 280] })) + g('translate(0 0)', bell(262, 34, .8));
}
// the long cat for a watch order: her ends are drawn here, the card draws the lit bays between them
export function longEnds() {
  const L = [40, 10, 420], T = [...arc(-262, -150, 58, 150, 80, 178, 8), ...arc(-372, -150, 52, 74, 0, -150, 8).slice(1)];
  const back = leg([-196, 60], [-272, 150], [-226, 262], 46, L, 2.4) + foot(-214, 290, 84, L, 2.6) + bellow(T, t => 30 - 9 * t, [-250, -60, 330], { dim: .3 }) + leg([-190, 40], [-160, 158], [-122, 262], 56, L, .7) + foot(-106, 290, 92, L, .9) +
    `<path d="M-418 -186V-134" stroke="#8fb3ab" stroke-width="7"/>` + halo(-418, -86, 190) + lit(-.4, [[-460, -124], [-418, -110], [-418, -30], [-454, -44]], [-418, -70, 120]) + lit(.5, [[-418, -110], [-376, -124], [-382, -44], [-418, -30]], [-418, -70, 120]) + `<path d="${pg([[-468, -126], [-418, -148], [-368, -126], [-418, -106]])}" fill="#1d4a55"/><path d="${pg([[-458, -42], [-418, -28], [-378, -42], [-418, -20]])}" fill="#1d4a55"/>`;
  const front = leg([170, 60], [146, 160], [92, 262], 36, L, 2.4) + foot(106, 290, 80, L, 2.6) + leg([188, 40], [226, 150], [262, 226], 42, L, .5) + g('rotate(-24 286 252)', foot(288, 262, 84, L, .8));
  return [back, front, () => g('translate(290 -98) rotate(4) scale(.8)', head({ look: 9, lamp: [-10, 80, 280] })) + bell(262, 34, .8)];
}
export const stroll = () => g('translate(600 400)', strollFig());
export function curlFig() { // round again: the loop line
  const R = 250, S = arc(0, 0, R, R, -58, 214, 34), L = [0, 0, 560];
  return halo(0, 0, 355) + bellow(S.slice().reverse(), t => 30 + 62 * Math.pow(Math.sin(Math.PI * Math.min(1, .12 + t * .62)), .8), L, { ridge: .1 }) + tip(S[34], S[33], 30, L) + g(`translate(${S[0][0] - 16} ${S[0][1] - 14}) rotate(14) scale(.84)`, head({ look: -8, lamp: [-20, 60, 290] }));
}
export const curl = () => g('translate(460 540)', curlFig());
export function dimFig() { // folded down for the night, one ember left
  const L = [40, 70, 340];
  return halo(0, 20, 218) + pool(0, 168, 330, 24, .3) + stack(40, -40, 150, 4, t => 210 + 60 * Math.sin(Math.PI * (t * .7 + .15)), L, { dim: 1.5, bow: .07, pinch: .93 }) + bellow(arc(60, 60, 330, 96, 28, 142, 16).reverse(), t => 26 + 10 * t, L, { dim: 1.7 }) + g('translate(-150 20) rotate(-7) scale(.88)', head({ eyes: 'shut', noCap: true, dim: 1.25, lamp: [60, 90, 330] }), cap(-2, 36, -10));
}
export const dimmed = () => g('translate(570 400)', dimFig());
export const size = { rise: [1000, 960], unfold: [1600, 640], stroll: [1200, 740], curl: [960, 900], dimmed: [1140, 640] };
export const all = ['rise', 'unfold', 'stroll', 'curl', 'dimmed'];

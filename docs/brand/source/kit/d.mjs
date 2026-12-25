// D · Night Network — after the last train the map stays lit, and it turns out to be a cat
import { r, g, rnd } from './ink.mjs';
export const BK = '#05070f', BODY = '#0c1128', RIM = '#33407c', Y = '#ffd23f', O = '#ff8a1f', C = '#19c3ff', G = '#22d67a', R = '#ff3b4a', V = '#a98bff', WARM = '#ffe9a8';
export const defs = `<filter id="dGlow" filterUnits="userSpaceOnUse" x="-1200" y="-1200" width="3600" height="3600"><feGaussianBlur stdDeviation="24"/></filter><filter id="dGlow2" filterUnits="userSpaceOnUse" x="-1200" y="-1200" width="3600" height="3600"><feGaussianBlur stdDeviation="8"/></filter><linearGradient id="dBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2450"/><stop offset=".55" stop-color="#0f1531"/><stop offset="1" stop-color="#080b1b"/></linearGradient><linearGradient id="dHead" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a2350"/><stop offset="1" stop-color="#0c1129"/></linearGradient>`;
export function ln(pts, R = 34, closed = false) { // polyline with rounded turns, the way a map turns
  const n = pts.length; let s = '';
  const cut = (a, b, k) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = Math.min(k, L / 2); return [a[0] + (b[0] - a[0]) / L * t, a[1] + (b[1] - a[1]) / L * t]; };
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], q = p[2] ?? R;
    if (!closed && (i === 0 || i === n - 1)) { s += `${i ? 'L' : 'M'}${r(p[0])} ${r(p[1])}`; continue; }
    const A = cut(p, a, q), B = cut(p, b, q);
    s += `${s ? 'L' : 'M'}${r(A[0])} ${r(A[1])}Q${r(p[0])} ${r(p[1])} ${r(B[0])} ${r(B[1])}`;
  }
  return s + (closed ? 'Z' : '');
}
export const st = (p, w, c, x = '') => `<path d="${p}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
// a lit line: wide faint halo, tight halo, colour, white-hot core (stacked strokes, so canvas can do the same)
export const lit = (p, c, w = 13, k = 1) => st(p, w * 2.6, c, `opacity="${.5 * k}" filter="url(#dGlow)"`) + st(p, w * 1.7, c, `opacity="${.55 * k}" filter="url(#dGlow2)"`) + st(p, w, c) + st(p, w * .34, '#fff', 'opacity=".88"');
export const stn = (x, y, c, q = 12) => `<circle cx="${x}" cy="${y}" r="${q * 1.7}" fill="${c}" opacity=".6" filter="url(#dGlow2)"/><circle cx="${x}" cy="${y}" r="${q}" fill="#fff" stroke="${c}" stroke-width="${q * .62}"/>`;
const mass = (p, fill = 'url(#dBody)') => `<path d="${p}" fill="${fill}" stroke="${BK}" stroke-width="20" stroke-linejoin="round" paint-order="stroke"/><path d="${p}" fill="none" stroke="${RIM}" stroke-width="4" stroke-linejoin="round"/>`;
const limb = (pts, w, q = 60, fill = '#141b3e') => { const p = ln(pts, q); return st(p, w + 24, BK) + st(p, w + 6, RIM) + st(p, w, fill); };
const foot = (x, y, w = 104, f = '#141b3e') => `<rect x="${x - w / 2}" y="${y - 28}" width="${w}" height="56" rx="28" fill="${f}" stroke="${RIM}" stroke-width="4"/>` + st(`M${x - 13} ${y + 8}V${y + 24}M${x + 13} ${y + 8}V${y + 24}`, 4, RIM);
export const HEAD = [[-176, -40, 40], [-176, -232, 12], [-84, -140, 26], [84, -140, 26], [176, -232, 12], [176, 48, 60], [92, 132, 60], [-92, 132, 60], [-176, 48, 60]];
export function dhead({ eyes = 'open', look = 0, noCap = false, col = Y } = {}) {
  const out = ln(HEAD, 40, true), W = 13;
  const eye = m => {
    const x = -80 * m;
    if (eyes === 'shut') return lit(ln([[x - 38, 12], [x - 20, 30], [x + 20, 30], [x + 38, 12]], 18), WARM, 8, .7);
    // a pair of carriage windows with someone still aboard: lit pane, dark slit
    const p = ln([[x - 34 * m, -34, 10], [x + 8 * m, -34, 14], [x + 34 * m, -8, 12], [x + 34 * m, 48, 26], [x - 34 * m, 48, 26]], 12, true);
    return `<path d="${p}" fill="${WARM}" opacity=".5" stroke="${WARM}" stroke-width="16" stroke-linejoin="round" filter="url(#dGlow)"/><path d="${p}" fill="${WARM}"/><path d="${ln([[x - 34 * m, 10, 4], [x + 34 * m, 10, 4], [x + 34 * m, 48, 26], [x - 34 * m, 48, 26]], 12, true)}" fill="${Y}"/><rect x="${x - 9 + look}" y="-27" width="18" height="68" rx="9" fill="${BK}"/><rect x="${x - 23 + look * .6}" y="-24" width="11" height="18" rx="5" fill="#fff"/>`;
  };
  return `<path d="${out}" fill="${BK}" stroke="${BK}" stroke-width="46" stroke-linejoin="round"/><path d="${out}" fill="url(#dHead)"/>` +
    [1, -1].map(m => `<path d="${ln([[-148 * m, -82, 8], [-148 * m, -166, 8], [-96 * m, -114, 8], [-104 * m, -82, 8]], 8, true)}" fill="${O}" opacity=".9"/>`).join('') +
    lit(out, col, W) + eye(1) + eye(-1) + `<path d="M-13 70H13L0 83Z" fill="${O}" stroke="${O}" stroke-width="7" stroke-linejoin="round"/>` + st(ln([[-30, 92], [-18, 104], [-12, 104], [0, 92], [12, 104], [18, 104], [30, 92]], 10), 6, WARM) +
    [1, -1].map(m => st(`M${-140 * m} 64H${-232 * m}M${-134 * m} 86L${-216 * m} ${86}`, 4, '#7684c4')).join('') + (noCap ? '' : dcap());
}
export function dcap(x = 0, y = 0, rot = -7) {
  const crown = ln([[-100, -128], [-136, -164, 30], [-136, -202, 30], [-102, -236, 30], [102, -236, 30], [136, -202, 30], [136, -164, 30], [100, -128]], 16, true), vis = ln([[-116, -124, 12], [116, -124, 12], [116, -98, 24], [94, -76, 20], [-94, -76, 20], [-116, -98, 24]], 14, true);
  return g(`translate(${x} ${y}) rotate(${rot} 0 -140)`, `<path d="${crown}" fill="#1c2658" stroke="${BK}" stroke-width="22" paint-order="stroke"/><path d="${crown}" fill="none" stroke="#4d5db0" stroke-width="4"/>`, st('M-96 -142H96', 26, BK), lit('M-90 -142H90', C, 10, .8), `<path d="${vis}" fill="${BK}" stroke="#4d5db0" stroke-width="4"/>`, st('M-74 -101H-10', 6, '#6f80d8'), stn(0, -182, Y, 15) + `<circle cy="-182" r="6" fill="${BK}"/>`);
}
// her ticket is dark card with the ride punched out of it, so the light comes through
export const dticket = (x, y, rot, big = true) => g(`translate(${x} ${y}) rotate(${rot})`, `<path d="M-96 -58H96V-15A15 15 0 0 1 96 15V58H-96V15A15 15 0 0 1 -96 -15Z" fill="${WARM}" opacity=".5" filter="url(#dGlow)"/><path d="M-96 -58H96V-15A15 15 0 0 0 96 15V58H-96V15A15 15 0 0 0 -96 -15Z" fill="#fdf3d6"/><rect x="-96" y="-58" width="192" height="17" fill="${Y}"/>` + st('M-62 0H62', 9, BK) + [-62, -20, 22, 62].map((a, i) => `<circle cx="${a}" cy="0" r="9" fill="${i === 3 ? BK : '#fdf3d6'}" stroke="${BK}" stroke-width="6"/>`).join('') + (big ? `<text x="-78" y="44" font-family="DotGothic16" font-size="18" fill="${BK}">K.D.A.</text><text x="78" y="44" text-anchor="end" font-family="Zen Maru Gothic" font-weight="900" font-size="18" fill="#d1361f">子</text>` : ''));
const chestX = (x, y) => `<circle cx="${x}" cy="${y}" r="40" fill="#fff" opacity=".5" filter="url(#dGlow)"/><rect x="${x - 34}" y="${y - 19}" width="68" height="38" rx="19" fill="#fff" stroke="${BK}" stroke-width="8"/><g transform="translate(${x} ${y + 1}) scale(.5)" fill="${BK}"><path d="M0 -2C7 -2 13 5 13 11C13 17 7 17 0 14C-7 17 -13 17 -13 11C-13 5 -7 -2 0 -2Z"/><ellipse cx="-14" cy="-5" rx="4.6" ry="6.4"/><ellipse cx="-5.4" cy="-13" rx="4.8" ry="7"/><ellipse cx="5.4" cy="-13" rx="4.8" ry="7"/><ellipse cx="14" cy="-5" rx="4.6" ry="6.4"/></g>`;
export function beckonFig() {
  const body = ln([[-92, 110], [-92, 236, 60], [-176, 340, 70], [-176, 592, 70], [176, 592, 70], [176, 340, 70], [92, 236, 60], [92, 110]], 40, true);
  const tail = [[-120, 560], [-268, 560, 80], [-344, 484, 70], [-344, 372, 60], [-282, 310, 60], [-282, 208]], arm = [[58, 236], [58, 262, 40], [108, 316, 50], [196, 316, 70], [256, 256, 60], [256, 104]];
  return limb(tail, 58, 60, '#10163a') + limb(arm, 76, 50) + mass(body) + st('M-102 420V548M-6 420V548', 4, RIM) + foot(-56, 564) + foot(92, 564, 112) + st(ln([[58, 540], [58, 470, 40], [98, 430, 40], [150, 430]], 40), 4, RIM) +
    // legs are branch lines, each its own colour, all running from the interchange on her chest
    lit(ln([[0, 226], [-54, 280, 40], [-54, 548]], 40), C, 11, .8) + stn(-54, 400, C, 9) + stn(-54, 548, C, 11) + lit(ln([[0, 226], [54, 280, 40], [54, 356, 50], [120, 422, 40], [120, 520, 20], [96, 548]], 40), G, 11, .8) + stn(120, 470, G, 9) + stn(96, 548, G, 11) +
    lit(ln([[-282, 208], [-282, 310, 60], [-344, 372, 60], [-344, 484, 70], [-268, 560, 80], [-172, 560, 60], [-136, 524, 60], [-136, 372, 60], [0, 236, 30]], 50), R, 13) + stn(-282, 208, R, 15) + stn(-344, 428, R, 10) + stn(-228, 560, R, 10) + stn(-136, 440, R, 10) +
    lit(ln([[0, 226], [60, 270, 30], [108, 316, 50], [196, 316, 70], [256, 256, 60], [256, 116]], 50), Y, 14) + stn(150, 316, Y, 11) + stn(256, 210, Y, 11) + chestX(0, 226) +
    dhead({ look: 3 }) + dticket(270, 26, 10) +
    [[218, 78], [245, 68], [272, 70], [298, 84]].map(([x, y]) => `<rect x="${x - 15}" y="${y - 20}" width="30" height="56" rx="15" fill="#1c2658" stroke="${BK}" stroke-width="12" paint-order="stroke"/><rect x="${x - 15}" y="${y - 20}" width="30" height="56" rx="15" fill="none" stroke="#4d5db0" stroke-width="3.5"/>`).join('') + `<rect x="203" y="90" width="110" height="56" rx="28" fill="#1c2658"/>` + stn(256, 124, Y, 13);
}
export function pointFig({ exit = 740 } = {}) {
  const body = ln([[-86, 110], [-86, 180, 60], [-206, 320, 80], [-206, 592, 90], [96, 592, 30], [96, 110]], 40, true);
  const tail = [[-140, 560], [-292, 560, 80], [-368, 484, 70], [-368, 372, 60], [-306, 310, 60], [-306, 208]], arm = [[-10, 262], [96, 262, 60], [150, 214, 60], [320, 214]];
  return limb(tail, 58, 60, '#10163a') + limb([[124, 300], [124, 550]], 78, 0, '#0d1330') + foot(148, 564, 116, '#0d1330') + lit('M124 330V540', V, 9, .6) + stn(136, 552, V, 10) +
    mass(body) + st(ln([[-150, 400], [-60, 400, 70], [6, 466, 60], [6, 540]], 50), 4, RIM) + foot(-22, 564, 120) +
    lit(ln([[-16, 262], [-16, 330, 40], [-90, 404, 40], [-90, 500, 50], [-34, 552]], 40), G, 11, .8) + stn(-90, 452, G, 9) + stn(-34, 554, G, 11) +
    limb(arm, 78, 50) + `<circle cx="-14" cy="262" r="42" fill="#141b3e"/>` + st('M-4 303H-30M-6 221H-20', 4, RIM) +
    `<rect x="292" y="168" width="104" height="96" rx="44" fill="#1c2658" stroke="${BK}" stroke-width="14" paint-order="stroke"/><rect x="292" y="168" width="104" height="96" rx="44" fill="none" stroke="#4d5db0" stroke-width="4"/><rect x="346" y="176" width="116" height="44" rx="22" fill="#1c2658" stroke="#4d5db0" stroke-width="4"/><path d="M304 179H378V217H304Z" fill="#1c2658"/>` + st('M352 233H382M346 249H372', 4, '#4d5db0') +
    lit(ln([[-306, 208], [-306, 310, 60], [-368, 372, 60], [-368, 484, 70], [-292, 560, 80], [-190, 560, 60], [-150, 520, 60], [-150, 396, 70], [-16, 262, 40]], 50), R, 13) + stn(-306, 208, R, 15) + stn(-368, 428, R, 10) + stn(-250, 560, R, 10) + stn(-150, 452, R, 10) +
    lit(ln([[-16, 262], [96, 262, 60], [150, 214, 60], [330, 198, 20], [exit, 198]], 50), Y, 14) + stn(122, 240, Y, 11) + stn(318, 200, Y, 11) + chestX(-16, 262) + g('rotate(-2 0 120)', dhead({ look: 9 }));
}
export function napFig() {
  const bar = (y, h) => `<rect x="${-440}" y="${y}" width="960" height="${h}" rx="8" fill="#141b3e" stroke="${RIM}" stroke-width="4"/>`;
  const body = ln([[-330, 150, 40], [-330, 10, 90], [-220, -100, 90], [70, -100, 90], [220, 50, 60], [220, 150, 30]], 60, true);
  return st('M-340 -110V160M460 -110V160M-340 190V350M460 190V350', 20, '#1c2658') + bar(-104, 38) + bar(-40, 38) + mass(body) + st(ln([[-250, 60], [-200, 10, 60], [-140, 10, 70], [-80, 70, 60], [-80, 106]], 50), 4, RIM) +
    `<rect x="-480" y="150" width="1040" height="42" rx="10" fill="#1c2658" stroke="#4d5db0" stroke-width="4"/>` +
    limb([[-250, 112], [-330, 112, 60], [-370, 152, 50], [-370, 236, 40], [-330, 276, 40], [-330, 316]], 54, 60, '#10163a') + foot(-90, 120, 118) + `<rect x="150" y="92" width="290" height="56" rx="28" fill="#141b3e" stroke="${RIM}" stroke-width="4"/>` +
    // service has ended: the lines dim to a sleeping glow, one station at a time
    g('', `<g opacity=".72">${lit(ln([[196, 20], [160, -16, 40], [112, -64, 60], [-210, -64, 90], [-292, 20, 70], [-292, 90, 40], [-330, 112, 40], [-370, 152, 50], [-370, 236, 40], [-330, 276, 40], [-330, 316]], 50), R, 11, .8)}</g>`) + stn(60, -64, R, 9) + stn(-90, -64, R, 9) + stn(-262, -12, R, 9) + stn(-370, 194, R, 9) + stn(-330, 316, R, 13) + `<g opacity=".7">${lit('M190 120H402', Y, 10, .8)}</g>` + stn(402, 120, Y, 10) +
    g('translate(282 14)', `<g opacity=".95">${dhead({ eyes: 'shut', noCap: true })}</g>`, dcap(6, 34, 5));
}
const night = (w, h, seed) => { const R0 = rnd(seed); return `<rect width="${w}" height="${h}" fill="${BK}"/>` + Array.from({ length: 5 }, (_, i) => { const y = h * (.12 + i * .2) + R0() * 60, x = w * R0(); return st(ln([[-30, y], [x, y], [x + 90, y + 90], [w + 30, y + 90]], 50), 5, '#121a3c') + `<circle cx="${r(x * .6)}" cy="${r(y)}" r="7" fill="#1c2758"/><circle cx="${r(x + 160)}" cy="${r(y + 90)}" r="7" fill="#1c2758"/>`; }).join(''); };
export const beckonCut = () => g('translate(486 336)', beckonFig()), beckon = () => night(1000, 1000, 7) + beckonCut();
export const pointCut = () => g('translate(400 336)', pointFig({ exit: 560 })), point = () => night(1200, 1000, 12) + g('translate(470 336)', pointFig(), stn(610, 198, Y, 24));
export const napCut = () => g('translate(560 420)', napFig()), nap = () => night(1200, 820, 21) + napCut();
export const size = { point: [1200, 1000], nap: [1200, 820], napCut: [1200, 820] };

// long cat: she is exactly as long as the line, and lights up as far as you've ridden
export function longFig(L = 700, { n = 6, ridden = 4, col = Y, eyes = 'open', pad = [0, 0], q = 14, hk = .72 } = {}) {
  const x0 = -L / 2, x1 = L / 2, y = 0, H = 118;
  const body = ln([[x0 - 70, y - H / 2, 60], [x1 + 60, y - H / 2, 60], [x1 + 60, y + H / 2, 40], [x0 - 70, y + H / 2, 60]], 58, true);
  const leg = (x, dx, c, f) => limb([[x, y + 20], [x, y + 96, 20], [x + dx, y + 150]], 52, 30, f) + foot(x + dx + 12, y + 166, 78, f) + (c ? lit(ln([[x, y + 20], [x, y + 96, 20], [x + dx, y + 156]], 30), c, 8, .7) : '');
  const at = i => x0 + pad[0] + (x1 - x0 - pad[0] - pad[1]) * i / (n - 1), rx = at(Math.max(0, ridden - 1));
  return leg(x0 + 18, -34, '', '#0d1330') + leg(x1 - 20, 40, '', '#0d1330') + limb([[x0 - 40, y - 10], [x0 - 110, y - 10, 50], [x0 - 150, y - 60, 50], [x0 - 150, y - 150]], 44, 50, '#10163a') + mass(body) + leg(x0 - 34, 26, C, '#141b3e') + leg(x1 + 14, -30, G, '#141b3e') +
    st(`M${x0} ${y}H${x1}`, 9, '#3a4684') + lit(ln([[x0 - 150, y - 150], [x0 - 150, y - 60, 50], [x0 - 110, y - 10, 50], [x0 - 60, y, 20], [rx, y]], 50), col, 13) + stn(x0 - 150, y - 150, col, 13) +
    Array.from({ length: n }, (_, i) => i < ridden ? stn(at(i), y, col, q) : `<circle cx="${at(i)}" cy="${y}" r="${q * .86}" fill="${BODY}" stroke="#6473bd" stroke-width="6"/>`).join('') +
    g(`translate(${x1 + 110 - (hk < .7 ? 6 : 0)} ${y - 104 + (hk < .7 ? 14 : 0)}) scale(${hk})`, dhead({ eyes, look: 5 }));
}
export const long = () => night(1200, 560, 5) + g('translate(560 330)', longFig(640));
export const longCut = () => g('translate(560 300)', longFig(640));
// loaf on the loop line: for loading, the light runs round her head
export function loafFig() {
  const body = ln([[-190, 150, 50], [-190, 20, 90], [-110, -60, 80], [110, -60, 80], [190, 20, 90], [190, 150, 50]], 60, true);
  return mass(body) + lit(ln([[-60, 128], [-250, 128, 60], [-250, 60, 40], [-200, 26]], 40), R, 11) + stn(-200, 26, R, 12) + foot(-46, 128, 100) + foot(56, 128, 100) + g('translate(0 -70)', dhead({}));
}
export const loafCut = () => g('translate(500 620) scale(1.25)', loafFig()), loaf = () => night(1000, 1000, 31) + loafCut();
Object.assign(size, { long: [1200, 560], longCut: [1200, 560] });
// ---- final package: the long cat with nothing on her back yet (the card draws stops and light), and a loaf for the edge of a card ----
export function longBare(L, { hk = .72 } = {}) {
  const x0 = -L / 2, x1 = L / 2, y = 0, H = 118, body = ln([[x0 - 70, y - H / 2, 60], [x1 + 60, y - H / 2, 60], [x1 + 60, y + H / 2, 40], [x0 - 70, y + H / 2, 60]], 58, true);
  const leg = (x, dx, c, f) => limb([[x, y + 20], [x, y + 96, 20], [x + dx, y + 150]], 52, 30, f) + foot(x + dx + 12, y + 166, 78, f) + (c ? lit(ln([[x, y + 20], [x, y + 96, 20], [x + dx, y + 156]], 30), c, 8, .7) : '');
  return leg(x0 + 18, -34, '', '#0d1330') + leg(x1 - 20, 40, '', '#0d1330') + limb([[x0 - 40, y - 10], [x0 - 110, y - 10, 50], [x0 - 150, y - 60, 50], [x0 - 150, y - 150]], 44, 50, '#10163a') + mass(body) + leg(x0 - 34, 26, C, '#141b3e') + leg(x1 + 14, -30, G, '#141b3e') + st(`M${x0} ${y}H${x1}`, 9, '#3a4684') +
    lit(ln([[x0 - 150, y - 150], [x0 - 150, y - 60, 50], [x0 - 110, y - 10, 50], [x0 - 60, y, 20], [x0, y]], 50), Y, 13) + stn(x0 - 150, y - 150, Y, 13) + g(`translate(${x1 + 110} ${y - 104}) scale(${hk})`, dhead({ look: 5 }));
}
export const catLine = () => g('translate(560 330)', longBare(640)), catYear = () => g('translate(660 330)', longBare(940, { hk: .66 }));
// every stop lit: the end of the line
export const longAll = () => night(1200, 560, 5) + g('translate(560 330)', longFig(640, { ridden: 6 }));
// lying along an edge at y = 0, tail hanging over it
export const loafEdge = () => { const body = ln([[-120, 0, 30], [-120, -70, 60], [-50, -130, 70], [230, -130, 70], [330, -50, 60], [330, 0, 20]], 60, true); return limb([[-90, -26], [-160, -26, 40], [-190, 0, 30], [-190, 46]], 40, 40, '#10163a') + mass(body) + st(ln([[-60, -4], [-60, -40, 40], [-20, -74, 40], [30, -40, 40], [30, -4]], 40), 4, RIM) + lit(ln([[-190, 46], [-190, 0, 30], [-160, -26, 40], [-100, -26, 30], [-60, -100, 50], [200, -100, 60], [250, -60]], 40), R, 9, .8) + stn(-190, 46, R, 11) + stn(60, -100, R, 8) + foot(150, -16, 100) + foot(268, -16, 100) + g('translate(300 -120) scale(.66)', dhead({ look: -6 })); };
Object.assign(size, { catLine: [1200, 560], catYear: [1400, 560], longAll: [1200, 560] });

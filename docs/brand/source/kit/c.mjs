// C · Signal — manga ink. A split-faced cat: one half black with a red eye (stop), one half white with a green eye (go)
import { d, shape, ink, clip, g, mirror, sakura, petal, r, rnd, paw } from './ink.mjs';
export const BK = '#0b0b10', WH = '#ffffff', HOT = '#ff3a24', HOT2 = '#ff9a5c', GO = '#12d98b', GO2 = '#a6ffd6';
export const defs = `<pattern id="eTone" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="6.5" cy="6.5" r="3.5" fill="${BK}"/></pattern><pattern id="eTone2" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="6.5" cy="6.5" r="2.2" fill="${BK}"/></pattern><pattern id="ePink" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="7" cy="7" r="4.4" fill="${HOT}"/></pattern>`;
export const nib = (p, w = 11, o = {}) => ink(p, w, BK, { ends: [0, 0], belly: .35, power: .7, ...o });
export const wh = (p, w = 6, o = {}) => ink(p, w, WH, { ends: [0, 0], ...o });
// a run of parallel hatch strokes between two edges
export const hatch = (a, b, n, w = 5, col = BK) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1 || 1), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, L = a[2] * (.7 + .5 * Math.sin(i * 2.3) ** 2), A = a[3]; return ink([[x, y], [x + Math.cos(A) * L * .5 + 2, y + Math.sin(A) * L * .5], [x + Math.cos(A) * L, y + Math.sin(A) * L]], w, col, { ends: [.9, 0], belly: .05 }); }).join('');
// ragged brush slash: a body with split, dry ends
export function slash(x1, y1, x2, y2, w, col, seed = 3) {
  const R = rnd(seed), L = Math.hypot(x2 - x1, y2 - y1), u = [(x2 - x1) / L, (y2 - y1) / L], v = [-u[1], u[0]]; let s = '';
  const at = (t, k) => [x1 + u[0] * L * t + v[0] * k, y1 + u[1] * L * t + v[1] * k];
  for (let i = 0; i < 9; i++) { const k = (i / 8 - .5) * w, a = R() * .1, b = 1 - R() * .22; s += ink([at(a, k), at(.3, k * 1.06), at(.7, k), at(b, k * .8)], w / 5.2, col, { ends: [.35, 0], belly: .3, power: .5 }); }
  for (let i = 0; i < 7; i++) { const t = R(), k = (R() - .5) * w * 2.1, q = 2 + R() * w * .07; const p = at(t, k); s += `<circle cx="${r(p[0])}" cy="${r(p[1])}" r="${r(q)}" fill="${col}"/>`; }
  return s;
}
const headP = [[0, -152], [84, -140], [150, -96], [180, -30], [192, 14], [238, 40, 1], [192, 50, 1], [220, 98, 1], [170, 92, 1], [176, 134, 1], [126, 122, 1], [66, 158], [0, 170],
  [-66, 158], [-126, 122, 1], [-176, 134, 1], [-170, 92, 1], [-220, 98, 1], [-192, 50, 1], [-238, 40, 1], [-192, 14], [-180, -30], [-150, -96], [-84, -140]];
const earP = [[-178, -48, 1], [-206, -160], [-214, -272, 1], [-132, -214], [-58, -132, 1]];
// her shadow side: everything left of a jagged line of fur
const shadeP = [[-300, -320, 1], [-20, -320, 1], [4, -96, 1], [12, -62, 1], [-6, -40, 1], [8, -8, 1], [-8, 14, 1], [2, 56, 1], [-3, 74, 1], [6, 100, 1], [-10, 122, 1], [4, 176, 1], [-300, 200, 1]];
export function ecap(rot = -10, x = 0, y = 0, lit = true) {
  const crown = [[-112, -128, 1], [-150, -186], [-140, -226], [-60, -252], [50, -262], [136, -236], [154, -196], [114, -128, 1], [0, -150]];
  const band = [[-114, -130, 1], [0, -152], [116, -130, 1], [114, -92, 1], [0, -112], [-112, -92, 1]], vis = [[-116, -96, 1], [0, -116], [118, -96, 1], [142, -52], [80, -26], [0, -34], [-80, -26], [-142, -52]];
  return g(`translate(${x} ${y}) rotate(${rot} 0 -120)`, shape(crown, BK) + ink([...crown, crown[0]], 8, BK, { ends: [1, 1] }),
    // light raking the crown
    clip(crown, hatch([30, -254, 74, 1.25], [136, -226], 8, 8, '#fff') + shape([[96, -262, 1], [170, -240, 1], [170, -150, 1], [128, -150, 1], [138, -200, 1]], WH)) + wh([[-138, -214], [-60, -244], [30, -252]], 5) + wh([[-134, -190], [-40, -186], [60, -192], [140, -204]], 4),
    shape(band, HOT) + clip(band, shape([[-130, -140, 1], [-20, -160, 1], [-44, -90, 1], [-130, -80, 1]], '#a5160a')) + ink([[-112, -112], [0, -133], [114, -112]], 5, WH, { ends: [1, 1] }), shape(vis, BK) + wh([[20, -98], [84, -90], [118, -62]], 11) + wh([[-130, -56], [-80, -34], [0, -42], [60, -36]], 4),
    `<circle cy="-176" r="29" fill="${WH}" stroke="${BK}" stroke-width="6"/>` + `<path d="M0 -205A29 29 0 0 0 0 -147Z" fill="${BK}"/><circle cx="-11" cy="-176" r="6.5" fill="${HOT}"/><circle cx="11" cy="-176" r="6.5" fill="${GO}"/>`);
}
export function ehead({ eyes = 'open', look = 0, noCap = false, grin = true, capRot = -10, shade = true, bare = false } = {}) {
  const ear = m => { const f = p => m ? mirror(p, 0) : p; return shape(f(earP), WH) + shape(f([[-162, -78, 1], [-184, -160], [-190, -232, 1], [-128, -186], [-84, -126, 1]]), HOT) + clip(f([[-162, -78, 1], [-184, -160], [-190, -232, 1], [-128, -186], [-84, -126, 1]]), shape(f([[-162, -60, 1], [-200, -240, 1], [-160, -190, 1], [-150, -150, 1], [-134, -154, 1], [-128, -110, 1]]), BK)) + nib(f([[-176, -56], [-206, -160], [-214, -272]]), 13, { ends: [0, .7] }) + nib(f([[-214, -272], [-134, -216], [-60, -134]]), 11, { ends: [.7, 0] }) + shape(f([[-150, -80, 1], [-144, -138, 1], [-126, -104, 1], [-112, -142, 1], [-98, -100, 1], [-82, -122, 1], [-74, -84, 1]]), WH); };
  const eye = m => {
    const f = p => m ? mirror(p, 0) : p, c = m ? 84 : -84, st = Array.isArray(eyes) ? eyes[m] : eyes, go = st === 'go' || (st !== 'stop' && m);
    if (st === 'shut') return ink(f([[-140, 0], [-112, 24], [-78, 30], [-40, 14]]), 14, m || !shade ? BK : WH, { ends: [.1, .1] }) + ink(f([[-120, 18], [-140, 30]]), 8, m || !shade ? BK : WH, { ends: [1, 0], belly: .01 });
    const sh = f([[-142, -26, 1], [-104, -40], [-60, -24], [-32, 16, 1], [-56, 38], [-96, 38], [-126, 14]]);
    const dark = !m && shade;
    return shape(sh, dark ? BK : WH) + clip(sh, `<ellipse cx="${c + look}" cy="2" rx="33" ry="38" fill="${go ? GO : HOT}"/><ellipse cx="${c + look}" cy="16" rx="25" ry="18" fill="${go ? GO2 : HOT2}"/><ellipse cx="${c + look}" cy="0" rx="8.5" ry="30" fill="${BK}"/>`) +
      `<ellipse cx="${c + look - 14}" cy="-12" rx="9" ry="11" fill="#fff"/>` + ink(f([[-160, -40], [-138, -30], [-104, -44], [-58, -28], [-26, 22]]), 19, dark ? WH : BK, { ends: [0, 0], belly: .4 }) + (dark ? ink(f([[-150, -34], [-104, -40], [-58, -24], [-30, 18]]), 11, BK, { ends: [0, 0], belly: .4 }) : '') + ink(f([[-122, 24], [-92, 42], [-54, 40]]), 6, dark ? WH : BK);
  };
  const jag = shade ? clip([headP, earP], shape(shadeP, BK)) : '';
  return ear(0) + ear(1) + shape(headP, WH) + jag +
    // the pink survives inside the dark ear
    (shade ? shape([[-150, -112, 1], [-172, -170], [-180, -216, 1], [-130, -176], [-100, -134, 1]], HOT, 'opacity=".95"') + shape([[-150, -96, 1], [-160, -180, 1], [-138, -140, 1], [-118, -160, 1], [-106, -100, 1]], BK) : '') +
    nib([[0, 170], [66, 158], [126, 122, 1], [176, 134, 1], [170, 92, 1], [220, 98, 1], [192, 50, 1], [238, 40, 1], [192, 14], [180, -30], [160, -80]], 11, { ends: [.3, 0] }) + nib([[0, 170], [-66, 158], [-126, 122, 1], [-176, 134, 1], [-170, 92, 1], [-220, 98, 1], [-192, 50, 1], [-238, 40, 1], [-192, 14], [-180, -30], [-160, -80]], 11, { ends: [.3, 0] }) +
    // rim light that finds the shadow side
    (shade ? wh([[-232, 41], [-200, 26], [-182, -26], [-162, -76]], 7) + wh([[-212, 94], [-184, 58]], 6) + wh([[-168, 126], [-160, 96]], 6) + wh([[-120, 124], [-70, 148], [-10, 160]], 6) + wh([[-205, -250], [-196, -160], [-172, -70]], 7) + wh([[-196, -252], [-140, -212], [-90, -164]], 5) : '') +
    eye(0) + eye(1) + shape([[-14, 58, 1], [0, 54], [15, 58, 1], [2, 74]], HOT) + (shade ? wh([[-15, 57], [-6, 53], [0, 54]], 4) : '') +
    (bare ? '' : grin ? wh([[-44, 82], [-24, 100], [0, 84]], shade ? 8 : 0) + nib([[0, 74], [2, 86]], 7, { ends: [1, 1] }) + nib([[0, 84], [26, 104], [62, 96], [90, 66]], 10, { ends: [.2, .2] }) + shape([[32, 101, 1], [54, 98, 1], [46, 122, 1]], WH) + nib([[33, 101], [46, 122], [55, 97]], 5, { ends: [.6, .6] }) + nib([[82, 62], [94, 66], [100, 76]], 7) : (shade ? wh([[-24, 84], [-12, 94], [0, 84]], 7) : nib([[-24, 84], [-12, 94], [0, 84]], 7)) + nib([[0, 84], [12, 94], [26, 84]], 7)) +
    hatch([150, 58, 30, 2.6], [120, 104], 4, 5) +
    [[-120, 66, -262, 18], [-122, 80, -276, 74]].map(([a, b, x, y]) => ink([[a, b], [(a + x) / 2, (b + y) / 2 - 10], [x, y]], 5, shade ? WH : BK, { ends: [.5, 0], belly: .05 }) + ink([[-a, b], [-(a + x) / 2, (b + y) / 2 - 10], [-x, y]], 5, BK, { ends: [.5, 0], belly: .05 })).join('') + (noCap ? '' : ecap(capRot));
}
export function ecollar(cx, cy, w, rot = 0) {
  const pt = t => [cx - w / 2 + w * t, cy + Math.sin(Math.PI * t) * w * .16], N = 12, arc = Array.from({ length: N + 1 }, (_, i) => pt(i / N)); let s = ink(arc, 30, BK, { ends: [.9, .9], power: .3 }) + ink(arc, 19, WH, { ends: [.9, .9], power: .3 });
  for (let i = 0; i < N; i++) { const [x, y] = pt((i + .5) / N); s += ink([[x - 8, y + 10], [x + 1, y], [x + 9, y - 10]], 6, BK, { ends: [.3, .3] }); }
  const [bx, by] = pt(.5); const B = '#ffc53d';
  return g(`rotate(${rot} ${cx} ${cy})`, s + `<circle cx="${bx}" cy="${by + 32}" r="29" fill="${B}" stroke="${BK}" stroke-width="7"/>` + clip([[bx - 34, by, 1], [bx - 4, by, 1], [bx - 12, by + 30, 1], [bx, by + 70, 1], [bx - 40, by + 66, 1]], `<circle cx="${bx}" cy="${by + 32}" r="29" fill="${BK}"/>`) + `<path d="M${bx - 26} ${by + 34}Q${bx} ${by + 42} ${bx + 26} ${by + 33}" stroke="${BK}" stroke-width="5" fill="none"/><path d="M${bx + 3} ${by + 40}V${by + 58}" stroke="${BK}" stroke-width="7"/>` + paw(bx + 11, by + 20, .26, BK, 12));
}
export const eticket = (w = 210, h = 128, big = true) => `<path d="M${-w / 2} ${-h / 2}L${w / 2} ${-h / 2 + 3}L${w / 2 - 2} ${h / 2}L${-w / 2 + 3} ${h / 2 - 2}Z" fill="${WH}" stroke="${BK}" stroke-width="8" stroke-linejoin="round"/><path d="M${-w / 2 + 4} ${-h / 2 + 5}H${w / 2 - 5}V${-h / 2 + 30}H${-w / 2 + 4}Z" fill="${HOT}"/><path d="M${-w / 2 + 30} 4H${w / 2 - 34}" stroke="${BK}" stroke-width="9"/><path d="M${w / 2 - 50} -14L${w / 2 - 24} 4L${w / 2 - 50} 22Z" fill="${BK}"/><circle cx="${-w / 2 + 32}" cy="4" r="11" fill="${WH}" stroke="${BK}" stroke-width="7"/>${big ? `<text x="${-w / 2 + 20}" y="${h / 2 - 14}" font-family="Dela Gothic One" font-size="20" fill="${BK}">K.D.A.</text><text x="${w / 2 - 20}" y="${h / 2 - 13}" text-anchor="end" font-family="Dela Gothic One" font-size="22" fill="${HOT}">子</text>` : ''}`;
// close-up: she leans in, ticket up beside her face; the ink runs out below the chest
export function beckonFig() {
  const chest = [[-120, 120, 1], [-176, 230], [-214, 330], [-250, 440, 1], [-196, 420, 1], [-190, 486, 1], [-132, 440, 1], [-104, 512, 1], [-54, 452, 1], [-20, 540, 1], [20, 458, 1], [66, 520, 1], [96, 448, 1], [150, 492, 1], [160, 420, 1], [214, 436, 1], [186, 320], [160, 220], [120, 120, 1]];
  const arm = [[96, 230, 1], [150, 214], [214, 252], [250, 262], [270, 206], [270, 140], [340, 124], [402, 140], [392, 210], [372, 296], [336, 372], [270, 404], [196, 388], [120, 350, 1]];
  return shape(chest, WH) + clip(chest, shape([[-300, 100, 1], [10, 100, 1], [40, 180, 1], [4, 214, 1], [24, 262, 1], [-14, 286, 1], [2, 344, 1], [-36, 360, 1], [-30, 560, 1], [-300, 560, 1]], BK) + shape([[0, 100, 1], [160, 100, 1], [140, 176, 1], [90, 196, 1], [40, 190, 1]], 'url(#eTone)')) + nib([[-120, 120], [-176, 230], [-214, 330], [-250, 440]], 12, { ends: [.3, 0] }) + nib([[214, 436], [198, 380], [190, 340]], 9) + wh([[-128, 156], [-170, 240], [-206, 330], [-232, 410]], 7) + [[-196, 420, -190, 486], [-104, 512, -54, 452], [20, 458, 66, 520], [96, 448, 150, 492]].map(([a, b, c, e]) => nib([[a, b], [(a + c) / 2 + 4, (b + e) / 2], [c, e]], 6)).join('') +
    hatch([60, 262, 46, 1.9], [40, 380], 5, 6) + hatch([-150, 300, 60, 1.75], [-60, 330], 5, 5, WH) +
    ecollar(0, 176, 236) + g('rotate(5 0 150)', ehead({ look: 5 })) +
    shape(arm, WH) + clip(arm, shape([[90, 340, 1], [190, 352, 1], [200, 330, 1], [270, 352, 1], [288, 318, 1], [326, 316, 1], [324, 286, 1], [370, 260, 1], [420, 420, 1], [90, 420, 1]], BK) + shape([[90, 300, 1], [200, 316, 1], [300, 290, 1], [350, 200, 1], [410, 130, 1], [420, 260, 1], [320, 340, 1], [90, 380, 1]], 'url(#eTone2)')) + nib([[112, 218], [160, 214], [214, 252], [250, 262], [270, 206], [268, 140]], 10, { ends: [0, .2] }) + nib([[402, 140], [392, 210], [372, 296], [336, 372], [270, 404], [196, 388], [124, 352]], 13, { ends: [.2, 0], belly: .5 }) + hatch([300, 180, 30, 1.7], [286, 250], 4, 5) +
    g('translate(336 128) rotate(10)', g('translate(14 -78) rotate(3)', eticket()), [[-49, -10, -16], [-18, -25, -5], [18, -25, 6], [50, -9, 18]].map(([a, b, c], i) => `<g transform="translate(${a} ${b}) rotate(${c})"><rect x="-20" y="-27" width="40" height="66" rx="20" fill="${WH}" stroke="${BK}" stroke-width="8"/>${i > 1 ? `<path d="M10 -14Q15 0 10 18" stroke="${BK}" stroke-width="5" fill="none" stroke-linecap="round"/>` : ''}</g>`).join('') + shape([[-66, 8], [-52, -2], [0, -8], [52, 0], [70, 12], [62, 56], [48, 86], [-48, 86], [-58, 56]], WH) + nib([[-69, 2], [-68, 34], [-54, 66], [-50, 88]], 9) + nib([[71, 6], [71, 36], [58, 68], [50, 92]], 10) + shape([[-24, 34], [0, 22], [24, 34], [18, 54], [-18, 54]], HOT) + nib([[-26, 34], [0, 20], [26, 34]], 5));
}
export function beckon() { // the panel: hot ground, black slash behind
  return `<rect width="1000" height="1000" fill="${HOT}"/>` + slash(-60, 860, 1060, 330, 300, BK, 11) + slash(-40, 240, 560, 60, 60, BK, 5) + `<rect y="0" width="1000" height="1000" fill="url(#eTone2)" opacity=".16"/>` + g('translate(420 470) scale(1.13)', beckonFig());
}

// standing on her hind legs, whole weight on the back foot, foreleg driven at the destination
export function pointFig() {
  const tail = [[-70, 470], [-170, 520], [-262, 500], [-300, 410], [-270, 310], [-330, 230], [-420, 210, 1], [-330, 290], [-356, 400], [-330, 540], [-220, 600], [-70, 560]];
  const legB = [[-80, 380, 1], [-162, 440], [-194, 540], [-158, 636], [-178, 720], [-204, 766], [-176, 796], [-76, 798], [-62, 772], [-92, 740], [-62, 650], [10, 570], [30, 430, 1]];
  const legF = [[-20, 400, 1], [96, 400], [178, 480], [184, 580], [146, 668], [142, 740], [208, 772], [214, 798], [72, 798], [66, 756], [72, 664], [34, 590], [-30, 520, 1]];
  const torso = [[-92, 130, 1], [-140, 240], [-142, 360], [-120, 460], [-40, 520], [60, 500], [108, 420], [112, 300], [104, 200], [84, 130, 1]];
  const back = [[-110, 220, 1], [-170, 270], [-200, 340], [-170, 400], [-110, 420], [-84, 400], [-92, 370], [-130, 354], [-126, 320], [-96, 300, 1]]; // other paw on the hip
  const arm = [[-20, 236, 1], [40, 196], [140, 204], [250, 190], [340, 164], [404, 120], [470, 96], [540, 108], [586, 104], [640, 96], [664, 118], [648, 142], [592, 156], [600, 190], [572, 222], [510, 236], [440, 226], [360, 262], [250, 300], [140, 318], [30, 316], [-14, 290]];
  return shape(tail, BK) + wh([[-108, 512], [-196, 520], [-262, 476], [-284, 410], [-262, 318], [-316, 244]], 7) + shape([[-300, 262, 1], [-346, 218, 1], [-420, 210, 1], [-344, 268, 1], [-322, 300, 1]], HOT) +
    shape(legB, BK) + wh([[-164, 456], [-184, 540], [-149, 636], [-168, 716]], 6) + wh([[-184, 786], [-130, 790], [-80, 786]], 5) + [-154, -124].map(x => wh([[x, 770], [x - 2, 780], [x + 1, 790]], 5)).join('') +
    shape(legF, WH) + nib(legF.slice(1, 11), 12) + clip(legF, shape([[-40, 390, 1], [40, 500, 1], [62, 580, 1], [92, 640, 1], [84, 700, 1], [96, 740, 1], [84, 810, 1], [0, 810, 1]], BK) + shape([[36, 480, 1], [96, 560, 1], [116, 640, 1], [104, 730, 1], [60, 700, 1]], 'url(#eTone)')) + nib([[148, 776], [146, 786], [150, 797]], 6) + nib([[178, 776], [178, 786], [182, 797]], 6) +
    shape(torso, WH) + clip(torso, shape([[-200, 100, 1], [0, 100, 1], [12, 200, 1], [-12, 236, 1], [10, 290, 1], [-14, 330, 1], [6, 390, 1], [-20, 420, 1], [0, 540, 1], [-200, 540, 1]], BK) + shape([[0, 300, 1], [60, 320, 1], [120, 316, 1], [120, 380, 1], [50, 400, 1], [10, 370, 1]], 'url(#eTone)')) + nib([[104, 210], [112, 300], [108, 420], [70, 490]], 11) + hatch([40, 420, 34, 1.9], [20, 480], 4, 6) + wh([[-100, 160], [-138, 240], [-142, 340]], 6) +
    shape(back, BK) + wh([[-116, 226], [-172, 274], [-200, 340], [-172, 396], [-116, 416]], 7) + wh([[-88, 384], [-100, 372], [-124, 364]], 5) +
    g('translate(14 -10) rotate(-4 0 150)', ehead({ look: 8, capRot: -8 })) + ecollar(8, 150, 206, -3) +
    shape(arm, WH) + clip(arm, shape([[-40, 296, 1], [60, 290, 1], [70, 276, 1], [170, 286, 1], [186, 266, 1], [280, 262, 1], [300, 238, 1], [380, 222, 1], [396, 200, 1], [460, 204, 1], [520, 214, 1], [620, 190, 1], [620, 340, 1], [-40, 340, 1]], BK) + shape([[60, 262, 1], [200, 256, 1], [320, 222, 1], [420, 178, 1], [470, 190, 1], [400, 240, 1], [120, 300, 1]], 'url(#eTone2)')) +
    nib(arm.slice(1, 12), 13, { ends: [0, .6], belly: .8 }) + nib([...arm.slice(11, 21), [-6, 296]], 14, { ends: [.6, 0], belly: .3 }) + nib([[592, 156], [566, 156], [548, 164]], 8, { ends: [1, 0], belly: .01 }) + nib([[600, 188], [574, 186], [556, 192]], 7, { ends: [1, 0], belly: .01 }) + nib([[498, 110], [520, 128], [548, 130]], 7) + nib([[60, 210], [40, 240], [44, 262]], 7);
}
export const speed = (cx, cy, n, r0, r1, w, col, seed = 4) => { const R = rnd(seed); return Array.from({ length: n }, (_, i) => { const a = (i + R() * .7) / n * Math.PI * 2, q = r0 * (.8 + R() * .55), W = w * (.3 + R()); return `<path d="M${r(cx + Math.cos(a) * q)} ${r(cy + Math.sin(a) * q)}L${r(cx + Math.cos(a - W / r1) * r1)} ${r(cy + Math.sin(a - W / r1) * r1)}L${r(cx + Math.cos(a + W / r1) * r1)} ${r(cy + Math.sin(a + W / r1) * r1)}Z" fill="${col}"/>`; }).join(''); };
export function point() {
  return `<rect width="1200" height="1000" fill="${WH}"/>` + speed(1030, 330, 90, 380, 1500, 26, BK, 8) + `<path d="M-20 1010L-20 760L1220 846L1220 1010Z" fill="${HOT}"/>` + slash(-60, 930, 1260, 900, 90, BK, 6) + g('translate(420 300) scale(.8)', pointFig());
}
export function ebench() {
  const slat = (x, y, w, h) => `<path d="M${x} ${y + 3}L${x + w} ${y}L${x + w - 3} ${y + h}L${x + 4} ${y + h - 2}Z" fill="${WH}" stroke="${BK}" stroke-width="9" stroke-linejoin="round"/>` + ink([[x + 20, y + h - 12], [x + w * .5, y + h - 14], [x + w - 16, y + h - 13]], 14, BK, { ends: [.3, .3] }) + ink([[x + 60, y + 14], [x + w * .3, y + 12], [x + w * .5, y + 15]], 4, BK, { ends: [0, 0] });
  return { back: `<path d="M190 300L202 620M1010 300L998 620" stroke="${BK}" stroke-width="30"/><path d="M190 306L201 600M1010 306L999 600" stroke="${WH}" stroke-width="6"/>` + slat(80, 318, 1040, 50) + slat(84, 396, 1032, 50), seat: `<path d="M196 600L176 800H214L232 600ZM1004 600L1024 800H986L968 600Z" fill="${BK}" stroke="${WH}" stroke-width="5"/>` + slat(56, 566, 1088, 54) };
}
export function napCut() { // flat on her side, one foreleg over the edge, cap over her eyes
  const b = ebench();
  const body = [[230, 150], [250, 40], [160, -58], [20, -100], [-140, -92], [-270, -34], [-338, 50], [-340, 118], [-300, 152], [-60, 154], [140, 154]];
  return b.back + g('translate(560 412)',
    shape(body, WH) + clip(body, shape([[-400, -140, 1], [-60, -140, 1], [-44, -70, 1], [-72, -46, 1], [-40, 0, 1], [-70, 30, 1], [-36, 80, 1], [-64, 110, 1], [-40, 170, 1], [-400, 170, 1]], BK) + shape([[-40, 84, 1], [80, 96, 1], [120, 60, 1], [280, 60, 1], [280, 170, 1], [-50, 170, 1]], 'url(#eTone)')) + nib([[-60, -101], [20, -100], [160, -58], [250, 40]], 12) + wh([[-330, 100], [-326, 50], [-262, -24], [-140, -78], [-70, -86]], 7) +
    wh([[-90, 70], [-130, 10], [-210, 0], [-270, 50], [-290, 110]], 7) + wh([[-90, 70], [-104, 112], [-62, 120], [-54, 146]], 6) + hatch([40, -60, 40, 1.1], [130, -30], 6, 6)) +
    b.seat + g('translate(560 412)',
    shape([[-250, 120], [-320, 110], [-384, 140], [-400, 210], [-372, 280], [-388, 350, 1], [-336, 300], [-346, 224], [-326, 172], [-250, 160]], BK) + wh([[-262, 128], [-322, 122], [-376, 150], [-388, 212], [-362, 280]], 7) + shape([[-376, 300, 1], [-388, 350, 1], [-346, 308, 1], [-356, 290, 1]], HOT) +
    // foreleg over the edge, wrist loose
    shape([[150, 108, 1], [250, 96], [330, 104], [366, 140], [366, 220], [360, 290], [376, 330], [356, 362], [312, 356], [300, 318], [308, 240], [300, 176], [240, 156], [150, 158, 1]], WH) + clip([[150, 108, 1], [250, 96], [330, 104], [366, 140], [366, 220], [360, 290], [376, 330], [356, 362], [312, 356], [300, 318], [308, 240], [300, 176], [240, 156], [150, 158, 1]], shape([[290, 150, 1], [330, 190, 1], [324, 250, 1], [334, 300, 1], [320, 370, 1], [280, 370, 1]], 'url(#eTone)')) + nib([[260, 97], [330, 104], [366, 140], [366, 220], [360, 290], [376, 330], [356, 362], [312, 356], [300, 318], [308, 240], [300, 176], [262, 160]], 11) + nib([[326, 334], [324, 346], [328, 358]], 6) + nib([[348, 334], [348, 346], [344, 360]], 6) +
    g('translate(262 6) rotate(12) scale(.9)', ehead({ eyes: 'shut', grin: false, noCap: true })) + g('translate(250 24) rotate(4) scale(.92)', ecap(-6, 0, 34)));
}
export function nap() { return `<rect width="1200" height="900" fill="${HOT}"/><rect width="1200" height="900" fill="url(#eTone2)" opacity=".16"/>` + slash(-60, 830, 1260, 800, 120, BK, 12) + g('translate(0 30)', napCut()); }
export const size = { point: [1200, 1000], nap: [1200, 900], napCut: [1200, 820] };
export const beckonCut = () => g('translate(430 440)', beckonFig());
export const pointFigCut = () => g('translate(400 330) scale(.82)', pointFig());
size.pointFigCut = [1000, 1000];

// ticket between her teeth: portrait, and the app icon
export function teethFig({ bg = 0 } = {}) {
  const T = g('translate(6 118) rotate(-7)', `<path d="M-150 -46L150 -50V-14A16 16 0 0 0 150 18V52L-150 54V18A16 16 0 0 0 -150 -14Z" fill="${WH}" stroke="${BK}" stroke-width="11" stroke-linejoin="round"/><path d="M-144 -41H144V-20H-144Z" fill="${HOT}"/><path d="M-112 8H96" stroke="${BK}" stroke-width="9"/><path d="M84 -10L112 8L84 26Z" fill="${BK}"/><circle cx="-112" cy="8" r="10" fill="${WH}" stroke="${BK}" stroke-width="7"/><text x="-132" y="44" font-family="Dela Gothic One" font-size="18" fill="${BK}">K.D.A.</text><text x="130" y="44" text-anchor="end" font-family="Dela Gothic One" font-size="20" fill="${HOT}">子</text>`);
  return ehead({ look: 3, grin: false, bare: true }) + T +
    // muzzle and fangs close over the top edge
    shape([[0, 62], [-28, 66], [-62, 82], [-66, 104], [-38, 114], [0, 102]], BK) + shape([[0, 62], [28, 66], [62, 82], [66, 104], [38, 114], [0, 102]], WH) + wh([[-60, 84], [-66, 104], [-38, 114], [-2, 103]], 6) + nib([[60, 82], [67, 104], [38, 115], [0, 103]], 9, { ends: [.2, .3] }) + shape([[-46, 110, 1], [-24, 108, 1], [-36, 140, 1]], WH) + ink([[-46, 110], [-36, 141], [-24, 108]], 4, BK, { ends: [.6, .6] }) + shape([[24, 107, 1], [47, 109, 1], [36, 140, 1]], WH) + nib([[24, 107], [36, 141], [47, 109]], 5, { ends: [.6, .6] }) + nib([[0, 74], [0, 102]], 7, { ends: [1, 1] }) + shape([[-14, 56, 1], [0, 52], [15, 56, 1], [1, 74]], HOT);
}
export const teeth = () => `<rect width="1000" height="1000" fill="${HOT}"/>` + slash(-80, 780, 1080, 420, 330, BK, 11) + `<rect width="1000" height="1000" fill="url(#eTone2)" opacity=".16"/>` + g('translate(500 560) scale(1.7)', teethFig());
export const teethCut = () => g('translate(500 540) scale(1.75)', teethFig());
// front half of the two-car train in ink; she rides the roof
export function inkTrain(x, y, s = 1) {
  const car = (ox, cab) => { const p = cab ? 'M0 0V-170Q0 -190 20 -190H470Q540 -186 566 -110L580 -20V0Z' : 'M580 0V-190H20Q0 -190 0 -170V0Z'; return g(`translate(${ox} 0)`, `<path d="${p}" fill="${WH}" stroke="${BK}" stroke-width="10" stroke-linejoin="round"/><path d="M4 -70H${cab ? 572 : 576}V-4H4Z" fill="${HOT}"/><path d="M4 -76H574" stroke="${BK}" stroke-width="7"/>`, [0, 1, 2, 3, 4].map(i => { const a = 30 + i * 96; return i % 2 ? `<rect x="${a}" y="-160" width="70" height="156" fill="${WH}" stroke="${BK}" stroke-width="7"/><path d="M${a + 35} -160V-4" stroke="${BK}" stroke-width="5"/><rect x="${a + 9}" y="-148" width="18" height="58" fill="${BK}"/><rect x="${a + 43}" y="-148" width="18" height="58" fill="${BK}"/>` : `<rect x="${a}" y="-156" width="72" height="66" fill="${BK}"/><path d="M${a + 10} -100L${a + 40} -150H${a + 56}L${a + 26} -100Z" fill="${WH}"/>`; }).join(''), cab ? `<path d="M500 -160H532Q546 -140 554 -96H500Z" fill="${BK}"/><circle cx="556" cy="-44" r="13" fill="${WH}" stroke="${BK}" stroke-width="7"/>` : '', `<path d="M40 14H180M400 14H540" stroke="${BK}" stroke-width="24" stroke-linecap="round"/>`); };
  return g(`translate(${x} ${y}) scale(${s})`, car(-600, 0), `<rect x="-20" y="-170" width="22" height="160" fill="${BK}"/>`, car(0, 1));
}
export function roofFig() { // low, elbows out, belly on the roof, tail straight in the wind
  const tail = [[-250, 60], [-360, 20], [-470, 34], [-580, -4, 1], [-476, -14], [-360, -34], [-230, 0]];
  const body = [[170, 40], [120, -60], [0, -110], [-140, -96], [-246, -30], [-280, 60], [-250, 116], [-120, 124], [80, 122], [180, 116]];
  const arm = [[70, 40, 1], [130, 20], [186, 50], [206, 88], [250, 92], [286, 104], [284, 124], [180, 126], [120, 120], [76, 90, 1]];
  return shape(tail, BK) + wh([[-260, 40], [-360, 6], [-466, 20], [-540, 2]], 6) + shape([[-500, 30, 1], [-580, -4, 1], [-500, -12, 1], [-516, 8, 1]], HOT) +
    shape(body, WH) + clip(body, shape([[-400, -160, 1], [-30, -160, 1], [-10, -80, 1], [-40, -50, 1], [-6, 0, 1], [-36, 30, 1], [-10, 80, 1], [-30, 150, 1], [-400, 150, 1]], BK) + shape([[-20, 60, 1], [60, 70, 1], [120, 40, 1], [200, 60, 1], [200, 150, 1], [-20, 150, 1]], 'url(#eTone)')) + nib([[-30, -112], [60, -96], [120, -60], [160, 0]], 11) + wh([[-272, 40], [-244, -22], [-140, -84], [-40, -98]], 7) + wh([[-60, 60], [-110, 0], [-190, 10], [-222, 70], [-190, 112]], 6) + wh([[-60, 60], [-70, 100], [-20, 108], [-16, 120]], 6) +
    shape(arm, WH) + clip(arm, shape([[60, 80, 1], [160, 90, 1], [190, 104, 1], [290, 112, 1], [290, 140, 1], [60, 140, 1]], 'url(#eTone)')) + nib([[130, 20], [186, 50], [206, 88], [250, 92], [286, 104], [284, 124], [180, 127], [100, 122]], 10) + nib([[262, 106], [260, 114], [264, 124]], 5) +
    g('translate(150 -92) rotate(5) scale(.86)', ehead({ look: 9, capRot: -14 }));
}
export function roof(w = 1200, h = 1000) { return `<rect width="${w}" height="${h}" fill="${HOT}"/><rect width="${w}" height="${h}" fill="url(#eTone2)" opacity=".16"/>` + slash(-80, h * .3, w + 60, h * .16, 200, BK, 9) + slash(-60, h - 60, w + 60, h - 90, 170, BK, 21) + g(`translate(${w * .48} ${h - 440}) scale(1)`, roofFig()) + inkTrain(w * .4, h - 124, 1) + Array.from({ length: 9 }, (_, i) => ink([[-20, h * .42 + i * 37], [160, h * .42 + i * 37 - 4], [260 + (i * 97) % 200, h * .42 + i * 37 - 6]], 6, i % 2 ? WH : BK, { ends: [1, 0], belly: .01 })).join(''); }
export const roofCut = () => g('translate(620 260)', roofFig());
Object.assign(size, { roof: [1200, 1000], roofCut: [960, 420] });

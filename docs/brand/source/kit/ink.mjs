// A tiny drawing kit: splines with corners, tapered brush strokes, and helpers that return SVG strings.
export const r = n => Math.round(n * 10) / 10;
// points: [x, y] smooth, [x, y, 1] corner. Returns cubic segments.
function segs(pts, closed, k = 1 / 6) {
  const n = pts.length, out = [], at = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2), d = dist(p1, p2);
    const tan = (a, b, c, len) => { // tangent at b, scaled to this segment so uneven spacing doesn't overshoot
      const da = dist(a, b), dc = dist(b, c); const tx = (b[0] - a[0]) / da * dc + (c[0] - b[0]) / dc * da, ty = (b[1] - a[1]) / da * dc + (c[1] - b[1]) / dc * da;
      const m = Math.hypot(tx, ty) || 1; return [tx / m * len, ty / m * len];
    };
    const t1 = p1[2] || p0 === p1 ? [0, 0] : tan(p0, p1, p2, d * k * 2), t2 = p2[2] || p3 === p2 ? [0, 0] : tan(p1, p2, p3, d * k * 2);
    const c1 = p1[2] || p0 === p1 ? [p1[0] + (p2[0] - t2[0] - p1[0]) * .33, p1[1] + (p2[1] - t2[1] - p1[1]) * .33] : [p1[0] + t1[0], p1[1] + t1[1]];
    const c2 = p2[2] || p3 === p2 ? [p2[0] + (p1[0] + t1[0] - p2[0]) * .33, p2[1] + (p1[1] + t1[1] - p2[1]) * .33] : [p2[0] - t2[0], p2[1] - t2[1]];
    out.push([p1, c1, c2, p2]);
  }
  return out;
}
export function d(pts, closed = true) {
  const s = segs(pts, closed);
  return `M${r(s[0][0][0])} ${r(s[0][0][1])}` + s.map(([, a, b, c]) => `C${r(a[0])} ${r(a[1])} ${r(b[0])} ${r(b[1])} ${r(c[0])} ${r(c[1])}`).join('') + (closed ? 'Z' : '');
}
export const shape = (pts, fill, extra = '') => `<path d="${d(pts)}" fill="${fill}" ${extra}/>`;
// A pen stroke. w: max width; ends: [start, end] width factors (0 = sharp point); belly: where it's thickest (0..1)
export function pen(pts, w = 8, { ends = [0, 0], belly = .5, closed = false, power = .75 } = {}) {
  const line = [];
  for (const [a, b, c, e] of segs(pts, closed)) {
    const L = Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(c[0] - e[0], c[1] - e[1]);
    const m = Math.max(3, Math.round(L / 7));
    for (let i = line.length ? 1 : 0; i <= m; i++) { const t = i / m, u = 1 - t; line.push([u*u*u*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t*t*t*e[0], u*u*u*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t*t*t*e[1]]); }
  }
  let L = 0; const acc = [0]; for (let i = 1; i < line.length; i++) acc.push(L += Math.hypot(line[i][0] - line[i-1][0], line[i][1] - line[i-1][1]));
  const A = [], B = [];
  line.forEach((p, i) => {
    const t = acc[i] / (L || 1), q = line[Math.max(0, i - 1)], n = line[Math.min(line.length - 1, i + 1)];
    const dx = n[0] - q[0], dy = n[1] - q[1], m = Math.hypot(dx, dy) || 1;
    const k = closed ? 1 : t < belly ? ends[0] + (1 - ends[0]) * Math.pow(Math.sin(Math.PI / 2 * t / belly), power) : ends[1] + (1 - ends[1]) * Math.pow(Math.sin(Math.PI / 2 * (1 - t) / (1 - belly)), power);
    const h = w * k / 2; A.push([p[0] - dy / m * h, p[1] + dx / m * h]); B.unshift([p[0] + dy / m * h, p[1] - dx / m * h]);
  });
  const P = a => a.map(p => `${r(p[0])} ${r(p[1])}`).join('L');
  return closed ? `M${P(A)}ZM${P(B)}Z` : `M${P(A)}L${P(B)}Z`;
}
export const ink = (pts, w, col, o = {}) => `<path d="${pen(pts, w, o)}" fill="${col}" ${o.closed ? 'fill-rule="evenodd"' : ''}/>`;
let uid = 0; export const id = (p = 'k') => `${p}${++uid}`; export const resetIds = p => { uid = 0; };
export const clip = (pts, inner, rule = '') => { const i = id('c'); return `<clipPath id="${i}">${[].concat(typeof pts[0][0] === 'number' ? [pts] : pts).map(p => `<path d="${d(p)}"/>`).join('')}</clipPath><g clip-path="url(#${i})">${inner}</g>`; };
export const g = (t, ...inner) => `<g transform="${t}">${inner.join('')}</g>`;
export const mirror = (pts, cx) => pts.map(([x, y, c]) => [2 * cx - x, y, c]);
export const svg = (w, h, inner, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${defs ? `<defs>${defs}</defs>` : ''}${inner}</svg>`;
export const lin = (i, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1, extra = '') => `<linearGradient id="${i}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;
export const rad = (i, stops, cx = .5, cy = .5, rr = .5, extra = '') => `<radialGradient id="${i}" cx="${cx}" cy="${cy}" r="${rr}" ${extra}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('')}</radialGradient>`;
export const rnd = seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// five-petal sakura centred on 0,0
export const petal = (R, notch = .1) => `M0 0C${r(-R*.55)} ${r(-R*.3)} ${r(-R*.5)} ${r(-R*.85)} ${r(-R*.16)} ${r(-R)}L0 ${r(-R*(1-notch))}L${r(R*.16)} ${r(-R)}C${r(R*.5)} ${r(-R*.85)} ${r(R*.55)} ${r(-R*.3)} 0 0Z`;
export const sakura = (x, y, R, fill, rot = 0, core = '', stamens = '') => `<g transform="translate(${r(x)} ${r(y)}) rotate(${rot})">${[0,72,144,216,288].map(a => `<path d="${petal(R)}" transform="rotate(${a})" fill="${fill}"/>`).join('')}${core ? `<circle r="${r(R*.16)}" fill="${core}"/>` : ''}${stamens ? [36,108,180,252,324].map(a=>`<path d="M0 0V${r(-R*.42)}" transform="rotate(${a-36})" stroke="${stamens}" stroke-width="${r(R*.05)}" stroke-linecap="round"/>`).join('') : ''}</g>`;
export const paw = (x, y, s, fill, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})" fill="${fill}"><path d="M0 -2C7 -2 13 5 13 11C13 17 7 17 0 14C-7 17 -13 17 -13 11C-13 5 -7 -2 0 -2Z"/><ellipse cx="-14" cy="-5" rx="4.6" ry="6.4" transform="rotate(-24 -14 -5)"/><ellipse cx="-5.4" cy="-13" rx="4.8" ry="7" transform="rotate(-8 -5.4 -13)"/><ellipse cx="5.4" cy="-13" rx="4.8" ry="7" transform="rotate(8 5.4 -13)"/><ellipse cx="14" cy="-5" rx="4.6" ry="6.4" transform="rotate(24 14 -5)"/></g>`;

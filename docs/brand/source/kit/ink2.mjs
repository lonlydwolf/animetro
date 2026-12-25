// round 2 drawing kit: round 1's splines plus hatching, dry brush and glow helpers
export * from './ink.mjs';
import { d, r, ink, rnd, id, pen, shape } from './ink.mjs';
export const P = (p, f, x = '') => `<path d="${p}" fill="${f}" ${x}/>`;
export const pg = (pts, close = true) => 'M' + pts.map(p => `${r(p[0])} ${r(p[1])}`).join('L') + (close ? 'Z' : '');
export const st = (p, w, c, x = '') => `<path d="${p}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
export const box = pts => { const X = pts.map(p => p[0]), Y = pts.map(p => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
// straight-edged clip
export const cut = (pts, inner) => { const i = id('p'); return `<clipPath id="${i}"><path d="${pg(pts)}"/></clipPath><g clip-path="url(#${i})">${inner}</g>`; };
// points on a spline, evenly spaced
export function walk(pts, step = 8) { const q = pen(pts, 2, { ends: [1, 1], power: .01 }); const half = q.slice(1, -1).split('L').map(s => s.split(' ').map(Number)); const n = half.length / 2, out = []; let last = null; for (let i = 0; i < n; i++) { const a = half[i], b = half[half.length - 1 - i], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (!last || Math.hypot(m[0] - last[0], m[1] - last[1]) >= step) { out.push(m); last = m; } } return out; }
// a brush line with pressure: points are [x, y, corner, pressure]. Returns one path; round at the corners, like a loaded brush turning
export function vline(pts, W, col, { closed = false } = {}) {
  const f = pts.map(p => p[3] ?? 1), n = pts.length, L = []; const plain = pts.map(p => p.slice(0, 3));
  for (let i = 0; i < n - 1; i++) { // walk each span on the full spline so neighbours agree
    const w = spans(plain)[i]; const m = Math.max(4, Math.round(Math.hypot(w[3][0] - w[0][0], w[3][1] - w[0][1]) / 6)); for (let k = i ? 1 : 0; k <= m; k++) { const t = k / m, u = 1 - t, e = t * t * (3 - 2 * t); L.push([u*u*u*w[0][0]+3*u*u*t*w[1][0]+3*u*t*t*w[2][0]+t*t*t*w[3][0], u*u*u*w[0][1]+3*u*u*t*w[1][1]+3*u*t*t*w[2][1]+t*t*t*w[3][1], W * (f[i] + (f[i + 1] - f[i]) * e) / 2, k === m && plain[i + 1][2] ? 1 : 0]); }
  }
  const A = [], B = []; L.forEach((p, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1; A.push([p[0] - dy / q * p[2], p[1] + dx / q * p[2]]); B.unshift([p[0] + dy / q * p[2], p[1] - dx / q * p[2]]); });
  // split at corners so the outline never folds over itself
  const cuts = [0, ...L.map((p, i) => p[3] ? i : -1).filter(i => i > 0), L.length - 1]; let s = '';
  for (let c = 0; c < cuts.length - 1; c++) { const seg = L.slice(cuts[c], cuts[c + 1] + 1), a = [], b = []; seg.forEach((p, i) => { const q0 = seg[Math.max(0, i - 1)], q1 = seg[Math.min(seg.length - 1, i + 1)], dx = q1[0] - q0[0], dy = q1[1] - q0[1], q = Math.hypot(dx, dy) || 1; a.push([p[0] - dy / q * p[2], p[1] + dx / q * p[2]]); b.unshift([p[0] + dy / q * p[2], p[1] - dx / q * p[2]]); }); s += pg([...a, ...b]); }
  const dots = cuts.map(i => `<circle cx="${r(L[i][0])}" cy="${r(L[i][1])}" r="${r(L[i][2])}"/>`).join('');
  return { svg: `<g fill="${col}"><path d="${s}" fill-rule="nonzero" stroke="${col}" stroke-width=".8"/>${dots}</g>`, L };
}
function spans(pts, k = 1 / 6) { const n = pts.length, at = i => pts[Math.max(0, Math.min(n - 1, i))], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, out = [];
  for (let i = 0; i < n - 1; i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2), D = dist(p1, p2); const tan = (a, b, c) => { const da = dist(a, b), dc = dist(b, c), tx = (b[0] - a[0]) / da * dc + (c[0] - b[0]) / dc * da, ty = (b[1] - a[1]) / da * dc + (c[1] - b[1]) / dc * da, m = Math.hypot(tx, ty) || 1; return [tx / m * D * k * 2, ty / m * D * k * 2]; };
    const e1 = p1[2] || p0 === p1, e2 = p2[2] || p3 === p2, t1 = e1 ? [0, 0] : tan(p0, p1, p2), t2 = e2 ? [0, 0] : tan(p1, p2, p3); out.push([p1, e1 ? [p1[0] + (p2[0] - t2[0] - p1[0]) * .33, p1[1] + (p2[1] - t2[1] - p1[1]) * .33] : [p1[0] + t1[0], p1[1] + t1[1]], e2 ? [p2[0] + (p1[0] + t1[0] - p2[0]) * .33, p2[1] + (p1[1] + t1[1] - p2[1]) * .33] : [p2[0] - t2[0], p2[1] - t2[1]], p2]); }
  return out; }

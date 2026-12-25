// The lean archive of the three designs that aren't shipping.  node kit/reference.mjs → reference/<id>/{svg,png,tokens.json,livery.css} (README.md is written by hand)
import { mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, existsSync } from 'node:fs'; import { execFileSync } from 'node:child_process';
const K = ['night', 'tunnel', 'rail', 'ink', 'dim', 'platform', 'led'];
const R = {
  kami: { name: 'Kami', font: 'Stick', svg: '../svg/b', mark: '../svg/marks/b.svg', png: '../png/b', poses: ['beckon', 'fold', 'nap', 'point'], ren: { header: 'header' }, livery: { dark: ['#17131a', '#272029', '#46394a', '#fdf6f8', '#bcaec0', '#ff8fb0', '#ffc46b'], light: ['#ffffff', '#fdeaf0', '#f4c3d2', '#2a2148', '#665a80', '#bf2c63', '#8a5a00'] } },
  'stamp-rally': { name: 'Stamp Rally', font: 'RocknRoll One', svg: '../round2/svg/bc', mark: '../round2/svg/marks/bc.svg', png: '../round2/png/bc', poses: ['press', 'teeth', 'fold', 'hop', 'roll', 'seal', 'peek'], skip: ['pressCut', 'peekCut'], livery: { dark: ['#111a4d', '#1c2869', '#3545a0', '#ffffff', '#bcc7f4', '#ff8a9c', '#8fd4ff'], light: ['#ffffff', '#e9efff', '#bfcdf7', '#1a1157', '#4b5187', '#c4244a', '#1b45c9'] } },
  'one-stroke': { name: 'One Stroke', font: 'Dela Gothic One', svg: '../round2/svg/cd', mark: '../round2/svg/marks/cd.svg', png: '../round2/png/cd', poses: ['sit', 'run', 'leap', 'loop', 'spiral', 'peek', 'sitN'], livery: { dark: ['#170c33', '#251550', '#43308a', '#ffffff', '#c4b6f0', '#c4ff36', '#ab92ff'], light: ['#f7f4ff', '#e9e2ff', '#c9bbf7', '#150b2e', '#54477c', '#5a25e0', '#466300'] } } };
for (const [id, r] of Object.entries(R)) {
  const o = `reference/${id}`; for (const d of ['svg', 'png']) { rmSync(`${o}/${d}`, { recursive: true, force: true }); mkdirSync(`${o}/${d}`, { recursive: true }); }
  const slim = s => s.replace(/(\s(?:d|points)=")([^"]*)"/g, (_, a, d) => a + d.replace(/-?\d*\.\d{2,}/g, n => String(+(+n).toFixed(1))) + '"'); // coordinates only, never transforms
  for (const f of readdirSync(r.svg)) { const n = f.slice(0, -4); if (!f.endsWith('.svg') || n === 'preview' || r.skip?.includes(n)) continue; writeFileSync(`${o}/svg/${n.replace('word-', 'wordmark-')}.svg`, slim(readFileSync(`${r.svg}/${f}`, 'utf8'))); }
  writeFileSync(`${o}/svg/mark.svg`, readFileSync(r.mark));
  const jobs = [...r.poses.map(p => [`pose-${p}`, id === 'stamp-rally' ? 440 : 560]), ['icon-1024', 400, 'icon'], ['ticket-main', 1000, 'ticket'], ['line', 1000, 'watch-order-card'], ['preview', 700, 'link-preview'], ['app-album', 800, 'album']];
  for (const [n, w, as = n] of jobs) execFileSync('magick', [`${r.png}/${n}.png`, ...(as === 'album' ? ['-gravity', 'north', '-crop', '100%x60%+0+0', '+repage'] : []), '-resize', `${w}x>`, '-strip', `PNG32:${o}/png/${as}.png`]);
  writeFileSync(`${o}/tokens.json`, JSON.stringify({ id, name: r.name, shipping: false, titleFont: r.font, livery: Object.fromEntries(['dark', 'light'].map(m => [m, Object.fromEntries(K.map((k, i) => [k, r.livery[m][i]]))])) }, null, 2) + '\n');
  writeFileSync(`${o}/livery.css`, ['dark', 'light'].map(m => `[data-theme="${id}"]${m === 'light' ? '[data-mode="light"]' : ''} { ${K.map((k, i) => `--${k}: ${r.livery[m][i]}`).join('; ')}; color-scheme: ${m}; }`).join('\n') + '\n');
}
// smaller PNGs that keep soft edges (magick's palette has no part-transparent colours)
execFileSync('uvx', ['--with', 'pillow', 'python', '-c', `
import glob
from PIL import Image
for f in glob.glob('reference/*/png/*.png'):
    im = Image.open(f).convert('RGBA'); flat = im.getextrema()[3][0] == 255
    q = im.convert('RGB').quantize(256, method=0, dither=1) if flat and 'stamp-rally' in f else im.convert('RGB') if flat else im.quantize(256, method=2, dither=0) # full pictures stay true colour: a palette washes out her small red eye
    q.save(f, optimize=True)`], { stdio: 'inherit' });

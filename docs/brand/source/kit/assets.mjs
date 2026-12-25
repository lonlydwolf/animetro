// node kit/assets.mjs → packs/<id>/: icons, header marks, wordmarks, livery, licence, tokens. The originals are svg/<id>/{icon,icon-16,icon-32,header-*,wordmark-*}.svg, and svg/shadow-play/preview.svg for the link preview
import { readFileSync as rd, writeFileSync as wr, copyFileSync as cp, mkdirSync } from 'fs'; import { execFile } from 'child_process'; import { promisify } from 'util'; const run = promisify(execFile);
export const PACKS = {
  'shadow-play': { name: 'Shadow Play', src: 'svg/shadow-play', letter: 'bcd', font: 'zenantique', face: 'Zen Antique', dark: ['#150a2e', '#24124a', '#45287e', '#fff4ea', '#c3b0ea', '#ff7ab6', '#35e0d0'], light: ['#fdf5fc', '#f3e3f7', '#dcbfe6', '#1e0d3f', '#5f477e', '#b01464', '#0a6c74'] },
  signal: { name: 'Signal', src: 'svg/signal', letter: 'c', font: 'delagothicone', face: 'Dela Gothic One', dark: ['#0b0b10', '#1b1b22', '#36363f', '#ffffff', '#b3b3bd', '#12d98b', '#ff5a42'], light: ['#ffffff', '#efeff1', '#cdcdd4', '#0b0b10', '#56565f', '#08734a', '#cf210d'] },
  'night-network': { name: 'Night Network', src: 'svg/night-network', letter: 'd', font: 'zenmarugothic', face: 'Zen Maru Gothic', dark: ['#060812', '#11162c', '#272f5c', '#f4f1e2', '#a2abd4', '#ffd23f', '#35c6ff'], light: ['#eef4f7', '#dbe8ee', '#b4ccd8', '#0c1c33', '#44586d', '#0a5698', '#a3480a'] },
  'paper-lantern': { name: 'Paper Lantern', src: 'svg/paper-lantern', letter: 'bd', font: 'zenmarugothic', face: 'Zen Maru Gothic', dark: ['#0e2329', '#17363e', '#2d5660', '#fff6e0', '#a9c4c4', '#ffb65c', '#ffe08a'], light: ['#eff6f2', '#dcebe4', '#b4d0c5', '#12303a', '#435d66', '#9c400d', '#745500'] },
};
export const K = ['night', 'tunnel', 'rail', 'ink', 'dim', 'platform', 'led'];
export const livery = (id, p) => ['dark', 'light'].map(m => `[data-theme="${id}"]${m === 'light' ? '[data-mode="light"]' : ''} { ${p[m].map((c, i) => `--${K[i]}: ${c};`).join(' ')} color-scheme: ${m}; }\n`).join('');
// the macOS shape: an 824-pixel rounded square in the middle of 1024, corners as a superellipse, with the usual soft shadow
const squircle = (c, h, n = 5) => 'M' + Array.from({ length: 180 }, (_, i) => { const t = i / 180 * Math.PI * 2, f = v => Math.sign(v) * Math.abs(v) ** (2 / n); return `${(c + h * f(Math.cos(t))).toFixed(1)} ${(c + h * f(Math.sin(t))).toFixed(1)}`; }).join('L') + 'Z';
if (process.argv[1]?.endsWith('assets.mjs')) { await import('node:fs').then(f => f.mkdirSync('.work', { recursive: true }));
  const jobs = [], png = (svg, w, out) => jobs.push(async () => { const t = `.work/a_${out.replace(/\W/g, '_')}.png`; await run('resvg', ['-w', String(w), '--use-fonts-dir', '../fonts', svg, t]); await run('magick', [t, '-strip', '-define', 'png:compression-level=9', '-define', 'png:compression-filter=5', ...(w >= 180 && !out.includes('macos') ? ['-alpha', 'off'] : []), out]); });
  for (const [id, p] of Object.entries(PACKS)) {
    const o = `packs/${id}/`, s = p.src + '/'; mkdirSync(o, { recursive: true });
    for (const m of ['dark', 'light']) { cp(s + `header-${m}.svg`, o + `header-${m}.svg`); cp(s + `wordmark-${m}.svg`, o + `wordmark-${m}.svg`); }
    cp(s + 'icon-32.svg', o + 'favicon.svg'); png(s + 'icon-16.svg', 16, o + 'favicon-16.png'); png(s + 'icon-32.svg', 32, o + 'favicon-32.png');
    const icon = rd(s + 'icon.svg', 'utf8').replace(/^<svg [^>]*>/, '<svg x="100" y="100" width="824" height="824" viewBox="0 0 1024 1024">');
    wr(o + 'icon-macos.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><defs><clipPath id="mac"><path d="${squircle(512, 412)}"/></clipPath><filter id="macshadow" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="10"/></filter></defs><path d="${squircle(512, 412)}" transform="translate(0 11)" fill="#000" opacity=".32" filter="url(#macshadow)"/><g clip-path="url(#mac)">${icon}</g></svg>`);
    png(o + 'icon-macos.svg', 1024, o + 'icon-macos-1024.png');
    if (id === 'shadow-play') { for (const w of [16, 32]) png(s + `icon-macos-${w}.svg`, w, o + `icon-macos-${w}.png`); cp(s + 'icon.svg', o + 'icon.svg'); png(s + 'icon.svg', 180, o + 'apple-touch-icon.png'); png(s + 'icon.svg', 192, o + 'icon-192.png'); png(s + 'icon.svg', 512, o + 'icon-512.png'); png(s + 'preview.svg', 1200, o + 'link-preview.png');
      wr(o + 'stub-line.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-218 -92 430 104" width="430" height="104">' + [0, 1].map(i => `<g transform="translate(${-214 * i})"><path d="${i ? 'M0 0V-78Q0 -88 10 -88H196Q206 -88 206 -78V0Z' : 'M0 0V-78Q0 -88 10 -88H160Q190 -86 200 -50L206 -14V0Z'}M18 0H66V12H18ZM140 0H188V12H140ZM-8 -14H2V-7H-8Z" fill="#0c0716"/>${[0, 1, 2, 3].map(k => `<path d="M${16 + k * 38} -70h28v28h-28z" fill="${(k + i) % 3 ? '#fff3e2' : '#ffc86b'}"/>`).join('')}</g>`).join('') + '</svg>'); }
    wr(o + 'livery.css', livery(id, p)); if (p.font) cp(`kit/ofl/${p.font}.txt`, o + 'title-OFL.txt');
    wr(o + 'tokens.json', JSON.stringify({ id, name: p.name, titleFont: p.face, livery: Object.fromEntries(['dark', 'light'].map(m => [m, Object.fromEntries(p[m].map((c, i) => [K[i], c]))])) }, null, 2) + '\n');
  }
  const next = async () => { while (jobs.length) await jobs.shift()(); }; await Promise.all([next(), next(), next(), next()]);
}

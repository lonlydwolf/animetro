// Pictures, fonts, sound and embeds. Pictures are drawn and sound is written here in code, so no binary is committed
// and none of it is anybody's artwork; fonts are the same families Google Fonts serves, from pinned npm packages.
import { deflateSync, crc32 as zlibCrc } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { MissingFixture } from '../guard.mjs';

// ---- pictures ----
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = zlibCrc ?? (buf => { let c = 0xFFFFFFFF; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }); // zlib.crc32 is newer than Node 20
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
/** A picture of two colors split by a diagonal, both picked by `seed`: easy to tell apart, the same on every run. */
export function png(width, height, seed) {
  const h = createHash('sha256').update(seed).digest(), a = [h[0], h[1], h[2]].map(v => 60 + (v >> 1)), b = a.map(v => Math.round(v * 0.62));
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0, at = 0; y < height; y++) {
    rows[at++] = 0;
    for (let x = 0; x < width; x++) for (const v of (x * height + y * width < width * height ? a : b)) rows[at++] = v;
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
const SIZES = [[/\/banner\//, 950, 200], [/\/cover\/small\//, 100, 142], [/\/(cover|medium)\//, 230, 326], [/\/(avatar|character|staff)\//, 115, 115], [/./, 320, 180]];
const pictures = new Map();
export function image(world, { method, url }) {
  if (method !== 'GET') throw new MissingFixture(`picture ${method}`);
  const made = url.hostname === 'i.ytimg.com' || /test/.test(url.pathname); // a picture's address always comes from a fixture
  if (!made) throw new MissingFixture(`picture ${url.pathname}`);
  const [, w, h] = SIZES.find(([re]) => re.test(url.pathname));
  const key = `${w}x${h}${url.pathname}`;
  if (!pictures.has(key)) pictures.set(key, png(w, h, url.pathname));
  return { headers: { 'Content-Type': 'image/png' }, body: pictures.get(key) };
}

// ---- fonts ----
const require = createRequire(import.meta.url);
const FAMILIES = { 'Dela Gothic One': 'dela-gothic-one', DotGothic16: 'dotgothic16', 'Zen Kaku Gothic New': 'zen-kaku-gothic-new' };
const folder = name => dirname(require.resolve(`@fontsource/${name}/package.json`));
export function font(world, { url }) {
  if (url.hostname === 'fonts.googleapis.com' && url.pathname === '/css2') {
    const css = url.searchParams.getAll('family').map(f => {
      const [family, axes] = f.split(':'), name = FAMILIES[family], weights = axes ? axes.replace('wght@', '').split(';') : ['400'];
      if (!name) throw new MissingFixture(`font family ${family}: pin its @fontsource package and add it to FAMILIES`);
      return weights.map(w => readFileSync(join(folder(name), `${w}.css`), 'utf8')
        // the woff2 only, from the host Google serves it from
        .replace(/url\(\.\/files\/([^)]+\.woff2)\) format\('woff2'\), url\([^)]+\) format\('woff'\)/g, `url(https://fonts.gstatic.com/s/${name}/$1) format('woff2')`)).join('\n');
    }).join('\n');
    return { headers: { 'Content-Type': 'text/css' }, body: css };
  }
  const m = url.hostname === 'fonts.gstatic.com' && url.pathname.match(/^\/s\/([a-z0-9-]+)\/([a-z0-9-]+\.woff2)$/);
  if (!m || !Object.values(FAMILIES).includes(m[1])) throw new MissingFixture(`font ${url.pathname}`);
  return { headers: { 'Content-Type': 'font/woff2' }, body: readFileSync(join(folder(m[1]), 'files', m[2])) };
}

// ---- sound ----
const oggTable = Array.from({ length: 256 }, (_, n) => { let c = n << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04C11DB7 : c << 1; return c >>> 0; });
const oggPage = (flags, granule, sequence, packets) => {
  const head = Buffer.alloc(27 + packets.length);
  head.write('OggS', 0, 'latin1'); head[5] = flags; head.writeBigUInt64LE(BigInt(granule), 6); head.writeUInt32LE(1, 14); head.writeUInt32LE(sequence, 18);
  head[26] = packets.length; packets.forEach((p, i) => { head[27 + i] = p.length; });
  const page = Buffer.concat([head, ...packets]);
  let crc = 0; for (const b of page) crc = ((crc << 8) ^ oggTable[((crc >>> 24) ^ b) & 255]) >>> 0;
  page.writeUInt32LE(crc, 22);
  return page;
};
/** An Ogg Opus file of digital silence, `seconds` long. */
export function silence(seconds) {
  const start = Buffer.alloc(19); start.write('OpusHead', 0, 'latin1'); start.set([1, 1], 8); start.writeUInt32LE(48000, 12);
  const tags = Buffer.alloc(20); tags.write('OpusTags', 0, 'latin1'); tags.writeUInt32LE(4, 8); tags.write('test', 12, 'latin1');
  const packet = Buffer.from([0xF8, 0xFF, 0xFE]); // 20 ms of nothing
  const pages = [oggPage(2, 0, 0, [start]), oggPage(0, 0, 1, [tags])];
  for (let s = 1; s <= seconds; s++) pages.push(oggPage(s === seconds ? 4 : 0, s * 48000, s + 1, Array(50).fill(packet)));
  return Buffer.concat(pages);
}
let quiet;
export function media(world, { method, url, headers }) {
  if (!['GET', 'HEAD'].includes(method) || !/^\/test-\d+-(OP|ED)1\.ogg$/.test(url.pathname)) throw new MissingFixture(`media ${method} ${url.pathname} (only the silent Ogg files are fixtures)`);
  quiet ??= silence(90);
  const range = headers.range?.match(/^bytes=(\d+)-(\d*)$/), all = { 'Content-Type': 'audio/ogg', 'Accept-Ranges': 'bytes' };
  if (!range) return { headers: all, body: quiet };
  const from = +range[1], to = Math.min(range[2] ? +range[2] : Infinity, quiet.length - 1);
  if (from > to) return { status: 416, headers: { ...all, 'Content-Range': `bytes */${quiet.length}` } };
  return { status: 206, headers: { ...all, 'Content-Range': `bytes ${from}-${to}/${quiet.length}` }, body: quiet.subarray(from, to + 1) };
}

// ---- pages of other sites ----
export function youtube(world, { url }) {
  if (!/^\/embed\/testTrailer\d+$/.test(url.pathname)) throw new MissingFixture(`YouTube ${url.pathname}`);
  return { headers: { 'Content-Type': 'text/html' }, body: '<!doctype html><title>Test trailer</title><body style="margin:0;background:#234;color:#fff">Test trailer' };
}
// AniList's login page: approves at once as `world.approves` and goes back to this app, as it does when you're still
// signed in there. world.approves: null shows the page and waits, as if nobody pressed Approve.
export function anilistSite(world, { url }) {
  if (url.pathname !== '/api/v2/oauth/authorize') throw new MissingFixture(`anilist.co ${url.pathname}`);
  const note = { login: true };
  if (!world.approves) return { headers: { 'Content-Type': 'text/html' }, body: '<!doctype html><title>Test login</title>Approve?', note };
  const back = new URLSearchParams({ access_token: world.accounts[world.approves].token, token_type: 'Bearer', expires_in: '31536000', state: world.loginState ?? url.searchParams.get('state') });
  // where AniList sends the answer is registered with the client: the Mac app's is its own scheme
  return { status: 302, headers: { Location: `${url.searchParams.get('client_id') === '56211' ? 'animetro://auth' : `${world.origin}/pass.html`}#${back}` }, note };
}

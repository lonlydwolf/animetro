// Checks that the app hangs together: every page's scripts and styles exist, every module import
// resolves, and every link between pages points at a page that exists. Catches broken moves and renames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsFiles, brokenImports, importCycles, loadedBy } from './js-files.mjs';
import { check as checkFonts } from '../tools/fonts.mjs';
import { text as versionText } from '../tools/version.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(root, 'web');
const pages = readdirSync(web).filter(f => f.endsWith('.html'));
const scripts = jsFiles(join(web, 'js')); // nested too: 'frontend/profile/pass.js'
const read = f => readFileSync(join(web, f), 'utf8');

test('every page loads styles and scripts that exist', () => {
  for (const page of pages) {
    const html = read(page);
    const refs = [...html.matchAll(/(?:src|href)="([^"#?:]+\.(?:js|css|svg|png))"/g)].map(m => m[1]);
    assert.ok(refs.some(r => r.endsWith('.js')), `${page} loads a script`);
    for (const ref of refs) assert.ok(existsSync(join(web, ref)), `${page} -> ${ref}`);
  }
});

test('every page has the packs\' shared styles after its own, before the script that adds the pack in use', () => {
  for (const page of pages) {
    const html = read(page), at = ['css/style.css', 'packs/shared.css', 'js/frontend/shell/boot.js'].map(f => html.indexOf(`"${f}"`));
    assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], page);
  }
});

test('every module import resolves', () => {
  assert.ok(scripts.length > 30, 'found the compiled modules');
  // each import is resolved from the importing file's own folder (js-files.test.mjs shows a broken nested one fails)
  assert.deepEqual(brokenImports(join(web, 'js')).map(([file, spec]) => `js/${file} imports ${spec}`), []);
});

test('no module imports itself in a circle', () => {
  // login.js, session.js, gql.js and identity.js build on each other in that order; a circle would let one run before
  // what it needs
  assert.deepEqual(importCycles(join(web, 'js')), []);
});

test('every page takes in a login, whichever page AniList sends the rider back to', () => {
  for (const page of pages) {
    const entry = read(page).match(/<script type="module" src="js\/([^"]+)"/)?.[1];
    assert.ok(entry && loadedBy(join(web, 'js'), entry).has('backend/account/login.js'), page);
  }
});

test('every link between pages points at a page that exists', () => {
  const sources = [...pages.map(p => read(p)), ...scripts.map(f => read('js/' + f))];
  const linked = new Set(sources.flatMap(s => [...s.matchAll(/['"`(]([a-z]+\.html)/g)].map(m => m[1])));
  assert.ok(linked.size > 5);
  for (const page of linked) assert.ok(pages.includes(page), `link to missing page ${page}`);
});

// The Content-Security-Policy, the one copy every page must carry verbatim (the HTML pages aren't generated, so each
// page has it in a <meta>). Change it here and in all pages together. Why each source is there:
//   style-src 'unsafe-inline': pages and scripts set per-item colors and sizes with style="" attributes
//     (e.g. style="--c:#e4a15d"), which no hash or nonce can cover. Scripts stay strict: no inline, no eval.
//   font-src 'self': the fonts are the app's own (web/fonts/, written by `npm run fonts`, and the packs' title fonts); no
//     page asks Google Fonts.
//   img-src: AniList covers, banners, avatars and link icons (s4.anilist.co); Crunchyroll episode stills from
//     AniList; Kitsu episode stills; the YouTube trailer still in the Mac app; data: for the blank
//     placeholder; blob: for the share-card preview. The Mac app's __image route is 'self'.
//   connect-src: AniList GraphQL, Kitsu, Simkl, and AnimeThemes' GraphQL API (opening and ending themes, asked
//     only while Opening jingles is switched on; see src/backend/jingles). frame-src: the YouTube trailer embed.
//   media-src: AnimeThemes' audio (a.animethemes.moe, Ogg) and video (v.animethemes.moe, WebM) servers, for the
//     themes the anime page and the quiz play in an <audio> element. Without it media falls back to default-src
//     'self' and every theme would be blocked. Nothing in Animetro plays its own media files (chimes are synthesised).
// frame-ancestors would be ignored in a <meta>, so it isn't here.
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob: https://s4.anilist.co https://img1.ak.crunchyroll.com https://media.kitsu.app https://media.kitsu.io https://i.ytimg.com",
  "connect-src 'self' https://graphql.anilist.co https://kitsu.io https://api.simkl.com https://graphql.animethemes.moe",
  'media-src https://a.animethemes.moe https://v.animethemes.moe',
  'frame-src https://www.youtube-nocookie.com',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

test('every page carries the same Content-Security-Policy, ahead of anything it governs', () => {
  assert.ok(!/unsafe-eval/.test(CSP) && /script-src 'self';/.test(CSP), 'scripts stay strict');
  for (const page of pages) {
    const html = read(page);
    const metas = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g)];
    assert.equal(metas.length, 1, `${page} has one CSP meta`);
    assert.equal(metas[0][1], CSP, `${page} carries the canonical policy`);
    const at = metas[0].index;
    for (const tag of ['<link', '<script', '<style']) {
      const first = html.indexOf(tag);
      assert.ok(first === -1 || first > at, `${page}: CSP meta comes before the first ${tag}`);
    }
  }
});

test('the fonts are the app\'s own: every page loads css/fonts.css, and web/fonts/ covers what the pages write', () => {
  for (const page of pages) {
    const html = read(page);
    assert.ok(html.indexOf('href="css/fonts.css"') > 0 && html.indexOf('href="css/fonts.css"') < html.indexOf('href="css/style.css"'), `${page} loads css/fonts.css before style.css`);
    assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/, `${page} asks Google Fonts for nothing`);
  }
  assert.deepEqual(checkFonts(), [], 'run `npm run fonts`');
});

// Icons and link preview (docs/brand.md). The tab's three are the pack's (boot.ts changes them); the rest are always the
// first pack's: a home screen keeps what it was given, and a chat app doesn't know who sent a link.
const pngSize = f => { const b = readFileSync(join(web, f)); assert.equal(b.toString('latin1', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
test('every page has the tab icons, Apple icon, manifest, theme color and link preview', () => {
  const pack = 'packs/shadow-play', image = `https://raw.githubusercontent.com/lonlydwolf/animetro/main/web/${pack}/link-preview.png`;
  for (const page of pages) {
    const html = read(page);
    assert.deepEqual([...html.matchAll(/<link rel="icon" href="([^"]+)"/g)].map(m => m[1]), [`${pack}/favicon-16.png`, `${pack}/favicon-32.png`, `${pack}/favicon.svg`], `${page} tab icons`);
    for (const tag of [`<link rel="apple-touch-icon" sizes="180x180" href="${pack}/apple-touch-icon.png">`, '<link rel="manifest" href="manifest.webmanifest">', '<meta name="theme-color" content="#131833">',
      '<meta name="description" content="Anime watch orders as train lines.">', `<meta property="og:image" content="${image}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
      '<meta name="twitter:card" content="summary_large_image">', `<meta name="twitter:image" content="${image}">`]) assert.ok(html.includes(tag), `${page}: ${tag}`);
    assert.match(html, /<meta property="og:image:alt" content="Animetro\. [^"]+">/, page);
  }
  for (const n of [16, 32]) assert.deepEqual(pngSize(`${pack}/favicon-${n}.png`), [n, n]);
  assert.deepEqual(pngSize(`${pack}/apple-touch-icon.png`), [180, 180]);
  assert.deepEqual(pngSize(`${pack}/link-preview.png`), [1200, 630]);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.name, 'Animetro');
  assert.deepEqual(manifest.icons.map(i => i.sizes), ['192x192', '512x512']);
  for (const icon of manifest.icons) {
    assert.equal(icon.purpose, 'any', 'her ears reach the edges: not maskable');
    assert.deepEqual(pngSize(icon.src), icon.sizes.split('x').map(Number), icon.src);
  }
});

test("the About page's version is package.json's (npm version writes it)", () => {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(readFileSync(join(root, 'src/frontend/shell/version.ts'), 'utf8'), versionText(version), 'run `node tools/version.mjs`');
});

test('pages have no inline scripts or event-handler attributes (the CSP would block them)', () => {
  for (const page of pages) {
    const html = read(page);
    for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.match(tag, /\ssrc="/, `${page}: ${tag} has a src`);
    assert.doesNotMatch(html, /<[^>]+\son[a-z]+=/i, `${page} has no on*= handlers`);
  }
});

test('every origin the scripts call is in connect-src', () => {
  // API base addresses are module constants: const API = 'https://graphql.anilist.co', and so on
  const connect = CSP.match(/connect-src ([^;]+)/)[1].split(' ');
  const found = scripts.flatMap(file => [...read('js/' + file).matchAll(/const \w+ = '(https:\/\/[^/']+)[^']*';/g)].map(m => [file, m[1]]));
  assert.ok(found.length >= 3, 'found the API constants');
  for (const [file, origin] of found) assert.ok(connect.includes(origin), `js/${file}: ${origin} missing from connect-src`);
});

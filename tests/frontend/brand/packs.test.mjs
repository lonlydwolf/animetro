// Every pack is whole: its entry, its folder with the same file names as the others, and its card file.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PACKS, packOf } from '../../../web/js/frontend/brand/packs.js';

const packs = new URL('../../../web/packs/', import.meta.url);
const FILES = ['pack.css', 'mark.svg', 'header-dark.svg', 'header-light.svg', 'wordmark-dark.svg', 'wordmark-light.svg', 'favicon.svg', 'favicon-16.png', 'favicon-32.png',
  'icon-macos-1024.png', 'pose-loading.webp', 'pose-empty.webp', 'pose-complete.webp', 'cat-line.webp', 'cat-year.webp', 'title.woff', 'title-OFL.txt'];

test('every pack has its files, its styles and its five drawing functions', async () => {
  assert.deepEqual(readdirSync(packs, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(), PACKS.map(p => p.id).sort());
  for (const p of PACKS) {
    for (const f of FILES) assert.ok(existsSync(new URL(`${p.id}/${f}`, packs)), `${p.id}/${f}`);
    const css = readFileSync(new URL(`${p.id}/pack.css`, packs), 'utf8');
    assert.ok(css.includes(`[data-kodama="${p.id}"]`), `${p.id}/pack.css styles its own pack`);
    assert.match(css, /\.stub-mark::after \{[^}]*mask-image: var\(--kodama-mark\)/, `${p.id}/pack.css gives its stamp her head (used in shared.css, the address would be beside that file)`);
    for (const [, file] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(existsSync(new URL(`${p.id}/${file}`, packs)), `${p.id}/pack.css: ${file}`);
    const cards = await p.cards();
    for (const f of ['ticket', 'line', 'pass', 'year', 'stamp']) assert.equal(typeof cards[f], 'function', `${p.id} draws ${f}`);
  }
});

test('Shadow Play is the look for everybody who chose none, or one this version lacks', () => {
  assert.equal(PACKS[0].id, 'shadow-play');
  for (const id of [null, undefined, '', 'no-such-pack']) assert.equal(packOf(id), PACKS[0]);
});

// The helpers that make values safe in a page (frontend/shell/escape.ts), and title() (title.ts). Plain Node, no
// tests/setup.mjs: code that only draws markup or names a show must not need the browser or api.ts's start-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, safeUrl, safeColor, safeFilename } from '../../../web/js/frontend/shell/escape.js';
import { title } from '../../../web/js/title.js';

test('esc makes any value safe in markup and attributes', () => {
  assert.equal(esc(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
  assert.equal(esc(false), 'false');
});

const HOSTILE = 'https://s4.anilist.co/x.jpg" onerror="alert(localStorage.getItem(\'animetro.token\'))';

test('only plain https addresses get into attributes', () => {
  assert.equal(safeUrl('https://s4.anilist.co/file/cover.jpg'), 'https://s4.anilist.co/file/cover.jpg');
  assert.equal(safeUrl(HOSTILE), '');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('http://example.com/a.jpg'), '');
  assert.equal(safeUrl(null), '');
});

test('only hex colors get into CSS, anything else falls back', () => {
  assert.equal(safeColor('#e4a15d'), '#e4a15d');
  assert.equal(safeColor('red;background:url(x)'), 'var(--rail)');
  assert.equal(safeColor(undefined, '#fff'), '#fff');
});

test('file names built from titles or usernames carry no markup', () => {
  assert.equal(safeFilename('Gangester-animetro-pass.png'), 'Gangester-animetro-pass.png');
  assert.equal(safeFilename('x"><img src=x onerror="alert(1)">.png'), 'x-img-src-x-onerror-alert-1-.png');
  assert.equal(safeFilename('../../etc/passwd'), 'etc-passwd');
  assert.equal(safeFilename(''), 'animetro');
});

test('title: English, else romaji, else Untitled', () => {
  assert.equal(title({ title: { english: 'Attack on Titan', romaji: 'Shingeki no Kyojin' } }), 'Attack on Titan');
  assert.equal(title({ title: { english: null, romaji: 'Shingeki no Kyojin' } }), 'Shingeki no Kyojin');
  assert.equal(title({ title: { english: '', romaji: '' } }), 'Untitled');
  assert.equal(title(null), 'Untitled');
});

test('both load without the browser stand-ins', () => {
  for (const name of ['location', 'document', 'window']) assert.equal(name in globalThis, false, name);
});

test('api.js still hands out the same title', async () => {
  // it needs the browser stand-ins, so load it in a child process
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
    await import(${JSON.stringify(new URL('../../setup.mjs', import.meta.url).href)});
    const api = await import(${JSON.stringify(new URL('../../../web/js/api.js', import.meta.url).href)});
    const t = await import(${JSON.stringify(new URL('../../../web/js/title.js', import.meta.url).href)});
    console.log(api.title === t.title);`], { encoding: 'utf8' });
  assert.equal(out.trim(), 'true');
});

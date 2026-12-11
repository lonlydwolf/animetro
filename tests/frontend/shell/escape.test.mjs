// The helpers that make values safe in a page (frontend/shell/escape.ts). Plain Node, no
// tests/setup.mjs: code that only draws markup must not need the browser or the login's start-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, safeUrl, safeColor, safeFilename } from '../../../web/js/frontend/shell/escape.js';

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

test('runs without the browser stand-ins', () => {
  for (const name of ['location', 'document', 'window']) assert.equal(name in globalThis, false, name);
});

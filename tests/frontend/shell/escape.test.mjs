// The text helpers that load without a page: esc() (frontend/shell/escape.ts) and title() (title.ts). Plain Node, no
// tests/setup.mjs: code that only draws markup or names a show must not need the browser or api.ts's start-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from '../../../web/js/frontend/shell/escape.js';
import { title } from '../../../web/js/title.js';

test('esc makes any value safe in markup and attributes', () => {
  assert.equal(esc(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
  assert.equal(esc(false), 'false');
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

test('ui.js and api.js still hand out the same esc and title', async () => {
  // they need the browser stand-ins, so load them in a child process
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
    await import(${JSON.stringify(new URL('../../setup.mjs', import.meta.url).href)});
    const ui = await import(${JSON.stringify(new URL('../../../web/js/ui.js', import.meta.url).href)});
    const api = await import(${JSON.stringify(new URL('../../../web/js/api.js', import.meta.url).href)});
    const e = await import(${JSON.stringify(new URL('../../../web/js/frontend/shell/escape.js', import.meta.url).href)});
    const t = await import(${JSON.stringify(new URL('../../../web/js/title.js', import.meta.url).href)});
    console.log(ui.esc === e.esc, api.title === t.title);`], { encoding: 'utf8' });
  assert.equal(out.trim(), 'true true');
});

// Reading what GitHub says about a release: only a real, newer, installable one counts, and nothing in it is trusted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dmgOf, newer, noteLines, pageOf, readRelease } from '../../../web/js/backend/updates/release.js';
import { release } from '../../support/services/github.mjs';

test('versions compare as three numbers', () => {
  for (const [a, b] of [['1.4.1', '1.4.0'], ['1.10.0', '1.9.9'], ['2.0.0', '1.99.99'], ['1.4.10', '1.4.9']]) {
    assert.equal(newer(a, b), true, `${a} > ${b}`);
    assert.equal(newer(b, a), false, `${b} < ${a}`);
  }
  assert.equal(newer('1.4.0', '1.4.0'), false);
  for (const odd of ['', '1.5', '1.5.0.1', 'v1.5.0', '1.5.0-beta.1', '01.5.0', '1.5.0\n', '1e3.0.0', '9999999.0.0']) {
    assert.equal(newer(odd, '1.4.0'), false, JSON.stringify(odd));
    assert.equal(newer('2.0.0', odd), false, JSON.stringify(odd));
  }
});

test('a published release with its .dmg is read', () => {
  const { version, notes } = readRelease(release('1.5.0'));
  assert.equal(version, '1.5.0');
  assert.match(notes, /Night trains/);
  assert.equal(readRelease(release('1.5.0', { body: null })).notes, '');
  assert.equal(readRelease(release('1.5.0', { body: 'x'.repeat(1e6) })).notes.length, 20_000);
});

test('drafts, prereleases, and anything that is not a release of ours are ignored', () => {
  for (const more of [{ draft: true }, { prerelease: true }, { draft: undefined }, { prerelease: 'false' }, { tag_name: 'v1.5.0-beta.1' }, { tag_name: '1.5.0' }, { tag_name: 'v1.5' }, { tag_name: 'v1.5.0"><img src=x>' }, { tag_name: 150 }, { tag_name: undefined },
    { assets: undefined }, { assets: [] }, { assets: [null, 'x'] }, { assets: release('1.6.0').assets },
    ...['https://evil.example/Animetro-1.5.0-macOS.dmg', 'http://github.com/lonlydwolf/animetro/releases/download/v1.5.0/Animetro-1.5.0-macOS.dmg', 'https://github.com/somebody/animetro/releases/download/v1.5.0/Animetro-1.5.0-macOS.dmg', 'javascript:alert(1)'].map(u => ({ assets: [{ name: 'Animetro-1.5.0-macOS.dmg', browser_download_url: u }] }))]) {
    assert.equal(readRelease(release('1.5.0', more)), null, JSON.stringify(more).slice(0, 100));
  }
  for (const odd of [null, undefined, 'text', 1, [], {}, { message: 'API rate limit exceeded' }]) assert.equal(readRelease(odd), null, JSON.stringify(odd));
});

test("links are this repository's, made from the version alone", () => {
  assert.equal(pageOf('1.5.0'), 'https://github.com/lonlydwolf/animetro/releases/tag/v1.5.0');
  assert.equal(dmgOf('1.5.0'), 'https://github.com/lonlydwolf/animetro/releases/download/v1.5.0/Animetro-1.5.0-macOS.dmg');
});

test('notes become plain lines, without how to install', () => {
  assert.deepEqual(noteLines(release('1.5.0').body), [
    { kind: 'heading', text: 'Added' }, { kind: 'item', text: 'Night trains: a new night line on My map.' }, { kind: 'item', text: 'A bell at the last stop.' },
    { kind: 'heading', text: 'Fixed' }, { kind: 'item', text: 'The clock runs on time.' },
  ]);
  assert.deepEqual(noteLines('One\r\n\r\n* two\n#nothing special\n<b>x</b>'), [{ kind: 'text', text: 'One' }, { kind: 'item', text: 'two' }, { kind: 'text', text: '#nothing special' }, { kind: 'text', text: '<b>x</b>' }]);
  assert.deepEqual(noteLines('a\u202egpj.exe'), [{ kind: 'text', text: 'agpj.exe' }]);
  assert.deepEqual(noteLines('\n \n- \n'), []);
  const start = performance.now(); // nothing in 20,000 hostile characters makes it slow
  for (const s of ['[', '[](', '[a](b', '*', ' ', '# ']) noteLines(s.repeat(20_000 / s.length));
  assert.ok(performance.now() - start < 2000);
});

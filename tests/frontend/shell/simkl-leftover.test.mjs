// What backup sync to Simkl left in the browser is removed, and nothing else is.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forgetSimkl } from '../../../web/js/frontend/shell/simkl-leftover.js';

const stored = () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map(k => [k, localStorage.getItem(k)]));

test('every key backup sync stored goes, every other stays, and nothing is sent', t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const others = { 'animetro.token': 'anilist', 'animetro.client': '1', 'animetro.user': 'someone', 'animetro.adult': '1', 'animetro.unconfirmed.t:1': '[]', 'animetro.syncopated': 'x', 'animetro.simkl': 'x' };
  const left = { 'animetro.sync': '1', 'animetro.simkl.client': 'cid', 'animetro.simkl.token': '{"access":"a","refresh":"r","expires":1}', 'animetro.simkl.lastWrite': '1' };
  for (const [k, v] of Object.entries({ ...others, ...left })) localStorage.setItem(k, v);
  forgetSimkl();
  assert.deepEqual(stored(), others);
  forgetSimkl(); // the next page finds nothing to do
  assert.deepEqual(stored(), others);
  assert.equal(fetch.mock.callCount(), 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';

// The worker's own globals, stood in for: it is a plain script that listens and answers
test('a worker that can\'t draw answers null, so the page makes the picture itself', async () => {
  let hear, draws = true;
  const drawn = [];
  globalThis.addEventListener = (_, f) => { hear = f; };
  globalThis.OffscreenCanvas = class { getContext() { return draws ? { drawImage: (...a) => drawn.push(a) } : null; } async convertToBlob() { return 'png'; } };
  await import('../../../web/js/frontend/sharing/png-worker.js');
  const ask = data => new Promise(done => { globalThis.postMessage = done; hear({ data }); });
  const card = { width: 2, height: 1 };
  assert.equal(await ask(card), 'png');
  assert.deepEqual(drawn, [[card, 0, 0]]);
  draws = false;
  assert.equal(await ask(card), null);
});

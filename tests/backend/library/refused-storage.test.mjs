// The unconfirmed changes while the browser refuses storage, and with it what else belongs to it: Firefox's
// BroadcastChannel can't be made, and every browser's Web Locks reject. A save then goes on as before, kept in this page.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const refuse = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
const asked = [];
const locks = { request: async name => { asked.push(name); refuse(); }, query: async () => { asked.push('query'); refuse(); } };
for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, name, { get: refuse, configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
globalThis.BroadcastChannel = class { constructor() { refuse(); } };
const { changes } = await import('../../../web/js/backend/library/unconfirmed.js'); // as every page loads it

test('a save is kept in this page, and nothing it asks the browser for stops it', async () => {
  const rider = { riderId: 7, canWrite: true, account: 't:a' }, change = { media: 1, sent: { progress: 3 }, before: { progress: 2 } };
  const open = () => changes.list(rider).map(c => [c.media, c.sent]);
  const unheard = [], caught = e => unheard.push(e);
  process.on('unhandledRejection', caught);
  try {
    const lost = changes.sending(rider, [change]);
    assert.deepEqual(open(), [[1, { progress: 3 }]]);
    lost.settle(1, 'unconfirmed');
    await changes.refresh();
    assert.deepEqual(open(), [[1, { progress: 3 }]], 'its answer never came, so it stays');
    changes.sending(rider, [change]).settle(1, 'saved');
    assert.deepEqual(open(), [], 'a later save of the same show that AniList confirmed');
    await new Promise(r => setImmediate(r));
  } finally { process.off('unhandledRejection', caught); }
  assert.deepEqual(unheard, []);
  assert.equal(asked.length, 3, 'a lock for each save, and one look at them');
});

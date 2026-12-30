// The account while the browser refuses storage: reading window.localStorage or window.sessionStorage itself throws. Nobody
// is signed in, nothing is remembered, and nothing stops the page.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const areas = [localStorage, sessionStorage];
for (const name of ['localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, name, { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); }, configurable: true });
}
let reloads = 0;
location.reload = () => { reloads++; };
globalThis.history = { replaceState: () => { location.hash = ''; } };
globalThis.fetch = async () => { throw new Error('nobody is signed in, so there is nobody to ask about'); };
location.hash = '#access_token=planted&state=guess'; // a login coming back: its one-time state couldn't be kept
const account = await import('../../../web/js/backend/account/index.js');

test('a login can\'t be told from a crafted link, so it is refused, and its token leaves the address', () => {
  assert.equal(account.loginRejected, true);
  assert.equal(location.hash, '');
});

test('nobody is signed in, and logging in and out are no errors', async () => {
  assert.equal(await account.me(), null);
  account.useUsername('test_rider');
  account.setClientId('123');
  assert.equal(new URL(account.loginUrl()).searchParams.get('client_id'), '');
  account.logout();
  assert.equal(await account.me(), null);
  assert.deepEqual(account.identity(), { riderId: null, canWrite: false, account: '' });
});

test('a storage event is no error', async t => {
  const errors = [], caught = e => errors.push(e); // an event listener's error goes to the process
  process.on('uncaughtException', caught);
  t.after(() => process.off('uncaughtException', caught));
  for (const storageArea of [...areas, null]) dispatchEvent(Object.assign(new Event('storage'), { key: 'animetro.token', storageArea }));
  await new Promise(r => setImmediate(r));
  assert.deepEqual({ errors, reloads }, { errors: [], reloads: 0 });
});

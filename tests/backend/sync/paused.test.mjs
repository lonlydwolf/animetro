// Backup sync as it ships: paused. With a Simkl login still stored from before, nothing reaches Simkl (no login, no
// read, no renewal, no write) and nothing stored is deleted until you choose to forget it.
import '../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_SYNC, send, simklLibrary, startLogin, waitForLogin, simklStored, forgetSimkl } from '../../../web/js/backend/sync/index.js';

const KEYS = ['animetro.sync', 'animetro.simkl.client', 'animetro.simkl.token'];
const snapshot = () => KEYS.map(k => localStorage.getItem(k));
// a login from before the pause, due for renewal: the case most likely to ask Simkl for something
const leftover = (expires = Date.now() + 3600e3) => {
  localStorage.setItem('animetro.sync', '1');
  localStorage.setItem('animetro.simkl.client', 'cid');
  localStorage.setItem('animetro.simkl.token', JSON.stringify({ access: 'old', refresh: 'r1', expires }));
};
const noFetch = t => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async url => { seen.push(String(url)); return new Response('{}', { status: 200 }); });
  return seen;
};
const PLAN = { history: [{ ids: { anilist: 1 }, status: 'watching', episodes: [{ number: 1 }] }], list: [{ to: 'watching', ids: { anilist: 1 } }], ratings: [{ ids: { anilist: 1 }, rating: 8 }] };
beforeEach(() => { for (const k of KEYS) localStorage.removeItem(k); });

test('the app ships with backup sync paused', () => {
  assert.equal(BACKUP_SYNC, false);
});

for (const [name, expires] of [['current', Date.now() + 7 * 864e5], ['due for renewal', Date.now() + 3600e3], ['expired', Date.now() - 1000]]) {
  test(`reading your Simkl library sends nothing, with a ${name} login stored`, async t => {
    leftover(expires);
    const seen = noFetch(t), before = snapshot();
    await assert.rejects(simklLibrary(), /paused/);
    assert.deepEqual(seen, []);
    assert.deepEqual(snapshot(), before);
  });
}

test('sending a backup writes nothing to Simkl', async t => {
  leftover();
  const seen = noFetch(t), before = snapshot();
  await assert.rejects(send(PLAN), /paused/);
  assert.deepEqual(seen, []);
  assert.deepEqual(snapshot(), before);
});

test('connecting asks Simkl for no code, and an old code is never polled', async t => {
  localStorage.setItem('animetro.sync', '1');
  localStorage.setItem('animetro.simkl.client', 'cid');
  const seen = noFetch(t), before = snapshot();
  await assert.rejects(startLogin(), /paused/);
  await assert.rejects(waitForLogin({ device_code: 'd', user_code: 'U', verification_uri: 'https://simkl.com/pin', interval: 0.001, expires_in: 1 }), /paused/);
  assert.deepEqual(seen, []);
  assert.deepEqual(snapshot(), before);
});

test('what counts as backup sync still kept here: the switch, a client ID or a login, each alone', () => {
  assert.equal(simklStored(), false);
  for (const k of KEYS) {
    localStorage.setItem(k, 'x');
    assert.equal(simklStored(), true, k);
    localStorage.removeItem(k);
  }
  localStorage.setItem('animetro.simkl.lastWrite', '1'); // when the last write went out: not a detail of yours
  assert.equal(simklStored(), false);
});

test('forgetting Simkl removes the switch, the client ID and the login, and sends nothing', async t => {
  leftover();
  localStorage.setItem('animetro.token', 'anilist');
  const seen = noFetch(t);
  forgetSimkl();
  assert.deepEqual(snapshot(), [null, null, null]);
  assert.equal(simklStored(), false);
  assert.equal(localStorage.getItem('animetro.token'), 'anilist'); // AniList stays signed in
  assert.deepEqual(seen, []);
  localStorage.removeItem('animetro.token');
});

test('forgetting works with only a client ID', () => {
  localStorage.setItem('animetro.simkl.client', 'cid');
  forgetSimkl();
  assert.deepEqual(snapshot(), [null, null, null]);
});

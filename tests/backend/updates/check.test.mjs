// When the Mac app looks for a newer version, and what it remembers. The app's answer is a stand-in for its __update
// address; tests/mac/updates.spec.mjs has the real one.
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { checkNow, checkQuietly, knownUpdate } from '../../../web/js/backend/updates/index.js';
import { release } from '../../support/services/github.mjs';

const HOUR = 36e5, NOW = Date.UTC(2026, 4, 12, 10);
let asked, answer, kept;
beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: NOW });
  asked = [];
  answer = async () => Response.json(release('1.5.0'));
  kept = new Map();
  globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: k => { kept.delete(k); } };
  globalThis.window = { webkit: { messageHandlers: { animetro: { postMessage() {} } } } };
  globalThis.fetch = async url => { asked.push(url); return answer(); };
});
const quietly = () => checkQuietly('1.4.0');

test('a quiet check finds a newer version, remembers it, and asks again after a day', async () => {
  assert.equal((await quietly()).version, '1.5.0');
  assert.equal(knownUpdate('1.4.0').version, '1.5.0');
  assert.equal(await quietly(), null);
  mock.timers.tick(24 * HOUR - 1);
  await quietly();
  assert.deepEqual(asked, ['__update']);
  mock.timers.tick(1);
  await quietly();
  assert.equal(asked.length, 2);
});
test('the same or an older version is no update, and takes back one found before', async () => {
  for (const v of ['1.4.0', '1.3.9']) {
    answer = async () => Response.json(release('1.5.0'));
    await checkNow('1.4.0');
    answer = async () => Response.json(release(v));
    assert.equal(await checkNow('1.4.0'), null);
    assert.equal(knownUpdate('1.4.0'), null, v);
  }
});
test('once the app has caught up, an update found before is not one any more', async () => {
  await quietly();
  assert.equal(knownUpdate('1.5.0'), null);
  assert.equal(knownUpdate('1.4.9').version, '1.5.0');
});
test('no answer, or one that is no release: quiet says nothing, asked for it fails, and what was known stays', async () => {
  await quietly();
  for (const bad of [async () => { throw new TypeError('offline'); }, async () => new Response('', { status: 404 }), async () => new Response('<html>'), async () => Response.json({ message: 'rate limit' }), async () => Response.json(release('1.6.0', { prerelease: true }))]) {
    answer = bad;
    mock.timers.tick(24 * HOUR);
    const before = asked.length;
    assert.equal(await quietly(), null);
    mock.timers.tick(HOUR - 1);
    await quietly();
    assert.equal(asked.length, before + 1, 'not again within the hour');
    await assert.rejects(checkNow('1.4.0'));
    assert.equal(asked.length, before + 2, 'asked for, it always asks');
    assert.equal(knownUpdate('1.4.0').version, '1.5.0');
    mock.timers.tick(HOUR);
    await quietly();
    assert.equal(asked.length, before + 3, 'and again after it');
  }
});
test('pages that open while a check is on its way do not ask too, nor right after one whose page was left', async () => {
  answer = () => new Promise(() => {}); // never answers
  void quietly();
  assert.equal(await quietly(), null);
  assert.equal(await quietly(), null);
  assert.equal(asked.length, 1);
  kept.clear();
  void checkNow('1.4.0'); // the same while one somebody asked for is on its way
  assert.equal(await quietly(), null);
  assert.equal(asked.length, 2);
});
test('where the last check cannot be kept, there is no quiet check, but one asked for works', async () => {
  for (const setItem of [() => { throw new Error('refused'); }, () => {}]) {
    localStorage.setItem = setItem;
    assert.equal(await quietly(), null);
    assert.deepEqual(asked, []);
    assert.equal((await checkNow('1.4.0')).version, '1.5.0');
    asked = [];
  }
});
test('a slow check does not overwrite what a later one found', async () => {
  let release14;
  answer = () => new Promise(r => { release14 = () => r(Response.json(release('1.4.0'))); });
  const slow = quietly();
  answer = async () => Response.json(release('1.5.0'));
  await checkNow('1.4.0');
  release14();
  assert.equal((await slow).version, '1.5.0');
  assert.equal(knownUpdate('1.4.0').version, '1.5.0');
});
test('notes too long to keep are left out, not the version and the time', async () => {
  localStorage.setItem = (k, v) => { if (v.length > 100) throw new Error('full'); kept.set(k, v); };
  assert.match((await quietly()).notes, /Night trains/);
  assert.deepEqual(knownUpdate('1.4.0'), { version: '1.5.0', notes: '' });
  mock.timers.tick(2 * HOUR);
  await quietly();
  assert.equal(asked.length, 1);
});
test('a clock set back a little does not make it ask again', async () => {
  await quietly();
  mock.timers.setTime(NOW - 60_000);
  await quietly();
  assert.equal(asked.length, 1);
});
test('a damaged record, or a clock that was changed, counts as never', async () => {
  for (const v of ['{', 'null', '[]', '{"next":"x","release":{"version":1}}', `{"next":${NOW + 48 * HOUR}}`]) {
    kept.set('animetro.update', v);
    asked = [];
    assert.equal(knownUpdate('1.4.0'), null, v);
    await quietly();
    assert.equal(asked.length, 1, v);
  }
  kept.set('animetro.update', '{"next":0,"release":{"version":"9.0.0\\"><img>","notes":""}}');
  assert.equal(knownUpdate('1.4.0'), null, 'a kept version is read as strictly');
});
test('in a browser nothing is asked or shown', async () => {
  await quietly();
  asked = [];
  mock.timers.tick(48 * HOUR);
  globalThis.window = {};
  const before = kept.get('animetro.update');
  assert.equal(await quietly(), null);
  assert.equal(knownUpdate('1.4.0'), null);
  assert.equal(kept.get('animetro.update'), before);
  await assert.rejects(checkNow('1.4.0'));
  assert.deepEqual(asked, []);
});

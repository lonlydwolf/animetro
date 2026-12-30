// Saved settings and the 18+ choice, with storage working and refused (a private window, blocked cookies).
import '../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../../web/js/platform/storage.js';
import { jinglesOn, onJinglesChange, setJingles } from '../../web/js/backend/jingles/index.js';
import { prefs } from '../../web/js/frontend/shell/prefs.js';

test('18+ is off and covers are blurred until the rider chooses otherwise', () => {
  assert.deepEqual([prefs.adult(), prefs.blur()], [false, true]);
  prefs.set(true, false);
  assert.deepEqual([prefs.adult(), prefs.blur()], [true, false]);
  assert.deepEqual([localStorage.getItem('animetro.adult'), localStorage.getItem('animetro.blur')], ['1', '0'], 'the same keys as ever');
  prefs.set(false, true);
  assert.deepEqual([localStorage.getItem('animetro.adult'), localStorage.getItem('animetro.blur')], [null, null]);
});

const refuse = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
// Browsers refuse in two ways: the storage is there and its methods throw, or reading window.localStorage itself does.
const REFUSALS = { 'its methods throw': { value: { getItem: refuse, setItem: refuse, removeItem: refuse } }, 'reading it throws': { get: refuse } };
for (const [how, refusal] of Object.entries(REFUSALS)) {
  test(`refused storage reads as nothing saved, and writing is ignored: ${how}`, t => {
    for (const name of ['localStorage', 'sessionStorage']) {
      const own = Object.getOwnPropertyDescriptor(globalThis, name);
      Object.defineProperty(globalThis, name, { ...refusal, configurable: true });
      t.after(() => Object.defineProperty(globalThis, name, own));
    }
    for (const area of [undefined, () => sessionStorage]) {
      assert.equal(store.get('animetro.mode', area), null);
      store.set('animetro.mode', 'dark', area);
      store.set('animetro.mode', null, area);
    }
    prefs.set(true, false);
    setJingles(true);
    assert.deepEqual([prefs.adult(), prefs.blur(), jinglesOn()], [false, true, false], 'the settings nobody has chosen');
  });
}

test('a storage event is no error while storage is refused', t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), area = localStorage, heard = [], errors = [];
  // an event listener's error goes to the process, not to whoever sent the event
  const caught = e => errors.push(e);
  process.on('uncaughtException', caught);
  t.after(() => { process.off('uncaughtException', caught); Object.defineProperty(globalThis, 'localStorage', own); });
  t.after(onJinglesChange(on => heard.push(on)));
  Object.defineProperty(globalThis, 'localStorage', { get: refuse, configurable: true });
  dispatchEvent(Object.assign(new Event('storage'), { key: 'animetro.jingles', storageArea: area }));
  return new Promise(r => setImmediate(r)).then(() => assert.deepEqual({ heard, errors }, { heard: [], errors: [] }));
});

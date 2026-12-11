// Saved settings and the 18+ choice, with storage working and refused (a private window, blocked cookies).
import '../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../../web/js/platform/storage.js';
import { prefs } from '../../web/js/frontend/shell/prefs.js';

test('18+ is off and covers are blurred until the rider chooses otherwise', () => {
  assert.deepEqual([prefs.adult(), prefs.blur()], [false, true]);
  prefs.set(true, false);
  assert.deepEqual([prefs.adult(), prefs.blur()], [true, false]);
  assert.deepEqual([localStorage.getItem('animetro.adult'), localStorage.getItem('animetro.blur')], ['1', '0'], 'the same keys as ever');
  prefs.set(false, true);
  assert.deepEqual([localStorage.getItem('animetro.adult'), localStorage.getItem('animetro.blur')], [null, null]);
});

test('refused storage reads as nothing saved, and writing is ignored', () => {
  const refuse = () => { throw new Error('SecurityError'); };
  const blocked = { getItem: refuse, setItem: refuse, removeItem: refuse };
  assert.equal(store.get('animetro.mode', blocked), null);
  store.set('animetro.mode', 'dark', blocked);
  store.set('animetro.mode', null, blocked);
});

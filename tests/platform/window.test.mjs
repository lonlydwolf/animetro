// The window actions send the Mac app the messages its Swift side accepts, and do nothing in a browser.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { matchWindowLook, reportSavesInFlight } from '../../web/js/platform/window.js';

let posted;
beforeEach(() => {
  posted = [];
  globalThis.window = { webkit: { messageHandlers: { animetro: { postMessage: m => posted.push(structuredClone(m)) } } } };
});

test("the livery's look goes to the Mac app's window", () => {
  matchWindowLook('light', '#f4f1ea');
  matchWindowLook('dark', '#131833');
  assert.deepEqual(posted, [{ type: 'look', mode: 'light', bg: '#f4f1ea' }, { type: 'look', mode: 'dark', bg: '#131833' }]);
});

test('scores still saving go to the Mac app, which asks before quitting while there are any', () => {
  reportSavesInFlight(2);
  reportSavesInFlight(0);
  assert.deepEqual(posted, [{ type: 'busy', n: 2 }, { type: 'busy', n: 0 }]);
});

test('in a browser both do nothing', () => {
  globalThis.window = {};
  matchWindowLook('dark', '#131833');
  reportSavesInFlight(1);
  assert.deepEqual(posted, []);
});

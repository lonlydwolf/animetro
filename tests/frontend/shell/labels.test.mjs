// Statuses in words and lengths of time (frontend/shell/labels.ts), in plain Node (no tests/setup.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusLabel, minutes, countdown, plural, count } from '../../../web/js/frontend/shell/labels.js';

test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
});

test('a list status in words, and nothing when AniList sent none', () => {
  assert.deepEqual(['CURRENT', 'REPEATING', null, undefined].map(statusLabel), ['Watching', 'Rewatching', '', '']);
});

test('minutes: days and hours, minutes only under a day', () => {
  assert.deepEqual([null, 0, 24, 60, 135, 1440, 1575].map(minutes), ['0m', '0m', '24m', '1h', '2h 15m', '1d', '1d 2h']);
});

test('countdown: the two largest units, then now', () => {
  assert.deepEqual([90061, 3900, 61, 5, 0, -3].map(countdown), ['1d 1h', '1h 05m', '1m 01s', '0m 05s', 'now', 'now']);
});

test('plural: the singular for exactly one, the plural for anything else', () => {
  assert.deepEqual([0, 1, 2, 1000].map(n => plural(n, 'episode')), ['episodes', 'episode', 'episodes', 'episodes']);
  assert.deepEqual([1, 2].map(n => plural(n, 'show was', 'shows were')), ['show was', 'shows were'], 'an irregular plural');
  assert.deepEqual([0, 1, 1200].map(n => count(n, 'stub')), ['0 stubs', '1 stub', '1,200 stubs']);
});

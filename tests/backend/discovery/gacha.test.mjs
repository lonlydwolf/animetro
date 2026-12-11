// The gacha's rules run in plain Node: no tests/setup.mjs, so no page address, document or window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pullVars, rarity } from '../../../web/js/backend/discovery/gacha.js';

test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
});

test('a pull with nothing set: Mature, any genre, any era', () => {
  assert.deepEqual(pullVars({ ticket: 'mature', genre: '', era: '' }, false),
    { adult: false, pop: 2500, genre: undefined, gnot: undefined, tnot: undefined, from: undefined, to: undefined });
  assert.equal(pullVars({ ticket: 'mature', genre: '', era: '' }, true).adult, undefined, 'Mature with 18+ on allows everything');
});

test("a pull keeps to the ticket's exclusions, the genre and the era", () => {
  assert.deepEqual(pullVars({ ticket: 'teen', genre: 'Drama', era: '1990-2000' }, true),
    { adult: false, pop: 2500, genre: 'Drama', gnot: ['Ecchi', 'Hentai'], tnot: ['Nudity'], from: 19900000, to: 20000000 });
});

test('18+ pulls ask for fewer viewers', () => {
  assert.deepEqual([pullVars({ ticket: 'adult', genre: '', era: '' }, true).adult, pullVars({ ticket: 'adult', genre: '', era: '' }, true).pop], [true, 300]);
  assert.deepEqual([pullVars({ ticket: 'teen', genre: 'Hentai', era: '' }, false).adult, pullVars({ ticket: 'teen', genre: 'Hentai', era: '' }, false).pop], [true, 300]);
});

test('rarity: a well-scored show few have seen is SSR, then by score', () => {
  assert.equal(rarity({ averageScore: 85, popularity: 1000 }), 'SSR');
  assert.equal(rarity({ averageScore: 85, popularity: 90000 }), 'SR');
  assert.equal(rarity({ averageScore: 78 }), 'SR');
  assert.equal(rarity({ averageScore: 70 }), 'R');
  assert.equal(rarity({ averageScore: null }), 'N');
});

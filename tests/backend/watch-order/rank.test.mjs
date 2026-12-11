// Which search result a typed title means, in plain Node (no tests/setup.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankSearch } from '../../../web/js/backend/watch-order/rank.js';

test('search re-ranks exact and contained title matches above obscure synonym hits', () => {
  const t = (id, english, romaji, popularity) => ({ id, title: { english, romaji }, popularity });
  const hits = [t(1, 'Onigiri', 'Onigiri', 9000), t(2, 'Demon Slayer The Movie: Mugen Train', 'x', 517000), t(3, 'Demon Slayer: Kimetsu no Yaiba', 'Kimetsu no Yaiba', 1012000)];
  assert.deepEqual(rankSearch(hits, 'Demon Slayer').map(m => m.id), [3, 2, 1]);
  assert.equal(rankSearch(hits, 'onigiri')[0].id, 1);
  assert.equal(rankSearch(hits, 'kimetsu no yaiba')[0].id, 3);
  assert.deepEqual(rankSearch([t(5, 'A', 'A', 1), t(6, 'B', 'B', 9)], 'zzz').map(m => m.id), [5, 6]);
});

// What the Episodes tab and the recap ask Kitsu for. Kitsu is a stand-in fetch; nothing here needs the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kitsuId, kitsuRange } from '../../../web/js/backend/episodes/kitsu.js';
import { stopsFromKitsu } from '../../../web/js/backend/episodes/recap.js';

const asked = [];
let answer = () => ({});
globalThis.fetch = async url => {
  asked.push(String(url));
  const a = answer(new URL(url));
  return new Response(JSON.stringify(a), { status: a ? 200 : 503 });
};
const eps = (from, n) => ({ meta: { count: 40 }, data: Array.from({ length: n }, (_, i) => ({ attributes: { number: from + i + 1, canonicalTitle: `Ep ${from + i + 1}` } })) });

test("Kitsu's id comes from the AniList mapping, then MyAnimeList's, else null", async () => {
  answer = u => (u.searchParams.get('filter[externalSite]') === 'myanimelist/anime' ? { included: [{ id: '42', type: 'anime' }] } : {});
  assert.equal(await kitsuId({ id: 1, idMal: 2 }), '42');
  assert.equal(asked.length, 2);
  answer = () => ({});
  assert.equal(await kitsuId({ id: 1, idMal: null }), null);
  assert.equal(asked.length, 3, 'no MyAnimeList id, no second question');
});

test('a range is asked for 20 episodes at a time, and a refusal rejects', async () => {
  asked.length = 0;
  answer = u => eps(Number(u.searchParams.get('page[offset]')), 20);
  const got = await kitsuRange('42', 100, 40);
  assert.deepEqual([got.count, got.eps.length, got.eps[0].number, asked.length], [40, 40, 101, 2]);
  answer = () => null;
  await assert.rejects(kitsuRange('42', 0), /Kitsu 503/);
});

test("the recap asks Kitsu once, from your last two stops on; nothing when Kitsu doesn't have the show", async () => {
  asked.length = 0;
  // Kitsu answers with as many episodes as it's asked for, so this also holds episodes far ahead of you
  answer = u => eps(Number(u.searchParams.get('page[offset]')), Number(u.searchParams.get('page[limit]')));
  const got = await stopsFromKitsu({ id: 1 }, 7, async () => '42');
  assert.deepEqual([6, 7, 8].map(n => got.get(n)?.number), [6, 7, 8]);
  assert.ok(!got.has(5), 'nothing older');
  assert.equal((await stopsFromKitsu({ id: 1 }, 7, async () => null)).size, 0);
  assert.equal(asked.length, 1);
});

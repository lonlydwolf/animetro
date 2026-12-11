// What the departures board asks AniList for. AniList is a stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { departures } from '../../../web/js/backend/episodes/index.js';

test('both pages of a day in one request, 18+ only with 18+ on', async () => {
  const asked = [];
  const airing = (id, isAdult = false) => ({ episode: 1, airingAt: 100 + id, media: { id, isAdult } });
  globalThis.fetch = async (_, opts) => {
    asked.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ data: { p1: { airingSchedules: [airing(1), airing(2, true)] }, p2: { airingSchedules: [airing(3)] } } }), { headers: { 'X-RateLimit-Remaining': '80' } });
  };
  const day = { from: 100, to: 200 };
  assert.deepEqual((await departures(day, { adult: () => false })).map(a => a.media.id), [1, 3]);
  assert.deepEqual((await departures(day, { adult: () => true })).map(a => a.media.id), [1, 2, 3]);
  assert.deepEqual(asked[0].variables, day);
  assert.match(asked[0].query, /p1: Page\(page:1,[\s\S]*p2: Page\(page:2,/);
});

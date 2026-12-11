// What the browsing screens ask AniList for (backend/discovery/catalog.ts). AniList is a stand-in fetch, so this goes
// through the real gql() (and its cache).
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whatsOn } from '../../../web/js/backend/discovery/index.js';

const asked = [];
let answer = () => ({});
globalThis.fetch = async (_, opts) => {
  const body = JSON.parse(opts.body);
  asked.push(body);
  return new Response(JSON.stringify({ data: answer(body) }), { headers: { 'X-RateLimit-Remaining': '80' } });
};

test("what's on: trending as sent, and the next four popular episodes, 18+ only with 18+ on", async () => {
  const airing = (id, popularity, isAdult = false) => ({ episode: 2, airingAt: 1000 + id, media: { id, popularity, isAdult, title: { english: `Show ${id}` } } });
  answer = () => ({ trending: { media: [{ id: 1 }, { id: 2 }] },
    soon: { airingSchedules: [airing(10, 9000), airing(11, 100), airing(12, 20000, true), airing(13, 9000), airing(14, 9000), airing(15, 9000), airing(16, 9000)] } });
  const off = await whatsOn({ adult: false, now: 500 });
  assert.deepEqual(asked.at(-1).variables, { now: 500, a: false });
  assert.deepEqual(off.trending.map(m => m.id), [1, 2]);
  assert.deepEqual(off.soon.map(a => a.media.id), [10, 13, 14, 15]);
  const on = await whatsOn({ adult: true, now: 501 });
  assert.equal(asked.at(-1).variables.a, undefined);
  assert.deepEqual(on.soon.map(a => a.media.id), [10, 12, 13, 14]);
});

// What the browsing screens ask AniList for (backend/discovery/catalog.ts). AniList is a stand-in fetch, so this goes
// through the real gql() (and its cache).
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whatsOn, filterOptions, browse } from '../../../web/js/backend/discovery/index.js';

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

test('filter options: Hentai and 18+ tags only with 18+ on; every tag name is known either way', async () => {
  answer = () => ({ GenreCollection: ['Action', 'Hentai'], MediaTagCollection: [{ name: 'Magic', isAdult: false }, { name: 'Nudity', isAdult: true }] });
  const off = await filterOptions({ adult: false });
  assert.deepEqual([off.genres, off.tags, [...off.known]], [['Action'], ['Magic'], ['Magic', 'Nudity']]);
  const on = await filterOptions({ adult: true });
  assert.deepEqual([on.genres, on.tags], [['Action', 'Hentai'], ['Magic', 'Nudity']]);
});

test("browse: one page of results; new to me leaves out what you've seen", async () => {
  localStorage.setItem('animetro.user', 'Rin');
  answer = body => (/User\(name/.test(body.query) ? { User: { id: 7, name: 'Rin', avatar: { large: '' }, options: {} } }
    : body.query.includes('entries{ mediaId status }') ? { MediaListCollection: { lists: [{ entries: [{ mediaId: 3, status: 'COMPLETED' }, { mediaId: 4, status: 'PLANNING' }] }] } }
    : { Page: { pageInfo: { hasNextPage: true }, media: [{ id: 1 }] } });
  const choice = { q: '', genres: [], tags: [], ticket: 'teen', format: '', status: '', season: '', year: 0, score: 0, sort: 'SCORE_DESC' };
  const got = await browse(choice, { adult: false, page: 2, fresh: false });
  assert.deepEqual(got, { pageInfo: { hasNextPage: true }, media: [{ id: 1 }] });
  const v = asked.at(-1).variables;
  assert.deepEqual([v.page, v.adult, v.genre_not_in, v.not, v.sort], [2, false, ['Ecchi', 'Hentai'], undefined, ['SCORE_DESC']]);
  await browse(choice, { adult: false, page: 1, fresh: true });
  assert.deepEqual(asked.at(-1).variables.not, [3], 'Planning still counts as new');
});

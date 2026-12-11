// What the browsing screens ask AniList for (backend/discovery/catalog.ts). AniList is a stand-in fetch, so this goes
// through the real gql() (and its cache).
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whatsOn, filterOptions, browse, pull } from '../../../web/js/backend/discovery/index.js';

const asked = [];
let answer = () => ({});
globalThis.fetch = async (_, opts) => {
  const body = JSON.parse(opts.body);
  asked.push(body);
  return new Response(JSON.stringify({ data: answer(body) }), { headers: { 'X-RateLimit-Remaining': '80' } });
};

// Rin, signed in by username, has finished show 3 and plans show 4. myList() keeps the list for the page, so whichever
// test asks first reads it; each test that needs it can run on its own.
localStorage.setItem('animetro.user', 'Rin');
const rin = body => (/User\(name/.test(body.query) ? { User: { id: 7, name: 'Rin', avatar: { large: '' }, options: {} } }
  : body.query.includes('entries{ mediaId status }') ? { MediaListCollection: { lists: [{ entries: [{ mediaId: 3, status: 'COMPLETED' }, { mediaId: 4, status: 'PLANNING' }] }] } }
  : null);

test("what's on: trending as sent, and the next four popular episodes, 18+ only with 18+ on", async () => {
  const airing = (id, popularity, isAdult = false) => ({ episode: 2, airingAt: 1000 + id, media: { id, popularity, isAdult, title: { english: `Show ${id}` } } });
  answer = () => ({ trending: { media: [{ id: 1 }, { id: 2 }] },
    soon: { airingSchedules: [airing(10, 9000), airing(11, 100), airing(12, 20000, true), airing(13, 9000), airing(14, 9000), airing(15, 9000), airing(16, 9000)] } });
  const off = await whatsOn({ adult: () => false, now: 500 });
  assert.deepEqual(asked.at(-1).variables, { now: 500, a: false });
  assert.deepEqual(off.trending.map(m => m.id), [1, 2]);
  assert.deepEqual(off.soon().map(a => a.media.id), [10, 13, 14, 15]);
  const on = await whatsOn({ adult: () => true, now: 501 });
  assert.equal(asked.at(-1).variables.a, undefined);
  assert.deepEqual(on.soon().map(a => a.media.id), [10, 12, 13, 14]);
});

test('filter options: Hentai and 18+ tags only with 18+ on; every tag name is known either way', async () => {
  answer = () => ({ GenreCollection: ['Action', 'Hentai'], MediaTagCollection: [{ name: 'Magic', isAdult: false }, { name: 'Nudity', isAdult: true }] });
  const off = await filterOptions({ adult: () => false });
  assert.deepEqual([off.genres, off.tags, [...off.known]], [['Action'], ['Magic'], ['Magic', 'Nudity']]);
  const on = await filterOptions({ adult: () => true });
  assert.deepEqual([on.genres, on.tags], [['Action', 'Hentai'], ['Magic', 'Nudity']]);
});

test("browse: one page of results; new to me leaves out what you've seen", async () => {
  answer = body => rin(body) ?? { Page: { pageInfo: { hasNextPage: true }, media: [{ id: 1 }] } };
  const choice = { q: '', genres: [], tags: [], ticket: 'teen', format: '', status: '', season: '', year: 0, score: 0, sort: 'SCORE_DESC' };
  const got = await browse(choice, { adult: () => false, page: 2, fresh: false });
  assert.deepEqual(got, { pageInfo: { hasNextPage: true }, media: [{ id: 1 }] });
  const v = asked.at(-1).variables;
  assert.deepEqual([v.page, v.adult, v.genre_not_in, v.not, v.sort], [2, false, ['Ecchi', 'Hentai'], undefined, ['SCORE_DESC']]);
  await browse(choice, { adult: () => false, page: 1, fresh: true });
  assert.deepEqual(asked.at(-1).variables.not, [3], 'Planning still counts as new');
  assert.match(asked.at(-1).query, /media\([^)]*\bid_not_in:\$not\b/, 'AniList is asked to leave those out');
});

test('pull: counts the matches once per setting, then lands on random positions within them, each show once', async () => {
  const MATCHES = 3; // AniList has exactly three shows for these settings
  let counts = 0;
  answer = body => {
    const who = rin(body);
    if (who) return who;
    const pages = [...body.query.matchAll(/(p\d+): Page\(page:(\d+)/g)];
    if (!body.query.includes('title')) counts++;
    return Object.fromEntries(pages.map(([, alias, page]) => [alias, { media: +page <= MATCHES ? [{ id: +page, title: { english: `Show ${page}` } }] : [] }]));
  };
  const choice = { ticket: 'teen', genre: '', era: '' };
  const got = await pull(10, choice, { adult: () => false, fresh: false });
  assert.ok(got.length >= 1 && got.length <= MATCHES);
  assert.equal(new Set(got.map(m => m.id)).size, got.length, 'each show once');
  assert.ok(got.every(m => m.id >= 1 && m.id <= MATCHES));
  assert.equal(asked.at(-1).variables.gnot.join(), 'Ecchi,Hentai');
  const counted = counts;
  await pull(1, choice, { adult: () => false, fresh: false });
  assert.equal(counts, counted, 'the same settings are not counted again');
  await pull(1, choice, { adult: () => false, fresh: true });
  assert.ok(counts > counted, '"new to me" is counted on its own');
  // the count and the pull have to agree on what's left out, or a pull lands past the end
  for (const q of asked.filter(b => b.variables.not)) {
    if (!/p\d+: Page/.test(q.query)) continue; // browse()'s
    assert.deepEqual(q.variables.not, [3], 'what you have finished is left out');
    for (const [args] of q.query.matchAll(/media\([^)]*/g)) assert.match(args, /\bid_not_in:\$not\b/);
  }
  assert.deepEqual(asked.at(-1).variables.not, [3]);
});

test('pull: nothing matches', async () => {
  answer = body => Object.fromEntries([...body.query.matchAll(/(p\d+): Page/g)].map(([, alias]) => [alias, { media: [] }]));
  await assert.rejects(pull(1, { ticket: 'everyone', genre: 'Mecha', era: '1960-1970' }, { adult: () => false, fresh: false }), /No shows match these settings/);
});

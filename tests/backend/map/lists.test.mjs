// What My map asks AniList for (backend/map/lists.ts): a rider's list, a friend's account, and cards. AniList is a
// stand-in fetch, so this goes through the real gql() (and its cache).
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapList, findRider, showCards } from '../../../web/js/backend/map/index.js';

const asked = [];
let answer = () => ({});
globalThis.fetch = async (_, opts) => {
  const body = JSON.parse(opts.body);
  asked.push(body);
  return new Response(JSON.stringify({ data: answer(body) }), { headers: { 'X-RateLimit-Remaining': '80' } });
};
const entry = id => ({ status: 'COMPLETED', progress: 12, score: 80, media: { id, title: { romaji: `Show ${id}` }, relations: { edges: [] } } });

test('mapList: every entry across the lists, with the score format; null entries for a private list', async () => {
  answer = () => ({ User: { mediaListOptions: { scoreFormat: 'POINT_5' } }, MediaListCollection: { lists: [{ entries: [entry(1)] }, { entries: [entry(2)] }] } });
  const d = await mapList(42);
  assert.deepEqual(d.entries.map(e => e.media.id), [1, 2]);
  assert.equal(d.format, 'POINT_5');
  assert.deepEqual(asked.at(-1).variables, { u: 42 });
  assert.match(asked.at(-1).query, /score\(format:POINT_100\)/);
  assert.match(asked.at(-1).query, /relations\{ edges\{ relationType\(version:2\)/);
  answer = () => ({ User: { mediaListOptions: null }, MediaListCollection: null });
  assert.deepEqual(await mapList(7, { remember: false }), { entries: null, format: undefined });
});

test("a friend's list is never cached; yours is", async () => {
  answer = () => ({ User: null, MediaListCollection: { lists: [{ entries: [entry(3)] }] } });
  let before = asked.length;
  await mapList(99, { remember: false });
  await mapList(99, { remember: false });
  assert.equal(asked.length, before + 2, 'asked again each time');
  before = asked.length;
  await mapList(100);
  await mapList(100);
  assert.equal(asked.length, before + 1, 'your own list comes from the cache the second time');
});

test('findRider: the account by name, or null', async () => {
  answer = () => ({ User: { id: 5, name: 'Rin', avatar: { large: 'https://example.com/a.png' } } });
  assert.deepEqual(await findRider('Rin'), { id: 5, name: 'Rin', avatar: { large: 'https://example.com/a.png' } });
  assert.deepEqual(asked.at(-1).variables, { n: 'Rin' });
  answer = () => ({ User: null });
  assert.equal(await findRider('nobody'), null);
});

test('showCards: in the order asked, leaving out what AniList did not return', async () => {
  answer = () => ({ Page: { media: [{ id: 3, title: { romaji: 'C' } }, { id: 1, title: { romaji: 'A' } }] } });
  assert.deepEqual((await showCards([1, 2, 3])).map(m => m.id), [1, 3]);
  assert.deepEqual(asked.at(-1).variables, { ids: [1, 2, 3] });
});

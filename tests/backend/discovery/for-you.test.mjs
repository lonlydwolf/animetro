// What For you asks AniList for (backend/discovery/for-you.ts). AniList is a stand-in fetch, so this goes through
// the real gql() and myList().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forYou } from '../../../web/js/backend/discovery/index.js';

const asked = [];
const stats = tags => ({ meanScore: 70, genres: [], tags: tags.map((name, i) => ({ count: 10 - i, meanScore: 70, tag: { name, category: 'Theme' } })) });
let tags = ['Tragedy', 'War'];
globalThis.fetch = async (_, opts) => {
  const body = JSON.parse(opts.body);
  asked.push(body);
  const q = body.query;
  const data = /User\(name/.test(q) ? { User: { id: 7, name: 'Rin', avatar: { large: '' }, options: {} } }
    : q.includes('entries{ mediaId status }') ? { MediaListCollection: { lists: [{ entries: [{ mediaId: 30, status: 'COMPLETED' }] }] } }
    : q.includes('statistics') ? {
      User: { statistics: { anime: stats(tags) } }, loved: { mediaList: [] }, plan: { lists: [] },
      done: { lists: [{ entries: [{ media: { id: 30, title: { english: 'Done' }, relations: { edges: [{ relationType: 'SEQUEL', node: { id: 31, type: 'ANIME', status: 'FINISHED', format: 'TV' } }] } } }] }] },
    }
    : { next: { media: [{ id: 31, title: { english: 'Sequel' }, format: 'TV', tags: [], genres: [] }] }, line0: { media: [] }, gem0: { media: [] } };
  return new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
};

test('asks once about you, then once for shows on your taste tags and the sequels you skipped', async () => {
  localStorage.setItem('animetro.user', 'Rin'); // signed in by username: myList() reads Rin's list
  const p = await forYou(7, { adult: () => false });
  const second = asked.at(-1);
  assert.match(second.query, /line0: Page[\s\S]*line1: Page[\s\S]*gem1: Page[\s\S]*next: Page/);
  assert.deepEqual(second.variables, { not: [30], ids: [31], adult: false, t0: 'Tragedy', t1: 'War' });
  assert.deepEqual(p.next.map(x => x.m.id), [31]);
  assert.equal(p.after.get(31), 'Done');
  assert.equal(p.list.get(30), 'COMPLETED');
});

test('with 18+ on, isAdult is left unset; with no taste tags, no tag variables are declared', async () => {
  tags = [];
  await forYou(8, { adult: () => true }); // another rider, so the first answer isn't served from gql()'s cache
  const second = asked.at(-1);
  assert.equal(second.variables.adult, undefined);
  assert.doesNotMatch(second.query, /\$t0|\$not|\$adult/);
});

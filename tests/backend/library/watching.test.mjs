// Home's side of the list (backend/library/watching.ts): what you're riding, planning and have paused. AniList is a
// stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchingLists } from '../../../web/js/backend/library/index.js';

const asked = [];
globalThis.fetch = async (_, opts) => {
  asked.push(JSON.parse(opts.body));
  const e = (id, extra = {}) => ({ progress: 1, media: { id, title: { romaji: `Show ${id}` } }, ...extra });
  const data = {
    riding: { lists: [{ entries: [e(1, { status: 'CURRENT' }), e(2, { status: 'REPEATING' })] }, { entries: [e(1, { status: 'CURRENT' })] }] },
    planning: { lists: [{ entries: [e(3)] }] },
    paused: { lists: [{ entries: [e(4, { updatedAt: 100 }), e(5, { updatedAt: 300 }), e(6)] }, { entries: [e(4, { updatedAt: 100 })] }] },
  };
  return new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
};

test('riding, planning and paused: each show once, paused most recently first', async () => {
  const d = await watchingLists(42);
  assert.deepEqual(d.riding.map(x => x.media.id), [1, 2], 'a custom list repeats 1');
  assert.deepEqual(d.planning.map(x => x.media.id), [3]);
  assert.deepEqual(d.paused.map(x => x.media.id), [5, 4, 6], 'no pause date sorts last');
  assert.deepEqual(asked.at(-1).variables, { u: 42 });
  assert.match(asked.at(-1).query, /riding: MediaListCollection\(userId:\$u,type:ANIME,status_in:\[CURRENT,REPEATING\]\)/);
});

test('asked fresh every time: another app may have logged an episode since', async () => {
  const before = asked.length;
  await watchingLists(42);
  await watchingLists(42);
  assert.equal(asked.length, before + 2);
});

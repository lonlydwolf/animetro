// What you did with the shows you started (backend/library/history.ts), as "Will you finish it?" reads it. AniList
// is a stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listHistory } from '../../../web/js/backend/library/index.js';

test('every show you started, once each, with its status and when it last changed', async () => {
  const asked = [];
  const e = (id, status, updatedAt) => ({ status, updatedAt, media: { id, episodes: 12, format: 'TV', genres: [], status: 'FINISHED' } });
  globalThis.fetch = async (_, opts) => {
    asked.push(JSON.parse(opts.body));
    const data = { MediaListCollection: { lists: [{ entries: [e(1, 'COMPLETED', 10), e(2, 'DROPPED', 20)] }, { entries: [e(1, 'COMPLETED', 10)] }] } };
    return new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
  };
  const h = await listHistory(42);
  assert.deepEqual(h.map(x => [x.media.id, x.status]), [[1, 'COMPLETED'], [2, 'DROPPED']], 'a custom list repeats 1');
  assert.deepEqual(asked[0].variables, { u: 42 });
  assert.match(asked[0].query, /status_in:\[COMPLETED,REPEATING,DROPPED,PAUSED,CURRENT\]/);
});

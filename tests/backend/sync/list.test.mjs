// What a backup asks AniList for. AniList is a stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupList } from '../../../web/js/backend/sync/index.js';

test('your whole list, each show once, read anew every time', async () => {
  const asked = [];
  const entry = (id, progress) => ({ status: 'CURRENT', progress, score: 0, media: { id, idMal: null, episodes: 12, title: { romaji: `T${id}` } } });
  let progress = 1;
  globalThis.fetch = async (_, opts) => {
    asked.push(JSON.parse(opts.body));
    const lists = [{ entries: [entry(1, progress), entry(2, 5)] }, { entries: [entry(1, progress)] }]; // show 1 is on a custom list too
    return new Response(JSON.stringify({ data: { MediaListCollection: { lists } } }), { headers: { 'X-RateLimit-Remaining': '80' } });
  };
  assert.deepEqual((await backupList(7)).map(e => [e.media.id, e.progress]), [[1, 1], [2, 5]]);
  assert.deepEqual(asked[0].variables, { u: 7 });
  assert.match(asked[0].query, /score\(format:POINT_10_DECIMAL\)/, 'scores out of 10, whatever your AniList scale');
  progress = 2; // an episode watched since: a cached list would send the old count
  assert.equal((await backupList(7))[0].progress, 2);
  assert.equal(asked.length, 2);
});

// Rapid rating's side of the list (backend/library/rating.ts): which shows are waiting for a score, in what order,
// and the score save itself. AniList is a stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unscored, saveScore, finishedOn } from '../../../web/js/backend/library/index.js';

const asked = [];
function answer(data) {
  globalThis.fetch = async (_, opts) => {
    asked.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
  };
}
const show = (id, extra = {}) => ({ score: 0, updatedAt: 0, completedAt: {}, media: { id, title: { romaji: `Show ${id}` } }, ...extra });

test('finished on: the completion date if AniList has one, else when the entry last changed', () => {
  assert.equal(finishedOn({ completedAt: { year: 2024, month: 3, day: 9 } }).getTime(), new Date(2024, 2, 9).getTime());
  assert.equal(finishedOn({ completedAt: { year: 2024 } }).getTime(), new Date(2024, 0, 1).getTime(), 'year only: January 1st');
  assert.equal(finishedOn({ completedAt: { year: null }, updatedAt: 1700000000 }).getTime(), 1700000000 * 1000);
});

test('unscored: finished shows without a score, once each, most recently finished first, with the score format', async () => {
  answer({
    Viewer: { mediaListOptions: { scoreFormat: 'POINT_5' } },
    list: { lists: [
      { entries: [show(1, { completedAt: { year: 2020 } }), show(2, { score: 8 }), show(3, { completedAt: { year: 2023 } })] },
      { entries: [show(1, { completedAt: { year: 2020 } }), show(4, { updatedAt: 1700000000 })] }, // a custom list repeats 1
    ] },
  });
  const d = await unscored(42);
  assert.equal(d.scoreFormat, 'POINT_5');
  assert.deepEqual(d.shows.map(e => e.media.id), [4, 3, 1], '2 has a score; 4 changed in 2023-11, after 3 finished in 2023-01');
  const q = asked.at(-1);
  assert.deepEqual(q.variables, { u: 42 });
  assert.match(q.query, /status_in:\[COMPLETED,REPEATING\]/);
});

test('saveScore sends that one score and nothing else', async () => {
  answer({ SaveMediaListEntry: { id: 9, score: 7 } });
  await saveScore(21, 7);
  const q = asked.at(-1);
  assert.match(q.query, /SaveMediaListEntry\(mediaId:\$id,score:\$s\)/);
  assert.doesNotMatch(q.query, /status|progress/);
  assert.deepEqual(q.variables, { id: 21, s: 7 });
});

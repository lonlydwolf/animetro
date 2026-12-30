// What describes a show (backend/integrations/anilist/media.ts), in plain Node (no tests/setup.mjs): code that only
// names a show must not need the browser or the login's start-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { title, relations, isOver, finalCount, finalCountAt, episodesKnown } from '../../../../web/js/backend/integrations/anilist/media.js';

test('runs without the browser stand-ins', () => {
  for (const name of ['location', 'document', 'window']) assert.equal(name in globalThis, false, name);
});

test('title: English, else romaji, else Untitled', () => {
  assert.equal(title({ title: { english: 'Attack on Titan', romaji: 'Shingeki no Kyojin' } }), 'Attack on Titan');
  assert.equal(title({ title: { english: null, romaji: 'Shingeki no Kyojin' } }), 'Shingeki no Kyojin');
  assert.equal(title({ title: { english: '', romaji: '' } }), 'Untitled');
  assert.equal(title(null), 'Untitled');
});

test('relations: only those that say both what they lead to and how', () => {
  const sequel = { relationType: 'SEQUEL', node: { id: 2 } };
  assert.deepEqual(relations({ relations: { edges: [sequel, null, { relationType: null, node: { id: 3 } }, { relationType: 'PREQUEL', node: null }] } }), [sequel]);
  assert.deepEqual([relations(null), relations({}), relations({ relations: null })], [[], [], []]);
});

// [what, the show, its final count, the episodes known of]
for (const [what, m, final, known] of [
  ['finished', { status: 'FINISHED', episodes: 12, nextAiringEpisode: null }, 12, 12],
  ['on air, not at its total yet', { status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 6 } }, 12, 12],
  ['on air, its last episode next', { status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 12 } }, 12, 12],
  ['on air, one past its total', { status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 13 } }, null, 12],
  ['on air, well past its total', { status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 15 } }, null, 14],
  ['on a break, past its total', { status: 'HIATUS', episodes: 12, nextAiringEpisode: { episode: 15 } }, null, 14],
  ['finished, with a schedule left over', { status: 'FINISHED', episodes: 12, nextAiringEpisode: { episode: 15 } }, 12, 12],
  ['cancelled, with a schedule left over', { status: 'CANCELLED', episodes: 12, nextAiringEpisode: { episode: 15 } }, 12, 12],
  ['on air without a schedule', { status: 'RELEASING', episodes: 12, nextAiringEpisode: null }, 12, 12],
  ['on air without a total', { status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 15 } }, null, 14],
  ['a total of 0, which is none', { status: 'RELEASING', episodes: 0, nextAiringEpisode: { episode: 15 } }, null, 14],
  ['not out yet, with a planned total', { status: 'NOT_YET_RELEASED', episodes: 12, nextAiringEpisode: { episode: 1 } }, 12, 12],
  ['not out yet, with a schedule past its total', { status: 'NOT_YET_RELEASED', episodes: 12, nextAiringEpisode: { episode: 15 } }, 12, 12],
  ['nothing to go on', { status: 'RELEASING' }, null, 0],
  ['no show', null, null, 0],
]) test(`a show's final count and the episodes known of: ${what}`, () => {
  assert.equal(finalCount(m), final);
  assert.equal(episodesKnown(m), known);
});

test('over: finished or cancelled, nothing else', () => {
  assert.deepEqual(['FINISHED', 'CANCELLED', 'RELEASING', 'HIATUS', 'NOT_YET_RELEASED', undefined].map(status => isOver({ status })), [true, true, false, false, false, false]);
});

test('the total beside an episode: none next to a later episode, or once a later one is scheduled', () => {
  const m = { status: 'RELEASING', episodes: 12 }, next = episode => ({ nextAiringEpisode: { episode } });
  assert.equal(finalCountAt(m, 12), 12);
  assert.equal(finalCountAt(m, 15), null, 'without asking what airs next');
  assert.equal(finalCountAt({ ...m, ...next(13) }, 12), null, '12 has left, and 13 is on its way');
  assert.equal(finalCountAt({ ...m, status: 'FINISHED', ...next(15) }, 15), null, 'never "15 of 12", whatever the status');
});

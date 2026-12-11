// Taste match runs in plain Node: no tests/setup.mjs, so no page address, document or window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taste, match } from '../../../web/js/backend/discovery/taste.js';

test('taste skips tag statistics AniList left null', () => {
  const t = taste({ meanScore: 75, genres: [], tags: [null, { count: 9, meanScore: 80, tag: null }, { count: 9, meanScore: 80, tag: { name: 'Tragedy', category: 'Theme-Drama' } }] });
  assert.deepEqual([...t.tags.keys()], ['Tragedy']);
});

test('taste ignores cast tags and weighs higher-rated genres more', () => {
  const t = taste({ meanScore: 75, genres: [{ genre: 'Drama', count: 50, meanScore: 85 }, { genre: 'Action', count: 50, meanScore: 60 }],
    tags: [{ count: 40, meanScore: 85, tag: { name: 'Tragedy', category: 'Theme-Drama' } }, { count: 90, meanScore: 75, tag: { name: 'Male Protagonist', category: 'Cast-Main Cast' } }] });
  assert.ok(!t.tags.has('Male Protagonist'));
  assert.ok(t.genres.get('Drama') > t.genres.get('Action'));
  const sad = match({ genres: ['Drama'], tags: [{ name: 'Tragedy', rank: 90 }], averageScore: 80 }, t);
  const loud = match({ genres: ['Action'], tags: [{ name: 'Mecha', rank: 90 }], averageScore: 80 }, t);
  assert.ok(sad.pct > loud.pct);
  assert.deepEqual(sad.why, ['Tragedy']);
  assert.ok(sad.pct <= 100 && loud.pct >= 0);
});

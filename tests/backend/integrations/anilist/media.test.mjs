// What describes a show (backend/integrations/anilist/media.ts), in plain Node (no tests/setup.mjs): code that only
// names a show must not need the browser or the login's start-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { title, relations } from '../../../../web/js/backend/integrations/anilist/media.js';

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

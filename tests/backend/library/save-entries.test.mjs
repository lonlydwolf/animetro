// The batch save behind saveChecked(). AniList is a stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveEntries } from '../../../web/js/backend/library/save-entries.js';

test('a batch save that only partly succeeds is reported as a failure, with what did save', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: { m0: { mediaId: 10, status: 'PLANNING', progress: 0 }, m1: null },
    errors: [{ message: 'validation', status: 400 }],
  }));
  await assert.rejects(saveEntries([{ mediaId: 10, status: 'PLANNING' }, { mediaId: 11, status: 'PLANNING' }]),
    err => { assert.deepEqual(err.saved, [10]); assert.match(err.message, /Saved 1 of 2/); return true; });
});

test('a batch save that fully succeeds returns every entry', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ data: { m0: { mediaId: 10 }, m1: { mediaId: 11 } } }));
  const d = await saveEntries([{ mediaId: 10, status: 'PLANNING' }, { mediaId: 11, status: 'PLANNING' }]);
  assert.equal(d.m1.mediaId, 11);
});

// Every change to your AniList list that a page builds from what it shows goes through saveChecked() in
// backend/library/checked-save.js, which checks it against AniList at the click (Audit N1 and its Line/anime/+1
// cousins). This keeps a page from quietly going back to writing from a stale view. Modules in nested folders (frontend/…, backend/…) count too;
// js-files.test.mjs shows these checks still catch a misplaced write there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jsFiles, saveEntriesUsers, rawListWrites, listWriters } from './js-files.mjs';

const dir = fileURLToPath(new URL('../web/js/', import.meta.url));
const files = jsFiles(dir);
const src = f => readFileSync(dir + f, 'utf8');

test('only backend/library uses saveEntries() (as the default save behind saveChecked)', () => {
  assert.deepEqual(saveEntriesUsers(dir), ['backend/library/checked-save.js']);
});

test('no page sends its own SaveMediaListEntry with a status or progress', () => {
  assert.deepEqual(rawListWrites(dir), []);
});

test('only backend/library writes to your list itself (Rapid rating\'s scores, in rating.js)', () => {
  assert.deepEqual(listWriters(dir), ['backend/library/rating.js']);
});

test('the pages that change your list use saveChecked', () => {
  for (const f of ['frontend/watch-order/line.js', 'frontend/anime/anime.js', 'frontend/home/home.js', 'frontend/profile/pass.js']) {
    assert.ok(files.includes(f), `${f} is where this check expects it`);
    assert.match(src(f), /\bsaveChecked\b|\baddToPlanning\b/, f);
  }
  assert.match(src('frontend/discovery/gacha.js'), /planBoard/);
});

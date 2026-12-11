// The cross-feature checks keep working once modules live in nested folders: each runs here on a small fixture
// with one deliberate mistake inside frontend/, and must report it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { jsFiles, relativeImports, brokenImports, saveEntriesUsers, rawListWrites, listWriters, importCycles, loadedBy } from './js-files.mjs';

const root = mkdtempSync(join(tmpdir(), 'animetro-js-'));
after(() => rmSync(root, { recursive: true, force: true }));
// a web/js-like folder holding the given files
let n = 0;
function fixture(files) {
  const dir = join(root, String(n++));
  for (const [file, body] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(file)), { recursive: true });
    writeFileSync(join(dir, file), body);
  }
  return dir;
}

test('finds modules at every depth, by their path from the folder', () => {
  const dir = fixture({ 'ui.js': '', 'frontend/profile/pass.js': '', 'backend/profile/index.js': '', 'notes.txt': '' });
  assert.deepEqual(jsFiles(dir), ['backend/profile/index.js', 'frontend/profile/pass.js', 'ui.js']);
});

test('reads static, side-effect and dynamic imports, and leaves package names alone', () => {
  const src = `import { a } from './a.js';\nexport * from "../b.js";\nimport './c.js';\nconst d = await import('../../d.js');\nimport x from 'node:fs';`;
  assert.deepEqual(relativeImports(src), ['./a.js', '../b.js', './c.js', '../../d.js']);
});

test('a comment inside an import still counts, and a comment, string or regex that mentions one does not', () => {
  const src = `// was: import '../gone.js'\n/* from './old.js' */\nconst s = "import './str.js'";\nconst re = /[/*]/;\nimport /* needed first */ '../../boot.js';`;
  assert.deepEqual(relativeImports(src), ['../../boot.js']);
  // a regex literal holding /* must not hide the imports after it
  const dir = fixture({ 'ui.js': "// moved: import './gone.js'", 'frontend/profile/pass.js': "export const slashOrStar = /[/*]/;\nimport /* needed first */ '../../missing.js';" });
  assert.deepEqual(brokenImports(dir), [['frontend/profile/pass.js', '../../missing.js']]);
});

test('a nested import resolves from its own folder, not from js/', () => {
  const ok = fixture({ 'ui.js': '', 'backend/profile/index.js': '', 'frontend/profile/pass.js': "import { header } from '../../ui.js';\nimport { getProfile } from '../../backend/profile/index.js';" });
  assert.deepEqual(brokenImports(ok), []);
  // the same import written as if from js/ itself names a file that isn't there
  const wrong = fixture({ 'ui.js': '', 'frontend/profile/pass.js': "import { header } from './ui.js';" });
  assert.deepEqual(brokenImports(wrong), [['frontend/profile/pass.js', './ui.js']]);
});

test('a deliberately broken nested import fails the check', () => {
  const dir = fixture({ 'ui.js': '', 'frontend/profile/pass.js': "import { getProfile } from '../../backend/profile/index.js';\nimport('../../share.js');" });
  assert.deepEqual(brokenImports(dir), [['frontend/profile/pass.js', '../../backend/profile/index.js'], ['frontend/profile/pass.js', '../../share.js']]);
});

test('import circles are found, and what a page loads is followed through every import it runs at once', () => {
  const dir = fixture({ 'page.js': "import './a/one.js';", 'a/one.js': "import '../b/two.js';", 'b/two.js': "import '../a/one.js';", 'other.js': '' });
  assert.deepEqual(importCycles(dir), [['a/one.js', 'b/two.js', 'a/one.js']]);
  assert.deepEqual([...loadedBy(dir, 'page.js')], ['page.js', 'a/one.js', 'b/two.js']);
  const later = fixture({ 'page.js': "export * from './now.js';\nbutton.onclick = () => import('./later.js');", 'now.js': '', 'later.js': '' });
  assert.deepEqual([...loadedBy(later, 'page.js')], ['page.js', 'now.js'], 'a click handler may never run');
  assert.deepEqual(importCycles(fixture({ 'a.js': "import './b.js'; import './c.js';", 'b.js': "import './c.js';", 'c.js': '' })), []);
});

test('a list write misplaced in a nested folder is still found', () => {
  const dir = fixture({
    'backend/library/save-entries.js': 'export function saveEntries() {}\nconst q = `SaveMediaListEntry(mediaId:$m, status:$s)`;',
    'plan.js': "import { saveEntries } from './backend/library/save-entries.js';",
    'frontend/profile/pass.js': "import { saveEntries } from '../../backend/library/save-entries.js';\nconst q = `SaveMediaListEntry(mediaId:$m, progress:$p)`;",
  });
  assert.deepEqual(saveEntriesUsers(dir), ['frontend/profile/pass.js', 'plan.js']);
  assert.deepEqual(rawListWrites(dir), [['frontend/profile/pass.js', 'SaveMediaListEntry(mediaId:$m, progress:$p)']]);
});

test('a score write misplaced in a nested folder is found too', () => {
  const dir = fixture({
    'backend/library/save-entries.js': 'const body = entries.map((e, i) => `m${i}: SaveMediaListEntry(mediaId:${+e.mediaId})`);',
    'backend/library/rating.js': 'const q = `SaveMediaListEntry(mediaId:$id,score:$s)`;',
    'frontend/rating/rate.js': 'const q = `SaveMediaListEntry(mediaId:$id,score:$s)`;',
  });
  assert.deepEqual(listWriters(dir), ['frontend/rating/rate.js']);
  assert.deepEqual(rawListWrites(dir), [], 'a score alone is not a status or progress write');
});

test('save-entries.js may hold saveEntries()\'s transport mutation, and nothing more', () => {
  const transport = 'const body = entries.map((e, i) => `m${i}: SaveMediaListEntry(mediaId:${+e.mediaId}){ mediaId }`);';
  assert.deepEqual(listWriters(fixture({ 'backend/library/save-entries.js': transport })), []);
  const more = `${transport}\nconst SCORE = 'mutation($id:Int,$s:Float){ SaveMediaListEntry(mediaId:$id,score:$s){ id } }';`;
  assert.deepEqual(listWriters(fixture({ 'backend/library/save-entries.js': more })), ['backend/library/save-entries.js']);
  const again = `${transport}\nconst score = (e, i) => \`m\${i}: SaveMediaListEntry(mediaId:\${+e.mediaId},score:\${e.s}){ score }\`;`;
  assert.deepEqual(listWriters(fixture({ 'backend/library/save-entries.js': again })), ['backend/library/save-entries.js'], 'a second mutation with the same opening is not exempt');
});

test('rating.js may hold its one score mutation, and nothing more', () => {
  const score = 'const SCORE = `SaveMediaListEntry(mediaId:$id,score:$s){ id }`;';
  const rating = body => fixture({ 'backend/library/rating.js': body });
  assert.deepEqual(listWriters(rating(score)), []);
  const spaced = rating(`${score}\nconst q = \`SaveMediaListEntry (mediaId:7,progress:1)\`;`);
  assert.deepEqual(listWriters(spaced), ['backend/library/rating.js']);
  assert.deepEqual(rawListWrites(spaced), [['backend/library/rating.js', 'SaveMediaListEntry (mediaId:7,progress:1)']], 'a space before ( hides nothing');
  assert.deepEqual(listWriters(rating('const q = `SaveMediaListEntry(mediaId:$id,score:$s,status:$t)`;')), ['backend/library/rating.js'], 'a score and something else is not the score mutation');
});

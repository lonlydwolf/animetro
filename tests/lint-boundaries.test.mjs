// The boundaries between src/frontend, src/backend and src/platform (eslint.config.js) still catch a mistake, however
// the import is written. Each case is linted as if it were the named file; nothing is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';

const root = fileURLToPath(new URL('..', import.meta.url));
const eslint = new ESLint({ cwd: root });
async function refused(file, code, linter = eslint) {
  const [{ messages }] = await linter.lintText(code, { filePath: file });
  assert.ok(!messages.some(m => m.fatal), `${file} was read: ${messages[0]?.message}`);
  return messages.some(m => /^no-restricted-(imports|syntax)$/.test(m.ruleId));
}

const HOME = 'src/frontend/home/home.ts', LINES = 'src/backend/map/lines.ts', WINDOW = 'src/platform/window.ts', BRIDGE = 'src/platform/macos/bridge.ts';
const forms = path => [`import '${path}';`, `export * from '${path}';`, `void import('${path}');`, `void import(\`${path}\`);`];

for (const [file, path, why] of [
  [HOME, '../../backend/library/checked-save.js', "a screen reaching past a feature's index"],
  [HOME, '../../backend/integrations/anilist/gql.js', 'a screen asking AniList itself'],
  [HOME, '../../platform/macos/bridge.js', "a screen using one host's code"],
  [LINES, '../../frontend/shell/escape.js', 'a backend feature using screen code'],
  [LINES, '../../platform/browser/download.js', "a backend feature using one host's code"],
  [WINDOW, '../frontend/shell/escape.js', 'platform code using a screen'],
  [BRIDGE, '../../backend/library/index.js', 'the Mac bridge using a feature'],
]) {
  test(`refused: ${why}`, async () => {
    for (const code of forms(path)) assert.ok(await refused(file, code), code);
  });
}

test('allowed: a feature through its index, what describes a show, and a platform action', async () => {
  for (const path of ['../../backend/library/index.js', '../../backend/integrations/anilist/media.js', '../../platform/save-image.js', '../sharing/share.js']) {
    for (const code of forms(path)) assert.ok(!await refused(HOME, code), code);
  }
});

test('a file outside the three layers may not reach a host either', async () => {
  // there is no such file, so it's linted without type information, which these rules don't use
  const anywhere = new ESLint({ cwd: root, overrideConfig: [{ files: ['src/shared.ts'], ...tseslint.configs.disableTypeChecked }] });
  for (const code of [...forms('./platform/macos/bridge.js'), ...forms('./platform/browser/download.js'), 'window.webkit;']) assert.ok(await refused('src/shared.ts', code, anywhere), code);
  for (const code of forms('./platform/save-image.js')) assert.ok(!await refused('src/shared.ts', code, anywhere), code);
});

test('only the Mac bridge reaches window.webkit, also by taking it apart', async () => {
  for (const code of ['window.webkit;', "window['webkit'];", 'window[`webkit`];', 'const { webkit } = window;', "const { 'webkit': w } = window;", 'const { [`webkit`]: w } = window;', 'const { a: { messageHandlers } } = window;']) {
    assert.ok(await refused(HOME, code), code);
    assert.ok(!await refused(BRIDGE, code), `${code} in the bridge`);
  }
});

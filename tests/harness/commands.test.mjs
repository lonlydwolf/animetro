// What the test commands run: every test there is, or what their arguments name (tests/support/unit-args.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unitArgs } from '../support/unit-args.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const all = unitArgs([], root);

test('every unit test runs', () => {
  // what node --test would find by itself, had it not been given a list
  const found = readdirSync(root, { recursive: true, withFileTypes: true }).map(e => join(e.parentPath ?? e.path, e.name).slice(root.length + 1).replaceAll('\\', '/'))
    .filter(f => !/(^|\/)(node_modules|build)\//.test(f) && /(^|\/)(test\/.+|test-[^/]+|([^/]+[._-])?test)\.[cm]?js$/.test(f));
  assert.deepEqual(all, found.sort());
});

// Playwright's own list of what it would run, as "[browser] file: title". It starts no browser.
function listed(config) {
  const env = { ...process.env, ANIMETRO_TEST_WEB: join(root, 'web'), ANIMETRO_TEST_RESULTS: join(root, 'build/none') };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--list', '--reporter=json', '--config', join(root, 'tests/e2e', config)], { cwd: root, env, encoding: 'utf8', maxBuffer: 64 << 20 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const specs = s => [...s.specs ?? [], ...(s.suites ?? []).flatMap(specs)];
  return JSON.parse(r.stdout).suites.flatMap(specs).flatMap(s => s.tests.map(t => `[${t.projectName}] ${s.file}: ${s.title}`)).sort();
}
test('every browser test runs, in both browsers, and the pictures have a command of their own', () => {
  const e2e = listed('playwright.config.mjs'), files = list => [...new Set(list.map(t => t.match(/\] (\S+):/)[1]))].sort();
  assert.deepEqual(files(listed('visual.config.mjs')), ['visual.spec.mjs']);
  assert.deepEqual([...files(e2e), 'visual.spec.mjs'].sort(), readdirSync(join(root, 'tests/e2e')).filter(f => f.endsWith('.spec.mjs')).sort());
  const only = browser => e2e.filter(t => t.startsWith(`[${browser}]`)).map(t => t.slice(browser.length + 3));
  assert.deepEqual(only('chromium'), only('webkit'));
});

test('a unit test file asked for by name runs alone; options alone keep every test', () => {
  const file = 'tests/structure.test.mjs', two = ['tests/release.test.mjs', file];
  // each option written both ways, with values that look like files too
  for (const [option, value] of [['--test-name-pattern', 'a login'], ['--test-name-pattern', 'status/progress'], ['--test-name-pattern', 'plan.test.mjs'], ['--test-name-pattern', 'a*'], ['--test-skip-pattern', 'kitsu'], ['--test-timeout', '5000'], ['--test-concurrency', '1'], ['--test-shard', '1/2'], ['--import', './x.mjs']]) {
    for (const form of [[option, value], [`${option}=${value}`]]) {
      assert.deepEqual(unitArgs(form, root), [...form, ...all], form.join(' '));
      for (const given of [[...form, ...two], [...two, ...form], [two[0], ...form, two[1]]]) assert.deepEqual(unitArgs(given, root), [...form, ...two], given.join(' '));
    }
  }
  assert.deepEqual(unitArgs(['--test-only', file], root), ['--test-only', file], 'one without a value takes no file for it');
  assert.deepEqual(unitArgs(['--test-name-pattern', 'a/b', '--test-only', '--test-timeout=9'], root), ['--test-name-pattern', 'a/b', '--test-only', '--test-timeout=9', ...all]);
  assert.deepEqual(unitArgs(['tests/gone.test.mjs'], root), ['tests/gone.test.mjs'], "a file that isn't there is for node to report, not a reason to run everything");
});

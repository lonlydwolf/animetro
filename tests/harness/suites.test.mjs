// Which tests run when (tests/support/suites.mjs): the everyday suite and the dormant one have every test between them
// and none twice, only the dormant one switches backup sync on, and CI runs that one whenever it could matter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsFiles, loadedBy, relativeImports } from '../js-files.mjs';
import { on } from '../support/backup-sync.mjs';
import { DORMANT, namesDormant, needsDormant, unitArgs } from '../support/suites.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = f => readFileSync(join(root, f), 'utf8');
const everyday = unitArgs([], root), switchJs = read('web/js/backend/sync/switch.js');

test('every unit test is in one suite: everyday or dormant', () => {
  // what node --test would find by itself, had it not been given a list
  const found = readdirSync(root, { recursive: true, withFileTypes: true }).map(e => join(e.parentPath ?? e.path, e.name).slice(root.length + 1).replaceAll('\\', '/'))
    .filter(f => !/(^|\/)(node_modules|build)\//.test(f) && /(^|\/)(test\/.+|test-[^/]+|([^/]+[._-])?test)\.[cm]?js$/.test(f));
  assert.deepEqual([...everyday, ...DORMANT.unit].sort(), found.sort());
  assert.ok(everyday.includes('tests/backend/sync/paused.test.mjs'), 'the pause itself is checked every day');
});

// Playwright's own list of what it would run, as "[browser] file: title". It starts no browser.
function listed(suite, config = 'playwright.config.mjs', args = []) {
  const env = { ...process.env, ANIMETRO_TEST_WEB: join(root, 'web'), ANIMETRO_TEST_RESULTS: join(root, 'build/none'), ANIMETRO_TEST_SUITE: suite };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--list', '--reporter=json', '--config', join(root, 'tests/e2e', config), ...args], { cwd: root, env, encoding: 'utf8', maxBuffer: 64 << 20 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const specs = s => [...s.specs ?? [], ...(s.suites ?? []).flatMap(specs)];
  return JSON.parse(r.stdout).suites.flatMap(specs).flatMap(s => s.tests.map(t => `[${t.projectName}] ${s.file}: ${s.title}`)).sort();
}
test('every browser test is in one suite, in both browsers', () => {
  const daily = listed('everyday'), simkl = listed('simkl'), any = listed('any'), files = list => [...new Set(list.map(t => t.match(/\] (\S+):/)[1]))].sort();
  assert.deepEqual([...daily, ...simkl].sort(), any);
  assert.deepEqual(files(simkl), DORMANT.e2e.map(f => f.slice('tests/e2e/'.length)));
  assert.ok(files(daily).includes('simkl-paused.spec.mjs'), 'the pause itself is checked every day');
  assert.deepEqual(files([...any, ...listed('everyday', 'visual.config.mjs')]), readdirSync(join(root, 'tests/e2e')).filter(f => f.endsWith('.spec.mjs')).sort(), 'the pictures have a command of their own');
  for (const list of [daily, simkl]) assert.equal(list.filter(t => t.startsWith('[chromium]')).length, list.filter(t => t.startsWith('[webkit]')).length);
});

test('only dormant tests switch backup sync on', () => {
  const tests = readdirSync(join(root, 'tests'), { recursive: true }).map(f => `tests/${f.replaceAll('\\', '/')}`).filter(f => /\.(test|spec)\.mjs$/.test(f) && f !== 'tests/harness/suites.test.mjs');
  const switching = tests.filter(f => /backup-sync-on|backupSync/.test(read(f)));
  assert.deepEqual(switching.filter(f => ![...DORMANT.unit, ...DORMANT.e2e].includes(f)), []);
  assert.ok(switching.length >= 2, 'found the ones that do');
});

test('tests are dormant only while backup sync is paused', () => {
  if (/BACKUP_SYNC = true/.test(switchJs)) assert.deepEqual(DORMANT, { unit: [], e2e: [] }, 'backup sync is on, so its tests belong in every run: see "Backup sync\'s tests" in AGENTS.md');
  else assert.match(on(switchJs), /BACKUP_SYNC = true/, 'the dormant tests can still switch it on');
});

test('a unit test file asked for by name runs, dormant or not; options alone keep the everyday suite', () => {
  const [file] = DORMANT.unit, two = ['tests/release.test.mjs', file];
  // each option written both ways, with values that look like files too
  for (const [option, value] of [['--test-name-pattern', 'a login'], ['--test-name-pattern', 'status/progress'], ['--test-name-pattern', 'plan.test.mjs'], ['--test-name-pattern', 'a*'], ['--test-skip-pattern', 'simkl'], ['--test-timeout', '5000'], ['--test-concurrency', '1'], ['--test-shard', '1/2'], ['--import', './x.mjs']]) {
    for (const form of [[option, value], [`${option}=${value}`]]) {
      assert.deepEqual(unitArgs(form, root), [...form, ...everyday], form.join(' '));
      for (const given of [[...form, ...two], [...two, ...form], [two[0], ...form, two[1]]]) assert.deepEqual(unitArgs(given, root), [...form, ...two], given.join(' '));
    }
  }
  assert.deepEqual(unitArgs(['--test-only', file], root), ['--test-only', file], 'one without a value takes no file for it');
  assert.deepEqual(unitArgs(['--test-name-pattern', 'a/b', '--test-only', '--test-timeout=9'], root), ['--test-name-pattern', 'a/b', '--test-only', '--test-timeout=9', ...everyday]);
  assert.deepEqual(unitArgs(['tests/gone.test.mjs'], root), ['tests/gone.test.mjs'], "a file that isn't there is for node to report, not a reason to run everything");
});

// where a folder's name can't match a filter by chance
const named = args => namesDormant(args, '/checkout');
test('only a file filter brings a dormant browser test into the everyday run, not an option', () => {
  const names = [['simkl'], ['simkl.spec.mjs'], ['simkl.spec.mjs:42'], ['simkl.spec.mjs:42:5'], ['tests/e2e/simkl.spec.mjs'], ['home.spec.mjs', 'simkl.spec.mjs'], ['tests/e2e/'], ['tests/e2e'], ['simkl.*spec'], ['/SIMKL\\.spec/i'], ['Simkl.Spec']];
  const others = [[], ['home.spec.mjs'], ['simkl-paused.spec.mjs'], ['/Simkl/'], ['home(']];
  const options = ['--grep=simkl', '--grep simkl', '-g simkl', '-gsimkl', '-xg simkl', '--grep-invert=simkl', '--grep-invert simkl', '-G simkl', '--project=simkl', '--project webkit simkl', '--repeat-each 2', '-j 1', '--workers 1', '--reporter simkl', '--headed', '-x'].map(o => o.split(' '));
  for (const [list, expected] of [[names, true], [others, false]]) for (const files of list) {
    assert.equal(named(files), expected, files.join(' '));
    for (const option of options) for (const args of [[...files, ...option], ...(option[0] === '--project' ? [] : [[...option, ...files]])]) assert.equal(named(args), expected, args.join(' '));
  }
});

test('what counts as naming a dormant browser test is what Playwright would run', () => {
  for (const filter of ['simkl.*spec', 'tests/e2e', '/SIMKL\\.spec/i', 'simkl.spec.mjs:42', 'simkl-paused', 'home.spec']) {
    assert.equal(listed('any', undefined, [filter]).some(t => t.includes('] simkl.spec.mjs:')), namesDormant([filter], root), filter);
  }
});

test('the options with a value are those Playwright says take one', () => {
  const r = spawnSync(process.execPath, [join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--help'], { encoding: 'utf8' });
  const options = [...r.stdout.matchAll(/^ {2}(?:(-\w), )?(--[\w-]+)( [<[])?/gm)].flatMap(([, short, long, value]) => [short, long].filter(Boolean).map(o => [o, !!value]));
  assert.ok(options.length > 30, r.stderr || r.stdout);
  for (const [option, value] of options) assert.equal(named([option, 'simkl']), !value, option);
});

test('test:simkl and test:all refuse arguments they would not follow', () => {
  for (const command of ['simkl', 'all']) {
    const r = spawnSync(process.execPath, [join(root, 'tests/cli.mjs'), command, 'home.spec.mjs'], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /always runs all of its tests/);
    assert.equal(r.stdout, '', 'before it builds or starts anything');
  }
});

test('CI runs the dormant tests for every change they could notice, and whenever it cannot tell', () => {
  const js = join(root, 'web/js'), source = f => `src/${f.replace(/\.js$/, '.ts')}`;
  const loads = new Set([...loadedBy(js, 'frontend/sync/sync.js'), 'frontend/shell/boot.js', 'frontend/profile/pass.js'].map(source)); // sync.html's two scripts, and My pass, which leads there
  for (const f of DORMANT.unit) for (const spec of relativeImports(read(f)).filter(s => s.includes('web/js/'))) for (const m of loadedBy(js, spec.split('web/js/')[1])) loads.add(source(m));
  assert.ok(loads.size > 20 && loads.has('src/backend/sync/simkl.ts'), 'found what it loads');
  const support = readdirSync(join(root, 'tests/support'), { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath ?? e.path, e.name).slice(root.length + 1).replaceAll('\\', '/'));
  const matters = [...loads, ...support, ...DORMANT.unit, ...DORMANT.e2e, 'src/backend/sync/switch.ts', 'src/backend/integrations/anilist/types.ts', 'web/sync.html', 'web/css/style.css',
    'tests/backend/sync/paused.test.mjs', 'tests/e2e/simkl-paused.spec.mjs', 'tests/e2e/fixtures.mjs', 'tests/e2e/reporter.mjs', 'tests/e2e/playwright.config.mjs', 'tests/cli.mjs', 'tests/unit.mjs', 'tests/setup.mjs',
    'tests/setup-browsers.mjs', 'tests/harness/suites.test.mjs', 'package.json', 'package-lock.json', 'tsconfig.json', '.github/workflows/ci.yml', '.github/workflows/release.yml'];
  for (const f of matters) {
    assert.ok(existsSync(join(root, f)), `${f} is still there`);
    assert.equal(needsDormant(['README.md', f]), f);
  }
  assert.equal(needsDormant(['src/backend/somewhere-new/index.ts']), 'src/backend/somewhere-new/index.ts');
  assert.equal(needsDormant([]), 'unknown');
  // and not for what they never load
  const others = jsFiles(js).map(source).filter(f => !loads.has(f));
  assert.ok(others.filter(f => !needsDormant([f])).length > 30);
  assert.equal(needsDormant(['README.md', 'docs/a.md', 'macos/Animetro.swift', 'web/rate.html', 'src/frontend/home/home.ts', 'tests/e2e/home.spec.mjs', 'tests/backend/map/lines.test.mjs']), undefined);
});

test("CI's question is answered on stdin, and no list at all means they run", () => {
  const ask = input => spawnSync(process.execPath, [join(root, 'tests/support/suites.mjs')], { input, encoding: 'utf8' });
  assert.equal(ask('README.md\0web/rate.html\0').stdout, 'needed=false\n');
  assert.equal(ask('README.md\0src/backend/sync/simkl.ts\0').stdout, 'needed=true\n');
  assert.equal(ask('').stdout, 'needed=true\n');
});

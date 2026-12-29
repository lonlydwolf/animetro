// What CI runs for a change (tests/support/ci-plan.mjs), asked as CI does, in Git repositories made for it; and that the
// workflow acts on the answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBKIT, matters } from '../support/ci-plan.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const plain = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com' };

/** A repository on GitHub, as far as this goes: commit() returns the new commit, ask() checks out like CI and asks. */
function project(t) {
  const dir = mkdtempSync(join(tmpdir(), 'animetro-plan-')), hub = join(dir, 'hub');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', hub, ...args], { env: plain, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', hub], { env: plain });
  let n = 0;
  const checkouts = {};
  const commit = (...files) => {
    for (const f of files) { mkdirSync(dirname(join(hub, f)), { recursive: true }); writeFileSync(join(hub, f), `${n++}`); }
    git('add', '-A'); git('commit', '-qm', 'x');
    return git('rev-parse', 'HEAD');
  };
  const ask = (ref, env) => {
    const at = checkouts[git('rev-parse', ref)] ??= join(dir, `checkout${n++}`);
    if (!existsSync(at)) execFileSync('git', ['clone', '-q', '--depth=2', '--branch', ref, `file://${hub}`, at], { env: plain, stdio: 'ignore' });
    const r = spawnSync(process.execPath, [join(root, 'tests/support/ci-plan.mjs')], { cwd: at, env: { ...plain, ...env }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const [, heavy, webkit] = r.stdout.match(/^heavy=(true|false)\nwebkit=(.*)\n$/);
    return { heavy: heavy === 'true', webkit, why: r.stderr };
  };
  return { git, commit, ask, main: tested => ask('main', { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', TESTED: tested && `tested-${tested}` }) };
}

test('only files that nothing but people reads are left untested', () => {
  assert.equal(matters(['README.md', 'AGENTS.md', 'LICENSE', 'docs/guide.md', 'docs/images/tour.webp', 'docs/brand/source/kit/app.mjs', '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/pull_request_template.md']), undefined);
  for (const f of ['CHANGELOG.md', 'src/frontend/home/home.ts', 'web/index.html', 'web/notes.md', 'web/docs/a.html', 'macos/build.sh', 'macos/LICENSE', 'tools/fonts.mjs', 'package.json', 'package-lock.json', 'tsconfig.json',
    '.github/workflows/ci.yml', 'tests/support/ci-plan.mjs', 'tests/e2e/home.spec.mjs', 'tests/support/README.md', 'somewhere/new']) assert.equal(matters(['README.md', f, 'docs/a.md']), f);
});

test('a pull request is judged by all it changes, whatever main did meanwhile', t => {
  const { git, commit, ask } = project(t);
  commit('src/a.ts', 'src/b.ts', 'docs/a.md');
  const pull = (name, change) => { // as GitHub does: main moves on, then the branch is merged into it
    git('checkout', '-qb', name); change();
    git('checkout', '-q', 'main'); commit('src/b.ts');
    git('checkout', '-qb', `${name}-merge`); git('merge', '-q', '--no-ff', '-m', 'm', name); git('checkout', '-q', 'main');
    return ask(`${name}-merge`, { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/1/merge' });
  };
  assert.equal(pull('words', () => commit('README.md', 'docs/a b\n.md')).heavy, false);
  const code = pull('code', () => { commit('src/a.ts'); commit('README.md'); });
  assert.equal(code.heavy, true);
  assert.match(code.why, /src\/a\.ts changed/);
  assert.equal(code.webkit, WEBKIT.join(' '));
  assert.equal(pull('moved', () => { git('mv', 'src/a.ts', 'docs/a.ts'); git('commit', '-qm', 'x'); }).heavy, true, 'the file it was before counts too');
  assert.equal(ask('main', { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/1/merge' }).heavy, true, "not a merge commit, so it isn't known what changed");
});

test('a push to main is compared with the last commit that passed, not with the push before it', t => {
  const { git, commit, main } = project(t), passed = commit('src/a.ts');
  commit('docs/a.md');
  assert.equal(main(passed).heavy, false);
  assert.equal(main(passed).webkit, '', 'every spec');
  commit('src/a.ts'); // its run failed, was replaced while it waited, or never started
  for (let i = 0; i < 3; i++) commit('docs/a.md'); // and is further back than the checkout goes
  const late = main(passed);
  assert.equal(late.heavy, true);
  assert.match(late.why, /src\/a\.ts changed/);
  // a force push: only words differ from what passed, or code does, though neither builds on it
  git('checkout', '-q', '--orphan', 'other', passed); commit('docs/b.md'); git('branch', '-M', 'main');
  assert.equal(main(passed).heavy, false);
  commit('src/c.ts');
  assert.equal(main(passed).heavy, true);
});

test("everything runs when it isn't known what changed, when the same commit is run again, and for a release", t => {
  const { commit, ask, main } = project(t), passed = commit('src/a.ts'), head = commit('docs/a.md');
  for (const env of [{ GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/tags/v1.0.0' }, { GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main' }, {}]) {
    const { heavy, webkit } = ask('main', { GITHUB_EVENT_NAME: '', GITHUB_REF: '', ...env, TESTED: `tested-${passed}` });
    assert.deepEqual({ heavy, webkit }, { heavy: true, webkit: '' });
  }
  assert.match(main().why, /no commit of main is known to have passed/);
  for (const tested of [undefined, 'main', '0'.repeat(40), `${passed} --help`, head]) assert.equal(main(tested).heavy, true, tested);
});

test("WebKit's specs on a pull request are all there, and name no other", () => {
  const specs = readdirSync(join(root, 'tests/e2e')).filter(f => f.endsWith('.spec.mjs'));
  assert.deepEqual(WEBKIT.filter(f => !specs.includes(f)), [], "renamed or removed: change WEBKIT in tests/support/ci-plan.mjs");
  assert.deepEqual(specs.filter(f => WEBKIT.some(w => new RegExp(w, 'i').test(join('/tests/e2e', f)))).sort(), [...WEBKIT].sort()); // as Playwright reads them
});

// ci.yml by its indentation, since no YAML parser is installed: each job's lines
test('the workflow skips only the heavy jobs, only on a clear no, and splits the browser tests without a gap', () => {
  const [, ...parts] = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').split('\njobs:\n')[1].split(/^ {2}([\w-]+):$/m);
  const jobs = Object.fromEntries(parts.flatMap((p, i) => (i % 2 ? [] : [[p, parts[i + 1]]]))), when = job => jobs[job].match(/^ {4}if: (.*)$/m)?.[1];
  assert.deepEqual(Object.keys(jobs), ['changes', 'lint-and-test', 'browser-tests', 'secrets', 'mac-app', 'pictures', 'tested']);
  for (const job of ['changes', 'lint-and-test', 'secrets']) assert.doesNotMatch(jobs[job], /^ {4}(if|needs):/m, job);
  for (const job of ['browser-tests', 'mac-app']) assert.equal(when(job), "needs.changes.outputs.heavy != 'false'");
  assert.equal(when('pictures'), "github.ref_type != 'tag' && needs.changes.outputs.heavy != 'false'");
  // a commit counts as passed only once both have, and only on main
  assert.match(jobs.tested, /^ {4}needs: \[browser-tests, mac-app\]$/m);
  assert.equal(when('tested'), "github.event_name == 'push' && github.ref == 'refs/heads/main'");

  const browser = jobs['browser-tests'];
  assert.match(browser, /^ {8}browser: \[chromium, webkit\]$/m);
  // each runner takes its own browser and part, and only WebKit is ever given a list of specs
  const command = browser.match(/^ {6}- run: npm run test:e2e -- --project=\$\{\{ matrix\.browser \}\} --shard=\$\{\{ matrix\.part \}\}\/(\d+) \$\{\{ matrix\.browser == 'webkit' && needs\.changes\.outputs\.webkit \|\| '' \}\}$/m);
  assert.ok(command, 'the command as it was checked: change this with it');
  const shards = browser.match(/^ {8}part: \[(.*)\]$/m)[1].split(', ').map(Number), of = Number(command[1]);
  assert.deepEqual(shards, Array.from({ length: of }, (_, i) => i + 1));
});

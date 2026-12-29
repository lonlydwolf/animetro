// tools/pr-compare.mjs says what is wrong with a command before it builds anything. (The pictures themselves need a
// browser and a Git checkout: run it.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { branchBase } from '../../tools/branch-base.mjs';

const run = (...args) => { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve('../../tools/pr-compare.mjs')), ...args], { encoding: 'utf8' }); return [r.status, r.stdout, r.stderr]; };

test('--help says how to use it', () => {
  const [status, out] = run('--help');
  assert.equal(status, 0);
  assert.match(out, /--page <page>/);
});

test('a command that makes no sense is refused with the reason', () => {
  for (const [args, why] of [
    [[], /--page <page>/], [['--pgae', 'x'], /--pgae/], [['--page', 'index.html', '--mark', '.card'], /Name=css selector/],
    [['--page', 'index.html', '--width', 'wide'], /200 to 3000/], [['--page', 'index.html', ...Array(7).fill(['--mark', 'a=b']).flat()], /Six marks/],
    [['--page', 'index.html', '--as', 'ride'], /No account "ride"/],
  ]) {
    const [status, , said] = run(...args);
    assert.equal(status, 2, args.join(' '));
    assert.match(said, why);
  }
});

test('before is where the branch left main, or the commit that is named', t => {
  const dir = mkdtempSync(join(tmpdir(), 'animetro-base-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  // each with a name of its own: two alike in the same second are one commit
  const commit = name => { git('commit', '-q', '--allow-empty', '-m', name); return git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'main');
  const start = commit('start');
  git('checkout', '-qb', 'work'); commit('work');
  git('checkout', '-q', 'main'); const later = commit('later'); git('checkout', '-q', 'work');
  assert.equal(branchBase(dir), start);
  assert.equal(branchBase(dir, 'main'), later, 'a commit that is named is that commit');
  git('update-ref', 'refs/remotes/origin/main', 'work');
  assert.equal(branchBase(dir), git('rev-parse', 'work'), 'origin/main before main, which may be behind');
  for (const wrong of ['nothing', '--octopus', '']) assert.throws(() => branchBase(dir, wrong), undefined, wrong);
  git('update-ref', '-d', 'refs/remotes/origin/main'); git('branch', '-qD', 'main');
  assert.throws(() => branchBase(dir), /--base/);
});

// Where a branch left main, for the "before" of pr-compare.mjs.
import { execFileSync } from 'node:child_process';

/** The commit this branch (or worktree) started from on main, or the commit that `base` names. Throws if there is none. */
export function branchBase(root, base) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  if (base?.startsWith('-')) throw new Error(`${base} is not a commit`);
  if (base !== undefined) return git('rev-parse', '--verify', `${base}^{commit}`);
  const main = ['origin/main', 'main'].find(b => { try { return git('rev-parse', '--verify', '--quiet', `${b}^{commit}`); } catch { return false; } });
  if (!main) throw new Error('there is no origin/main or main here to compare with: name a commit with --base');
  return git('merge-base', main, 'HEAD');
}

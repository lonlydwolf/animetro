// Which tests a command runs. Backup sync to Simkl is paused (src/backend/sync/switch.ts), so the tests of what it does
// when it's on are dormant: the everyday commands leave them out, test:simkl runs only them, and test:all runs both, so
// nothing is left out or runs twice. Every other test is an everyday one, those of the pause itself above all.
// tests/harness/suites.test.mjs holds this file to that. Only Node's own modules here: CI runs it before npm ci.
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The tests of backup sync switched on, and of what only it uses. They come back to every run with it (AGENTS.md). */
export const DORMANT = {
  unit: ['tests/backend/sync/list.test.mjs', 'tests/backend/sync/plan.test.mjs', 'tests/backend/sync/simkl.test.mjs'],
  e2e: ['tests/e2e/simkl.spec.mjs'],
};

/** Every plain Node test file below root/tests, as paths from root. */
export const unitTests = root => readdirSync(join(root, 'tests'), { recursive: true }).map(f => `tests/${f.split(sep).join('/')}`).filter(f => f.endsWith('.test.mjs')).sort();

// The options whose value may be the next argument, which then isn't a file: node --test's, and Playwright's (its --help).
// Written as --option=value they are one argument and need no entry.
const NODE = /^(-[rC]|--(require|import|conditions|env-file|env-file-if-exists|(experimental-)?test-isolation|experimental-test-tag-filter|test-(name-pattern|skip-pattern|timeout|concurrency|reporter|reporter-destination|shard|global-setup|random-seed|rerun-failures|coverage-(branches|functions|lines|include|exclude))))$/;
const PLAYWRIGHT = /^(-x*[cgGju]|--(add-reporter|browser|config|debug|global-timeout|grep|grep-invert|last-failed-file|max-failures|only-changed|output|project|repeat-each|reporter|retries|run-agents|shard|shuffle|test-list|test-list-invert|timeout|trace|tsconfig|ui-host|ui-port|update-snapshots|update-source-method|workers))$/;
/** Arguments as options, each followed by its value, and the files named beside them. */
function split(args, valued) {
  const options = [], files = [];
  let values = 0; // how many arguments from here may still be the last option's
  for (const a of args) {
    if (a.startsWith('-')) { options.push(a); values = !valued.test(a) ? 0 : a === '--project' ? Infinity : 1; } // --project a b: both
    else if (values) { options.push(a); values--; } else files.push(a);
  }
  return { options, files };
}

/** What `node --test` is given for a command's arguments: the files they name, dormant or not, or else the everyday ones. */
export function unitArgs(args, root) {
  const { options, files } = split(args, NODE);
  return [...options, ...(files.length ? files : unitTests(root).filter(f => !DORMANT.unit.includes(f)))]; // node reads no option after a file
}

/**
 * Whether the files named for Playwright include a dormant one, which then runs though the everyday suite leaves it out.
 * Read as Playwright does: each is a pattern for the file's whole path, or /pattern/flags, maybe with :line:column. A
 * title to look for (--grep) names no file.
 */
export const namesDormant = (args, root) => split(args, PLAYWRIGHT).files.some(a => {
  const pattern = a.replace(/^(.*?):\d+:?(\d+)?$/, '$1'), [, inner, flags] = pattern.match(/^\/(.*)\/([gi]*)$/) ?? [null, pattern, 'i'];
  try { return DORMANT.e2e.some(f => new RegExp(inner, flags.replace('g', '')).test(join(root, f))); } catch { return false; } // not a pattern: Playwright says so
});

// What can't change how backup sync behaves when it's on: words, the Mac app's own code, and the screens and features it
// doesn't load, with their tests. Anything else might, also a file nobody has thought of yet.
const UNRELATED = [
  /\.md$/, /^LICENSE$/, /^docs\//, /^macos\//, /^\.github\/ISSUE_TEMPLATE\//,
  /^src\/backend\/(anime|discovery|episodes|history|jingles|map|profile)\//,
  /^src\/frontend\/(anime|discovery|episodes|history|home|jingles|map|rating|sharing|watch-order)\//,
  /^web\/(?!sync\.)[^/]+\.html$/,
  /^tests\/backend\/(?!sync\/)/, /^tests\/(frontend|live|mac|platform)\//, /^tests\/e2e\/(?!simkl)[^/]+\.spec\.mjs$/, /^tests\/e2e\/baselines\//,
];
/** The first changed file that could matter to the dormant tests; "unknown" if it isn't known what changed. */
export const needsDormant = changed => (changed.length ? changed.find(f => !UNRELATED.some(p => p.test(f))) : 'unknown');

// CI asks: the changed files on stdin, each ended by a zero (git diff -z), the answer as a line for $GITHUB_OUTPUT.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const why = needsDormant(readFileSync(0, 'utf8').split('\0').filter(Boolean));
  console.error(why ? `Backup sync's dormant tests run: ${why === 'unknown' ? "it isn't known what changed" : `${why} changed`}.` : "Backup sync's dormant tests aren't needed: nothing they could notice changed.");
  console.log(`needed=${!!why}`);
}

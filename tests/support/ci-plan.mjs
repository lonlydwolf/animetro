// What CI runs for a change (.github/workflows/ci.yml): whether the browser, Mac app and picture jobs are needed, and
// which specs WebKit gets on a pull request. tests/harness/ci-plan.test.mjs holds it to that. Only Node's own modules
// here: CI runs it before npm ci.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/**
 * WebKit's part on a pull request; main and releases run every spec in both browsers. Layout, logging in, and what has
 * differed between the browsers before. The other specs are mostly about what is saved and counted, which is the same
 * code in both.
 */
export const WEBKIT = [
  // layout: every page and the long album, from a phone's width up
  'pages.spec.mjs', 'kodama.spec.mjs', 'kodama-picker.spec.mjs', 'placeholders.spec.mjs', 'home.spec.mjs',
  'login.spec.mjs', 'pass.spec.mjs', // logging in, on My pass
  'departure.spec.mjs', // Tab reaches buttons only with Option held
  'notice.spec.mjs', // one tab sees what another stored a moment later
  'share.spec.mjs', // drawing and saving pictures
  'jingles.spec.mjs', // sound
  'guard.spec.mjs', // its own ways around the proxy
];

// What the app, its tests and its packaging never read. Anything else might matter, also a file nobody has thought of
// yet. CHANGELOG.md isn't here: macos/package.sh reads it.
const SAFE = [/^(?!CHANGELOG\.md$)[^/]+\.md$/, /^LICENSE$/, /^docs\//, /^\.github\/(ISSUE_TEMPLATE\/|pull_request_template\.md$)/];
/** The first changed file that could matter to the heavy jobs. */
export const matters = changed => changed.find(f => !SAFE.some(p => p.test(f)));

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 60_000, maxBuffer: 64 << 20 });
/** The commit to compare with. Throws if there is none that can be trusted. */
function base({ GITHUB_EVENT_NAME: event, GITHUB_REF: ref, TESTED: tested }) {
  if (event === 'pull_request') { // checked out as its merge commit, whose first parent is what it merges into
    git('rev-parse', '--quiet', '--verify', 'HEAD^2');
    return 'HEAD^1';
  }
  if (event !== 'push' || ref !== 'refs/heads/main') throw new Error('this is a release');
  // Not the commit before this push: its own run may have failed, been cancelled or replaced in the queue, or never
  // started. The last one whose heavy jobs passed (the job "tested" keeps it), whatever was pushed since.
  const sha = tested?.match(/^tested-([0-9a-f]{40})$/)?.[1];
  if (!sha) throw new Error('no commit of main is known to have passed');
  git('fetch', '--quiet', '--depth=1', 'origin', sha);
  return sha;
}

/** Why the heavy jobs run, or undefined if they needn't. They run whenever it isn't known what changed. */
export function why(env) {
  try {
    const changed = git('diff', '--name-only', '--no-renames', '-z', base(env), 'HEAD').split('\0').filter(Boolean);
    if (!changed.length) return 'nothing changed, so someone wants them run';
    const file = matters(changed);
    return file && `${file} changed`;
  } catch (e) { return `it isn't known what changed (${e.message.split('\n')[0]})`; }
}

// CI asks: the answer as lines for $GITHUB_OUTPUT, and the reason in the log.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reason = why(process.env);
  console.error(reason ? `The browser, Mac app and picture jobs run: ${reason}.` : 'The browser, Mac app and picture jobs are skipped: only documents changed.');
  console.log(`heavy=${!!reason}\nwebkit=${process.env.GITHUB_EVENT_NAME === 'pull_request' ? WEBKIT.join(' ') : ''}`);
}

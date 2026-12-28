// npm run test:doctor: whether this machine is ready for the tests, without changing anything but leftovers of runs
// that were killed. Each line that isn't "ok" says what to do about it.
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { freemem, totalmem } from 'node:os';
import { join } from 'node:path';
import { listRuns, prune, repo } from './support/runs.mjs';

const version = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n')[0].trim(); } catch { return null; } };
export async function doctor() {
  let ready = true;
  const line = (ok, what, fix = '') => { if (ok === false) ready = false; console.log(`  ${ok === true ? 'ok  ' : ok === false ? 'FAIL' : 'note'}  ${what}${ok === true || !fix ? '' : `\n        ${fix}`}`); };
  console.log(`Animetro test doctor, ${repo}`);
  const [major] = process.versions.node.split('.').map(Number), wanted = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  line(major >= 20, `Node ${process.version}`, 'Animetro needs Node 20 or newer.');

  const pinned = ['@playwright/test', 'graphql', '@fontsource/dela-gothic-one', '@fontsource/dotgothic16', '@fontsource/zen-kaku-gothic-new'];
  const wrong = pinned.filter(p => { try { return JSON.parse(readFileSync(join(repo, 'node_modules', p, 'package.json'), 'utf8')).version !== wanted.devDependencies[p]; } catch { return true; } });
  line(!wrong.length, `packages at their pinned versions${wrong.length ? `: not ${wrong.join(', ')}` : ''}`, 'Run: npm ci');

  if (!wrong.includes('@playwright/test')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = join(repo, '.playwright');
    const { chromium, webkit } = await import('@playwright/test');
    for (const b of [chromium, webkit]) {
      try { const browser = await b.launch(); line(true, `${b.name()} ${browser.version()} starts, headless`); await browser.close(); } catch (e) { line(false, `${b.name()} doesn't start: ${e.message.split('\n')[0]}`, 'Run: npm run test:setup'); }
    }
  }
  const openssl = version('openssl', ['version']);
  line(!!openssl, openssl ?? 'openssl is missing', 'The guard makes its throwaway certificate with it.');
  if (process.platform === 'darwin') {
    const swift = version('swiftc', ['--version']), os = version('sw_vers', ['-productVersion']);
    line(!!swift, swift ?? 'swiftc is missing', 'test:mac needs the Command Line Tools: xcode-select --install');
    line(parseInt(os) >= 14, `macOS ${os}`, 'The Mac driver needs macOS 14 or newer (a web view with its own proxy).');
  } else line(null, `${process.platform}: test:mac can't run here and is reported as skipped`);
  const shots = existsSync(join(repo, 'tests/e2e/baselines', process.platform));
  line(shots || null, `${shots ? '' : 'no '}visual baselines for ${process.platform}`, 'test:visual is skipped here; see "Pictures" in AGENTS.md.');

  try {
    const stale = prune(), live = listRuns();
    if (stale.length) line(null, `cleared ${stale.length} run(s) that had been killed`);
    line(live.length ? null : true, live.length ? `${live.length} other run(s) going now: ${live.map(r => `${r.command} in ${r.repo}`).join(', ')}` : 'no other test run going', 'Nothing is shared with them; this one will use one browser at a time.');
  } catch (e) { line(false, "can't tell which test runs are going", e.message); }
  const gb = n => (n / 2 ** 30).toFixed(1);
  line(totalmem() >= 7 * 2 ** 30 || null, `${gb(totalmem())} GB memory, ${gb(freemem())} free`, 'Expect the browser tests to be slow.');
  console.log(ready ? '\nReady. Start with: npm run test:fast' : '\nNot ready yet: see FAIL above.');
  return ready;
}

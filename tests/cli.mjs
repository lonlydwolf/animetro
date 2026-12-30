// The test commands (npm run test:…, see AGENTS.md). Each makes a run of its own (support/runs.mjs), does its checks and
// leaves a summary in build/test-results/. None of them but `live` can reach a service.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { constants } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { doctor } from './doctor.mjs';
import { whyNotHere } from './mac/startup.mjs';
import { Run, repo } from './support/runs.mjs';
import { unitArgs } from './support/unit-args.mjs';

const [command, ...args] = process.argv.slice(2);
const WRAPPABLE = new Set(['doctor', 'fast', 'e2e', 'visual', 'review']);
const wrapper = process.env.ANIMETRO_TEST_WRAPPER?.trim();
if (wrapper && !process.env.ANIMETRO_IN_WRAPPER && WRAPPABLE.has(command)) {
  const code = await new Promise(resolve => {
    const child = spawn(wrapper, ['node', fileURLToPath(import.meta.url), command, ...args], {
      cwd: repo,
      stdio: 'inherit',
      env: { ...process.env, ANIMETRO_IN_WRAPPER: '1', ANIMETRO_TEST_COMMAND: command },
    });
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { child.kill(signal); });
    child.on('error', e => { console.error(`ANIMETRO_TEST_WRAPPER (${wrapper}) failed: ${e.message}`); resolve(1); });
    child.on('close', (c, s) => resolve(s ? 128 + (constants.signals[s] ?? 1) : (c ?? 1)));
  });
  process.exit(code);
}
const bin = name => join(repo, 'node_modules', name);
const mac = process.platform === 'darwin';

const reporters = name => ['--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${join(repo, 'tests/support/node-reporter.mjs')}`, '--test-reporter-destination=' + join(run.results, `${name}.json`)];
const CHECKS = {
  async fast(only) {
    if (!only.length) await run.step('lint', process.execPath, [bin('eslint/bin/eslint.js'), '.'], { cwd: run.app, reproduce: 'npm run lint' });
    await run.step('unit', process.execPath, ['--test', '--test-timeout=60000', ...reporters('unit'), ...unitArgs(only, run.app)], { cwd: run.app, env: { ...run.sealed, ANIMETRO_TEST_COMMAND: 'fast' }, timeout: 5 * 60_000 });
  },
  async e2e(only) {
    if (browsers()) await run.step('e2e', process.execPath, [bin('@playwright/test/cli.js'), 'test', '--config', join(repo, 'tests/e2e/playwright.config.mjs'), ...only], { env: run.sealed });
  },
};
// The Mac app's Swift code: its picture route's limits, then its pages and native rules in the windowless driver.
CHECKS.mac = async only => {
  if (!mac) { run.skip('mac', `needs macOS, this is ${process.platform}`); return; }
  const files = only.filter(a => !a.startsWith('-')), options = only.filter(a => a.startsWith('-'));
  if (!only.length) await run.step('swift', join(run.app, 'macos/test.sh'), [], { cwd: run.app, timeout: 5 * 60_000 });
  const specs = files.length ? files.map(f => join(repo, 'tests/mac', basename(f))) : readdirSync(join(repo, 'tests/mac')).filter(f => f.endsWith('.spec.mjs')).map(f => join(repo, 'tests/mac', f));
  const step = await run.step('mac', process.execPath, ['--test', '--test-concurrency=1', '--test-timeout=90000', ...reporters('mac'), ...options, ...specs], { env: { ...run.sealed, ANIMETRO_TEST_COMMAND: 'mac' }, timeout: 10 * 60_000 });
  step.network ??= {};
  try { for (const l of readFileSync(join(run.results, 'mac-network.jsonl'), 'utf8').trim().split('\n')) for (const [s, n] of Object.entries(JSON.parse(l))) for (const [k, v] of Object.entries(n)) (step.network[s] ??= { mocked: 0, blocked: 0, live: 0 })[k] += v; } catch { /* none got that far */ }
};
// Pictures of a few pages against the approved ones. --update replaces those that changed, for a person to look at.
CHECKS.visual = async (only, { asked = true } = {}) => {
  const update = only.includes('--update'), baselines = join(repo, 'tests/e2e/baselines', process.platform);
  if (update && process.env.CI) { run.steps.push({ name: 'visual', ok: false, reason: 'baselines are never updated in CI' }); return; }
  if (!update && !existsSync(baselines)) {
    const reason = `no approved pictures for ${process.platform}: make and review them with npm run test:visual -- --update`;
    if (asked) run.steps.push({ name: 'visual', ok: false, reason }); else run.skip('visual', reason);
    return;
  }
  if (!browsers('visual')) return;
  await run.step('visual', process.execPath, [bin('@playwright/test/cli.js'), 'test', '--config', join(repo, 'tests/e2e/visual.config.mjs'), ...only.filter(a => a !== '--update')], { env: { ...run.sealed, ...(update && { ANIMETRO_TEST_UPDATE: '1' }) } });
  if (update) console.log(`\nLook at every picture that changed in tests/e2e/baselines/${process.platform}/ before you commit it.`);
};
CHECKS.review = async () => { await CHECKS.fast([]); await CHECKS.e2e([]); await CHECKS.visual([], { asked: false }); await CHECKS.mac([]); };

// The packaged app, opened for real: only on GitHub's own Macs, so it isn't part of review (see mac/startup.mjs).
CHECKS.startup = async () => {
  const packed = await run.step('package', join(run.app, 'macos/build.sh'), [], { cwd: run.app, timeout: 5 * 60_000 });
  if (packed.ok) await run.step('startup', process.execPath, [join(repo, 'tests/mac/startup.mjs'), join(run.app, 'build/Animetro.app')], { env: run.sealed, timeout: 3 * 60_000 });
};

function browsers(name = 'e2e') {
  if (existsSync(join(repo, '.playwright'))) return true;
  console.error('The test browsers are not installed here. Run: npm run test:setup');
  run.steps.push({ name, ok: false, reason: 'browsers missing: npm run test:setup' });
  return false;
}

if (command === 'doctor') process.exit(await doctor() ? 0 : 1);
if (command === 'live') process.exit(await (await import('./live/run.mjs')).live(args));
if (!Object.hasOwn(CHECKS, command)) {
  console.error(`Usage: npm run test:<${[...Object.keys(CHECKS), 'doctor', 'live'].join('|')}>`);
  process.exit(2);
}
if (command === 'startup' && whyNotHere()) {
  console.error(whyNotHere());
  process.exit(2);
}
const run = new Run(command, args);
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(signal, () => { if (run.interrupted) return; process.exitCode = code; run.interrupt(); });
try {
  if ((await run.build()).ok) await CHECKS[command](args);
} catch (e) {
  console.error(e);
  run.steps.push({ name: 'runner', ok: false, reason: e.message });
}
process.exit(run.close() ? 0 : process.exitCode || 1);

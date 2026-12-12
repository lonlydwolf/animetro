// The test commands (npm run test:…, see AGENTS.md). Each makes a run of its own (support/runs.mjs), does its checks and
// leaves a summary in build/test-results/. None of them can reach a service.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Run, repo } from './support/runs.mjs';

const [command, ...args] = process.argv.slice(2);
const bin = name => join(repo, 'node_modules', name);

const reporters = name => ['--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${join(repo, 'tests/support/node-reporter.mjs')}`, '--test-reporter-destination=' + join(run.results, `${name}.json`)];
const CHECKS = {
  async fast(only) {
    const files = only.filter(a => !a.startsWith('-')), options = only.filter(a => a.startsWith('-'));
    if (!only.length) await run.step('lint', process.execPath, [bin('eslint/bin/eslint.js'), '.'], { cwd: run.app, reproduce: 'npm run lint' });
    await run.step('unit', process.execPath, ['--test', ...reporters('unit'), ...options, ...files], { cwd: run.app, env: { ...run.sealed, ANIMETRO_TEST_COMMAND: 'fast' }, timeout: 5 * 60_000 });
  },
  async e2e(only) {
    if (!browsers()) return;
    await run.step('e2e', process.execPath, [bin('@playwright/test/cli.js'), 'test', '--config', join(repo, 'tests/e2e/playwright.config.mjs'), ...only], { env: run.sealed });
  },
};

function browsers() {
  if (existsSync(join(repo, '.playwright'))) return true;
  console.error('The test browsers are not installed here. Run: npm run test:setup');
  run.steps.push({ name: 'e2e', ok: false, reason: 'browsers missing: npm run test:setup' });
  return false;
}

if (!Object.hasOwn(CHECKS, command)) {
  console.error(`Usage: npm run test:<${Object.keys(CHECKS).join('|')}>`);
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

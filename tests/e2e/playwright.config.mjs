// The browser tests' settings. They come through the runner (tests/cli.mjs), which gives each run its own build of the
// app and its own results folder.
import { basename } from 'node:path';
import { defineConfig } from '@playwright/test';
import { DORMANT } from '../support/suites.mjs';

const results = process.env.ANIMETRO_TEST_RESULTS;
// 'everyday', 'simkl' for only the dormant tests, or 'any' when one of those was asked for by name (../support/suites.mjs)
const suite = process.env.ANIMETRO_TEST_SUITE ?? 'everyday', simkl = suite === 'simkl', dormant = DORMANT.e2e.map(f => basename(f));
const shared = { locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'dark' };
export default defineConfig({
  testDir: '.', testMatch: simkl ? dormant : '*.spec.mjs', testIgnore: ['visual.spec.mjs', ...(suite === 'everyday' ? dormant : [])],
  outputDir: `${results}/${simkl ? 'simkl-e2e' : 'e2e'}-artifacts`, // Playwright empties it first, so each step has its own
  fullyParallel: true,
  workers: Math.min(2, Number(process.env.ANIMETRO_TEST_WORKERS) || 2), // two browsers at a time is what an 8 GB laptop has room for
  retries: 0, // a test that needs a second try is a failing test
  forbidOnly: !!process.env.CI,
  // the whole suite takes 11 to 15 minutes on GitHub's runners. It ends itself before the runner would end it (step() in
  // ../support/runs.mjs), and that before CI's 25 minutes for the job, so a stuck run still leaves its results
  timeout: 30_000, globalTimeout: 20 * 60_000, expect: { timeout: 7_000 },
  reporter: [['list'], ['./reporter.mjs', simkl ? { name: 'simkl-e2e', command: 'e2e' } : {}]],
  use: {
    ...shared, contextOptions: { reducedMotion: 'reduce' }, ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true,
    trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'off',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }, { name: 'webkit', use: { browserName: 'webkit' } }],
});

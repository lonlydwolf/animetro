// The browser tests' settings. They come through the runner (tests/cli.mjs), which gives each run its own build of the
// app and its own results folder.
import { defineConfig } from '@playwright/test';

const results = process.env.ANIMETRO_TEST_RESULTS;
const shared = { locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'dark' };
export default defineConfig({
  testDir: '.', testMatch: '*.spec.mjs', testIgnore: 'visual.spec.mjs',
  outputDir: `${results}/e2e-artifacts`, // Playwright empties it first, so each step has its own
  fullyParallel: true,
  // two browsers at a time is what an 8 GB laptop has room for. In CI too: two already keep about 3 of a runner's 4 cores
  // busy, and with four the longest tests reach their 30 seconds. To make CI faster, split the suite further instead
  workers: Math.min(2, Number(process.env.ANIMETRO_TEST_WORKERS) || 2),
  retries: 0, // a test that needs a second try is a failing test
  forbidOnly: !!process.env.CI,
  // the whole suite took 11 to 15 minutes on one of GitHub's runners, before CI split it. It ends itself before the runner
  // would end it (step() in ../support/runs.mjs), and that before CI's 25 minutes for a job, so a stuck run still leaves
  // its results
  timeout: 30_000, globalTimeout: 20 * 60_000, expect: { timeout: 7_000 },
  reporter: [['list'], ['./reporter.mjs']],
  use: {
    ...shared, contextOptions: { reducedMotion: 'reduce' }, ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true,
    trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'off',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }, { name: 'webkit', use: { browserName: 'webkit' } }],
});

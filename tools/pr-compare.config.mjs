// How tools/pr-compare.mjs runs Playwright: as the browser tests do, in Chromium, with its one file.
import base from '../tests/e2e/playwright.config.mjs';

export default {
  ...base, testDir: '.', testMatch: 'pr-compare.shots.mjs', testIgnore: [], workers: 1, outputDir: `${process.env.ANIMETRO_TEST_RESULTS}/${process.env.ANIMETRO_PR_HALF}-files`,
  reporter: [['../tests/e2e/reporter.mjs', { name: process.env.ANIMETRO_PR_HALF }]],
  projects: base.projects.filter(p => p.name === 'chromium'),
};

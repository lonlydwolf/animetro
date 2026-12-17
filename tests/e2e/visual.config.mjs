// The picture comparisons' settings: one browser, one scale, the same fonts, clock, language and data every time. What
// still differs is how each system draws text, so baselines are kept per platform.
import base from './playwright.config.mjs';

export default {
  ...base,
  testMatch: 'visual.spec.mjs', testIgnore: [],
  outputDir: `${process.env.ANIMETRO_TEST_RESULTS}/visual-artifacts`,
  snapshotPathTemplate: '{testDir}/baselines/{platform}/{arg}{ext}',
  updateSnapshots: process.env.ANIMETRO_TEST_UPDATE ? 'changed' : 'none', // never by itself, not even a missing one
  expect: { ...base.expect, toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css', threshold: 0.15, maxDiffPixelRatio: 0.0005 } },
  reporter: [['list'], ['./reporter.mjs', { name: 'visual' }]],
  projects: base.projects.filter(p => p.name === 'chromium'),
};

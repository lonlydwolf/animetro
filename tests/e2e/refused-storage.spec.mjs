// A browser that refuses to keep anything for this site: reading window.localStorage or window.sessionStorage itself
// throws. Every page still loads, as for a guest, and works without remembering anything. fixtures.mjs fails the test if
// a page throws.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

// page: what a guest sees once it has loaded
const PAGES = {
  'index.html': 'All aboard',
  'about.html': 'Anime watch orders as train lines.',
  'search.html?q=lantern': 'Paper Lantern Express',
  'explore.html': 'Grand Circle Line',
  'foryou.html': 'Picks need a pass',
  'map.html': 'Connect AniList',
  'history.html': 'Connect AniList',
  'rate.html': 'Connect AniList and log in',
  'departures.html': 'Paper Lantern Express: Terminus',
  'gacha.html': 'Ticket class',
  'quiz.html': 'Connect AniList',
  'tickets.html': 'Connect AniList',
  'pass.html': 'Log in with AniList',
  [`line.html?id=${ID.lantern}`]: 'Second Departure',
  [`anime.html?id=${ID.lantern}`]: 'Connect AniList to track',
};

test.beforeEach(({ context }) => context.addInitScript(() => {
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(window, name, { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });
  }
  // Firefox refuses this along with storage; Chromium and WebKit don't
  window.BroadcastChannel = class { constructor() { throw new DOMException('The operation is insecure.', 'SecurityError'); } };
}));

test('every page loads when the browser refuses storage', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [path, text] of Object.entries(PAGES)) {
    await test.step(path, async () => {
      await page.goto(`/${path}`);
      await settled(page);
      await expect.soft(page.locator('header nav'), `${path} has its navigation`).toBeVisible();
      await expect.soft(page.locator('main'), path).toContainText(text, { useInnerText: true });
    });
  }
});

test('a setting still works on the page it is changed on, and is forgotten by the next', async ({ page }) => {
  await page.goto('/pass.html');
  await settled(page);
  const root = page.locator('html'), signal = page.locator('[data-livery="signal"]');
  await signal.click();
  await expect(root).toHaveAttribute('data-theme', 'signal');
  await expect(signal).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await settled(page);
  await expect(signal).toHaveAttribute('aria-pressed', 'false');
});

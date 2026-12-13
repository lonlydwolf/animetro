// A service that is down, busy or no longer accepts the login: the page says so and nothing is lost or repeated.
import { test, expect } from './fixtures.mjs';

test('offline: Home says AniList could not be reached', async ({ signIn, world }) => {
  const page = await signIn('rider');
  const back = world.offline('anilist');
  await page.goto('/index.html');
  await expect(page.locator('main')).toContainText("Couldn't reach AniList");
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'error');
  back();
  await page.reload();
  await expect(page.locator('main')).toContainText('Ready to watch');
});

test('an expired login is dropped once, and the page offers to connect again', async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  world.expired.add(world.accounts.rider.token);
  await page.goto('/index.html');
  await expect(page.getByRole('heading', { name: 'All aboard' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('animetro.token'))).toBeNull();
  expect(guard.requests('anilist', r => r.personal).length).toBeLessThanOrEqual(2); // what was already on its way, no loop
});

test('a busy AniList is waited for, not hammered', async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  world.rateLimit('anilist', { seconds: 2 });
  const at = Date.now();
  await page.goto('/index.html');
  await expect(page.locator('main')).toContainText('Ready to watch', { timeout: 10_000 });
  const asked = guard.requests('anilist');
  expect(asked[0].status).toBe(429);
  expect(asked[1].at - asked[0].at).toBeGreaterThanOrEqual(900);
  expect(Date.now() - at).toBeLessThan(10_000);
});

test('pages work without Kitsu, pictures and fonts', async ({ signIn, world }) => {
  for (const s of ['kitsu', 'images', 'fonts', 'youtube']) world.offline(s);
  const page = await signIn('rider');
  await page.goto('/anime.html?id=9101&tab=episodes');
  await expect(page.locator('main')).toContainText('Paper Lantern Express');
  await expect(page.locator('main')).toContainText(/episode/i);
});

test("an unknown username is forgotten, and a private list says it can't be read", async ({ signIn }) => {
  const page = await signIn('guest', { 'animetro.user': 'nobody_here' });
  await page.goto('/pass.html');
  await expect(page.getByText(/No AniList user called .nobody_here./)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('animetro.user'))).toBeNull();
  await page.evaluate(() => localStorage.setItem('animetro.user', 'private_rider'));
  await page.goto('/index.html');
  await expect(page.locator('main')).toContainText('Private User');
});

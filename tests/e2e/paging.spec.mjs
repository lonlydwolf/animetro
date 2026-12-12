// Lists that come in pages: every page once, none after the filters change, and the rest still reachable after an error.
import { test, expect, settled } from './fixtures.mjs';

const links = page => page.locator('#results a[href*="id="]').evaluateAll(as => as.map(a => new URL(a.href).searchParams.get('id')));
const pages = guard => guard.requests('anilist', r => r.fields.includes('Page')).map(r => r.variables);

test('Explore loads more as you scroll, each show once', async ({ signIn }) => {
  const page = await signIn('guest');
  await page.goto('/explore.html');
  await settled(page);
  await expect.poll(async () => (await links(page)).length).toBeGreaterThanOrEqual(30);
  await expect(async () => {
    await page.mouse.wheel(0, 6000);
    expect((await links(page)).length).toBeGreaterThan(90);
  }).toPass();
  const ids = await links(page);
  expect(new Set(ids).size).toBe(ids.length);
});

test('a page that arrives after the filters changed is dropped', async ({ signIn, world, guard }) => {
  const page = await signIn('guest');
  await page.goto('/explore.html');
  await settled(page);
  await expect.poll(async () => (await links(page)).length).toBeGreaterThanOrEqual(30);
  const held = world.hold('anilist', { match: r => r.fields.includes('Page'), times: 1 });
  await page.mouse.wheel(0, 6000);
  await held.arrived(); // the next page of the old list, on its way
  await page.locator('#filters').getByText('Mystery', { exact: true }).click();
  const asked = pages(guard).length;
  await expect.poll(() => pages(guard).length).toBeGreaterThan(asked);
  await settled(page);
  held.release();
  await page.waitForTimeout(300);
  const ids = (await links(page)).map(Number);
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) expect(world.shows.get(id).genres, `show ${id}`).toContain('Mystery');
});

test('a long journey log loads to its end, each page once', async ({ signIn, guard }) => {
  const page = await signIn('large');
  await page.goto('/history.html');
  await settled(page);
  const before = (await page.locator('#log').innerText()).length;
  await expect(async () => {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('#more')).toBeHidden({ timeout: 300 });
  }).toPass();
  expect((await page.locator('#log').innerText()).length).toBeGreaterThan(before);
  const asked = guard.requests('anilist', r => r.variables.u === 105 && r.variables.p && !r.variables.a).map(r => r.variables.p);
  expect(asked.length).toBeGreaterThan(3);
  expect(asked).toEqual(asked.map((_, i) => asked[0] + i));
});

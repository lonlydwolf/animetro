// Opening jingles ask AnimeThemes for nothing unless they're on, and turning them off in one tab stops every tab.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const show = `/anime.html?id=${ID.lantern}`;
const asked = guard => guard.requests('animethemes').length + guard.requests('media').length;

test('off: no page asks AnimeThemes for anything', async ({ signIn, guard }) => {
  const page = await signIn('rider'), sent = [];
  page.on('request', r => { if (/(^|\.)animethemes\.moe$/.test(new URL(r.url()).hostname)) sent.push(r.url()); }); // as it leaves: the guard notes it once it's answered
  // each page has got as far as asking, had it been going to
  for (const [path, there] of [[show, '[data-jingles="on"]'], ['/quiz.html', '[data-quiz="on"]'], ['/index.html', '.ride']]) {
    await page.goto(path);
    await settled(page);
    await expect(page.locator(there).first()).toBeVisible();
    await page.waitForTimeout(200);
  }
  expect(sent).toEqual([]);
  expect(asked(guard)).toBe(0);
});

test('turning them off in one tab stops the other, with no request after', async ({ signIn, context, guard }) => {
  const first = await signIn('rider', { 'animetro.jingles': '1' }), second = await context.newPage();
  for (const p of [first, second]) { await p.goto(show); await expect(p.locator('.jingle')).toHaveCount(2); }
  await second.locator('[data-play]').first().click();
  await expect(second.locator('.jingle.active')).toHaveCount(1);
  await expect.poll(() => guard.requests('media').length).toBeGreaterThan(0);

  await first.locator('[data-jingles="off"]').click();
  await expect(second.locator('[data-jingles="on"]')).toBeVisible();
  await expect(second.locator('.jingle')).toHaveCount(0);
  const before = asked(guard);
  await second.reload();
  await settled(second);
  await first.goto(`/anime.html?id=${ID.lantern2}`);
  await settled(first);
  await expect(first.locator('[data-jingles="on"]')).toBeVisible();
  expect(asked(guard)).toBe(before);
});

test('turned off while AnimeThemes is still answering: the answer is dropped', async ({ signIn, context, world, guard }) => {
  const page = await signIn('rider', { 'animetro.jingles': '1' });
  const held = world.hold('animethemes');
  await page.goto(show);
  await held.arrived();
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(() => localStorage.removeItem('animetro.jingles'));
  await expect(page.locator('[data-jingles="on"]')).toBeVisible();
  held.release();
  await page.waitForTimeout(200);
  await expect(page.locator('.jingle')).toHaveCount(0);
  expect(guard.requests('media')).toHaveLength(0);
});

test('the quiz plays a clip and takes an answer', async ({ signIn, guard }) => {
  const page = await signIn('rider', { 'animetro.jingles': '1' });
  await page.goto('/quiz.html');
  await settled(page);
  await page.locator('[data-quiz="start"]').click();
  await expect(page.locator('[data-pick]')).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => window.__test.played)).toEqual([expect.stringMatching(/^https:\/\/[av]\.animethemes\.moe\//)]);
  await page.locator('[data-pick]').first().click();
  await expect(page.locator('[data-quiz="next"]')).toBeVisible();
  expect(guard.requests('animethemes').length).toBeGreaterThan(0);
});

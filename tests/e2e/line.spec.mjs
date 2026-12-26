// Line's + Planning when AniList's answer doesn't settle it: a save whose answer is lost may have gone through, so the
// stop offers Check list, never + Planning again, and nothing is resent; Check list reads your list once and writes nothing.
// And a line that can't be loaded: its error on its own.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const saves = r => r.mutation;
const lookups = r => !r.mutation && r.fields?.includes('Page') && r.fields.includes('Viewer');
const open = async page => { await page.goto(`/line.html?id=${ID.lantern}`); await settled(page); return page; };
const stop = (page, id) => page.locator('.stop').filter({ has: page.locator(`a[href="anime.html?id=${id}"]`) });

test('AniList saves it but its answer is lost: Check list, not + Planning; one read settles it, nothing resent', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  const all = await page.locator('#plan-all').innerText();
  world.lose('anilist', { match: saves, times: 1 });
  await stop(page, ID.lantern2).locator(`[data-plan="${ID.lantern2}"]`).click();
  await expect(page.locator('.toast')).toHaveText("AniList didn't answer, so it may or may not have been added. Check list to see; nothing is sent again by itself.");
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.lantern2, status: 'PLANNING' }]);
  await expect(stop(page, ID.lantern2).locator('[data-plan]')).toHaveCount(0);
  const check = stop(page, ID.lantern2).locator(`[data-recheck="${ID.lantern2}"]`);
  await expect(check).toBeVisible();
  await expect(page.locator('#plan-all')).not.toHaveText(all); // the uncertain show isn't offered again in Add all
  const before = guard.requests('anilist', lookups).length;
  await check.click();
  await expect(page.locator('.toast')).toHaveText('Checked: it was added to Planning.');
  await expect(stop(page, ID.lantern2).locator('.tag.s-PLANNING')).toBeVisible();
  expect(guard.requests('anilist', lookups).length - before).toBe(1);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  expect(world.writes).toHaveLength(1);
});

test("Check list that can't read your list keeps the show uncertain", async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  await stop(page, ID.lanternMovie).locator(`[data-plan="${ID.lanternMovie}"]`).click();
  const check = stop(page, ID.lanternMovie).locator(`[data-recheck="${ID.lanternMovie}"]`);
  await expect(check).toBeVisible();
  world.fail('anilist', { status: 500, match: lookups, times: 1 });
  await check.click();
  await expect(page.locator('.toast')).toHaveText("Still couldn't check your list, so it may or may not have been added. Check again in a moment.");
  await expect(check).toBeEnabled();
  await expect(stop(page, ID.lanternMovie).locator('[data-plan]')).toHaveCount(0);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

for (const [width, height] of [[1280, 800], [390, 844]]) {
  test(`at ${width} px a line that can't load shows its error alone, without a track or anything to use on a line`, async ({ signIn, world }) => {
    const page = await signIn('rider');
    await page.setViewportSize({ width, height });
    world.offline('anilist');
    await page.goto(`/line.html?id=${ID.lantern}`);
    await settled(page);
    // all the page's own part says, and nothing in it to press, drag or draw a track
    await expect(page.locator('main')).toHaveText("Couldn't reach AniList. Check your connection and try again.", { useInnerText: true });
    await expect(page.locator('main .empty')).toBeVisible();
    await expect(page.locator('main').locator('button, input, a, .line, .planner').filter({ visible: true })).toHaveCount(0);
  });
}

// Rapid rating: scores go out one at a time and in order, an undo takes one back, a failed one returns to the line, and
// none of them can land on another account.
import { test, expect, knownBug, settled } from './fixtures.mjs';

const saves = r => r.mutation;
const open = async page => { await page.goto('/rate.html'); await settled(page); return page; };
const current = page => page.locator('.rate-card h2');
const scores = world => world.writes.map(w => [w.mediaId, w.score]);

test('a score and its undo are saved in that order', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  const held = world.hold('anilist', { match: saves, times: 1 });
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await held.arrived();
  await expect(page.locator('.rate-count')).toContainText('3 to rate');
  await page.keyboard.press('u'); // while the score is still on its way
  await expect(current(page)).toHaveText(show);
  expect(scores(world)).toEqual([[9508, 9]]); // the undo waits its turn
  held.release();
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9508, 0]]);
  await expect(page.locator('.rate-count')).toContainText('4 to rate');
});

test('a score AniList refuses puts the show back and keeps the rest', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: r => r.mutation && r.variables.id === 9508 });
  const refused = await current(page).innerText();
  const held = world.hold('anilist', { match: saves, before: true });
  await page.keyboard.press('8');
  await page.keyboard.press('7');
  held.release();
  await expect(page.getByText(`Couldn't save ${refused}: Internal Server Error`)).toBeVisible();
  await expect(current(page)).toHaveText(refused);
  await expect(page.locator('.rate-count')).toContainText('3 to rate · 1 rated now');
  await expect.poll(() => scores(world)).toEqual([[9509, 7]]);
});

test('rating everything reaches the end of the line', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  for (const key of ['1', '2', '3', '0']) await page.keyboard.press(key);
  await expect(page.locator('.rate-done')).toContainText('You rated 4 shows');
  await expect.poll(() => scores(world)).toEqual([[9508, 1], [9509, 2], [9510, 3], [9511, 10]]);
});

test('scores still waiting when another account signs in are not saved to it', async ({ signIn, context, world, guard }) => {
  const page = await open(await signIn('rider'));
  const held = world.hold('anilist', { match: saves, times: 1 });
  page.on('dialog', d => void d.dismiss()); // "Leave the page?", asked because scores are on their way: stay
  for (const key of ['9', '8', '7']) await page.keyboard.press(key);
  await held.arrived();
  const tab = await context.newPage(), asked = page.waitForEvent('dialog');
  await tab.goto('/favicon.svg');
  await tab.evaluate(token => localStorage.setItem('animetro.token', token), world.accounts.other.token);
  await asked;
  held.release();
  await page.waitForTimeout(500);
  expect(world.writes[0]).toEqual({ account: 'test_rider', mediaId: 9508, score: 9 });
  expect(guard.requests('anilist', saves).length).toBeLessThanOrEqual(3);
  await knownBug('src/backend/account/session.ts forgets which account the page was built for when another one signs in, so gql() lets queued scores through under the new token',
    () => expect(world.writes.filter(w => w.account !== 'test_rider')).toEqual([]));
});

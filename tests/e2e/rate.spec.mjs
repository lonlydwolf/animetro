// Rapid rating: scores go out one at a time and in order, an undo takes one back, a failed one returns to the line, and
// none of them can land on another account.
import { test, expect, knownBug, settled } from './fixtures.mjs';

const saves = r => r.mutation;
const open = async page => { await page.goto('/rate.html'); await settled(page); return page; };
const current = page => page.locator('.rate-card h2');
const scores = world => world.writes.map(w => [w.mediaId, w.score]);
const stopped = page => page.locator('.rate-stopped');
const unsaved = page => page.locator('.rate-unsaved li');
// Rates with each key in turn and gives back the shows it rated, in that order.
const rateAll = async (page, keys) => { const shows = []; for (const k of keys) { shows.push(await current(page).innerText()); await page.keyboard.press(k); } return shows; };
// Another tab signs in as someone else. The rating page asks before session.ts starts it over ("Leave the page?",
// because scores are on their way), and the test stays.
const signInElsewhere = async (context, world, account) => {
  const tab = await context.newPage();
  await tab.goto('/favicon.svg');
  await tab.evaluate(token => localStorage.setItem('animetro.token', token), world.accounts[account].token);
};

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

test('a score AniList saved but whose answer was lost is sent once, and reported as not saved', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 }); // saved, then the answer is cut off after its headers
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await expect(page.getByText(`Couldn't save ${show}: AniList returned an empty response.`)).toBeVisible();
  expect(scores(world)).toEqual([[9508, 9]]); // AniList has the score
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  await knownBug('a score whose answer was lost is put back in line as not saved, though AniList may have it (+ Planning calls this unconfirmed)',
    async () => expect(await current(page).innerText()).not.toBe(show));
});

test('rating everything reaches the end of the line', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  for (const key of ['1', '2', '3', '0']) await page.keyboard.press(key);
  await expect(page.locator('.rate-done')).toContainText('You rated 4 shows');
  await expect.poll(() => scores(world)).toEqual([[9508, 1], [9509, 2], [9510, 3], [9511, 10]]);
});

// A score belongs to the account that gave it. Below, AniList records every save with the account whose token it
// carried (world.writes), and the guard logs every save that was sent, answered or not.

test('scores still waiting when another account signs in are not saved to it, and the page says which', async ({ signIn, context, world, guard }) => {
  const page = await open(await signIn('rider'));
  const held = world.hold('anilist', { match: saves, times: 1 }); // the first score is saved, its answer held
  page.on('dialog', d => void d.dismiss());
  const shows = await rateAll(page, ['9', '8', '7']);
  await held.arrived();
  const asked = page.waitForEvent('dialog');
  await signInElsewhere(context, world, 'other');
  await asked;
  await expect(stopped(page)).toContainText('Your AniList login changed');
  await expect(unsaved(page)).toHaveText([`${shows[1]} · your 8`, `${shows[2]} · your 7`]);
  await expect(stopped(page)).toContainText('One score is still on its way to test_rider');
  await expect(page.getByText("Your AniList login changed. 2 scores weren't saved.")).toBeVisible();
  held.release();
  await expect(stopped(page).locator('.rate-sending')).toHaveCount(0); // the first one's answer is in
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: 9508, score: 9 }]);
  expect(guard.requests('anilist', saves)).toHaveLength(1); // the other two were never sent, under any token
  await page.keyboard.press('6'); // the keys do nothing now
  await page.getByRole('button', { name: "Start over as who's signed in now" }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: 'other_rider' })).toBeVisible(); // the page, as the new account
  await settled(page);
  await expect(page.locator('.rate-count')).toContainText('1 to rate');
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('signing out in another tab drops the scores still waiting', async ({ signIn, context, world, guard }) => {
  const page = await open(await signIn('rider'));
  const held = world.hold('anilist', { match: saves, times: 1 });
  page.on('dialog', d => void d.dismiss());
  const shows = await rateAll(page, ['9', '8']);
  await held.arrived();
  const pass = await context.newPage();
  await pass.goto('/pass.html');
  await settled(pass);
  await pass.getByRole('button', { name: 'Disconnect' }).click();
  await expect(unsaved(page)).toHaveText([`${shows[1]} · your 8`]);
  held.release();
  await expect(stopped(page).locator('.rate-sending')).toHaveCount(0);
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: 9508, score: 9 }]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('an undo still waiting when another account signs in is listed as not saved', async ({ signIn, context, world, guard }) => {
  const page = await open(await signIn('rider'));
  const held = world.hold('anilist', { match: saves, times: 1 });
  page.on('dialog', d => void d.dismiss());
  const [show] = await rateAll(page, ['9']);
  await held.arrived();
  await page.keyboard.press('u');
  await expect(current(page)).toHaveText(show);
  await signInElsewhere(context, world, 'other');
  await expect(unsaved(page)).toHaveText([`${show} · your undo (AniList has no score for it)`]); // not answered yet
  held.release();
  await expect(unsaved(page)).toHaveText([`${show} · your undo (AniList keeps 9)`]);
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: 9508, score: 9 }]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('a score that waits out a rate-limit pause is saved after it, once', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.rateLimit('anilist', { match: saves, seconds: 60 });
  await rateAll(page, ['9']);
  await expect(page.getByText(/Pausing \d+s to stay under AniList's rate limit/)).toBeVisible(); // turned away, now waiting
  expect(world.writes).toEqual([]);
  await page.clock.fastForward(66_000); // past the longest pause gql() keeps to
  await expect.poll(() => world.writes).toEqual([{ account: 'test_rider', mediaId: 9508, score: 9 }]);
  expect(guard.requests('anilist', saves)).toHaveLength(2);
  await expect(page.locator('.rate-count')).toContainText('3 to rate · 1 rated now');
});

test('a score waiting out a rate-limit pause is not sent once another account has signed in', async ({ signIn, context, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.rateLimit('anilist', { match: saves, seconds: 60 });
  page.on('dialog', d => void d.dismiss());
  const shows = await rateAll(page, ['9', '8']);
  await expect(page.getByText(/Pausing \d+s to stay under AniList's rate limit/)).toBeVisible(); // the 9 waits for room
  await signInElsewhere(context, world, 'other');
  await expect(unsaved(page)).toHaveText([`${shows[1]} · your 8`]); // dropped at once; the 9 is still waiting
  await expect(stopped(page).locator('.rate-sending')).toBeVisible();
  await page.clock.fastForward(66_000);
  await expect(unsaved(page)).toHaveText([`${shows[0]} · your 9`, `${shows[1]} · your 8`]); // checked after the wait
  await expect(stopped(page).locator('.rate-sending')).toHaveCount(0);
  expect(world.writes).toEqual([]);
  expect(guard.requests('anilist', saves)).toHaveLength(1); // only the one turned away, as test_rider
});

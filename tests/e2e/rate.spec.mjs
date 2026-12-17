// Rapid rating: scores go out one at a time and in order, an undo takes one back, one AniList refused returns to the
// line, one whose answer never came stays rated and is checked before an undo, and none of them can land on another
// account.
import { test, expect, settled } from './fixtures.mjs';

const saves = r => r.mutation;
const open = async page => { await page.goto('/rate.html'); await settled(page); return page; };
const current = page => page.locator('.rate-card h2');
const scores = world => world.writes.map(w => [w.mediaId, w.score]);
const stopped = page => page.locator('.rate-stopped');
// a fresh, account-checked read of some of your entries (Check list, the check before an undo, the automatic check)
const checks = r => !r.mutation && r.fields?.includes('Viewer') && r.fields.includes('Page');
const kept = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed.')).map(k => JSON.parse(localStorage.getItem(k))));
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
  world.fail('anilist', { status: 400, body: '{"errors":[{"message":"Validation error.","status":400}],"data":null}', match: r => r.mutation && r.variables.id === 9508 });
  const refused = await current(page).innerText();
  const held = world.hold('anilist', { match: saves, before: true });
  await page.keyboard.press('8');
  await page.keyboard.press('7');
  held.release();
  await expect(page.getByText(`Couldn't save ${refused}: Validation error.`)).toBeVisible();
  await expect(current(page)).toHaveText(refused);
  await expect(page.locator('.rate-count')).toContainText('3 to rate · 1 rated now');
  await expect.poll(() => scores(world)).toEqual([[9509, 7]]);
  expect(await kept(page)).toEqual([]); // refused: nothing to find out
});

test('a score AniList saved but whose answer was lost stays rated, is sent once, and is kept to be checked', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 }); // saved, then the answer is cut off after its headers
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await expect(page.getByText(`AniList didn't confirm ${show}'s score, so it may or may not be saved. Nothing is sent again by itself.`)).toBeVisible();
  expect(scores(world)).toEqual([[9508, 9]]); // AniList has the score
  await expect(current(page)).not.toHaveText(show); // the line moved on
  await expect(page.locator('.rate-count')).toContainText('3 to rate · 1 rated now');
  expect(await kept(page)).toEqual([expect.objectContaining({ rider: 101, media: 9508, sent: { score: 9 }, before: { score: 0 } })]);
  await page.keyboard.press('8'); // rating goes on
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9509, 8]]);
  expect(guard.requests('anilist', saves)).toHaveLength(2);
});

test('a score that failed with a 5xx may be saved: it stays rated, as one whose answer was lost', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: saves, times: 1 });
  const show = await current(page).innerText();
  await page.keyboard.press('8');
  await expect(page.getByText(`AniList didn't confirm ${show}'s score`)).toBeVisible();
  await expect(page.locator('.rate-count')).toContainText('3 to rate · 1 rated now');
  expect(world.writes).toEqual([]); // AniList never ran it, though the page can't know that
  expect((await kept(page)).map(c => c.media)).toEqual([9508]);
});

// Undo after a lost answer: AniList is asked what it has first, once, and only a score it really has is undone.
const lostScore = async (signIn, world) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await expect(page.getByText(`AniList didn't confirm ${show}'s score`)).toBeVisible();
  return { page, show };
};

test('undoing a score AniList never confirmed, which it has: checked first, then undone as usual', async ({ signIn, world, guard }) => {
  const { page, show } = await lostScore(signIn, world);
  await page.keyboard.press('u');
  await expect(current(page)).toHaveText(show);
  await expect(page.getByText(`${show} is back on the line.`)).toBeVisible();
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9508, 0]]);
  expect(guard.requests('anilist', checks)).toHaveLength(1);
  expect(guard.requests('anilist', saves)).toHaveLength(2);
  await expect.poll(() => kept(page)).toEqual([]); // the check settled it; the undo was confirmed
});

test('undoing a score AniList never got: checked first, back on the line, and nothing is sent', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: saves, times: 1 });
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await expect(page.getByText(`AniList didn't confirm ${show}'s score`)).toBeVisible();
  await page.keyboard.press('u');
  await expect(page.getByText(`AniList never got your score for ${show}, so nothing needed undoing. It's back on the line.`)).toBeVisible();
  await expect(current(page)).toHaveText(show);
  expect(world.writes).toEqual([]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  expect(guard.requests('anilist', checks)).toHaveLength(1);
  expect(await kept(page)).toEqual([]);
});

test('undoing a score AniList never confirmed, changed somewhere else since: left as AniList has it', async ({ signIn, world, guard }) => {
  const { page, show } = await lostScore(signIn, world);
  world.accounts.rider.entries.get(9508).score = 6; // scored again on another device
  await page.keyboard.press('u');
  await expect(page.getByText(`AniList has 6 for ${show}, given somewhere else, so it was left as it is.`)).toBeVisible();
  await expect(current(page)).not.toHaveText(show);
  expect(scores(world)).toEqual([[9508, 9]]); // no undo was sent over the 6
  await expect(page.locator('.rate-count')).not.toContainText('rated now'); // the 6 isn't this page's to undo
  await page.keyboard.press('u'); // nor does another Undo reach it
  await page.keyboard.press('Control+z');
  await expect(page.locator('.rate-count')).toContainText('3 to rate');
  expect(scores(world)).toEqual([[9508, 9]]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  expect(guard.requests('anilist', checks)).toHaveLength(1);
  expect(await kept(page)).toEqual([]);
});

test('undoing a score AniList never confirmed while the check can\'t be answered: nothing is undone', async ({ signIn, world, guard }) => {
  const { page, show } = await lostScore(signIn, world);
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: checks, times: 1 });
  await page.keyboard.press('u');
  await expect(page.getByText(`Couldn't check ${show} with AniList, so nothing was undone. Try again in a moment.`)).toBeVisible();
  await expect(current(page)).not.toHaveText(show);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  expect((await kept(page)).map(c => c.media)).toEqual([9508]); // still open
});

test('an undo given while its score is on its way, whose answer is then lost: checked before it is sent', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  const held = world.hold('anilist', { match: saves, times: 1 }); // the 9 is saved, its answer held, then cut off
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await held.arrived();
  await page.keyboard.press('u'); // waits its turn behind the 9
  await expect(current(page)).toHaveText(show);
  world.accounts.rider.entries.get(9508).score = 6; // scored again on another device meanwhile
  held.release();
  await expect(page.getByText(`AniList has 6 for ${show}, given somewhere else, so it was left as it is.`)).toBeVisible();
  await expect(current(page)).not.toHaveText(show);
  expect(scores(world)).toEqual([[9508, 9]]); // no undo was sent over the 6
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  expect(guard.requests('anilist', checks)).toHaveLength(1);
  await expect.poll(() => kept(page)).toEqual([]); // the check settled the 9 (it differs)
});

test('an undo given while its score is on its way, whose answer is then lost, is sent once AniList shows the score', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  const held = world.hold('anilist', { match: saves, times: 1 });
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await held.arrived();
  await page.keyboard.press('u');
  held.release();
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9508, 0]]);
  await expect(current(page)).toHaveText(show);
  expect(guard.requests('anilist', checks)).toHaveLength(1);
  await expect.poll(() => kept(page)).toEqual([]);
});

test('score, undo, score again and undo while the first answer is lost: the later score decides, nothing is checked', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  const held = world.hold('anilist', { match: saves, times: 1 });
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await held.arrived();
  await page.keyboard.press('u');
  await page.keyboard.press('8'); // the same show again
  await page.keyboard.press('u');
  await expect(current(page)).toHaveText(show);
  held.release();
  // the first undo is moot (the 8 after it sets the score either way); the 8 is confirmed, so its undo needs no check
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9508, 8], [9508, 0]]);
  await expect(current(page)).toHaveText(show);
  await expect(page.locator('.rate-count')).toContainText('4 to rate');
  expect(guard.requests('anilist', checks)).toHaveLength(0);
  await expect.poll(() => kept(page)).toEqual([]); // the confirmed 8 made the lost 9 moot, and the undo was confirmed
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
  // the 9 is on its way: AniList hasn't confirmed it, so Disconnect asks before forgetting it
  await pass.getByRole('dialog', { name: "Forget a change AniList hasn't confirmed?" }).getByRole('button', { name: 'Disconnect and forget' }).click();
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

test('a score AniList never confirmed before another account signed in is listed apart from the unsaved ones', async ({ signIn, context, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  page.on('dialog', d => void d.dismiss());
  const [first] = await rateAll(page, ['9']);
  await expect(page.getByText(`AniList didn't confirm ${first}'s score`)).toBeVisible(); // before the switch
  const held = world.hold('anilist', { match: saves, times: 1 });
  const [second] = await rateAll(page, ['8']);
  await held.arrived();
  await signInElsewhere(context, world, 'other');
  await expect(stopped(page)).toContainText('Your AniList login changed');
  await expect(page.locator('.rate-maybe li')).toHaveText([`${first} · your 9`]);
  held.release();
  await expect(stopped(page).locator('.rate-sending')).toHaveCount(0);
  await expect(page.locator('.rate-maybe li')).toHaveText([`${first} · your 9`]);
  await expect(unsaved(page)).toHaveCount(0); // the 8 was saved
  expect(scores(world)).toEqual([[9508, 9], [9509, 8]]);
  expect(guard.requests('anilist', saves)).toHaveLength(2);
  expect(second).not.toEqual(first);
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

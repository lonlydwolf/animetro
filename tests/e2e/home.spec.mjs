// Logging episodes from Home: one press is one episode, and never on top of a change made somewhere else.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const saves = r => r.mutation;
const card = (page, id) => page.locator(`.ride[data-id="${id}"]`);
const open = async (page, path = '/index.html') => { await page.goto(path); await settled(page); return page; };

test('+1 pressed twice while it saves logs one episode', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  const held = world.hold('anilist', { match: saves });
  const plus = card(page, ID.harbor).locator('[data-plus]');
  await plus.click();
  await held.arrived();
  await expect(plus).toBeDisabled();
  await plus.dispatchEvent('click'); // past the disabled state, as a queued second click would be
  await plus.evaluate(b => b.click());
  held.release();
  await expect(page.getByText('Episode 5 logged')).toBeVisible();
  await expect(card(page, ID.harbor)).toContainText('Ep 5 / 12');
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.harbor, progress: 5 }]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('+1 from a tab that is out of date logs nothing and shows the current episode', async ({ signIn, context, world }) => {
  const first = await open(await signIn('rider')), second = await open(await context.newPage());
  await card(first, ID.harbor).locator('[data-plus]').click();
  await expect(first.getByText('Episode 5 logged')).toBeVisible();
  await card(second, ID.harbor).locator('[data-plus]').click();
  await expect(second.getByText(/Harbor of Small Gods changed somewhere else: .*Nothing was logged/)).toBeVisible();
  await expect(card(second, ID.harbor)).toContainText('Ep 5 / 12');
  expect(world.writes).toHaveLength(1);
});

test('the last episode completes the show, and it leaves the platform', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  await card(page, ID.last).locator('[data-plus]').click();
  await expect(page.getByText('End of the line! One Stop Before Dawn completed.')).toBeVisible();
  await expect(card(page, ID.last)).toHaveCount(0);
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.last, status: 'COMPLETED', progress: 12 }]);
});

// A completed show's card leaves Ready to watch (last episodes first: One Stop Before Dawn, then Terminus, then Harbor
// of Small Gods). Focus goes to the card after it, else the one before, else the heading of what follows; the status
// message still says what happened.
const byKeyboard = async (page, id, control) => {
  await card(page, id).locator(control).focus();
  await page.keyboard.press('Enter');
  await expect(card(page, id)).toHaveCount(0);
};
test('completing a show from the keyboard moves focus to the next card in Ready to watch', async ({ signIn }) => {
  const page = await open(await signIn('rider'));
  await byKeyboard(page, ID.last, '[data-plus]');
  await expect(card(page, ID.lantern3).locator('.ride-title')).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('End of the line! One Stop Before Dawn completed.');
});

test('completing the last card in Ready to watch moves focus to the one before it', async ({ signIn, world }) => {
  const { entries } = world.accounts.rider;
  entries.delete(ID.lantern3);
  entries.get(ID.harbor).progress = 12; // every episode watched, still on Watching: Mark completed, after the last episode
  const page = await open(await signIn('rider'));
  await byKeyboard(page, ID.harbor, '[data-complete]');
  await expect(card(page, ID.last).locator('.ride-title')).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('End of the line! Harbor of Small Gods completed.');
});

test('completing the only show ready to watch moves focus to the heading that follows', async ({ signIn, world }) => {
  const { entries } = world.accounts.rider;
  entries.delete(ID.lantern3);
  entries.delete(ID.harbor);
  const page = await open(await signIn('rider'));
  await byKeyboard(page, ID.last, '[data-plus]');
  await expect(page.getByRole('heading', { name: 'Ready to watch' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Waiting at the platform' })).toBeFocused();
});

test('focus moved elsewhere while a completed card leaves stays where it was put', async ({ signIn }) => {
  const page = await open(await signIn('rider'));
  const search = page.getByRole('searchbox', { name: 'Find a series' });
  await card(page, ID.last).locator('[data-plus]').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('End of the line! One Stop Before Dawn completed.');
  await search.focus(); // during the card's exit
  await expect(card(page, ID.last)).toHaveCount(0);
  await expect(search).toBeFocused();
});

test('a save AniList turns away is not retried and can be pressed again', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.rateLimit('anilist', { match: saves, seconds: 1 });
  const plus = card(page, ID.harbor).locator('[data-plus]');
  await plus.click();
  await expect(plus).toBeEnabled();
  expect(world.writes).toEqual([]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  await expect(card(page, ID.harbor)).toContainText('Ep 4 / 12');
  await page.waitForTimeout(1200); // the pause AniList asked for
  await plus.click();
  await expect(page.getByText('Episode 5 logged')).toBeVisible();
  expect(world.writes).toHaveLength(1);
});

test('another account signing in mid-save gets none of it', async ({ signIn, context, world }) => {
  const page = await open(await signIn('rider'));
  const lookup = world.hold('anilist', { match: r => r.personal !== false && !r.mutation && r.fields.includes('Viewer') });
  await card(page, ID.harbor).locator('[data-plus]').click(); // on its way: the check before the save
  await lookup.arrived();
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(token => localStorage.setItem('animetro.token', token), world.accounts.other.token);
  lookup.release();
  await expect(page.getByRole('heading', { name: 'other_rider' })).toBeVisible(); // the page starts over as the new account
  await settled(page);
  expect(world.writes).toEqual([]);
  expect(world.accounts.other.entries.get(ID.harbor).progress).toBe(9);
});

test('+1 whose answer is lost after AniList saved it: the card offers Check list, which finds it, and no second episode can be logged', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 }); // saved, then the answer is cut off after its headers
  await card(page, ID.harbor).locator('[data-plus]').click();
  await expect(page.locator('.toast')).toHaveText("AniList didn't confirm episode 5, so it may or may not be saved. Check list to see; nothing is sent again by itself.");
  await expect(card(page, ID.harbor)).toContainText('Episode 5 may or may not be saved.');
  await expect(card(page, ID.harbor)).toContainText('Ep 4 / 12'); // not taken for saved
  await expect(card(page, ID.harbor).locator('[data-plus]')).toHaveCount(0); // nor for not saved
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.harbor, progress: 5 }]);
  await card(page, ID.harbor).getByRole('button', { name: 'Check list' }).click();
  await expect(page.locator('.toast')).toHaveText('Harbor of Small Gods: Saved: AniList has Watching, ep 5.');
  await expect(card(page, ID.harbor)).toContainText('Ep 5 / 12');
  await expect(card(page, ID.harbor).locator('[data-plus]')).toBeVisible();
  expect(world.writes).toHaveLength(1);
  expect(guard.requests('anilist', saves)).toHaveLength(1); // the app never resent it
});

test('the time plan keeps a title that is one long word inside a narrow window', async ({ signIn, world }) => {
  world.shows.get(ID.last).title.english = 'Unbelievablyextraordinarilylongsingleword';
  const page = await signIn('rider');
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page);
  await page.locator('[data-fit="30"]').click();
  await expect(page.locator('.fit-list')).toContainText('Unbelievablyextraordinarilylongsingleword');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

// "Got some time?" fills a time from what you're watching: One Stop Before Dawn's last episode (24m), Terminus 5 and 6
// (48m), Harbor of Small Gods 5 and 6 (48m), 2h in all.
const plan = page => page.locator('.fit-list li').evaluateAll(rows => rows.map(li => `${li.querySelector('b').textContent}: ${li.querySelector(':scope > span').textContent.replace(/\s+/g, ' ').trim()}`));
test('the time plan says "about" for a length AniList doesn\'t have, and how many it guessed', async ({ signIn, world }) => {
  world.shows.get(ID.harbor).duration = null; // guessed at 24 minutes, as before
  const page = await open(await signIn('rider'));
  await page.locator('[data-fit="120"]').first().click();
  expect(await plan(page)).toEqual(['One Stop Before Dawn: 24m', 'Paper Lantern Express: Terminus: 48m', 'Harbor of Small Gods: about 48m']);
  await expect(page.locator('#fit > .hint')).toHaveText('Fills about 2h of 2h, 1 length estimated.');
  await page.locator('[data-fit="180"]').first().click();
  // 24 + 48 + 4 of Harbor's at 24 = 168: 12 minutes left, too few for anything else
  await expect(page.locator('#fit > .hint')).toHaveText('Fills about 2h 48m of 3h, 1 length estimated. About 12m left over for snacks.');
});

test('the time plan with every length known says none of that', async ({ signIn }) => {
  const page = await open(await signIn('rider'));
  await page.locator('[data-fit="120"]').first().click();
  expect(await plan(page)).toEqual(['One Stop Before Dawn: 24m', 'Paper Lantern Express: Terminus: 48m', 'Harbor of Small Gods: 48m']);
  await expect(page.locator('#fit > .hint')).toHaveText('Fills 2h of 2h.');
});

// Ready to watch counts what is left of each show: One Stop Before Dawn's last episode, Terminus 5 and 6, and Harbor of
// Small Gods 5 to 12, at 24 minutes each, 4h 24m in all. A length AniList doesn't have is the same 24-minute guess.
const status = (page, id) => card(page, id).locator('.ride-status');
test('Ready to watch says "about" for a length AniList doesn\'t have, on the card and in the summary', async ({ signIn, world }) => {
  world.shows.get(ID.harbor).duration = null;
  const page = await open(await signIn('rider'));
  await expect(status(page, ID.harbor)).toHaveText('Ep 4 / 12 · 8 episodes left · about 3h 12m');
  await expect(card(page, ID.harbor).locator('.ride-note')).toHaveText('Length unknown, assumed 24 min an episode');
  await expect(page.locator('.home-sum')).toHaveText('3 ready to watch (about 4h 24m of episodes, 1 length estimated) · 2 waiting for new episodes');
  await expect(status(page, ID.lantern3)).toHaveText('Ep 4 / 24 · 2 episodes ready · 48m');
  await expect(card(page, ID.lantern3).locator('.ride-note')).toHaveCount(0);
});

test('a movie AniList has no length for is about 1h 40m, and the summary counts each guess', async ({ signIn, world }) => {
  world.shows.get(ID.harbor).duration = null;
  world.shows.get(ID.planned).duration = null;
  Object.assign(world.accounts.rider.entries.get(ID.planned), { status: 'CURRENT', progress: 0 }); // on Watching, not started
  const page = await open(await signIn('rider'));
  await expect(status(page, ID.planned)).toHaveText('Ep 0 / 1 · One sitting · about 1h 40m');
  await expect(card(page, ID.planned).locator('.ride-note')).toHaveText('Length unknown, assumed 100 min');
  await expect(page.locator('.home-sum')).toHaveText('4 ready to watch (about 6h 4m of episodes, 2 lengths estimated) · 2 waiting for new episodes');
});

test('Ready to watch with every length known says none of that', async ({ signIn }) => {
  const page = await open(await signIn('rider'));
  await expect(status(page, ID.harbor)).toHaveText('Ep 4 / 12 · 8 episodes left · 3h 12m');
  await expect(page.locator('.ride-note')).toHaveCount(0);
  await expect(page.locator('.home-sum')).toHaveText('3 ready to watch (4h 24m of episodes) · 2 waiting for new episodes');
});

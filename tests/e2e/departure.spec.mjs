// Home's Next departure: one show to watch next, above Ready to watch, with the time you have beside it. Looking at a
// show or its watch order changes nothing on your list; Mark watched is Home's +1.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const saves = r => r.mutation;
const lists = r => !r.mutation && r.fields?.includes('MediaListCollection');
const open = async (page, path = '/index.html') => { await page.goto(path); await settled(page); return page; };
const dep = page => page.locator('.departure');
const ride = (page, id) => page.locator(`.ride[data-id="${id}"]`);

test('the show watched most recently, above Ready to watch: episode, length and what AniList says about it', async ({ signIn }) => {
  const page = await open(await signIn('rider'));
  await expect(dep(page).getByRole('heading', { name: 'Next departure' })).toBeVisible();
  await expect(dep(page).locator('.dep-title')).toHaveText('One Stop Before Dawn'); // watched a day ago; Harbor two
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 12 · About 24m · Last episode');
  await expect(dep(page).getByRole('link')).toHaveText(['Episode details', 'Watch order']);
  await expect(dep(page).getByRole('button', { name: 'Mark watched' })).toBeEnabled();
  const before = await dep(page).evaluate(d => {
    const ready = [...document.querySelectorAll('h2')].find(h => h.textContent === 'Ready to watch');
    return !!ready && !!(d.compareDocumentPosition(ready) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(before, 'the card comes before Ready to watch').toBe(true);
  // the time chips moved up beside it, and only once
  await expect(dep(page).getByRole('group', { name: 'How much time do you have?' }).locator('[data-fit]')).toHaveCount(5);
  await expect(page.locator('[data-fit]')).toHaveCount(5);
  await expect(page.locator('#plan')).toBeHidden(); // its plan shows further down once a time is picked
});

test('a time picked: the most recent show whose next episode fits, or plainly that none does', async ({ signIn, world }) => {
  world.shows.get(ID.last).duration = 45; // the most recent one now runs longer than half an hour
  const page = await open(await signIn('rider')), card = dep(page), chip = card.locator('[data-fit="30"]'), live = page.locator('#dep');
  await expect(live).toHaveAttribute('aria-live', 'polite');
  await expect(card.locator('.dep-meta')).toHaveText('Episode 12 · About 45m · Last episode');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(card.locator('.dep-title')).toHaveText('Harbor of Small Gods');
  await expect(card.locator('.dep-meta')).toHaveText('Episode 5 · About 24m');
  await expect(page.locator('#plan')).toBeVisible(); // the whole plan, further down, as before
  await expect(page.locator('#plan .fit-list li')).toHaveCount(1);
  await expect(card.getByRole('link', { name: 'See a plan for all of 30m ↓' })).toHaveAttribute('href', '#plan');
  await chip.click(); // pressed again: no time
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(card.locator('.dep-title')).toHaveText('One Stop Before Dawn');
  await expect(page.locator('#plan')).toBeHidden();
  await card.locator('#fit-min').fill('20');
  await expect(card.locator('.dep-title')).toHaveText('Nothing fits in 20m.');
  await expect(card.locator('.dep-meta')).toHaveText('Every next episode on your Watching list runs longer. Pick more time to see one.');
  await expect(card.getByRole('button', { name: 'Mark watched' })).toHaveCount(0);
  await expect(card.locator('#plan-link')).toBeEmpty(); // no plan to see either
  await card.locator('#fit-min').fill('50');
  await expect(card.locator('.dep-title')).toHaveText('One Stop Before Dawn');
  expect(world.writes).toEqual([]);
});

test('Episode details and Watch order only go to a page: nothing is written, nothing on the list changes', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  await dep(page).getByRole('link', { name: 'Episode details' }).click();
  await expect(page).toHaveURL(new RegExp(`/anime\\.html\\?id=${ID.last}&tab=episodes$`));
  await settled(page);
  await expect(page.locator('#ep-12')).toContainText('Next up');
  await page.goBack();
  await settled(page);
  await dep(page).getByRole('link', { name: 'Watch order' }).click();
  await expect(page).toHaveURL(new RegExp(`/line\\.html\\?id=${ID.last}$`));
  await settled(page);
  await page.goBack();
  await settled(page);
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 12 · About 24m · Last episode');
  expect(world.writes).toEqual([]);
  expect(guard.requests('anilist', saves)).toEqual([]);
  expect(world.accounts.rider.entries.get(ID.last)).toMatchObject({ status: 'CURRENT', progress: 11 });
});

test('by keyboard alone: pick a time, open a page, and Mark watched', async ({ signIn, world, browserName }) => {
  world.shows.get(ID.last).duration = 45;
  const page = await open(await signIn('rider'));
  await page.locator('#sound').focus(); // the last control before the card
  // Safari's Tab stops only at text fields unless you hold Option, as its keyboard users do to reach links and buttons
  const key = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const tab = async name => { await page.keyboard.press(key); await expect(page.locator(':focus')).toHaveAccessibleName(name); };
  await tab('Episode details');
  await tab('Watch order');
  await tab('Mark watched');
  await tab('30 min');
  await page.keyboard.press('Space');
  await expect(dep(page).locator('.dep-title')).toHaveText('Harbor of Small Gods');
  await expect(page.locator('[data-fit="30"]')).toBeFocused(); // still where you were
  await page.keyboard.press(`Shift+${key}`);
  await expect(page.locator(':focus')).toHaveAccessibleName('Mark watched');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Episode 5 logged')).toBeVisible();
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 6 · About 24m');
  await expect(dep(page).getByRole('button', { name: 'Mark watched' })).toBeFocused();
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.harbor, progress: 5 }]);
});

test('Mark watched is Home\'s +1: the last episode completes the show, and the next most recent one is suggested', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  await dep(page).getByRole('button', { name: 'Mark watched' }).click();
  await expect(page.getByText('End of the line! One Stop Before Dawn completed.')).toBeVisible();
  await expect(ride(page, ID.last)).toHaveCount(0);
  await expect(dep(page).locator('.dep-title')).toHaveText('Harbor of Small Gods');
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 5 · About 24m');
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.last, status: 'COMPLETED', progress: 12 }]);
});

test('while it saves, the show\'s buttons are off on both cards, and two presses log one episode', async ({ signIn, world, guard }) => {
  world.accounts.rider.entries.get(ID.harbor).updatedAt += 10 * 86400; // Harbor, watched most recently
  const page = await open(await signIn('rider'));
  const held = world.hold('anilist', { match: saves }), mark = dep(page).getByRole('button', { name: 'Mark watched' });
  await mark.click();
  await held.arrived();
  await expect(mark).toBeDisabled();
  await expect(ride(page, ID.harbor).locator('[data-plus]')).toBeDisabled();
  await ride(page, ID.harbor).locator('[data-plus]').evaluate(b => b.click());
  await mark.evaluate(b => b.click());
  held.release();
  await expect(page.getByText('Episode 5 logged')).toBeVisible();
  await expect(ride(page, ID.harbor)).toContainText('Ep 5 / 12');
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 6 · About 24m');
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.harbor, progress: 5 }]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('a +1 on another show makes that one the most recent, and the card follows', async ({ signIn }) => {
  const page = await open(await signIn('rider'));
  await ride(page, ID.lantern3).locator('[data-plus]').click();
  await expect(page.getByText('Episode 5 logged')).toBeVisible();
  await expect(dep(page).locator('.dep-title')).toHaveText('Paper Lantern Express: Terminus');
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 6 · About 24m');
});

test('Mark watched turned away is not retried and can be pressed again', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.rateLimit('anilist', { match: saves, seconds: 1 });
  const mark = dep(page).getByRole('button', { name: 'Mark watched' });
  await mark.click();
  await expect(mark).toBeEnabled();
  await expect(ride(page, ID.last).locator('[data-plus]')).toBeEnabled();
  expect(world.writes).toEqual([]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 12 · About 24m · Last episode');
});

test('Mark watched whose answer is lost: the card offers Check list, which finds it, and nothing is sent again', async ({ signIn, world, guard }) => {
  world.accounts.rider.entries.get(ID.harbor).updatedAt += 10 * 86400;
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  await dep(page).getByRole('button', { name: 'Mark watched' }).click();
  await expect(page.locator('.toast')).toHaveText("AniList didn't confirm episode 5, so it may or may not be saved. Check list to see; nothing is sent again by itself.");
  await expect(dep(page)).toContainText('Episode 5 may or may not be saved.');
  await expect(dep(page).getByRole('button', { name: 'Mark watched' })).toHaveCount(0);
  await expect(ride(page, ID.harbor).locator('[data-plus]')).toHaveCount(0);
  await dep(page).getByRole('button', { name: 'Check list' }).click();
  await expect(page.locator('.toast')).toHaveText('Harbor of Small Gods: Saved: AniList has Watching, ep 5.');
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 6 · About 24m');
  await expect(dep(page).getByRole('button', { name: 'Mark watched' })).toBeVisible();
  expect(world.writes).toHaveLength(1);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('Mark watched by keyboard on a last episode: focus stays in the card, on what it suggests next', async ({ signIn }) => {
  const page = await open(await signIn('rider'));
  await dep(page).getByRole('button', { name: 'Mark watched' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('End of the line! One Stop Before Dawn completed.')).toBeVisible();
  await expect(dep(page).locator('.dep-title')).toHaveText('Harbor of Small Gods');
  await expect(dep(page).getByRole('button', { name: 'Mark watched' })).toBeFocused();
});

test('an episode found saved by Check list counts as the most recent, and the card follows', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  await ride(page, ID.harbor).locator('[data-plus]').click();
  await expect(ride(page, ID.harbor)).toContainText('Episode 5 may or may not be saved.');
  await expect(dep(page).locator('.dep-title')).toHaveText('One Stop Before Dawn'); // not taken for saved yet
  await ride(page, ID.harbor).getByRole('button', { name: 'Check list' }).click();
  await expect(page.locator('.toast')).toHaveText('Harbor of Small Gods: Saved: AniList has Watching, ep 5.');
  await expect(dep(page).locator('.dep-title')).toHaveText('Harbor of Small Gods');
  await expect(dep(page).locator('.dep-meta')).toHaveText('Episode 6 · About 24m');
});

test('Check list that fails while the automatic check finds the episode saved: the card still follows', async ({ signIn, world }) => {
  const checks = r => !r.mutation && r.fields?.includes('Page') && r.fields.includes('Viewer');
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  await ride(page, ID.harbor).locator('[data-plus]').click();
  await expect(ride(page, ID.harbor).locator('[data-check]')).toBeVisible();
  const held = world.hold('anilist', { match: checks, times: 1 }); // the one automatic check, on its way
  await page.clock.fastForward(10_000);
  await held.arrived();
  // Rules are matched when a request arrives: the automatic check already was (held), so this can only meet Check
  // list's own read, which it fails. Registered before the click, so that read can't leave first.
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: checks, times: 1 });
  await ride(page, ID.harbor).locator('[data-check]').click();
  held.release();
  await expect(ride(page, ID.harbor)).toContainText('Ep 5 / 12');
  await expect(page.locator('.toast')).toHaveText('Harbor of Small Gods: Saved: AniList has Watching, ep 5.');
  await expect(dep(page).locator('.dep-title')).toHaveText('Harbor of Small Gods'); // the save went out just now
});

test('a username only (read only): the card and its links, no Mark watched', async ({ signIn }) => {
  const page = await open(await signIn('reader'));
  await expect(dep(page).locator('.dep-title')).toHaveText('One Stop Before Dawn');
  await expect(dep(page).getByRole('link')).toHaveCount(2);
  await expect(dep(page).getByRole('button', { name: 'Mark watched' })).toHaveCount(0);
});

// Home as it was for everyone the card has nothing for
test('visitors keep the welcome and its search, with no card', async ({ signIn }) => {
  const page = await open(await signIn('guest'));
  await expect(page.getByRole('heading', { name: 'All aboard' })).toBeVisible();
  await expect(page.locator('main').getByRole('link', { name: 'Find a series' })).toHaveAttribute('href', 'search.html');
  await expect(page.getByPlaceholder('Find a series…')).toBeVisible();
  await expect(dep(page)).toHaveCount(0);
});

const unchanged = async page => {
  await expect(dep(page)).toHaveCount(0);
  await expect(page.locator('#plan, #plan-link')).toHaveCount(0);
  const plan = page.locator('section', { has: page.getByRole('heading', { name: 'Got some time?' }) });
  await expect(plan).toContainText('Pick how long you have.');
  await expect(plan.locator('[data-fit]')).toHaveCount(5);
  await expect(plan.locator('#fit-min')).toBeVisible();
};
test('no watch history: Home as it was, chips in Got some time?', async ({ signIn }) => {
  const page = await open(await signIn('empty'));
  await expect(page.locator('main')).toContainText('Nothing on your Watching list yet.');
  await unchanged(page);
});
test('nothing out to watch: Home as it was', async ({ signIn, world }) => {
  world.accounts.other.entries.get(ID.harbor).progress = 12; // every episode seen, still on Watching
  const page = await open(await signIn('other'));
  await expect(ride(page, ID.harbor)).toContainText('Every episode watched');
  await unchanged(page);
  await page.locator('[data-fit="60"]').click();
  await expect(page.locator('#fit')).toContainText('Fills'); // the plan, from the Planning list, where it always was
});

test('while the list loads there is no card, nor a guess; if it fails, only the error', async ({ signIn, world }) => {
  const page = await signIn('rider');
  const held = world.hold('anilist', { match: lists });
  await page.goto('/index.html');
  await held.arrived();
  await expect(page.locator('.loading')).toBeVisible();
  await expect(dep(page)).toHaveCount(0);
  held.release();
  await expect(dep(page).locator('.dep-title')).toHaveText('One Stop Before Dawn');
  world.fail('anilist', { status: 500, match: lists });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'error');
  await expect(dep(page)).toHaveCount(0);
});

// Long titles and long names, in the narrow windows phones have
test('a long title and a long name fit at 320, 360 and 390 px', async ({ signIn, world }) => {
  world.accounts.rider.name = 'W'.repeat(20);
  world.shows.get(ID.last).title.english = 'Unbelievablyextraordinarilylongsingleword and One Stop Before the Dawn of the Very Last Train Home';
  const page = await signIn('rider');
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page);
  await page.locator('[data-fit="30"]').click();
  await expect(page.locator('main h1')).toHaveText('W'.repeat(20));
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    const fits = await page.evaluate(() => {
      const box = document.querySelector('.departure').getBoundingClientRect();
      const out = [...document.querySelectorAll('.departure *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > box.right + 1 || r.left < box.left - 1); });
      return { page: document.documentElement.scrollWidth, out: out.map(el => el.className || el.tagName) };
    });
    expect(fits).toEqual({ page: width, out: [] });
    const lines = await dep(page).locator('.dep-title').evaluate(t => Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)));
    expect(lines, `at most two lines at ${width} px`).toBeLessThanOrEqual(2);
  }
});

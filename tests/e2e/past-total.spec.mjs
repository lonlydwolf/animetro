// A show that has aired past the episode total AniList gives for it (#98): 12 episodes, but the next one is 15, so 13
// and 14 are out. +1 on Home, My pass and the show's page logs them, and 12 doesn't complete the show. What counts as out,
// left and completed at each total, status and schedule is checked without a browser, in tests/backend/library/
// (progress.test.mjs) and tests/backend/episodes/ (fit.test.mjs, rows.test.mjs).
import { test, expect, settled, NOW } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const id = ID.airing; // Platform Zero, 12 episodes of 24 minutes; test_rider is watching it
const NEXT = [{ episode: 15, airingAt: NOW / 1000 + 2 * 86400 }];
const onAir = (world, progress, o = {}) => {
  Object.assign(world.shows.get(id), { status: 'RELEASING', episodes: 12, airing: NEXT, ...o });
  world.accounts.rider.entries.get(id).progress = progress;
};

// [the page, its address, the show's place there, its +1, what it says at 11, 12 and 14 episodes seen]
const PLACES = {
  Home: ['/index.html', `.ride[data-id="${id}"]`, '[data-plus]', { 11: 'Ep 11 · 3 episodes ready · 1h 12m', 12: 'Ep 12 · 2 episodes ready · 48m', 14: 'Ep 14 · Caught up' }],
  'My pass': ['/pass.html', `.journey[data-id="${id}"]`, '[data-plus]', { 11: 'Episode 11 of 14', 12: 'Episode 12 of 14', 14: 'Episode 14 of 14' }],
  'the show\'s page': [`/anime.html?id=${id}`, '#list-ctl', '#plus', { 11: 'Ep 11 / 14', 12: 'Ep 12 / 14', 14: 'Ep 14 / 14' }],
};
for (const [name, [path, at, plus, says]] of Object.entries(PLACES)) {
  test(`${name}: +1 logs 12, 13 and 14, the show stays on Watching, and then +1 goes`, async ({ signIn, world }) => {
    onAir(world, 11);
    const page = await signIn('rider');
    await page.goto(path);
    await settled(page);
    await expect(page.locator(at)).toContainText(says[11]);
    await expect(page.locator(at)).not.toContainText('/ 12');
    for (const n of [12, 13, 14]) {
      await page.locator(`${at} ${plus}`).click();
      await expect(page.locator(at)).toContainText(says[n] ?? String(n));
      await expect.poll(() => world.writes.length).toBe(n - 11);
    }
    await expect(page.locator(`${at} ${plus}`)).toHaveCount(0);
    expect(world.writes).toEqual([12, 13, 14].map(progress => ({ account: 'test_rider', mediaId: id, progress })));
    await page.reload(); // caught up as the page loads too
    await settled(page);
    await expect(page.locator(at)).toContainText(says[14]);
    await expect(page.locator(`${at} ${plus}`)).toHaveCount(0);
  });

  // the total is right: the show is over
  test(`${name}: a finished show with a schedule left over is still completed by its last episode`, async ({ signIn, world }) => {
    onAir(world, 11, { status: 'FINISHED' });
    const page = await signIn('rider');
    await page.goto(path);
    await settled(page);
    await page.locator(`${at} ${plus}`).click();
    await expect.poll(() => world.writes).toEqual([{ account: 'test_rider', mediaId: id, status: 'COMPLETED', progress: 12 }]);
  });
}

test('the show\'s page: the episode list has 13 and 14, "Watched up to here" on 14 keeps the show on Watching, and 15 is still to come', async ({ signIn, world }) => {
  onAir(world, 12);
  const page = await signIn('rider');
  await page.goto(`/anime.html?id=${id}&tab=episodes`);
  await settled(page);
  await expect(page.locator('#tab-episodes')).toHaveText('Episodes 15');
  await expect(page.locator('#eps > li')).toHaveCount(15);
  await expect(page.locator('#panel-episodes')).toContainText("You've watched 12 of 14.");
  await expect(page.locator('#ep-13')).toContainText('Next up');
  await expect(page.locator('#ep-15')).toContainText('Upcoming');
  await expect(page.locator('#ep-15 [data-upto]')).toHaveCount(0);
  await page.locator('#ep-14 [data-upto]').click();
  await expect(page.locator('#ep-14')).toContainText('Watched');
  await expect(page.locator('#panel-episodes')).toContainText("You're caught up.");
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: id, progress: 14 }]);
});

// AniList drops the schedule before it corrects the total: by its 12, the rider at 14 is past the end
for (const [name, complete, said] of [
  ['Home', page => page.locator(`.ride[data-id="${id}"] [data-complete]`).click(), 'End of the line! Platform Zero completed at episode 14.'],
  ['the show\'s page', page => page.locator('#status').selectOption('COMPLETED'), 'Completed at episode 14. Where to next?'],
]) test(`${name}: 14 logged with +1, then the schedule goes: Completed keeps them, and says so`, async ({ signIn, world }) => {
  const [path, at, plus, says] = PLACES[name];
  onAir(world, 11);
  const page = await signIn('rider');
  await page.goto(path);
  await settled(page);
  for (const n of [12, 13, 14]) {
    await page.locator(`${at} ${plus}`).click();
    await expect(page.locator(at)).toContainText(says[n] ?? String(n));
    await expect.poll(() => world.writes.length).toBe(n - 11);
  }
  world.shows.get(id).airing = [];
  await page.clock.fastForward(60 * 60 * 1000); // what the page kept of the show is out of date by now
  await page.reload();
  await settled(page);
  await expect(page.locator(at)).toContainText('Ep 14 / 12');
  await complete(page);
  await expect(page.getByText(said)).toBeVisible();
  expect(world.writes.at(-1)).toEqual({ account: 'test_rider', mediaId: id, status: 'COMPLETED', progress: 14 });
  expect(world.accounts.rider.entries.get(id)).toMatchObject({ status: 'COMPLETED', progress: 14 });
  if (name !== 'Home') await expect(page.locator(at)).toContainText('Ep 14');
});

// AniList changes the show's total after the page has read it: Completed still keeps what the rider has logged
for (const [what, seen, show, total] of [
  ['12 seen of an out-of-date 12, which becomes 10', 12, {}, 10],
  ['8 seen with no total, which becomes 5', 8, { episodes: null, airing: [] }, 5],
]) test(`the show's page: ${what} while the page is open: Completed doesn't lower the progress`, async ({ signIn, world }) => {
  onAir(world, seen, show);
  const page = await signIn('rider');
  await page.goto(`/anime.html?id=${id}`);
  await settled(page);
  world.shows.get(id).episodes = total;
  await page.locator('#status').selectOption('COMPLETED');
  await expect(page.getByRole('status').filter({ hasText: /completed/i })).toBeVisible();
  expect(world.accounts.rider.entries.get(id)).toMatchObject({ status: 'COMPLETED', progress: seen });
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: id, status: 'COMPLETED', progress: seen }]);
});

test('the show\'s page: a recap link opens the recap, whose next stop is episode 13', async ({ signIn, world }) => {
  onAir(world, 12);
  const page = await signIn('rider');
  await page.goto(`/anime.html?id=${id}&recap=1`);
  await settled(page);
  await expect(page.locator('#recap')).toContainText('You stopped after episode 12, last logged');
  await expect(page.locator('.recap-next')).toContainText('Next stop: Episode 13');
  await expect(page.locator('.recap-next')).not.toContainText('not aired yet');
});

// The total is out of date, so no page prints it, nor a running time worked out from it
const PRINTS = {
  'the show\'s page': [`/anime.html?id=${id}`, page => page.locator('#page'), /12 episodes|Total runtime/, 'Platform Zero'],
  Departures: ['/departures.html', page => page.locator(`#rows tr[data-id="${id}"]`), /\/12|FINAL/, '15'],
  Discover: ['/search.html', page => page.locator(`#soon a[href="anime.html?id=${id}"]`), /of 12/, 'Episode 15'],
  'a card on Discover': ['/search.html', page => page.locator(`#trending a[href="anime.html?id=${id}"]`), /12 ep/, 'Platform Zero'],
  'Rapid rating': ['/rate.html', page => page.locator('.rate-card'), /12 episodes/, 'Platform Zero'],
};
for (const [name, [path, at, total, says]] of Object.entries(PRINTS)) test(`${name}: 12 episodes, or no total once episode 15 is next`, async ({ signIn, world }) => {
  const airs = episode => [{ episode, airingAt: NOW / 1000 + 3600 }];
  onAir(world, 14, { airing: airs(12), popularity: 900_000, trending: 900_000 }); // first wherever it's listed
  if (name === 'Rapid rating') Object.assign(world.accounts.rider.entries.get(id), { status: 'COMPLETED', score: 0, updatedAt: NOW / 1000 });
  const page = await signIn('rider');
  await page.goto(path);
  await settled(page);
  await expect(at(page)).toContainText(total);
  world.shows.get(id).airing = airs(15);
  await page.evaluate(() => sessionStorage.clear()); // what the page kept of the show
  await page.reload();
  await settled(page);
  await expect(at(page)).toContainText(says);
  await expect(at(page)).not.toContainText(total);
});

test("My pass's pick from your Planning list: 12 episodes, or no total once episode 15 is next", async ({ signIn, world }) => {
  const airs = episode => [{ episode, airingAt: NOW / 1000 + 3600 }], { entries } = world.accounts.rider;
  onAir(world, 0, { airing: airs(12) });
  for (const [other, e] of entries) if (e.status === 'PLANNING') entries.delete(other); // so it's the only one to pick
  entries.get(id).status = 'PLANNING';
  const page = await signIn('rider'), pick = page.locator('#tonight');
  await page.goto('/pass.html');
  await settled(page);
  await page.locator('#pick').click();
  await expect(pick).toContainText('12 episodes');
  world.shows.get(id).airing = airs(15);
  await page.evaluate(() => sessionStorage.clear()); // what the page kept of the show
  await page.reload();
  await settled(page);
  await page.locator('#pick').click();
  await expect(pick).toContainText('Platform Zero');
  await expect(pick).not.toContainText('12 episodes');
});

test('a ticket stub: riding it again at episode 3 prints 12, or 3 once episode 15 is next', async ({ signIn, world }) => {
  const airs = episode => [{ episode, airingAt: NOW / 1000 + 3600 }];
  onAir(world, 3, { airing: airs(12) });
  world.accounts.rider.entries.get(id).status = 'REPEATING';
  const page = await signIn('rider'), stub = page.locator('.stub', { hasText: 'Platform Zero' });
  await page.goto('/tickets.html');
  await settled(page);
  await expect(stub).toContainText('12 stops');
  world.shows.get(id).airing = airs(15);
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await settled(page);
  await expect(stub).toContainText('3 stops');
  await expect(stub).toContainText('1h 12m');
  await expect(stub).not.toContainText(/12 stops|Ep 12/);
});

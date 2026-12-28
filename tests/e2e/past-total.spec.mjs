// A show that has aired past the episode total AniList gives for it (#98): 12 episodes, but the next one is 15, so 13
// and 14 are out. +1 on Home, My pass and the show's page logs them, and 12 doesn't complete the show.
import { test, expect, settled, NOW } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const id = ID.airing; // Platform Zero, 12 episodes of 24 minutes; test_rider is watching it
const NEXT = [{ episode: 15, airingAt: NOW / 1000 + 2 * 86400 }];
const onAir = (world, progress, o = {}) => {
  Object.assign(world.shows.get(id), { status: 'RELEASING', episodes: 12, airing: NEXT, ...o });
  world.accounts.rider.entries.get(id).progress = progress;
};

// [the page, its address, the show's place there, its +1, what it says at 6, 11, 12 and 14 episodes seen]
const PLACES = {
  Home: ['/index.html', `.ride[data-id="${id}"]`, '[data-plus]', { 6: 'Ep 6 · 8 episodes ready · 3h 12m', 11: 'Ep 11 · 3 episodes ready · 1h 12m', 12: 'Ep 12 · 2 episodes ready · 48m', 14: 'Ep 14 · Caught up' }],
  'My pass': ['/pass.html', `.journey[data-id="${id}"]`, '[data-plus]', { 6: 'Episode 6 of 14', 11: 'Episode 11 of 14', 12: 'Episode 12 of 14', 14: 'Episode 14 of 14' }],
  'the show\'s page': [`/anime.html?id=${id}`, '#list-ctl', '#plus', { 6: 'Ep 6 / 14', 11: 'Ep 11 / 14', 12: 'Ep 12 / 14', 14: 'Ep 14 / 14' }],
};
for (const [name, [path, at, plus, says]] of Object.entries(PLACES)) {
  for (const seen of [6, 11, 12, 14]) test(`${name}, ${seen} seen: counts the episodes out${seen === 14 ? ', and has no +1 once you\'ve caught up' : ''}`, async ({ signIn, world }) => {
    onAir(world, seen);
    const page = await signIn('rider');
    await page.goto(path);
    await settled(page);
    await expect(page.locator(at)).toContainText(says[seen]);
    await expect(page.locator(at)).not.toContainText('/ 12');
    await expect(page.locator(`${at} ${plus}`)).toHaveCount(seen === 14 ? 0 : 1);
  });

  test(`${name}: +1 logs 12, 13 and 14, the show stays on Watching, and then +1 goes`, async ({ signIn, world }) => {
    onAir(world, 11);
    const page = await signIn('rider');
    await page.goto(path);
    await settled(page);
    for (const n of [12, 13, 14]) {
      await page.locator(`${at} ${plus}`).click();
      await expect(page.locator(at)).toContainText(says[n] ?? String(n));
      await expect.poll(() => world.writes.length).toBe(n - 11);
    }
    await expect(page.locator(`${at} ${plus}`)).toHaveCount(0);
    expect(world.writes).toEqual([12, 13, 14].map(progress => ({ account: 'test_rider', mediaId: id, progress })));
  });

  // the total is right: the show is over, or its last episode is the next one (My pass and Home go by the same rule)
  test(`${name}: a finished show with a schedule left over is still completed by its last episode`, async ({ signIn, world }) => {
    onAir(world, 11, { status: 'FINISHED' });
    const page = await signIn('rider');
    await page.goto(path);
    await settled(page);
    await page.locator(`${at} ${plus}`).click();
    await expect.poll(() => world.writes).toEqual([{ account: 'test_rider', mediaId: id, status: 'COMPLETED', progress: 12 }]);
  });
}

for (const [name, [path, at, plus]] of Object.entries(PLACES)) {
  test(`${name}: a show that isn't out yet has no episode 13 to log, whatever its schedule says`, async ({ signIn, world }) => {
    onAir(world, 12, { status: 'NOT_YET_RELEASED' });
    const page = await signIn('rider');
    await page.goto(path);
    await settled(page);
    await expect(page.locator(at)).toContainText(/12/);
    await expect(page.locator(`${at} ${plus}`)).toHaveCount(0);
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
for (const status of ['RELEASING', 'FINISHED']) for (const [name, complete, said] of [
  ['Home', page => page.locator(`.ride[data-id="${id}"] [data-complete]`).click(), 'End of the line! Platform Zero completed at episode 14.'],
  ['the show\'s page', page => page.locator('#status').selectOption('COMPLETED'), 'Completed at episode 14. Where to next?'],
]) test(`${name}: 14 logged with +1, then the schedule goes (${status}): Completed keeps them, and says so`, async ({ signIn, world }) => {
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
  Object.assign(world.shows.get(id), { status, airing: [] });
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
for (const [what, name, seen, show, total] of [
  ['12 seen of an out-of-date 12, which becomes 10', 'the show\'s page', 12, {}, 10],
  ['8 seen with no total, which becomes 5', 'the show\'s page', 8, { episodes: null, airing: [] }, 5],
  ['14 seen of 12 and no schedule, which becomes 10', 'Home', 14, { airing: [] }, 10],
]) test(`${name}: ${what} while the page is open: Completed doesn't lower the progress`, async ({ signIn, world }) => {
  onAir(world, seen, show);
  const page = await signIn('rider'), [path, at] = PLACES[name];
  await page.goto(path);
  await settled(page);
  world.shows.get(id).episodes = total;
  if (name === 'Home') await page.locator(`${at} [data-complete]`).click();
  else await page.locator('#status').selectOption('COMPLETED');
  await expect(page.getByRole('status').filter({ hasText: /completed/i })).toBeVisible();
  expect(world.accounts.rider.entries.get(id)).toMatchObject({ status: 'COMPLETED', progress: seen });
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: id, status: 'COMPLETED', progress: seen }]);
});

test('the show\'s page: picking Completed keeps the 14 episodes you logged', async ({ signIn, world }) => {
  onAir(world, 14);
  const page = await signIn('rider');
  await page.goto(`/anime.html?id=${id}`);
  await settled(page);
  await page.locator('#status').selectOption('COMPLETED');
  await expect.poll(() => world.writes).toEqual([{ account: 'test_rider', mediaId: id, status: 'COMPLETED', progress: 14 }]);
  await expect(page.locator('#list-ctl')).toContainText('Ep 14');
});

test('the show\'s page: the recap\'s next stop is episode 13', async ({ signIn, world }) => {
  onAir(world, 12);
  const page = await signIn('rider');
  await page.goto(`/anime.html?id=${id}&recap=1`);
  await settled(page);
  await expect(page.locator('#recap')).toContainText('You stopped after episode 12, last logged');
  await expect(page.locator('.recap-next')).toContainText('Next stop: Episode 13');
  await expect(page.locator('.recap-next')).not.toContainText('not aired yet');
});

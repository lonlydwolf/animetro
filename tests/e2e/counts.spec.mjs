// A count of one reads in the singular wherever a page counts something: "1 episode", "1 show waiting", not "1 episodes".
// Most of these give new_rider (the empty account) one show of a kind, on the day the tests are always on.
import { test, expect, settled, NOW } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const S = NOW / 1000, DAY = 86400;
const day = t => { const d = new Date(t * 1000); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }; };
// One of the shows on new_rider's list, last changed `ago` seconds before now.
function put(world, id, status, progress, { ago = 3600, repeat = 0, score = 0 } = {}) {
  const at = S - ago, media = world.shows.get(id);
  world.accounts.empty.entries.set(id, { id: 70000 + id, mediaId: id, media, status, progress, score, repeat, updatedAt: at, startedAt: day(at - 40 * DAY), completedAt: status === 'COMPLETED' ? day(at) : { year: null, month: null, day: null } });
}
// What new_rider's feed says they did, newest first
const did = (world, ...acts) => {
  world.accounts.empty.activities = acts.map(([id, status, progress, ago], i) => ({ __typename: 'ListActivity', id: 990000 - i, status, progress, createdAt: S - ago, media: world.shows.get(id) }));
};
const open = async (page, path) => { await page.goto(path); await settled(page); return page; };

// What a canvas is asked to write, so a share card can be read without reading its pixels
const spyOnText = page => page.addInitScript(() => {
  const P = CanvasRenderingContext2D.prototype, real = P.fillText, log = [];
  Object.defineProperty(window, '__text', { value: log });
  P.fillText = function (...a) { log.push(String(a[0])); return real.apply(this, a); };
});
async function drawn(page, button) {
  await page.evaluate(() => { window.__text.length = 0; });
  await page.locator(button).click();
  await expect(page.locator('.share-dialog img[alt="Share card preview"]')).toBeVisible();
  return page.evaluate(() => [...window.__text]);
}

test('My pass: 1 title, 1 episode, 1 show waiting, 1 ride point, and the share card says the same', async ({ signIn, world }) => {
  put(world, ID.harbor, 'CURRENT', 1); // one 24-minute episode: 1 point
  put(world, ID.planned, 'PLANNING', 0, { ago: 2 * DAY });
  const page = await signIn('empty');
  await spyOnText(page);
  await open(page, '/pass.html');
  await expect(page.locator('.ic-stats > div').first()).toHaveText('1title');
  await expect(page.locator('.ic-stats > div').nth(1)).toHaveText('1episode');
  await expect(page.locator('#tonight')).toContainText('You have 1 show waiting.');
  await expect(page.locator('.rider .section-head .hint')).toHaveText('1 ride point');
  const card = await drawn(page, '#card');
  expect(card).toEqual(expect.arrayContaining(['title', 'episode', '1 ride point, 299 to Local']));
  expect(card).not.toContain('titles');
  await page.locator('.share-dialog button[value="close"]').click();
  await page.locator('#pick').click(); // the only show on the Planning list: a movie
  await expect(page.locator('#tonight')).toContainText('2020, 1 episode, 83%.');
});

test('My pass: one point short of the next tier says "1 point"', async ({ signIn, world }) => {
  world.shows.get(ID.harbor).duration = 20;
  put(world, ID.harbor, 'CURRENT', 299); // 299 episodes of 20 minutes: 299 points, Local is at 300
  const page = await open(await signIn('empty'), '/pass.html');
  await expect(page.locator('.rank-progress p')).toContainText('1 point to Local');
  await expect(page.locator('.tier-line li').nth(1).locator('.tip small')).toHaveText('1 point to go');
});

test('History: 1 episode this week on 1 active day, and a year of 1 episode, 1 day, 1 show and 1 district', async ({ signIn, world }) => {
  put(world, ID.lantern, 'COMPLETED', 12, { ago: 3 * 3600 });
  did(world, [ID.lantern, 'completed', null, 3 * 3600], [ID.lantern, 'watched episode', '12', 4 * 3600]);
  const page = await signIn('empty');
  await spyOnText(page);
  await open(page, '/history.html');
  await expect(page.locator('.map-sum > div').first()).toHaveText('1episode this week');
  await expect(page.locator('.map-sum > div').nth(3)).toHaveText('1active day, last 6 months');
  await page.locator('#yr-go').click();
  await expect(page.locator('.yr-sum > div')).toHaveText(['1episode ridden', /^24m/, /^1 day/, '1day you rode', '1show completed', '1new district']);
  const poster = await drawn(page, '#yr-share');
  expect(poster).toEqual(expect.arrayContaining(['EPISODE', 'SHOW COMPLETED', 'NEW DISTRICT OPENED']));
  expect(poster).not.toContain('EPISODES');
});

test('Ticket stubs: 1 stub collected, 1 year on the line, 1 show ridden again', async ({ signIn, world }) => {
  put(world, ID.lantern, 'COMPLETED', 12, { repeat: 1 });
  const page = await open(await signIn('empty'), '/tickets.html');
  await expect(page.locator('.map-sum > div')).toHaveText(['1stub collected', /ridden$/, '1year on the line', '1show ridden again']);
});

test('My map: 1 line, and 1 you\'re on now', async ({ signIn, world }) => {
  put(world, ID.lantern, 'CURRENT', 3);
  const page = await open(await signIn('empty'), '/map.html');
  await expect(page.locator('#sum > div')).toHaveText(['1line', /stations ridden$/, '0lines ridden end to end', '1line you\'re on now']);
});

test('My map: 1 line ridden end to end', async ({ signIn, world }) => {
  // every show of Paper Lantern Express completed
  for (const id of [ID.lantern, ID.lantern2, ID.lanternMovie, ID.lantern3, ID.lanternSide, ID.lanternRecap, ID.lanternSpin, ID.lanternAlt]) put(world, id, 'COMPLETED', world.shows.get(id).episodes ?? 1);
  const page = await open(await signIn('empty'), '/map.html');
  await expect(page.locator('#sum > div').nth(2)).toHaveText('1line ridden end to end');
});

test('My map: one station in all is "1 / 1 station ridden"', async ({ signIn, world }) => {
  put(world, ID.harbor, 'COMPLETED', 12); // a line of one station
  const page = await open(await signIn('empty'), '/map.html');
  await expect(page.locator('#sum > div').nth(1)).toHaveText('1 / 1station ridden');
});

test('Shared carriage: a friend\'s line of one station says "1 of 1 station"', async ({ signIn, world }) => {
  put(world, ID.lantern, 'COMPLETED', 12); // something of your own, so the map draws
  const page = await open(await signIn('empty'), '/map.html?with=other_rider');
  await expect(page.locator(`.their-lines a.local[href^="line.html?id=${ID.harbor}&"]`)).toHaveAttribute('title', /has boarded 1 of 1 station, finished 0$/);
});

test('A show page: a movie is "1 episode", and a score one person gave is "1 user"', async ({ signIn, world }) => {
  world.shows.get(ID.planned).stats = { scoreDistribution: [{ score: 10, amount: 1 }, { score: 90, amount: 250 }] };
  const page = await open(await signIn('guest'), `/anime.html?id=${ID.planned}`);
  await expect(page.locator('.tag', { hasText: 'episode' })).toHaveText('1 episode of 110 min');
  expect(await page.locator('.dist i').evaluateAll(bars => bars.map(b => b.title))).toEqual(['10: 1 user', '90: 250 users']);
});

test('Departures: one row on the board is "1 departure"', async ({ signIn, world }) => {
  world.accounts.rider.entries.delete(ID.airing); // Terminus is then the only show of yours that airs
  const page = await open(await signIn('rider'), '/departures.html');
  await page.getByLabel('Only shows on my list').check();
  await expect(page.locator('#board-count')).toHaveText('1 departure');
});

test('Rapid rating: one show after this one is "Next stop"', async ({ signIn, world }) => {
  put(world, ID.lantern, 'COMPLETED', 12);
  put(world, ID.harbor, 'COMPLETED', 12, { ago: 2 * DAY });
  const page = await open(await signIn('empty'), '/rate.html');
  await expect(page.locator('.rate-next h3')).toHaveText('Next stop');
});

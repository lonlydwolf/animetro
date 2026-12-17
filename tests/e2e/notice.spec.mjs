// The notice for a change the one automatic check found out wasn't saved (or that AniList has something else for), on a
// page that doesn't show it itself: in the tab in use, for the same account, once, and with nothing asked or sent for it.
import { test, expect, settled, NOW } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const saves = r => r.mutation;
const checks = r => !r.mutation && r.fields?.includes('Page') && r.fields.includes('Viewer');
const HOUR = 3600_000, DAY = 24 * HOUR;
const kept = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed.')).length);
// a change an earlier visit left an hour ago, as the app keeps it, whose automatic check is due
const left = (...items) => Object.fromEntries(items.map(([media, sent, before], i) => [`animetro.unconfirmed.101.seed${i}`,
  JSON.stringify({ id: `seed${i}`, rider: 101, media, sent, before, at: NOW - HOUR, end: NOW - HOUR + 1000, until: NOW - HOUR + 7 * DAY })]));
const PLUS = [ID.harbor, { progress: 5 }, { status: 'CURRENT', progress: 4 }]; // AniList still has 4: not saved
const notice = page => page.locator('.notice li');
const open = async (page, path = '/gacha.html') => { await page.goto(path); await settled(page); return page; };
// A headless page always says it is in front and in use. This one says it isn't, until front().
const behind = page => page.addInitScript(() => {
  let front = sessionStorage.getItem('test.front') === '1';
  Object.defineProperty(document, 'visibilityState', { get: () => (front ? 'visible' : 'hidden') });
  document.hasFocus = () => front;
  globalThis.front = () => { front = true; };
});
const asked = guard => guard.requests('anilist', r => !checks(r)).length;

test('not saved: the page in use says so, with what AniList has; nothing is asked, sent or kept for it', async ({ signIn, world, guard }) => {
  const held = world.hold('anilist', { match: checks });
  const page = await open(await signIn('rider', left(PLUS)));
  await held.arrived();
  await expect(notice(page)).toHaveCount(0);
  // what's stored, but for the changes themselves and the check's own list answer, which the tab keeps 5 minutes as any
  const before = asked(guard), stored = () => page.evaluate(() => JSON.stringify([Object.keys(sessionStorage).filter(k => !k.startsWith('animetro.q.p.')).sort(), Object.keys(localStorage).filter(k => !k.startsWith('animetro.unconfirmed')).sort()]));
  const had = await stored();
  held.release();
  await expect(notice(page)).toHaveText(['A change to one of your shows Not saved: AniList still has Watching, ep 4, not episode 5. Review show']);
  await expect(page.getByRole('region', { name: 'List changes to look at' })).toBeVisible();
  expect(await kept(page)).toBe(0); // forgotten at once, as ever
  expect(await stored()).toBe(had);
  expect(asked(guard)).toBe(before); // no name looked up, nothing else
  expect(guard.requests('anilist', saves)).toHaveLength(0);
  expect(world.accounts.rider.entries.get(ID.harbor).progress).toBe(4);
  await notice(page).getByRole('link', { name: 'Review show' }).click();
  await expect(page).toHaveURL(new RegExp(`anime\\.html\\?id=${ID.harbor}$`));
  await settled(page);
  await expect(notice(page)).toHaveCount(0); // it doesn't follow you
  await page.goBack();
  await settled(page);
  await expect(notice(page)).toHaveCount(0);
});

test('AniList has something else: said without saying how, and Dismiss puts it away and focus back', async ({ signIn, world }) => {
  Object.assign(world.accounts.rider.entries.get(ID.harbor), { status: 'DROPPED', progress: 2 });
  const held = world.hold('anilist', { match: checks });
  const page = await open(await signIn('rider', left(PLUS)));
  const search = page.getByRole('searchbox', { name: 'Find a series' });
  await search.focus();
  held.release();
  await expect(notice(page)).toContainText('AniList has Dropped, ep 2 now, not your episode 5. It was left as it is.');
  await expect(search).toBeFocused(); // it doesn't take over
  const dismiss = page.getByRole('button', { name: 'Dismiss' });
  await dismiss.focus();
  await page.keyboard.press('Enter');
  await expect(notice(page)).toHaveCount(0);
  await expect(search).toBeFocused();
  await page.reload();
  await settled(page);
  await page.clock.fastForward(DAY);
  await expect(notice(page)).toHaveCount(0);
});

test('saved after all: nothing is said. No answer: nothing is said, and it stays pending', async ({ signIn, world, guard }) => {
  world.accounts.rider.entries.get(ID.harbor).progress = 5;
  const page = await open(await signIn('rider', left(PLUS)));
  await expect.poll(() => kept(page)).toBe(0);
  await page.waitForTimeout(200);
  await expect(notice(page)).toHaveCount(0);
  await page.evaluate(x => { for (const [k, v] of Object.entries(x)) localStorage.setItem(k.replace('seed0', 'again'), v.replace('seed0', 'again')); }, left(PLUS));
  world.fail('anilist', { status: 500, match: checks });
  await page.reload();
  await expect.poll(() => guard.requests('anilist', checks).length).toBe(2);
  await page.waitForTimeout(200);
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page)).toBe(1);
});

test('several found out at once share one notice; Escape puts it away', async ({ signIn, world, guard }) => {
  world.accounts.rider.entries.get(ID.last).status = 'PAUSED';
  const page = await open(await signIn('rider', left(PLUS, [ID.last, { status: 'COMPLETED', progress: 12 }, { status: 'CURRENT', progress: 11 }], [9508, { score: 9 }, { score: 0 }])));
  await expect(notice(page)).toHaveCount(3);
  await expect(notice(page).nth(1)).toContainText('AniList has Paused, ep 11 now, not your Completed, ep 12.');
  await expect(notice(page).nth(0)).toContainText('Not saved: AniList still has no score for it.');
  expect(guard.requests('anilist', checks)).toHaveLength(1);
  await page.getByRole('button', { name: 'Dismiss' }).focus();
  await page.keyboard.press('Escape');
  await expect(notice(page)).toHaveCount(0);
});

test('only the tab in use says it, whichever tab did the check', async ({ signIn, context, world, guard }) => {
  const held = world.hold('anilist', { match: checks });
  const first = await signIn('rider', left(PLUS));
  await behind(first);
  await open(first); // does the check, out of sight
  await held.arrived();
  const inUse = await open(await context.newPage(), '/departures.html');
  const third = await context.newPage();
  await behind(third);
  await open(third);
  held.release();
  await expect(notice(inUse)).toHaveCount(1);
  for (const page of [first, third]) {
    await page.evaluate(() => globalThis.front());
    await page.waitForTimeout(200);
    await expect(notice(page)).toHaveCount(0); // not later either
  }
  expect(guard.requests('anilist', checks)).toHaveLength(1);
});

test('no tab in use: nobody is told, and it is settled all the same', async ({ signIn, guard }) => {
  const page = await signIn('rider', left(PLUS));
  await behind(page);
  await open(page);
  await expect.poll(() => kept(page)).toBe(0);
  await page.waitForTimeout(200);
  await expect(notice(page)).toHaveCount(0);
  expect(guard.requests('anilist', checks)).toHaveLength(1);
});

// [the page, what shows it there]
for (const [path, there] of [['/pass.html', '#pending li'], [`/anime.html?id=${ID.harbor}`, '#list-ctl .unsure']])
  test(`${path.split('?')[0]} shows it itself: no notice next to it`, async ({ signIn, world }) => {
    const held = world.hold('anilist', { match: checks });
    const page = await open(await signIn('rider', left(PLUS)), path);
    await held.arrived();
    held.release();
    await expect(page.locator(there)).toContainText('Not saved: AniList still has Watching, ep 4, not episode 5.');
    await expect(notice(page)).toHaveCount(0);
  });

test('Home and Rapid rating show their own: no notice there; one for a show they don\'t list', async ({ signIn, world }) => {
  const home = await open(await signIn('rider'), '/index.html');
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: saves, times: 1 });
  await home.locator(`.ride[data-id="${ID.harbor}"] [data-plus]`).click();
  await expect(home.locator('.ride .unsure')).toBeVisible();
  await home.clock.fastForward(10_000);
  await expect(home.locator('.ride .unsure')).toContainText('Not saved');
  await expect(notice(home)).toHaveCount(0);

  const rate = await open(home, '/rate.html');
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: saves, times: 1 });
  await rate.keyboard.press('9');
  await expect(rate.locator('.rate-confirm li')).toBeVisible();
  await rate.clock.fastForward(10_000);
  await expect(rate.locator('.rate-confirm li')).toContainText('Not saved');
  await expect(notice(rate)).toHaveCount(0);

  await rate.evaluate(x => { for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, left([ID.lantern2, { status: 'PLANNING' }, null]));
  await open(rate, '/index.html');
  await expect(notice(rate)).toContainText("Not saved: it still isn't on your list.");
});

test('a name this tab has is used; an 18+ one isn\'t while 18+ is off', async ({ signIn, world, guard }) => {
  const checked = x => ({ ...x, ...Object.fromEntries(Object.keys(x).map(k => [k.replace('unconfirmed.', 'unconfirmed-checked.'), JSON.stringify({ at: NOW, until: NOW + DAY })])) });
  const page = await signIn('rider', checked(left([ID.lantern2, { status: 'PLANNING' }, null], [ID.adult, { status: 'PAUSED' }, null])));
  world.accounts.rider.entries.delete(ID.adult);
  await open(page, '/pass.html');
  await expect(page.locator('#pending')).toContainText('Second Departure'); // My pass looked the names up
  await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('unconfirmed-checked')).forEach(k => localStorage.removeItem(k)));
  await open(page);
  await expect(notice(page)).toHaveCount(2);
  await expect(page.locator('.notice')).toContainText('Paper Lantern Express: Second Departure Not saved');
  await expect(page.locator('.notice')).toContainText('A change to one of your shows Not saved');
  await expect(page.locator('body')).not.toContainText('Midnight Coach');
  expect(guard.requests('anilist', r => Array.isArray(r.variables?.ids) && !r.fields.includes('Viewer'))).toHaveLength(1); // My pass's one lookup
});

test('the account changing takes it away, even on a page kept open; another account is never told', async ({ signIn, context, world }) => {
  const page = await open(await signIn('rider', left(PLUS)), '/rate.html');
  await expect(notice(page)).toHaveCount(1);
  page.on('dialog', d => void d.dismiss()); // stays on the page, for the score on its way
  const held = world.hold('anilist', { match: saves });
  await page.keyboard.press('9');
  await held.arrived();
  const tab = await context.newPage();
  await tab.goto('/favicon.svg');
  await tab.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.other.token);
  await expect(page.locator('.rate-stopped')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  held.release();
});

test('another account signed in when the answer comes is not told', async ({ signIn, context, world }) => {
  const held = world.hold('anilist', { match: checks, times: 1 });
  const page = await open(await signIn('rider', left(PLUS)));
  await held.arrived();
  const tab = await context.newPage();
  await tab.goto('/favicon.svg');
  await tab.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.other.token);
  await expect(page.getByRole('banner').getByRole('link', { name: 'other_rider' })).toBeVisible();
  held.release();
  await settled(page);
  await page.waitForTimeout(200);
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page)).toBe(1); // still test_rider's to find out
});

test('fits a 360 px window, over the page without blocking it', async ({ signIn }) => {
  const page = await signIn('rider', left(...Array.from({ length: 12 }, (_, i) => [9530 + i, { status: 'PLANNING' }, null]), PLUS));
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, '/departures.html');
  await expect(notice(page).first()).toBeVisible();
  const box = await page.locator('.notice > div').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(box.height).toBeLessThan(400); // a long list scrolls inside it
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole('link', { name: 'Animetro home' }).click(); // the page under it works
  await expect(page).toHaveURL(/index\.html$/);
});

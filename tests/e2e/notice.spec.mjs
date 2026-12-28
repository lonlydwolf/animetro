// The notice for a change found out, without you asking, not to be saved (or that AniList has something else for): by the
// one automatic check, or by the list a page loads anyway. On a page that doesn't show it itself, in the tab in use, for
// the same account, once, and with nothing asked or sent for it.
import { test, expect, settled, NOW } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const saves = r => r.mutation;
const checks = r => !r.mutation && r.fields?.includes('Page') && r.fields.includes('Viewer');
const lists = r => !r.mutation && !!r.fields?.includes('MediaListCollection');
const HOUR = 3600_000, DAY = 24 * HOUR;
const kept = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed.')).length);
// a change an earlier visit left an hour ago, as the app keeps it, whose automatic check is due
const left = (...items) => Object.fromEntries(items.map(([media, sent, before], i) => [`animetro.unconfirmed.101.seed${i}`,
  JSON.stringify({ id: `seed${i}`, rider: 101, media, sent, before, at: NOW - HOUR, end: NOW - HOUR + 1000, until: NOW - HOUR + 7 * DAY })]));
const PLUS = [ID.harbor, { progress: 5 }, { status: 'CURRENT', progress: 4 }]; // AniList still has 4: not saved
// the same, its automatic check already used: only a list a page loads anyway can find out
const spent = (...items) => { const x = left(...items); return { ...x, ...Object.fromEntries(Object.keys(x).map(k => [k.replace('unconfirmed.', 'unconfirmed-checked.'), JSON.stringify({ at: NOW, until: NOW + DAY })])) }; };
// the same as a new change: one that was settled is forgotten for good, by its id
const again = x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k.replace('seed0', 'again'), v.replace('seed0', 'again')]));
const keep = (page, x) => page.evaluate(x => { for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, x);
const notice = page => page.locator('.notice li');
// ready to say something, too: it listens once it knows who is signed in, which can be after the page is drawn
const open = async (page, path = '/gacha.html') => { await page.goto(path); await settled(page); await expect(page.locator('.notice')).toBeAttached(); return page; };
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
  await keep(page, again(left(PLUS)));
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

// ---- found out by the list a page loads anyway ----
const total = guard => guard.requests('anilist').length;
// Opens `path` and counts what AniList is asked: once with nothing open, then with `changes` left from an earlier visit.
async function reopened({ signIn, guard }, path, changes) {
  const page = await open(await signIn('rider'), path), plain = total(guard);
  // another page first, so the changes are there before `path` loads
  await page.goto('/packs/shadow-play/favicon.svg');
  await page.evaluate(x => { sessionStorage.clear(); for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, changes);
  const before = total(guard);
  await open(page, path);
  return { page, plain, asked: () => total(guard) - before };
}
const SCORE = [9508, { score: 9 }, { score: 0 }];

test('Rapid rating reopened after an uncertain 9: its list finds 7, and the notice says so though the show is gone from it', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'), '/rate.html'), plain = total(guard);
  const show = await page.locator('.rate-card h2').innerText();
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: saves, times: 1 });
  await page.keyboard.press('9');
  await expect(page.locator('.rate-confirm li')).toBeVisible();
  expect(await kept(page)).toBe(1);
  world.accounts.rider.entries.get(9508).score = 7; // set in another app
  const before = total(guard);
  await page.reload();
  await settled(page);
  await expect(notice(page)).toHaveCount(1);
  await expect(notice(page)).toContainText(`${show} AniList has a score of 7 now, not your score of 9. It was left as it is.`);
  await expect(page.locator('.rate-card h2')).not.toHaveText(show);
  await expect(page.locator('.rate-confirm')).toHaveCount(0);
  expect(await kept(page)).toBe(0);
  await page.clock.fastForward(30_000);
  await page.waitForTimeout(200);
  expect(guard.requests('anilist', checks)).toHaveLength(0); // the list spared it
  expect(total(guard) - before).toBeLessThanOrEqual(plain);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  expect(world.accounts.rider.entries.get(9508).score).toBe(7);
  await expect(notice(page)).toHaveCount(1); // once
});

test('Rapid rating reopened after a score that never got there: the notice says so, and the show is back in line', async ({ signIn, guard }) => {
  const r = await reopened({ signIn, guard }, '/rate.html', spent(SCORE)), { page } = r;
  await expect(notice(page)).toContainText(`${await page.locator('.rate-card h2').innerText()} Not saved: AniList still has no score for it.`);
  await page.clock.fastForward(30_000);
  await page.waitForTimeout(200);
  expect(r.asked()).toBe(r.plain);
  await page.locator('.rate-card').click(); // the page under it keeps working
  await page.keyboard.press('8');
  await expect.poll(() => guard.requests('anilist', saves).length).toBe(1);
});

test('Home opened with one of its shows\' +1 not saved: the card says it from the first draw, and no notice does', async ({ signIn, guard }) => {
  const r = await reopened({ signIn, guard }, '/index.html', spent(PLUS)), { page } = r;
  await expect(page.locator(`.ride[data-id="${ID.harbor}"] .unsure`)).toHaveText('Not saved: AniList still has Watching, ep 4, not episode 5.');
  await page.clock.fastForward(30_000);
  await page.waitForTimeout(200);
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page)).toBe(0);
  expect(r.asked()).toBe(r.plain);
});

test('Home opened with one for a show that has no card there: the notice says it, by name', async ({ signIn, world, guard }) => {
  Object.assign(world.accounts.rider.entries.get(ID.harbor), { status: 'PAUSED', progress: 2 });
  const r = await reopened({ signIn, guard }, '/index.html', spent(PLUS, [ID.planned, { status: 'CURRENT', progress: 1 }, { status: 'PLANNING', progress: 0 }])), { page } = r;
  await expect(notice(page)).toHaveCount(2);
  await expect(page.locator('.notice')).toContainText('Harbor of Small Gods AniList has Paused, ep 2 now, not your episode 5.');
  await expect(page.locator('.notice')).toContainText('A Kettle for the Conductor Not saved: AniList still has Planning');
  await page.clock.fastForward(30_000);
  await page.waitForTimeout(200);
  expect(r.asked()).toBe(r.plain);
  expect(guard.requests('anilist', saves)).toHaveLength(0);
});

test('Home asking again after you were away: a show still there says it on its card, one that left says it in the notice', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'), '/index.html');
  // changes another tab left, that this page's next look at the lists finds out about; their automatic check is used
  await keep(page, spent(PLUS, [ID.last, { progress: 12 }, { status: 'CURRENT', progress: 11 }]));
  world.accounts.rider.entries.get(ID.last).status = 'PAUSED';
  const before = total(guard);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.clock.fastForward(61_000);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(notice(page)).toHaveText(['One Stop Before Dawn Not saved: AniList has Paused, ep 11, not episode 12. Review show']);
  await expect(page.locator(`.ride[data-id="${ID.harbor}"] .unsure`)).toContainText('Not saved: AniList still has Watching, ep 4');
  await expect(page.locator(`.ride[data-id="${ID.last}"]`)).toHaveCount(0);
  expect(total(guard) - before).toBe(1);
});

for (const [path, change, save] of [['/index.html', [ID.planned, { status: 'PLANNING' }, null], () => {}], ['/rate.html', SCORE, w => { w.accounts.rider.entries.get(9508).score = 9; }]]) {
  test(`${path} finds it was saved after all: nothing is said`, async ({ signIn, world, guard }) => {
    save(world);
    const { page } = await reopened({ signIn, guard }, path, left(change));
    await expect.poll(() => kept(page)).toBe(0);
    await page.waitForTimeout(200);
    await expect(notice(page)).toHaveCount(0);
  });

  test(`${path} can't read its list: nothing is said, and the change stays open`, async ({ signIn, world, guard }) => {
    const page = await signIn('rider', left(change));
    world.fail('anilist', { status: 500, match: r => !r.mutation && !!r.fields?.includes('Viewer') });
    await page.goto(path);
    // the page gave up on its one read (AniList's 500 is not asked again), and nothing else was asked that could find out
    await expect(page.locator('#page .empty')).toHaveText('AniList returned an empty response.');
    expect(guard.requests('anilist', r => !r.mutation)).toHaveLength(1);
    await expect(notice(page)).toHaveCount(0);
    expect(await kept(page)).toBe(1);
  });
}

// The answer to a question about your list has reached the page: gql() keeps it in the tab's cache right before it hands
// it on, and Rapid rating decides then, with nothing awaited in between, whether it settles anything.
const answered = page => page.evaluate(() => Object.keys(sessionStorage).some(k => k.startsWith('animetro.q.p.') && sessionStorage.getItem(k).includes('"list":')));
test('the account changing while Rapid rating\'s list is on its way: neither account is told, and the change stays open', async ({ signIn, context, world }) => {
  world.accounts.rider.entries.get(9508).score = 7;
  const page = await signIn('rider', spent(SCORE));
  const held = world.hold('anilist', { match: lists, times: 1 });
  await page.goto('/rate.html');
  await held.arrived();
  // session.ts starts the page over once it hears of the new login: this one stays, so that it is the one the list comes to
  await page.evaluate(() => addEventListener('beforeunload', e => e.preventDefault()));
  page.on('dialog', d => void d.dismiss());
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.other.token);
  // and only once it knows (WebKit can take a while to show one page what another stored)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('animetro.token'))).toBe(world.accounts.other.token);
  expect(await answered(page)).toBe(false);
  held.release();
  await expect.poll(() => answered(page)).toBe(true);
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page)).toBe(1);
});

test('two tabs: the one in use says what the other\'s list found out', async ({ signIn, context, world, guard }) => {
  world.accounts.rider.entries.get(9508).score = 7;
  const inUse = await open(await signIn('rider'), '/departures.html');
  await keep(inUse, spent(SCORE));
  const rate = await context.newPage();
  await behind(rate);
  await open(rate, '/rate.html');
  await expect(notice(inUse)).toContainText('AniList has a score of 7 now, not your score of 9.');
  await expect(notice(rate)).toHaveCount(0);
  expect(guard.requests('anilist', checks)).toHaveLength(0);
});

// The automatic check and the page's own list can be on their way together: whichever answers first, it's said once.
// Both wait until both are on their way: a list that answers before the check has left settles the change, and spares it.
for (const [first, sooner, later] of [['the list', lists, checks], ['the check', checks, lists]]) {
  const both = world => [sooner, later].map(match => world.hold('anilist', { match, times: 1 }));
  test(`Rapid rating, ${first} answering first: one notice, at most one check`, async ({ signIn, world, guard }) => {
    world.accounts.rider.entries.get(9508).score = 7;
    const page = await signIn('rider', left(SCORE)), [one, other] = both(world);
    await page.goto('/rate.html');
    await Promise.all([one.arrived(), other.arrived()]);
    one.release();
    await expect(notice(page)).toHaveCount(1);
    other.release();
    await settled(page);
    await page.waitForTimeout(200);
    await expect(notice(page)).toHaveText([/AniList has a score of 7 now, not your score of 9\./]);
    expect(guard.requests('anilist', checks)).toHaveLength(1);
  });

  test(`Home, ${first} answering first: the card says it, no notice does`, async ({ signIn, world, guard }) => {
    const page = await signIn('rider', left(PLUS)), [one, other] = both(world);
    await page.goto('/index.html');
    await Promise.all([one.arrived(), other.arrived()]);
    one.release();
    await expect.poll(() => kept(page)).toBe(0);
    other.release();
    await expect(page.locator(`.ride[data-id="${ID.harbor}"] .unsure`)).toHaveText('Not saved: AniList still has Watching, ep 4, not episode 5.');
    await settled(page);
    await page.waitForTimeout(200);
    await expect(notice(page)).toHaveCount(0);
    expect(guard.requests('anilist', checks)).toHaveLength(1);
  });
}

test('a line with an uncertain + Planning: a score found out about for the same show is the notice\'s, not the line\'s', async ({ signIn, context, world }) => {
  const id = 9508, list = world.accounts.rider.entries, entry = list.get(id);
  list.delete(id); // not on the list when the line loads, so it offers Check list
  const page = await open(await signIn('rider', spent([id, { status: 'PLANNING' }, null], SCORE)), `/line.html?id=${id}`);
  await expect(page.locator('#stops').getByRole('button', { name: 'Check list' })).toBeVisible();
  list.set(id, { ...entry, score: 7 }); // added and scored on another device
  const rate = await context.newPage();
  await behind(rate);
  await open(rate, '/rate.html'); // reads scores only
  await expect(notice(page)).toContainText('AniList has a score of 7 now, not your score of 9.');
  await expect(page.locator('#stops').getByRole('button', { name: 'Check list' })).toBeVisible(); // still to find out
  await expect(page.locator('body')).not.toContainText("AniList didn't say what it is on your list");
  expect(await kept(page)).toBe(1);
});

test('what you asked for is never a notice: Check list, and the look at your list before a save', async ({ signIn, world, guard }) => {
  const page = await signIn('rider', spent(PLUS, SCORE));
  await open(page, `/anime.html?id=${ID.harbor}`);
  world.accounts.rider.entries.get(ID.harbor).progress = 3;
  await page.locator('#list-ctl').getByRole('button', { name: /Check list/ }).click();
  await expect(page.locator('#list-ctl')).toContainText('ep 3');
  expect(await kept(page)).toBe(1);
  await open(page, '/pass.html');
  world.accounts.rider.entries.get(9508).score = 7;
  await page.locator('#pending').getByRole('button', { name: /Check/ }).first().click();
  await expect.poll(() => kept(page)).toBe(0);
  await page.waitForTimeout(200);
  await expect(notice(page)).toHaveCount(0);

  // a +1 reads the list first, which finds out about another change to that show too
  await open(page, '/index.html');
  await keep(page, again(spent(PLUS)));
  const looks = guard.requests('anilist', checks).length;
  await page.locator(`.ride[data-id="${ID.harbor}"] [data-plus]`).click();
  await expect.poll(() => kept(page)).toBe(0);
  await page.waitForTimeout(200);
  expect(guard.requests('anilist', checks).length).toBeGreaterThan(looks);
  await expect(notice(page)).toHaveCount(0);
});

test('an 18+ show Home\'s own lists found out about is not named while 18+ is off', async ({ signIn, world, guard }) => {
  Object.assign(world.accounts.rider.entries.get(ID.adult), { status: 'CURRENT', progress: 1 });
  const { page } = await reopened({ signIn, guard }, '/index.html', left([ID.adult, { progress: 2 }, { status: 'CURRENT', progress: 1 }]));
  await expect(notice(page)).toContainText('A change to one of your shows Not saved: AniList still has Watching, ep 1, not episode 2.');
  await expect(page.locator('body')).not.toContainText('Midnight Coach');
});

test('a name this tab has is used; an 18+ one isn\'t while 18+ is off', async ({ signIn, world, guard }) => {
  const page = await signIn('rider', spent([ID.lantern2, { status: 'PLANNING' }, null], [ID.adult, { status: 'PAUSED' }, null]));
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

test('18+ switched off in another tab: a title already showing goes, and focus stays', async ({ signIn, context, world }) => {
  Object.assign(world.accounts.rider.entries.get(ID.adult), { status: 'PLANNING', progress: 0 });
  const page = await open(await signIn('rider', { ...spent([ID.adult, { status: 'CURRENT', progress: 1 }, { status: 'PLANNING', progress: 0 }]), 'animetro.adult': '1' }), '/index.html');
  await expect(notice(page)).toContainText('Midnight Coach Not saved');
  await page.getByRole('button', { name: 'Dismiss' }).focus();
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(() => localStorage.removeItem('animetro.adult'));
  await expect(notice(page)).toContainText('A change to one of your shows Not saved');
  await expect(page.locator('.notice')).not.toContainText('Midnight Coach');
  await expect(page.getByRole('button', { name: 'Dismiss' })).toBeFocused();
});

test('the account changing takes it away, even on a page kept open; another account is never told', async ({ signIn, context, world }) => {
  const page = await open(await signIn('rider', left(PLUS)), '/rate.html');
  await expect(notice(page)).toHaveCount(1);
  page.on('dialog', d => void d.dismiss()); // stays on the page, for the score on its way
  const held = world.hold('anilist', { match: saves });
  await page.keyboard.press('9');
  await held.arrived();
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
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
  await tab.goto('/packs/shadow-play/favicon.svg');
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

// What a rider sees of the list changes AniList never confirmed: My pass's Pending changes, and the cards and buttons of
// the pages that made them. Finding out only ever reads the list: no test here may see a save it didn't make itself.
import { test, expect, settled, deaf, NOW } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const saves = r => r.mutation;
// a fresh, account-checked read of some of your entries: Check list, the check before a save, the automatic check
const checks = r => !r.mutation && r.fields?.includes('Page') && r.fields.includes('Viewer');
// the public lookup of what shows are called, by id
const names = r => !r.mutation && r.fields?.includes('Page') && !r.fields.includes('Viewer') && Array.isArray(r.variables?.ids);
const FAILED = { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}' };
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, SETTLE = 10_000;
const kept = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed.')).map(k => JSON.parse(localStorage.getItem(k))));
// changes an earlier visit left, `ago` ms old, as the app keeps them; their one automatic check is used unless auto: true
function left(items, rider = 101) {
  const out = {};
  items.forEach(({ media, sent, before = null, ago = HOUR, auto = false }, i) => {
    const id = `seed${i}`, at = NOW - ago, until = at + 7 * DAY;
    out[`animetro.unconfirmed.${rider}.${id}`] = JSON.stringify({ id, rider, media, sent, before, at, end: at + 1000, until });
    if (!auto) out[`animetro.unconfirmed-checked.${rider}.${id}`] = JSON.stringify({ at: at + SETTLE, until });
  });
  return out;
}
const PLUS = { media: ID.harbor, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } };
const LAST = { media: ID.last, sent: { status: 'COMPLETED', progress: 12 }, before: { status: 'CURRENT', progress: 11 } };
const ADD = { media: ID.lantern2, sent: { status: 'PLANNING' } };
const SCORE = { media: 9508, sent: { score: 9 }, before: { score: 0 } };
const pass = async page => { await page.goto('/pass.html'); await settled(page); return page; };
const section = page => page.getByRole('region', { name: /^Pending changes/ });
const row = (page, id) => section(page).locator('li').filter({ has: page.locator(`a[href="anime.html?id=${id}"]`) });
const said = page => section(page).getByRole('status');
const signInElsewhere = async (context, token) => {
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(t => localStorage.setItem('animetro.token', t), token);
  return tab;
};

test.describe('My pass', () => {
  test('nothing unconfirmed: no section, and nothing asked for it', async ({ signIn, guard }) => {
    const page = await signIn('rider'), sent = [];
    // a check or a lookup of names as it leaves (both are for shows by id): the guard notes it once it's answered
    page.on('request', r => { if (r.method() === 'POST' && r.postData()?.includes('"ids":')) sent.push(r.postData()); });
    await pass(page);
    await page.clock.fastForward(SETTLE); // when it would check one by itself
    await page.waitForTimeout(200);
    await expect(page.locator('#pending')).toBeHidden();
    expect(sent).toEqual([]);
    expect(guard.requests('anilist', checks)).toHaveLength(0);
    expect(guard.requests('anilist', names)).toHaveLength(0);
  });

  test('Check all asks once, says what became of each, and changes nothing', async ({ signIn, world, guard }) => {
    const list = world.accounts.rider.entries;
    const page = await pass(await signIn('rider', left([PLUS, LAST, ADD, SCORE, { media: ID.paused, sent: { status: 'CURRENT' }, before: { status: 'PAUSED', progress: 9 } }])));
    await expect(section(page).getByRole('heading')).toHaveText('Pending changes 5');
    await expect(row(page, ID.harbor)).toContainText('Harbor of Small Gods');
    await expect(row(page, ID.harbor)).toContainText('You set episode 5 (was Watching, ep 4) · 1 h ago');
    await expect(row(page, ID.last)).toContainText('You set Completed, ep 12 (was Watching, ep 11)');
    await expect(row(page, ID.lantern2)).toContainText('Paper Lantern Express: Second Departure');
    await expect(row(page, ID.lantern2)).toContainText('You added it to Planning');
    await expect(row(page, 9508)).toContainText('You gave it 9 out of 10');
    await expect(row(page, ID.paused)).toContainText('You set Watching (was Paused, ep 9)');
    expect(guard.requests('anilist', names).map(r => r.variables.ids.toSorted())).toEqual([[ID.lantern2, ID.paused, 9508].toSorted()]); // only the ones the page has no name for, together
    expect(guard.requests('anilist', checks)).toHaveLength(0); // opening the page checks nothing

    list.get(ID.harbor).progress = 5; // saved
    list.get(9508).score = 9; // saved
    list.get(ID.paused).status = 'DROPPED'; // changed on another device since
    await section(page).getByRole('button', { name: 'Check all' }).click();
    await expect(row(page, ID.harbor)).toContainText('Saved: AniList has Watching, ep 5.');
    await expect(row(page, ID.last)).toContainText('Not saved: AniList still has Watching, ep 11, not Completed, ep 12.');
    await expect(row(page, ID.lantern2)).toContainText("Not saved: it still isn't on your list.");
    await expect(row(page, 9508)).toContainText('Saved: AniList has a score of 9 out of 10.');
    await expect(row(page, ID.paused)).toContainText(/AniList has Dropped, ep \d+ now, not your Watching\. It was left as it is\./);
    await expect(said(page)).toHaveText("Checked: 2 were saved, 2 weren't saved, 1 is something else on AniList now.");
    expect(guard.requests('anilist', checks)).toHaveLength(1);
    expect(guard.requests('anilist', saves)).toHaveLength(0);
    expect(list.get(ID.paused).status).toBe('DROPPED');
    expect(await kept(page)).toEqual([]);
    await expect(page.locator(`.journey[data-id="${ID.harbor}"]`)).toContainText('Episode 5 of 12'); // the card below knows too
    expect(guard.requests('anilist', names)).toHaveLength(1);

    await section(page).getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('#pending')).toBeHidden();
    await pass(page);
    await expect(page.locator('#pending')).toBeHidden(); // nothing of what was found out is kept
  });

  test('one change checked by keyboard: the others stay, and focus goes on to the next', async ({ signIn, guard }) => {
    const page = await pass(await signIn('rider', left([PLUS, LAST])));
    const check = row(page, ID.harbor).getByRole('button', { name: 'Check list for Harbor of Small Gods' });
    await check.focus();
    await page.keyboard.press('Enter');
    await expect(row(page, ID.harbor)).toContainText('Not saved: AniList still has Watching, ep 4, not episode 5.');
    await expect(said(page)).toHaveText('Harbor of Small Gods: Not saved: AniList still has Watching, ep 4, not episode 5.');
    await expect(row(page, ID.last).getByRole('button')).toBeFocused();
    await expect(section(page).getByRole('heading')).toHaveText('Pending changes 1');
    expect(guard.requests('anilist', checks).map(r => r.variables.ids)).toEqual([[ID.harbor]]);
    expect((await kept(page)).map(c => c.media)).toEqual([ID.last]);
  });

  // the name of a show the page doesn't know yet arrives between the mouse button going down and coming up. In a narrow
  // window the button is below the name, and this one takes several lines
  for (const [what, button] of [['Check list', page => row(page, 9508).getByRole('button')], ['Check all', page => section(page).getByRole('button', { name: 'Check all' })]]) {
    test(`a click on ${what} counts when the show's name arrives during it`, async ({ signIn, world, guard }) => {
      const name = 'The Long Way Round to the Last Station on the Harbor Line, and Back Again Before the Morning Train';
      world.shows.get(9508).title.english = name;
      const held = world.hold('anilist', { match: names });
      const tab = await signIn('rider', left([SCORE]));
      await tab.setViewportSize({ width: 360, height: 800 });
      const page = await pass(tab), link = row(page, 9508).getByRole('link');
      await expect(link).toHaveText('Show 9508');
      await button(page).hover();
      await page.mouse.down();
      const answer = page.waitForResponse(async r => (await r.text().catch(() => '')).includes(name));
      held.release();
      await (await answer).finished();
      await page.evaluate(() => new Promise(done => { setTimeout(done, 200); })); // the page has read it by now
      await page.mouse.up();
      await expect(row(page, 9508)).toContainText(/saved/i);
      await expect(link).toHaveText(name);
      expect(guard.requests('anilist', checks)).toHaveLength(1);
      expect(guard.requests('anilist', saves)).toHaveLength(0);
    });
  }

  // a press that is canceled, as by a touch that turns into a scroll (made-up events here), and a second one, with the
  // mouse, before the first one's 300 ms are over
  for (const when of ['during the first press', 'between the two', 'during the second press']) {
    test(`a click on Check list right after a canceled press counts when the show's name arrives ${when}`, async ({ signIn, world, guard }) => {
      const name = 'The Long Way Round to the Last Station on the Harbor Line, and Back Again Before the Morning Train';
      world.shows.get(9508).title.english = name;
      const held = world.hold('anilist', { match: names });
      const tab = await signIn('rider', left([SCORE]));
      await tab.setViewportSize({ width: 360, height: 800 });
      const page = await pass(tab), link = row(page, 9508).getByRole('link'), button = row(page, 9508).getByRole('button');
      await expect(link).toHaveText('Show 9508');
      await page.clock.pauseAt(NOW + MIN); // from here only the test moves the time on
      const arrives = async () => {
        const answer = page.waitForResponse(async r => (await r.text().catch(() => '')).includes(name));
        held.release();
        await (await answer).finished();
        await page.clock.runFor(100);
        await page.waitForTimeout(200); // the page has read it by now
      };
      await button.hover();
      await button.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 7 });
      if (when === 'during the first press') await arrives();
      await button.dispatchEvent('pointercancel', { pointerType: 'touch', pointerId: 7 });
      if (when === 'between the two') await arrives();
      else await page.clock.runFor(100);
      await expect(link).toHaveText('Show 9508');
      await page.mouse.down();
      if (when === 'during the second press') await arrives();
      await page.clock.runFor(400); // the first press's 300 ms are over, the second one goes on
      await expect.soft(link).toHaveText('Show 9508');
      await page.mouse.up();
      await page.clock.resume();
      await expect(row(page, 9508)).toContainText(/saved/i);
      await expect(link).toHaveText(name);
      expect(guard.requests('anilist', checks)).toHaveLength(1);
    });
  }

  test('a name that arrives during a press that ends elsewhere still comes', async ({ signIn, world, guard }) => {
    const held = world.hold('anilist', { match: names });
    const page = await pass(await signIn('rider', left([SCORE])));
    await row(page, 9508).getByRole('button').hover();
    await page.mouse.down();
    held.release();
    await page.mouse.move(1, 1);
    await page.mouse.up();
    const name = world.shows.get(9508).title.english;
    await expect(row(page, 9508).getByRole('link')).toHaveText(name);
    await expect(row(page, 9508).getByRole('button')).toHaveAccessibleName(`Check list for ${name}`);
    expect(guard.requests('anilist', checks)).toHaveLength(0);
  });

  test('a check that gets no answer leaves the change as it was, and can be asked again', async ({ signIn, world, guard }) => {
    const page = await pass(await signIn('rider', left([PLUS])));
    world.fail('anilist', { ...FAILED, match: checks, times: 1 });
    const all = section(page).getByRole('button', { name: 'Check all' });
    await all.click();
    await expect(said(page)).toHaveText("Still couldn't be checked, so it may or may not be saved. Try again in a moment.");
    await expect(section(page).getByRole('heading')).toHaveText('Pending changes 1');
    expect(await kept(page)).toHaveLength(1);
    await all.click();
    await expect(row(page, ID.harbor)).toContainText('Not saved');
    expect(guard.requests('anilist', checks)).toHaveLength(2);
    expect(guard.requests('anilist', saves)).toHaveLength(0);
  });

  test('more than one request\'s worth, one of them unanswered: what was learned shows, the rest stays', async ({ signIn, world, guard }) => {
    const many = Array.from({ length: 60 }, (_, i) => ({ media: 9530 + i, sent: { status: 'PLANNING' }, ago: HOUR - i * 1000 }));
    for (const { media } of many) world.accounts.rider.entries.delete(media);
    const page = await pass(await signIn('rider', left(many)));
    await expect(section(page).getByRole('heading')).toHaveText('Pending changes 60');
    await expect.poll(() => guard.requests('anilist', names).map(r => r.variables.ids.length)).toEqual([50, 10]); // the second leaves once the first is answered
    world.fail('anilist', { ...FAILED, match: checks, times: 1 }); // the first 50
    await section(page).getByRole('button', { name: 'Check all' }).click();
    await expect(said(page)).toHaveText("Checked: 10 weren't saved. 50 still couldn't be checked, so they may or may not be saved. Try again in a moment.");
    await expect(section(page).getByRole('heading')).toHaveText('Pending changes 50');
    expect(guard.requests('anilist', checks).map(r => r.variables.ids.length)).toEqual([50, 10]);
    expect(await kept(page)).toHaveLength(50);
  });

  test('AniList asking for a pause: it says so, then goes on by itself', async ({ signIn, world, guard }) => {
    const page = await pass(await signIn('rider', left([PLUS])));
    world.rateLimit('anilist', { match: checks, seconds: 30 });
    await section(page).getByRole('button', { name: 'Check all' }).click();
    await expect(said(page)).toHaveText(/AniList asked for a pause\. Your list is checked in \d+ s\./);
    await expect(section(page).getByRole('button', { name: 'Checking…' })).toHaveAttribute('aria-disabled', 'true');
    await page.clock.fastForward(66_000);
    await expect(row(page, ID.harbor)).toContainText('Not saved');
    expect(guard.requests('anilist', checks)).toHaveLength(2);
  });

  test('a save on its way in another tab is not listed; it is once its answer is lost, without a reload', async ({ signIn, context, world }) => {
    const home = await signIn('rider');
    await home.goto('/index.html');
    await settled(home);
    const page = await pass(await context.newPage());
    const held = world.hold('anilist', { match: saves, times: 1 });
    world.lose('anilist', { match: saves, times: 1 });
    await home.locator(`.ride[data-id="${ID.harbor}"] [data-plus]`).click();
    await held.arrived();
    await expect.poll(() => kept(page)).toHaveLength(1);
    await expect(page.locator('#pending')).toBeHidden();
    held.release();
    await expect(row(page, ID.harbor)).toContainText('You set episode 5 (was Watching, ep 4) · just now');
    await expect(page.locator(`.journey[data-id="${ID.harbor}"]`)).toContainText('Episode 5 may or may not be saved.');
    expect(world.writes).toHaveLength(1);
  });

  test('a tab closed mid-save: listed, and can be checked once the save must be over', async ({ signIn, context, world, guard }) => {
    const home = await signIn('rider');
    await home.goto('/index.html');
    await settled(home);
    const page = await pass(await context.newPage());
    world.hold('anilist', { match: saves, before: true, times: 1 }); // never gets there
    await home.locator(`.ride[data-id="${ID.harbor}"] [data-plus]`).click();
    await expect.poll(() => kept(page)).toHaveLength(1);
    await home.close({ runBeforeUnload: false });
    await expect(async () => { // it looks every SETTLE; WebKit lets go of a closed page's lock a moment later
      await page.clock.fastForward(SETTLE);
      await expect(row(page, ID.harbor)).toContainText("AniList's answer never came. It can be checked in a minute or two.", { timeout: 700 });
    }).toPass();
    await expect(section(page).getByRole('button')).toHaveCount(0);
    const before = guard.requests('anilist', checks).length;
    await page.clock.fastForward(2 * MIN);
    await expect(row(page, ID.harbor)).toContainText('Not saved: AniList still has Watching, ep 4'); // its one automatic check
    expect(guard.requests('anilist', checks).length - before).toBe(1);
    expect(world.writes).toEqual([]);
  });

  test('two tabs: the one automatic check tells both what became of the change', async ({ signIn, context, world, guard }) => {
    world.accounts.rider.entries.get(ID.harbor).progress = 5;
    const held = world.hold('anilist', { match: checks, times: 1 });
    const page = await pass(await signIn('rider', left([{ ...PLUS, auto: true }])));
    await held.arrived(); // due at once: it was an hour old
    const other = await pass(await context.newPage());
    await expect(row(other, ID.harbor)).toBeVisible();
    held.release();
    for (const p of [page, other]) await expect(row(p, ID.harbor)).toContainText('Saved: AniList has Watching, ep 5.');
    await page.clock.fastForward(DAY);
    await other.clock.fastForward(DAY);
    expect(guard.requests('anilist', checks)).toHaveLength(1);
    expect(guard.requests('anilist', saves)).toHaveLength(0);
  });

  test('another account signs in during a check: nothing of the first one is shown or lost', async ({ signIn, context, world, guard }) => {
    const page = await pass(await signIn('rider', left([PLUS, ADD])));
    const held = world.hold('anilist', { match: checks, times: 1 });
    await section(page).getByRole('button', { name: 'Check all' }).click();
    await held.arrived();
    const tab = await signInElsewhere(context, world.accounts.other.token);
    held.release();
    await expect(page.getByRole('banner').getByRole('link', { name: 'other_rider' })).toBeVisible();
    await settled(page);
    await expect(page.locator('#pending')).toBeHidden();
    expect((await kept(page)).map(c => c.rider)).toEqual([101, 101]); // still test_rider's to find out
    await page.clock.fastForward(HOUR);
    expect(guard.requests('anilist', checks)).toHaveLength(1);
    await tab.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.rider.token);
    await expect(section(page).getByRole('heading')).toHaveText('Pending changes 2');
  });

  test('a login that expires during a check signs out and keeps the changes for that account', async ({ signIn, world }) => {
    const page = await pass(await signIn('rider', left([PLUS])));
    world.expired.add(world.accounts.rider.token);
    await section(page).getByRole('button', { name: 'Check all' }).click();
    await expect(page.getByRole('heading', { name: 'Get your pass' })).toBeVisible();
    await expect(page.locator('#pending')).toHaveCount(0);
    expect((await kept(page)).map(c => c.rider)).toEqual([101]);
  });

  test('a change that reaches its 7 days while the page is open says it was forgotten', async ({ signIn, guard }) => {
    const page = await pass(await signIn('rider', left([{ ...PLUS, ago: 7 * DAY - 5 * MIN }])));
    await expect(row(page, ID.harbor)).toContainText('days ago');
    await page.clock.fastForward(5 * MIN);
    await expect(row(page, ID.harbor)).toContainText('Forgotten after 7 days without an answer.');
    await expect(row(page, ID.harbor).getByRole('button')).toHaveCount(0);
    expect(await kept(page)).toEqual([]);
    expect(guard.requests('anilist', checks)).toHaveLength(0);
  });

  test('a lookup of names that fails: the row links to the show by its number, and it isn\'t asked again', async ({ signIn, world, guard }) => {
    world.fail('anilist', { ...FAILED, match: names });
    const page = await pass(await signIn('rider', left([ADD, PLUS])));
    await expect(row(page, ID.lantern2).getByRole('link')).toHaveText(`Show ${ID.lantern2}`);
    await expect(row(page, ID.harbor).getByRole('link')).toHaveText('Harbor of Small Gods');
    await page.clock.fastForward(66_000);
    await section(page).getByRole('button', { name: 'Check all' }).click();
    await expect(row(page, ID.lantern2)).toContainText("Not saved: it still isn't on your list.");
    expect(guard.requests('anilist', names)).toHaveLength(1);
  });

  test('an 18+ show isn\'t named while 18+ is off, and is while it\'s on', async ({ signIn }) => {
    const seed = left([{ media: ID.adult, sent: { status: 'PLANNING' } }]);
    const page = await pass(await signIn('rider', seed));
    await expect(row(page, ID.adult).getByRole('link')).toHaveText('An 18+ show');
    await expect(page.locator('main')).not.toContainText('Midnight Coach');
    await page.evaluate(() => localStorage.setItem('animetro.adult', '1'));
    await pass(page);
    await expect(row(page, ID.adult).getByRole('link')).toHaveText('Midnight Coach');
  });

  test('fits a 360 px window, before and after a check', async ({ signIn, world }) => {
    const page = await signIn('rider', left([PLUS, LAST, ADD, SCORE]));
    await page.setViewportSize({ width: 360, height: 740 });
    await pass(page);
    const fits = async () => expect(await section(page).evaluate(el => [...el.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > innerWidth + 0.5).map(x => x.outerHTML.slice(0, 80)))).toEqual([]);
    await expect(row(page, ID.lantern2)).toContainText('Second Departure');
    await fits();
    world.accounts.rider.entries.get(ID.harbor).progress = 7;
    await section(page).getByRole('button', { name: 'Check all' }).click();
    await expect(row(page, ID.harbor)).toContainText('AniList has Watching, ep 7 now, not your episode 5.');
    await fits();
  });

  test('+1 on a card whose answer is lost: the card offers Check list, and both places say what it found', async ({ signIn, world, guard }) => {
    const page = await pass(await signIn('rider'));
    world.lose('anilist', { match: saves, times: 1 });
    const card = page.locator(`.journey[data-id="${ID.harbor}"]`);
    await card.getByRole('button', { name: '+1' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.toast')).toHaveText("AniList didn't confirm episode 5, so it may or may not be saved. Check list to see; nothing is sent again by itself.");
    await expect(card).toContainText('Episode 5 may or may not be saved.');
    await expect(card.getByRole('button')).toHaveText('↻ Check list');
    await expect(card.getByRole('button')).toBeFocused();
    await expect(row(page, ID.harbor)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(card).toContainText('Episode 5 of 12');
    await expect(card.getByRole('button')).toHaveText('+1');
    await expect(row(page, ID.harbor)).toContainText('Saved: AniList has Watching, ep 5.');
    expect(world.writes).toHaveLength(1);
    expect(guard.requests('anilist', saves)).toHaveLength(1);
  });
});

test.describe('Home', () => {
  const card = page => page.locator(`.ride[data-id="${ID.harbor}"]`);
  const home = async page => { await page.goto('/index.html'); await settled(page); return page; };

  test('a +1 that never got there: Check list says so and gives +1 back', async ({ signIn, world, guard }) => {
    const page = await home(await signIn('rider'));
    world.fail('anilist', { ...FAILED, match: saves, times: 1 });
    await card(page).locator('[data-plus]').click();
    await expect(card(page)).toContainText('Episode 5 may or may not be saved.');
    await expect(card(page).locator('[data-plus]')).toHaveCount(0);
    await card(page).getByRole('button', { name: 'Check list' }).click();
    await expect(card(page)).toContainText('Not saved: AniList still has Watching, ep 4, not episode 5.');
    expect(guard.requests('anilist', saves)).toHaveLength(1);
    await card(page).locator('[data-plus]').click(); // the rider's own choice to send it again
    await expect(page.getByText('Episode 5 logged')).toBeVisible();
    await expect(card(page)).not.toContainText('Not saved');
    expect(world.writes).toHaveLength(1);
  });

  test('a refused +1 is not uncertain: it says why, and +1 stays', async ({ signIn, world }) => {
    const page = await home(await signIn('rider'));
    world.fail('anilist', { status: 400, body: '{"errors":[{"message":"Validation error.","status":400}],"data":null}', match: saves, times: 1 });
    await card(page).locator('[data-plus]').click();
    await expect(page.getByText("AniList didn't save that: Validation error. Nothing was changed.")).toBeVisible();
    await expect(card(page).locator('[data-plus]')).toBeEnabled();
    expect(await kept(page)).toEqual([]);
  });

  test('left alone, the one automatic check settles it on the card', async ({ signIn, world, guard }) => {
    const page = await home(await signIn('rider'));
    world.lose('anilist', { match: saves, times: 1 });
    await card(page).locator('[data-plus]').click();
    await expect(card(page)).toContainText('Episode 5 may or may not be saved.');
    const before = guard.requests('anilist', checks).length;
    await page.clock.fastForward(SETTLE);
    await expect(card(page)).toContainText('Ep 5 / 12');
    await expect(card(page).locator('[data-plus]')).toBeVisible();
    expect(guard.requests('anilist', checks).length - before).toBe(1);
    expect(guard.requests('anilist', saves)).toHaveLength(1);
  });

  test('a check that can\'t be answered keeps Check list', async ({ signIn, world }) => {
    const page = await home(await signIn('rider'));
    world.lose('anilist', { match: saves, times: 1 });
    await card(page).locator('[data-plus]').click();
    const again = card(page).getByRole('button', { name: 'Check list' });
    await expect(again).toBeVisible();
    world.fail('anilist', { ...FAILED, match: checks, times: 1 });
    await again.click();
    await expect(page.locator('.toast')).toContainText("Still couldn't check your list, so it may or may not be saved.");
    await expect(again).toBeEnabled();
    expect(await kept(page)).toHaveLength(1);
  });
});

test('a show\'s page: a lost status change locks the controls until Check list finds out, and shows what is there instead', async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  await page.goto(`/anime.html?id=${ID.harbor}`);
  await settled(page);
  const status = page.getByRole('combobox', { name: 'List status' });
  world.lose('anilist', { match: saves, times: 1 });
  await status.selectOption('COMPLETED');
  await expect(page.locator('#list-ctl')).toContainText('Completed, ep 12 may or may not be saved.');
  await expect(status).toBeDisabled();
  await expect(page.locator('#plus')).toHaveCount(0);
  await page.reload();
  await settled(page);
  await expect(page.locator('#list-ctl')).toContainText('Completed, ep 12 may or may not be saved.');
  world.accounts.rider.entries.get(ID.harbor).status = 'DROPPED'; // meanwhile, on another device
  world.accounts.rider.entries.get(ID.harbor).progress = 8;
  await page.locator('#check').click();
  await expect(page.locator('#list-ctl')).toContainText('AniList has Dropped, ep 8 now, not your Completed, ep 12. It was left as it is.');
  await expect(status).toBeEnabled();
  await expect(status).toHaveValue('DROPPED');
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('a line: a + Planning that may not have got there is still Check list after a reload, until it is found out', async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  const line = async () => { await page.goto(`/line.html?id=${ID.lantern}`); await settled(page); };
  const stop = page.locator('.stop').filter({ has: page.locator(`a[href="anime.html?id=${ID.lantern2}"]`) });
  await line();
  world.fail('anilist', { ...FAILED, match: saves, times: 1 });
  await stop.locator(`[data-plan="${ID.lantern2}"]`).click();
  await expect(stop.getByRole('button', { name: 'Check list' })).toBeVisible();
  await line();
  await expect(stop.getByRole('button', { name: 'Check list' })).toBeVisible();
  await expect(stop.locator('[data-plan]')).toHaveCount(0);
  await page.clock.fastForward(SETTLE); // its automatic check
  await expect(stop.locator('[data-plan]')).toBeVisible();
  expect(await kept(page)).toEqual([]);
  expect(world.writes).toEqual([]);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

// The automatic check is on its way when you ask too: it finds out, then your own read gets no answer. What was found out
// isn't kept anywhere else, so the page has to show it.
test.describe('an automatic check that answers while the page\'s own is waiting, which then gets no answer', () => {
  const AUTO = { ...PLUS, auto: true };
  const both = async (world, ask) => {
    const held = world.hold('anilist', { match: checks, times: 1 });
    return async go => {
      await go();
      await held.arrived();
      await ask();
      world.fail('anilist', { ...FAILED, match: checks, times: 1 });
      held.release();
    };
  };
  const asked = guard => [guard.requests('anilist', checks).length, guard.requests('anilist', saves).length];

  test('Home: the card says it', async ({ signIn, world, guard }) => {
    const page = await signIn('rider'), card = page.locator(`.ride[data-id="${ID.harbor}"]`);
    await page.goto('/index.html');
    await settled(page);
    world.fail('anilist', { ...FAILED, match: saves, times: 1 });
    await card.locator('[data-plus]').click();
    await expect(card.locator('[data-check]')).toBeVisible();
    const before = guard.requests('anilist', checks).length; // the look before the save
    await (await both(world, () => card.locator('[data-check]').click()))(() => page.clock.fastForward(SETTLE));
    await expect(card.locator('.unsure')).toHaveText('Not saved: AniList still has Watching, ep 4, not episode 5.');
    await expect(card.locator('[data-plus]')).toBeEnabled();
    await expect(page.locator('.notice li')).toHaveCount(0);
    expect(asked(guard)).toEqual([before + 2, 1]);
  });

  test('a show\'s page: the controls say it and work again', async ({ signIn, world, guard }) => {
    const page = await signIn('rider', left([AUTO]));
    await (await both(world, () => page.locator('#check').click()))(() => page.goto(`/anime.html?id=${ID.harbor}`));
    await expect(page.locator('#list-ctl')).toContainText('Not saved: AniList still has Watching, ep 4, not episode 5.');
    await expect(page.locator('#plus')).toBeEnabled();
    await expect(page.locator('.notice li')).toHaveCount(0);
    expect(asked(guard)).toEqual([2, 0]);
  });

  test('My pass: the card shows what AniList has, and offers +1 again', async ({ signIn, world, guard }) => {
    const page = await pass(await signIn('rider')), card = page.locator(`.journey[data-id="${ID.harbor}"]`);
    world.fail('anilist', { ...FAILED, match: saves, times: 1 });
    await card.locator('[data-plus]').click();
    await expect(card.locator('[data-check]')).toBeVisible();
    world.accounts.rider.entries.get(ID.harbor).progress = 2; // set back on another device
    const before = guard.requests('anilist', checks).length;
    await (await both(world, () => card.locator('[data-check]').click()))(() => page.clock.fastForward(SETTLE));
    await expect(card.locator('[data-progress]')).toHaveText('2');
    await expect(card.locator('[data-plus]')).toBeEnabled();
    await expect(card.locator('[data-unsure]')).toHaveText('');
    await expect(row(page, ID.harbor)).toContainText('AniList has Watching, ep 2 now, not your episode 5.');
    expect(asked(guard)).toEqual([before + 2, 1]);
  });

  test('a line: the uncertain stop is found out about while another is added', async ({ signIn, world, guard }) => {
    const page = await signIn('rider', left([{ ...ADD, auto: true }]));
    const stop = id => page.locator('.stop').filter({ has: page.locator(`a[href="anime.html?id=${id}"]`) });
    const held = world.hold('anilist', { match: checks, times: 1 });
    await page.goto(`/line.html?id=${ID.lantern}`);
    await held.arrived();
    await expect(stop(ID.lantern2).getByRole('button', { name: 'Check list' })).toBeVisible();
    await stop(ID.lanternMovie).locator('[data-plan]').click();
    held.release();
    await expect(stop(ID.lanternMovie).locator('.s-PLANNING')).toBeVisible();
    await expect(stop(ID.lantern2).locator('[data-plan]')).toBeEnabled();
    await expect(page.getByText("Added to Planning. Paper Lantern Express: Second Departure: Checked: it wasn't added, so you can add it now.")).toBeVisible();
    await expect(page.locator('.notice li')).toHaveCount(0);
    expect(world.writes.map(w => w.mediaId)).toEqual([ID.lanternMovie]);
    expect(guard.requests('anilist', saves)).toHaveLength(1);
  });
});

// This page's own read was answered before the show changed on another device, but is still on its way; another tab has
// read the list since and says so. Nothing tells which of the two saw it last, so neither is said to be what it has now.
test.describe('two reads of the list that disagree', () => {
  const ODD = 'Two checks of your list just now disagree: Watching, ep 4, or Dropped, ep 2. Check list again to see which it is.';
  const HELD = 'Another check of your list found Dropped, ep 2, so nothing was saved. Check list to see what it has now.';
  const LINE = "Another tab changed or checked Paper Lantern Express: Second Departure during that check, so it can't say for it. Check list again to see.";
  const UNHEARD = 'Another tab changed or checked this show just now, so nothing was saved. Check list to see what it has now.';
  const change = world => Object.assign(world.accounts.rider.entries.get(ID.harbor), { status: 'DROPPED', progress: 2 });
  // the change to harbor, kept as an earlier page left it, checked by another tab
  const otherTab = async (context, seed) => {
    const tab = await context.newPage();
    await tab.goto('/packs/shadow-play/favicon.svg');
    if (seed) await tab.evaluate(x => { for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, left([PLUS]));
    await pass(tab);
    await row(tab, ID.harbor).getByRole('button', { name: /^Check list/ }).click();
    await expect(row(tab, ID.harbor)).toContainText('AniList has Dropped, ep 2 now');
  };
  // [the page, its show, Check list there, +1 there]
  const places = {
    Home: ['/index.html', page => page.locator(`.ride[data-id="${ID.harbor}"]`), '[data-check]', '[data-plus]'],
    'a show\'s page': [`/anime.html?id=${ID.harbor}`, page => page.locator('#list-ctl'), '#check', '#plus'],
    'My pass\'s card': ['/pass.html', page => page.locator(`.journey[data-id="${ID.harbor}"]`), '[data-check]', '[data-plus]'],
  };
  // Every page: what each one wires itself. The rest is one rule for all of them (saveChecked(), checkEntry()), so it runs
  // on Home; tests/backend/library/unconfirmed-saves.test.mjs and tests/frontend/library/unconfirmed-words.test.mjs have
  // it without a browser
  for (const [name, [path, at, check, plus]] of Object.entries(places)) {
    const home = name === 'Home';
    test(`${name}: Check list says they disagree, and asks again only when pressed`, async ({ signIn, context, world, guard }) => {
      const page = await signIn('rider'), show = at(page);
      await page.goto(path);
      await settled(page);
      world.fail('anilist', { ...FAILED, match: saves, times: 1 });
      await show.locator(plus).click();
      await expect(show.locator(check)).toBeVisible();
      const before = guard.requests('anilist', checks).length, own = world.hold('anilist', { match: checks, times: 1 });
      await show.locator(check).click();
      await own.arrived();
      change(world);
      await otherTab(context);
      own.release();
      await expect(show.locator('.unsure')).toContainText(ODD);
      await expect(show.locator(check)).toBeEnabled();
      await expect(show.locator(plus)).toHaveCount(0);
      await expect(page.locator('.notice li')).toHaveCount(0);
      await page.clock.fastForward(SETTLE * 3);
      await page.waitForTimeout(200);
      expect(guard.requests('anilist', checks).length - before).toBe(2); // this one and the other tab's: nothing asks by itself
      await show.locator(check).click();
      await expect(page.getByText('Checked: AniList has Dropped, ep 2.')).toBeVisible();
      await expect(show.getByText('disagree')).toHaveCount(0);
      expect(guard.requests('anilist', checks).length - before).toBe(3);
      expect(guard.requests('anilist', saves)).toHaveLength(1);
    });

    for (const unanswered of home ? [false, true] : [false]) test(`${name}: a +1 whose own look ${unanswered ? 'gets no answer' : 'still has the old entry'} isn't sent over what another tab found`, async ({ signIn, context, world, guard }) => {
      const page = await signIn('rider'), show = at(page);
      await page.goto(path);
      await settled(page);
      const own = world.hold('anilist', { match: checks, times: 1, before: unanswered });
      if (unanswered) world.fail('anilist', { ...FAILED, match: checks, times: 1 });
      await show.locator(plus).click();
      await own.arrived();
      change(world);
      await otherTab(context, true);
      own.release();
      await expect(show.locator('.unsure')).toContainText(HELD);
      await show.locator(check).click();
      await expect(page.getByText('Checked: AniList has Dropped, ep 2.')).toBeVisible();
      expect(guard.requests('anilist', saves)).toHaveLength(0);
      expect(world.accounts.rider.entries.get(ID.harbor)).toMatchObject({ status: 'DROPPED', progress: 2 });
    });

    if (home) test(`${name}: a +1 isn't sent over a change another tab saved during its look, which leaves no record`, async ({ signIn, context, world, guard }) => {
      const page = await signIn('rider'), show = at(page);
      await page.addInitScript(() => {
        globalThis.stored = [];
        addEventListener('storage', e => { if (e.key?.startsWith('animetro.unconfirmed.')) globalThis.stored.push(e.newValue ? 'made' : 'gone'); });
      });
      await page.goto(path);
      await settled(page);
      const own = world.hold('anilist', { match: checks, times: 1 }); // answered: Watching, ep 4
      await show.locator(plus).click();
      await own.arrived();
      const tab = await context.newPage();
      await tab.goto(`/anime.html?id=${ID.harbor}`);
      await settled(tab);
      await tab.locator('#status').selectOption('DROPPED');
      await expect(tab.getByText('Saved: Dropped, ep 4')).toBeVisible();
      await expect.poll(() => page.evaluate(() => globalThis.stored)).toEqual(['made', 'gone']);
      expect(await kept(page)).toEqual([]);
      expect(guard.requests('anilist', saves)).toHaveLength(1);
      own.release();
      await expect(show.locator('.unsure')).toContainText(UNHEARD);
      await show.locator(check).click();
      await expect(page.getByText('Checked: AniList has Dropped, ep 4.')).toBeVisible();
      await expect(show.locator(check)).toHaveCount(0);
      expect(guard.requests('anilist', saves)).toHaveLength(1); // the other tab's
      expect(world.accounts.rider.entries.get(ID.harbor)).toMatchObject({ status: 'DROPPED', progress: 4 });
    });

    if (home) test(`${name}: what another tab saves for another show during its look holds no +1 back`, async ({ signIn, context, world, guard }) => {
      const page = await signIn('rider'), show = at(page);
      await page.goto(path);
      await settled(page);
      const own = world.hold('anilist', { match: checks, times: 1 });
      await show.locator(plus).click();
      await own.arrived();
      const tab = await context.newPage();
      await tab.goto(`/anime.html?id=${ID.last}`);
      await settled(tab);
      await tab.locator('#status').selectOption('DROPPED');
      await expect(tab.getByText(/^Saved: Dropped/)).toBeVisible();
      own.release();
      await expect.poll(() => world.accounts.rider.entries.get(ID.harbor).progress).toBe(5);
      await expect(show.locator(check)).toHaveCount(0);
      expect(guard.requests('anilist', saves)).toHaveLength(2);
    });

    if (home) test(`${name}: Check list doesn't take its answer for what the list has before the other tab is heard of`, async ({ signIn, context, world, guard }) => {
      const page = await signIn('rider'), show = at(page);
      await deaf(page);
      await page.goto(path);
      await settled(page);
      world.fail('anilist', { ...FAILED, match: saves, times: 1 });
      await show.locator(plus).click();
      await expect(show.locator(check)).toBeVisible();
      const own = world.hold('anilist', { match: checks, times: 1 }); // answered: Watching, ep 4
      await show.locator(check).click();
      await own.arrived();
      change(world);
      await otherTab(context);
      await expect.poll(() => page.evaluate(() => globalThis.heard())).toBeGreaterThan(0);
      own.release();
      await expect(show.locator('.unsure')).toContainText("Another tab changed or checked this show during that check, so it can't say what your list has now. Check list again.");
      await expect(show.locator(plus)).toHaveCount(0);
      await page.evaluate(() => globalThis.deliver());
      await expect(show.locator('.unsure')).toContainText('Another check of your list found Dropped, ep 2.');
      await show.locator(check).click();
      await expect(page.getByText('Checked: AniList has Dropped, ep 2.')).toBeVisible();
      expect(guard.requests('anilist', saves)).toHaveLength(1);
    });

    // what the other tab found hasn't been heard here when this look answers, or never is
    for (const hears of home ? [true, false] : [true]) test(`${name}: a +1 isn't sent over what another tab found during its look, ${hears ? 'heard of too late' : 'never heard of'}`, async ({ signIn, context, world, guard }) => {
      const page = await signIn('rider'), show = at(page);
      await deaf(page);
      await page.goto(path);
      await settled(page);
      const own = world.hold('anilist', { match: checks, times: 1 }); // answered: Watching, ep 4
      await show.locator(plus).click();
      await own.arrived();
      change(world);
      await otherTab(context, true);
      await expect.poll(() => page.evaluate(() => globalThis.heard())).toBeGreaterThan(0);
      own.release();
      await expect(show.locator('.unsure')).toContainText(UNHEARD);
      await expect(show.locator(plus)).toHaveCount(0);
      expect(guard.requests('anilist', saves)).toHaveLength(0);
      if (hears) {
        await page.evaluate(() => globalThis.deliver());
        await expect(show.locator('.unsure')).toContainText('Another check of your list found Dropped, ep 2. Check list to see what it has now.');
      }
      await show.locator(check).click();
      await expect(page.getByText('Checked: AniList has Dropped, ep 2.')).toBeVisible();
      await expect(show.locator(check)).toHaveCount(0);
      expect(guard.requests('anilist', checks)).toHaveLength(3); // nothing asks by itself
      expect(guard.requests('anilist', saves)).toHaveLength(0);
      expect(world.accounts.rider.entries.get(ID.harbor)).toMatchObject({ status: 'DROPPED', progress: 2 });
    });
  }

  test('a show with an uncertain score too: settling that one doesn\'t hide that the checks disagree about its episode', async ({ signIn, context, world }) => {
    const page = await signIn('rider', left([PLUS, { media: ID.harbor, sent: { score: 9 }, before: { score: 0 } }]));
    await page.goto(`/anime.html?id=${ID.harbor}`);
    await settled(page);
    const own = world.hold('anilist', { match: checks, times: 1 }); // answered: Watching, ep 4
    await page.locator('#check').click();
    await own.arrived();
    world.accounts.rider.entries.get(ID.harbor).progress = 6;
    const tab = await context.newPage();
    await tab.goto('/index.html'); // its Watching list settles the episode, and says nothing of the score
    await settled(tab);
    await expect.poll(async () => (await kept(tab)).map(c => c.sent)).toEqual([{ score: 9 }]);
    own.release();
    await expect(page.locator('#list-ctl .unsure')).toContainText('Two checks of your list just now disagree: Watching, ep 4, or Watching, ep 6.');
    await expect(page.locator('#plus')).toHaveCount(0);
  });

  test('a line whose check answers before the other tab is heard of: the stop keeps Check list, and no + Planning', async ({ signIn, context, world, guard }) => {
    const page = await signIn('rider', left([ADD])), stop = page.locator('.stop').filter({ has: page.locator(`a[href="anime.html?id=${ID.lantern2}"]`) });
    await deaf(page);
    await page.goto(`/line.html?id=${ID.lantern}`);
    await settled(page);
    const own = world.hold('anilist', { match: checks, times: 1 }); // answered: not on the list
    await stop.getByRole('button', { name: 'Check list' }).click();
    await own.arrived();
    const other = world.accounts.rider.entries.get(ID.harbor);
    world.accounts.rider.entries.set(ID.lantern2, { ...other, mediaId: ID.lantern2, status: 'PLANNING', progress: 0 });
    const tab = await pass(await context.newPage());
    await row(tab, ID.lantern2).getByRole('button', { name: /^Check list/ }).click();
    await expect(row(tab, ID.lantern2)).toContainText('Saved');
    await expect.poll(() => page.evaluate(() => globalThis.heard())).toBeGreaterThan(0);
    own.release();
    await expect(page.getByText(LINE)).toBeVisible();
    await expect(stop.locator('[data-plan]')).toHaveCount(0);
    await page.evaluate(() => globalThis.deliver());
    await expect(page.getByText('Another check of your list found Planning. Check list to see what it has now.')).toBeVisible();
    await stop.getByRole('button', { name: 'Check list' }).click();
    await expect(stop.locator('.s-PLANNING')).toBeVisible();
    expect(guard.requests('anilist', saves)).toHaveLength(0);
  });

  test('a line: + Planning isn\'t sent for a show another tab changed during its look', async ({ signIn, context, world, guard }) => {
    const page = await signIn('rider'), stop = page.locator('.stop').filter({ has: page.locator(`a[href="anime.html?id=${ID.lantern2}"]`) });
    await deaf(page);
    await page.goto(`/line.html?id=${ID.lantern}`);
    await settled(page);
    const own = world.hold('anilist', { match: checks, times: 1 }); // answered: not on the list
    await stop.locator('[data-plan]').click();
    await own.arrived();
    const other = world.accounts.rider.entries.get(ID.harbor);
    world.accounts.rider.entries.set(ID.lantern2, { ...other, mediaId: ID.lantern2, status: 'COMPLETED', progress: 12 });
    const tab = await context.newPage();
    await tab.goto('/packs/shadow-play/favicon.svg');
    await tab.evaluate(x => { for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, left([{ ...ADD, sent: { status: 'COMPLETED' } }]));
    await pass(tab);
    await row(tab, ID.lantern2).getByRole('button', { name: /^Check list/ }).click();
    await expect(row(tab, ID.lantern2)).toContainText('Saved');
    own.release();
    await expect(page.getByText('Another tab changed or checked your list just now, so nothing was added.')).toBeVisible();
    await stop.getByRole('button', { name: 'Check list' }).click();
    await expect(stop.locator('.s-COMPLETED')).toBeVisible();
    expect(guard.requests('anilist', saves)).toHaveLength(0);
    expect(world.accounts.rider.entries.get(ID.lantern2).status).toBe('COMPLETED');
  });

  test('a line: the stop keeps Check list, and no + Planning', async ({ signIn, context, world, guard }) => {
    const page = await signIn('rider', left([ADD])), stop = page.locator('.stop').filter({ has: page.locator(`a[href="anime.html?id=${ID.lantern2}"]`) });
    await page.goto(`/line.html?id=${ID.lantern}`);
    await settled(page);
    const own = world.hold('anilist', { match: checks, times: 1 }); // answered: not on the list
    await stop.getByRole('button', { name: 'Check list' }).click();
    await own.arrived();
    const other = world.accounts.rider.entries.get(ID.harbor);
    world.accounts.rider.entries.set(ID.lantern2, { ...other, mediaId: ID.lantern2, media: world.shows?.get(ID.lantern2) ?? other.media, status: 'PLANNING', progress: 0 });
    const tab = await pass(await context.newPage());
    await row(tab, ID.lantern2).getByRole('button', { name: /^Check list/ }).click();
    await expect(row(tab, ID.lantern2)).toContainText('Saved');
    own.release();
    await expect(page.getByText(LINE)).toBeVisible();
    await expect(stop.locator('[data-plan]')).toHaveCount(0);
    await stop.getByRole('button', { name: 'Check list' }).click();
    await expect(stop.locator('.s-PLANNING')).toBeVisible();
    expect(guard.requests('anilist', checks)).toHaveLength(3);
    expect(guard.requests('anilist', saves)).toHaveLength(0);
  });
});

test('the automatic check settling a change keeps keyboard focus: on the controls that replace Check list', async ({ signIn, world }) => {
  const page = await signIn('rider', left([{ ...PLUS, auto: true }, { ...LAST, auto: true }]));
  let held = world.hold('anilist', { match: checks, times: 1 });
  await page.goto(`/anime.html?id=${ID.harbor}`);
  await held.arrived();
  await page.locator('#check').focus();
  held.release();
  await expect(page.locator('#check')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'List status' })).toBeFocused();

  await page.evaluate(x => { localStorage.clear(); for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, { ...await page.evaluate(() => ({ ...localStorage })), ...left([PLUS].map(x => ({ ...x, auto: true }))) });
  await page.evaluate(() => Object.keys(localStorage).filter(k => /unconfirmed-(checked|done)/.test(k)).forEach(k => localStorage.removeItem(k)));
  held = world.hold('anilist', { match: checks, times: 1 });
  await page.goto('/pass.html');
  await held.arrived();
  const card = page.locator(`.journey[data-id="${ID.harbor}"]`);
  await card.locator('[data-check]').focus();
  held.release();
  await expect(card.locator('[data-plus]')).toBeFocused();
});

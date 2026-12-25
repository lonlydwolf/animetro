// List changes AniList never confirmed, across pages, reloads, tabs and logins: kept in this browser for the account
// that made them, checked once by themselves (or settled by a fresh read a page makes anyway), never resent, never
// shown to or checked as another account, forgotten on Disconnect (after asking) or after 7 days.
// A fixture saying yes is not AniList saying yes: these show what the app does with the answers the fixtures give.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const saves = r => r.mutation;
// a fresh, account-checked read of some of your entries: Check list, the check before a save, the automatic check
const checks = r => !r.mutation && r.fields?.includes('Page') && r.fields.includes('Viewer');
const kept = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed.')).map(k => JSON.parse(localStorage.getItem(k))));
const claims = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed-checked.')));
const line = async page => { await page.goto(`/line.html?id=${ID.lantern}`); await settled(page); return page; };
const stop = (page, id) => page.locator('.stop').filter({ has: page.locator(`a[href="anime.html?id=${id}"]`) });
const SETTLE = 10_000, DAY = 24 * 3600_000;
// + Planning on the line page whose answer is lost: AniList added it; the page can't know
async function lostPlanning(page, world) {
  world.lose('anilist', { match: saves, times: 1 });
  await stop(page, ID.lantern2).locator(`[data-plan="${ID.lantern2}"]`).click();
  await expect(page.locator('.toast')).toContainText('may or may not have been added');
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.lantern2, status: 'PLANNING' }]);
}

test('after a reload, a lost + Planning gets one automatic check, which settles it; nothing is resent', async ({ signIn, world, guard }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  expect(await kept(page)).toEqual([expect.objectContaining({ rider: 101, media: ID.lantern2, sent: { status: 'PLANNING' }, before: null })]);
  await page.reload(); // the page that sent it is gone
  await settled(page);
  const before = guard.requests('anilist', checks).length;
  await page.clock.fastForward(SETTLE);
  await expect.poll(() => kept(page)).toEqual([]);
  expect(guard.requests('anilist', checks).length - before).toBe(1);
  await page.clock.fastForward(DAY);
  await page.reload();
  await settled(page);
  await page.clock.fastForward(DAY);
  expect(guard.requests('anilist', checks).length - before).toBe(1);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('two tabs open: the change is checked once, by one of them', async ({ signIn, context, world, guard }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  const other = await context.newPage();
  await line(other);
  world.fail('anilist', { status: 500, match: checks }); // the automatic check gets no answer: the change stays open
  const before = guard.requests('anilist', checks).length;
  await page.clock.fastForward(SETTLE);
  await expect.poll(() => guard.requests('anilist', checks).length - before).toBe(1);
  await page.clock.fastForward(DAY);
  await page.close(); // the tab doing the checks closes; the other takes over, and has nothing left to check
  await other.clock.fastForward(DAY);
  await other.reload();
  await settled(other);
  await other.clock.fastForward(DAY);
  expect(guard.requests('anilist', checks).length - before).toBe(1);
  expect((await kept(other)).map(c => c.media)).toEqual([ID.lantern2]);
  expect(await claims(other)).toHaveLength(1); // its check, marked as used
});

test('another account never sees or checks the change; back as the same account, it is checked then', async ({ signIn, context, world, guard }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.other.token); // the line page starts over as other
  await expect(page.getByRole('banner').getByRole('link', { name: 'other_rider' })).toBeVisible();
  await settled(page);
  const before = guard.requests('anilist', checks);
  await page.clock.fastForward(SETTLE * 3);
  await page.waitForTimeout(200);
  expect(guard.requests('anilist', checks).length).toBe(before.length); // nothing of other's to check; none of rider's checked as other
  expect((await kept(page)).map(c => c.rider)).toEqual([101]); // kept for rider, as rider left it
  await tab.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.rider.token);
  await expect(page.getByRole('banner').getByRole('link', { name: 'test_rider' })).toBeVisible();
  await settled(page);
  await page.clock.fastForward(SETTLE);
  await expect.poll(() => kept(page)).toEqual([]);
  const asked = guard.requests('anilist', checks).slice(before.length);
  expect(asked).toHaveLength(1);
  expect(asked[0].variables.u).toBe(101);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('Disconnect asks before forgetting them: Cancel keeps the login and the changes; confirming forgets both', async ({ signIn, world }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  world.fail('anilist', { status: 500, match: checks }); // so it stays open
  await page.goto('/pass.html');
  await settled(page);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  const ask = page.getByRole('dialog', { name: "Forget a change AniList hasn't confirmed?" });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('animetro.token'))).not.toBeNull();
  expect(await kept(page)).toHaveLength(1);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.keyboard.press('Escape'); // also cancels
  expect(await kept(page)).toHaveLength(1);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.getByRole('button', { name: 'Disconnect and forget' }).click();
  await expect(page.getByRole('button', { name: 'Log in with AniList' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('animetro.token'))).toBeNull();
  expect(await kept(page)).toEqual([]);
});

test('Disconnect with nothing unconfirmed signs out at once, without asking', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByRole('button', { name: 'Log in with AniList' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Disconnect while a save is still on its way in another tab asks too; Cancel keeps it, and once forgotten its answer doesn\'t bring it back', async ({ signIn, context, world, guard }) => {
  const page = await line(await signIn('rider'));
  const held = world.hold('anilist', { match: saves, times: 1 });
  world.lose('anilist', { match: saves, times: 1 }); // saved, held, then cut off: unconfirmed once it ends
  await stop(page, ID.lantern2).locator(`[data-plan="${ID.lantern2}"]`).click();
  await held.arrived();
  const pass = await context.newPage();
  await pass.goto('/pass.html');
  await settled(pass);
  const ask = pass.getByRole('dialog', { name: "Forget a change AniList hasn't confirmed?" });
  await pass.getByRole('button', { name: 'Disconnect' }).click();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await pass.getByRole('button', { name: 'Disconnect' }).click();
  await pass.keyboard.press('Escape');
  expect(await pass.evaluate(() => localStorage.getItem('animetro.token'))).not.toBeNull();
  expect(await kept(pass)).toHaveLength(1);
  await pass.getByRole('button', { name: 'Disconnect' }).click();
  await ask.getByRole('button', { name: 'Disconnect and forget' }).click();
  await expect(pass.getByRole('button', { name: 'Log in with AniList' })).toBeVisible();
  held.release();
  await expect.poll(() => guard.requests('anilist', saves).length).toBe(1);
  await pass.waitForTimeout(200);
  expect(await kept(pass)).toEqual([]);
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: ID.lantern2, status: 'PLANNING' }]);
});

test('a tab closed mid-save, under 2 minutes ago: Disconnect still asks about its change, even after a restart', async ({ signIn, context, world }) => {
  const page = await line(await signIn('rider'));
  world.hold('anilist', { match: saves, times: 1 }); // never answered: its tab closes first
  await stop(page, ID.lantern2).locator(`[data-plan="${ID.lantern2}"]`).click();
  await expect.poll(() => kept(page)).toHaveLength(1);
  await page.close({ runBeforeUnload: false });
  const pass = await context.newPage(); // well under FLIGHT later
  await pass.goto('/pass.html');
  await settled(pass);
  await pass.reload(); // and a restart of the page
  await settled(pass);
  await pass.getByRole('button', { name: 'Disconnect' }).click();
  await expect(pass.getByRole('dialog', { name: "Forget a change AniList hasn't confirmed?" })).toBeVisible();
  await pass.keyboard.press('Escape');
  expect(await kept(pass)).toHaveLength(1);
});

test('the login changing while Disconnect asks: nobody is signed out, and no change is forgotten', async ({ signIn, world }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  world.fail('anilist', { status: 500, match: checks });
  await page.goto('/pass.html');
  await settled(page);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  const ask = page.getByRole('dialog', { name: "Forget a change AniList hasn't confirmed?" });
  await expect(ask).toBeVisible();
  const other = world.accounts.other.token;
  // another account signs in before the answer: written from this page, so no storage event starts it over first
  await page.evaluate(t => localStorage.setItem('animetro.token', t), other);
  const restart = page.waitForEvent('load'); // it starts over as whoever is signed in now
  await ask.getByRole('button', { name: 'Disconnect and forget' }).click();
  await restart;
  await settled(page);
  expect(await page.evaluate(() => localStorage.getItem('animetro.token'))).toBe(other);
  expect((await kept(page)).map(c => c.rider)).toEqual([101]); // still there for test_rider
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed-forgotten.')))).toEqual([]);
});

test('the automatic check AniList turns away (429) is not sent again: not after the pause, a reload or in another tab', async ({ signIn, context, world, guard }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  world.rateLimit('anilist', { match: checks, seconds: 30, times: 1 });
  const before = guard.requests('anilist', checks).length;
  await page.clock.fastForward(SETTLE);
  await expect.poll(() => guard.requests('anilist', checks).length - before).toBe(1);
  expect(guard.requests('anilist', checks).at(-1).status).toBe(429);
  await page.clock.fastForward(66_000); // past the pause gql() took from it
  await page.waitForTimeout(300);
  expect(guard.requests('anilist', checks).length - before).toBe(1);
  expect(await kept(page)).toHaveLength(1); // still open: a 429 says nothing about the save
  await page.reload();
  await settled(page);
  const other = await context.newPage();
  await line(other);
  await page.clock.fastForward(DAY);
  await other.clock.fastForward(DAY);
  await page.close();
  await other.clock.fastForward(DAY);
  await other.waitForTimeout(300);
  expect(guard.requests('anilist', checks).length - before).toBe(1);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('a login that expires keeps the changes; the same account logging in again finds them and checks them', async ({ signIn, world, guard }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  world.expired.add(world.accounts.rider.token);
  await page.goto('/index.html');
  await expect(page.getByRole('heading', { name: 'All aboard' })).toBeVisible(); // signed out by AniList, not by the rider
  expect(await page.evaluate(() => localStorage.getItem('animetro.token'))).toBeNull();
  expect((await kept(page)).map(c => c.rider)).toEqual([101]);
  world.expired.delete(world.accounts.rider.token);
  await page.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.rider.token); // logs in again
  const before = guard.requests('anilist', checks).length;
  await line(page);
  await page.clock.fastForward(SETTLE);
  await expect.poll(() => kept(page)).toEqual([]);
  expect(guard.requests('anilist', checks).length - before).toBe(1);
});

test('7 days after it went out, a change still open is forgotten, with nothing more asked', async ({ signIn, world, guard }) => {
  const page = await line(await signIn('rider'));
  await lostPlanning(page, world);
  world.fail('anilist', { status: 500, match: checks }); // nothing ever settles it
  const before = guard.requests('anilist', checks).length; // the check before the save
  await page.clock.fastForward(SETTLE);
  await expect.poll(() => guard.requests('anilist', checks).length).toBe(before + 1); // its automatic check
  const asked = before + 1;
  await page.clock.fastForward(7 * DAY - SETTLE - 60_000);
  await page.reload();
  await settled(page);
  expect(await kept(page)).toHaveLength(1);
  await page.clock.fastForward(60_000);
  await page.reload();
  await settled(page);
  expect(await kept(page)).toEqual([]);
  expect(guard.requests('anilist', checks)).toHaveLength(asked); // nothing more, after either reload
});

test('Rapid rating after a reload: its own fresh list settles a lost score, with no check of its own', async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  await page.goto('/rate.html');
  await settled(page);
  world.lose('anilist', { match: saves, times: 1 });
  const show = await page.locator('.rate-card h2').innerText();
  await page.keyboard.press('9');
  await expect(page.getByText(`AniList didn't confirm ${show}'s score`)).toBeVisible();
  expect((await kept(page)).map(c => c.media)).toEqual([9508]);
  await page.reload();
  await settled(page);
  await expect(page.locator('.rate-card h2')).not.toHaveText(show); // AniList has its score: not in line again
  expect(await kept(page)).toEqual([]);
  await page.clock.fastForward(SETTLE * 3);
  expect(guard.requests('anilist', checks)).toHaveLength(0);
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: 9508, score: 9 }]);
});

test('Rapid rating stopped by another account: a score sent before is listed as maybe saved, not as not saved', async ({ signIn, context, world }) => {
  const page = await signIn('rider');
  await page.goto('/rate.html');
  await settled(page);
  page.on('dialog', d => void d.dismiss());
  const held = world.hold('anilist', { match: saves, times: 1 });
  world.lose('anilist', { match: saves, times: 1 }); // saved, held, then cut off
  const first = await page.locator('.rate-card h2').innerText();
  await page.keyboard.press('9');
  await held.arrived();
  const second = await page.locator('.rate-card h2').innerText();
  await page.keyboard.press('8');
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(t => localStorage.setItem('animetro.token', t), world.accounts.other.token);
  await expect(page.locator('.rate-unsaved li')).toHaveText([`${second} · your 8`]);
  held.release();
  await expect(page.locator('.rate-maybe li')).toHaveText([`${first} · your 9`]);
  await expect(page.locator('.rate-unsaved li')).toHaveText([`${second} · your 8`]);
  expect(world.writes).toEqual([{ account: 'test_rider', mediaId: 9508, score: 9 }]);
  expect((await kept(page)).map(c => [c.rider, c.media])).toEqual([[101, 9508]]);
});

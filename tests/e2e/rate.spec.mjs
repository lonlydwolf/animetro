// Rapid rating: scores go out one at a time and in order, an undo takes one back, one AniList refused returns to the
// line, one whose answer never came is listed to confirm (not counted as rated) and is checked before an undo, and none of them can land on another
// account.
import { test, expect, settled, deaf } from './fixtures.mjs';

const saves = r => r.mutation;
const open = async page => { await page.goto('/rate.html'); await settled(page); return page; };
const current = page => page.locator('.rate-card h2');
const scores = world => world.writes.map(w => [w.mediaId, w.score]);
const stopped = page => page.locator('.rate-stopped');
// a fresh, account-checked read of some of your entries (Check list, the check before an undo, the automatic check)
const checks = r => !r.mutation && r.fields?.includes('Viewer') && r.fields.includes('Page');
const kept = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('animetro.unconfirmed.')).map(k => JSON.parse(localStorage.getItem(k))));
const toConfirm = page => page.locator('.rate-confirm');
const unsaved = page => page.locator('.rate-unsaved li');
// Rates with each key in turn and gives back the shows it rated, in that order.
const rateAll = async (page, keys) => { const shows = []; for (const k of keys) { shows.push(await current(page).innerText()); await page.keyboard.press(k); } return shows; };
// Another tab signs in as someone else. The rating page asks before session.ts starts it over ("Leave the page?",
// because scores are on their way), and the test stays.
const signInElsewhere = async (context, world, account) => {
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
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

test('a score AniList saved but whose answer was lost is listed to confirm, not as rated, and is sent once', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 }); // saved, then the answer is cut off after its headers
  const show = await current(page).innerText();
  await page.keyboard.press('9');
  await expect(page.getByText(`AniList didn't confirm ${show}'s score, so it may or may not be saved. It's listed below to check; nothing is sent again by itself.`)).toBeVisible();
  expect(scores(world)).toEqual([[9508, 9]]); // AniList has the score
  await expect(current(page)).not.toHaveText(show); // the line moved on
  await expect(page.locator('.rate-count')).toHaveText('3 to rate · 1 to confirm');
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Your 9 may or may not be saved.`]);
  await expect(page.locator('.rate-log')).toHaveCount(0);
  expect(await kept(page)).toEqual([expect.objectContaining({ rider: 101, media: 9508, sent: { score: 9 }, before: { score: 0 } })]);
  await page.keyboard.press('8'); // rating goes on
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9509, 8]]);
  await expect(page.locator('.rate-count')).toHaveText('2 to rate · 1 rated now · 1 to confirm');
  expect(guard.requests('anilist', saves)).toHaveLength(2);
});

test('a score that failed with a 5xx may be saved: it is listed to confirm, as one whose answer was lost', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  world.fail('anilist', { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}', match: saves, times: 1 });
  const show = await current(page).innerText();
  await page.keyboard.press('8');
  await expect(page.getByText(`AniList didn't confirm ${show}'s score`)).toBeVisible();
  await expect(page.locator('.rate-count')).toHaveText('3 to rate · 1 to confirm');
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

// Scores still to confirm: one Check list for all of them, which sends nothing, while rating goes on.
const FAILED = { status: 500, body: '{"errors":[{"message":"Internal Server Error","status":500}],"data":null}' };
const unsure = r => r.mutation && [9508, 9509, 9510].includes(r.variables.id);

test('Check list finds out about them together: saved counts as rated, not saved waits for Rate again, another score is left alone', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: unsure, times: 2 }); // 9508 and 9509: saved, answers lost
  const shows = await rateAll(page, ['9', '8']);
  await expect(page.locator('.rate-count')).toHaveText('2 to rate · 2 to confirm');
  world.fail('anilist', { ...FAILED, match: saves, times: 1 }); // 9510 never gets there
  shows.push(...await rateAll(page, ['7']));
  await expect(page.locator('.rate-count')).toHaveText('1 to rate · 3 to confirm');
  world.accounts.rider.entries.get(9509).score = 4; // scored again on another device
  const last = await current(page).innerText(), held = world.hold('anilist', { match: checks });
  await toConfirm(page).getByRole('button', { name: 'Check list' }).focus();
  await page.keyboard.press('Enter');
  await held.arrived();
  await expect(toConfirm(page).getByRole('button', { name: 'Checking…' })).toHaveAttribute('aria-disabled', 'true');
  await expect(toConfirm(page).getByRole('button')).toBeFocused();
  held.release();
  await expect(toConfirm(page).locator('li')).toHaveText([
    `${shows[0]} Saved: AniList has a score of 9.`,
    `${shows[1]} AniList has a score of 4 now, not your score of 8. It was left as it is.`,
    `${shows[2]} Not saved: AniList still has no score for it.Rate again`]);
  await expect(page.locator('.rate-count')).toHaveText('1 to rate · 1 rated now');
  await expect(current(page)).toHaveText(last); // the line never moved
  expect(guard.requests('anilist', checks).map(r => r.variables.ids)).toEqual([[9508, 9509, 9510]]);
  expect(guard.requests('anilist', saves)).toHaveLength(3); // the check sent nothing
  await toConfirm(page).getByRole('button', { name: 'Rate again' }).click();
  await expect(current(page)).toHaveText(shows[2]);
  await expect(page.locator('.rate-scale button').first()).toBeFocused();
  expect(guard.requests('anilist', saves)).toHaveLength(3); // nor does that, until it's scored
  await page.keyboard.press('6');
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9509, 8], [9510, 6]]);
  await expect(page.locator('.rate-count')).toHaveText('1 to rate · 2 rated now');
  await toConfirm(page).getByRole('button', { name: 'Done' }).click();
  await expect(toConfirm(page)).toHaveCount(0);
  await page.keyboard.press('u'); // the 6, then the 9; never the 4 from the other device
  await page.keyboard.press('u');
  await page.keyboard.press('u');
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9509, 8], [9510, 6], [9510, 0], [9508, 0]]);
  expect(world.accounts.rider.entries.get(9509).score).toBe(4);
});

test('rating goes on while a check waits, and a show scored again meanwhile is left to that score', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  world.lose('anilist', { match: saves, times: 1 });
  await rateAll(page, ['9']);
  await expect(page.locator('.rate-count')).toHaveText('3 to rate · 1 to confirm');
  const held = world.hold('anilist', { match: checks });
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await held.arrived();
  await rateAll(page, ['8', '7']);
  await expect.poll(() => scores(world)).toEqual([[9508, 9], [9509, 8], [9510, 7]]);
  await expect(page.locator('.rate-count')).toHaveText('1 to rate · 2 rated now · 1 to confirm');
  held.release();
  await expect(page.locator('.rate-count')).toHaveText('1 to rate · 3 rated now');
  expect(guard.requests('anilist', saves)).toHaveLength(3);
});

test('a check that can\'t be answered leaves them to confirm', async ({ signIn, world }) => {
  const { page, show } = await lostScore(signIn, world);
  world.fail('anilist', { ...FAILED, match: checks, times: 1 });
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await expect(page.getByText("Couldn't check one score just now, so it may or may not be saved. Try again in a moment.", { exact: true }).last()).toBeVisible();
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Your 9 may or may not be saved.`]);
  expect(await kept(page)).toHaveLength(1);
});

test('the one automatic check settles it on the page, without moving the line or the focus', async ({ signIn, world, guard }) => {
  const { page, show } = await lostScore(signIn, world);
  const now = await current(page).innerText(), eight = page.locator('[data-v="8"]');
  await eight.focus();
  await page.clock.fastForward(10_000);
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Saved: AniList has a score of 9.`]);
  await expect(page.locator('.rate-count')).toHaveText('3 to rate · 1 rated now');
  await expect(current(page)).toHaveText(now);
  await expect(eight).toBeFocused();
  expect(guard.requests('anilist', checks)).toHaveLength(1);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

test('an undo whose answer is lost and that AniList never ran: its score is shown, and nothing is sent by itself', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  const [show] = await rateAll(page, ['9']);
  await expect.poll(() => scores(world)).toEqual([[9508, 9]]);
  world.fail('anilist', { ...FAILED, match: saves, times: 1 });
  await page.keyboard.press('u');
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Your undo may or may not be saved: AniList had 9.`]);
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Not undone: AniList has 9 for it.`]);
  await expect(current(page)).toHaveText(show);
  await expect(page.locator('.rate-has')).toHaveText('AniList has 9 for it now.');
  expect(guard.requests('anilist', saves)).toHaveLength(2);
});

// The automatic check is on its way when you ask too; it finds out, and then your own check gets no answer.
for (const [how, ask, also] of [
  ['Check list', page => toConfirm(page).getByRole('button', { name: 'Check list' }).click(), ''],
  ['Undo', page => page.keyboard.press('u'), ' Nothing was undone.'],
]) test(`${how} behind the automatic check, and unanswered: what that one found out is shown all the same`, async ({ signIn, world, guard }) => {
  const { page, show } = await lostScore(signIn, world);
  world.accounts.rider.entries.get(9508).score = 7; // given somewhere else since
  const held = world.hold('anilist', { match: checks, times: 1 });
  await page.clock.fastForward(10_000);
  await held.arrived();
  await ask(page);
  world.fail('anilist', { ...FAILED, match: checks, times: 1 });
  held.release();
  const said = 'AniList has a score of 7 now, not your score of 9. It was left as it is.';
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} ${said}`]);
  await expect(page.getByText(`${show}: ${said}${also}`, { exact: true }).first()).toBeVisible();
  await expect(page.locator('.rate-count')).toHaveText('3 to rate');
  await expect(page.locator('.notice li')).toHaveCount(0);
  expect(guard.requests('anilist', checks)).toHaveLength(2);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
  expect(await kept(page)).toEqual([]);
});

// Another tab finds out that AniList has a 7 for it while an undo or a newer score waits here, which then fails. That 7
// isn't this page's to undo. waits: what is held until the other tab knows; fails: what then goes wrong.
for (const { what, keys, waits, fails, also = '', count } of [
  { what: 'its undo is being checked, and that check gets no answer', keys: ['u'], waits: checks, fails: { ...FAILED, match: checks }, count: '3 to rate' },
  { what: 'a newer score for it waits behind another show\'s, and is then refused', keys: ['u', 's', '6', 's', 's', '8'], waits: r => r.mutation && r.variables.s === 6, // back on the line, another show rated, then 8
    fails: { status: 400, body: '{"errors":[{"message":"Validation error.","status":400}],"data":null}', match: r => r.mutation && r.variables.s === 8 }, also: " Your 8 wasn't saved: Validation error.", count: '2 to rate · 1 rated now' },
]) test(`another tab finds another score while ${what}: shown, and never undone`, async ({ signIn, context, world, guard }) => {
  const page = await open(await signIn('rider'));
  const first = world.hold('anilist', { match: saves, times: 1 });
  world.lose('anilist', { match: saves, times: 1 });
  const [show] = await rateAll(page, ['9']);
  await first.arrived();
  for (const k of keys) await page.keyboard.press(k);
  const next = world.hold('anilist', { match: waits, before: true, times: 1 });
  world.fail('anilist', { ...fails, times: 1 });
  first.release();
  await next.arrived();
  world.accounts.rider.entries.get(9508).score = 7;
  const tab = await context.newPage();
  await tab.goto('/pass.html');
  await tab.locator('#pending').getByRole('button', { name: /^Check list/ }).click();
  await expect(tab.locator('#pending li')).toContainText('AniList has a score of 7 out of 10 now');
  next.release();
  const said = 'AniList has a score of 7 now, not your score of 9. It was left as it is.';
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} ${said}`]);
  await expect(page.getByText(`${show}: ${said}${also}`, { exact: true }).first()).toBeVisible();
  await expect(page.locator('.rate-count')).toHaveText(count);
  await page.bringToFront();
  await page.keyboard.press('u');
  await page.keyboard.press('u');
  await page.waitForTimeout(300);
  expect(world.accounts.rider.entries.get(9508).score).toBe(7);
  expect(guard.requests('anilist', r => r.mutation && r.variables.id === 9508 && r.variables.s === 0)).toHaveLength(0);
});

// Two reads can disagree: this page's own was answered with the 9, held on its way, and meanwhile another tab found the 7
// given since. Nothing says which saw the list last, so nothing may be sent over either.
const ZERO = r => r.mutation && r.variables.id === 9508 && r.variables.s === 0;
const otherTabChecks = async (context, finds) => {
  const tab = await context.newPage();
  await tab.goto('/pass.html');
  await tab.locator('#pending').getByRole('button', { name: /^Check list/ }).click();
  await expect(tab.locator('#pending li')).toContainText(finds);
};
const asks = {
  'Undo': async (page, first) => { first.release(); await expect(toConfirm(page).locator('li')).toBeVisible(); await page.keyboard.press('u'); },
  'an Undo given while the score was on its way': async (page, first) => { await page.keyboard.press('u'); first.release(); },
  'Check list, then Undo': async (page, first) => { first.release(); await toConfirm(page).getByRole('button', { name: 'Check list' }).click(); },
};
for (const slow of [false, true]) for (const [how, ask] of Object.entries(asks))
  test(`${how}, whose check answers with the 9 from before another tab found a 7${slow ? ', which this tab hears of last' : ''}: the 7 is never cleared`, async ({ signIn, context, world, guard }) => {
    const page = await signIn('rider');
    if (slow) await deaf(page);
    await open(page);
    const first = world.hold('anilist', { match: saves, times: 1 });
    world.lose('anilist', { match: saves, times: 1 });
    const [show] = await rateAll(page, ['9']);
    await first.arrived();
    const own = world.hold('anilist', { match: checks, times: 1 }); // AniList has answered: 9
    await ask(page, first);
    await own.arrived();
    world.accounts.rider.entries.get(9508).score = 7;
    await otherTabChecks(context, 'AniList has a score of 7 out of 10 now');
    await page.bringToFront();
    if (slow) await expect.poll(() => page.evaluate(() => globalThis.heard())).toBeGreaterThan(0);
    own.release();
    if (slow) {
      await expect.poll(() => guard.requests('anilist', checks).length).toBe(2);
      await page.waitForTimeout(200); // its own answer is dealt with first
      await page.evaluate(() => globalThis.deliver());
    }
    await expect(toConfirm(page).locator('li')).toHaveText([`${show} AniList has a score of 7 now, not your score of 9. It was left as it is.`]);
    await expect(page.locator('.rate-count')).toHaveText('3 to rate');
    await page.keyboard.press('u');
    await page.waitForTimeout(300);
    expect(guard.requests('anilist', ZERO)).toHaveLength(0);
    expect(guard.requests('anilist', saves)).toHaveLength(1);
    expect(guard.requests('anilist', checks)).toHaveLength(2); // this page's and the other tab's, no more
    expect(world.accounts.rider.entries.get(9508).score).toBe(7);
  });

// The same Check list, but Undo is pressed before this tab hears what the other one found, which may be never: the 9 that
// check read isn't taken for this page's, so Undo asks again. That read left after the other tab's was over: it can tell.
for (const { since, hears, then } of [
  { since: 7, hears: true, then: 'the 7 is left alone' },
  { since: 7, hears: false, then: 'the 7 is left alone' },
  { since: 9, hears: false, then: 'the 9 is undone, once' },
]) test(`Check list answered with a 9 while another tab found a ${since}, then Undo before hearing of it${hears ? '' : ' (it never does)'}: ${then}`, async ({ signIn, context, world, guard }) => {
  const page = await signIn('rider');
  await deaf(page);
  await open(page);
  world.lose('anilist', { match: saves, times: 1 });
  const [show] = await rateAll(page, ['9']);
  const row = toConfirm(page).locator('li'), check = toConfirm(page).getByRole('button', { name: 'Check list' });
  await expect(row).toBeVisible();
  const own = world.hold('anilist', { match: checks, times: 1 }); // AniList has answered: 9
  await check.click();
  await own.arrived();
  world.accounts.rider.entries.get(9508).score = since;
  await otherTabChecks(context, `AniList has a score of ${since} out of 10`);
  await page.bringToFront();
  await expect.poll(() => page.evaluate(() => globalThis.heard())).toBeGreaterThan(0);
  own.release();
  await expect(check).not.toHaveAttribute('aria-disabled'); // the check is over
  await expect(row).toHaveText([`${show} Your 9 may or may not be saved.`]);
  await expect(page.locator('.rate-count')).toHaveText('3 to rate · 1 to confirm');
  await page.keyboard.press('u');
  if (since === 9) {
    await expect.poll(() => guard.requests('anilist', ZERO).length).toBe(1);
    await expect(current(page)).toHaveText(show);
  } else {
    await expect(page.getByText(`AniList has 7 for ${show}, given somewhere else, so it was left as it is.`).first()).toBeVisible();
    await expect(page.locator('.rate-count')).toHaveText('3 to rate');
  }
  await page.keyboard.press('u');
  if (hears) await page.evaluate(() => globalThis.deliver());
  await page.waitForTimeout(300);
  expect(guard.requests('anilist', ZERO)).toHaveLength(since === 9 ? 1 : 0);
  expect(guard.requests('anilist', checks)).toHaveLength(3); // Check list, the other tab's, and the one Undo asked for
  expect(world.accounts.rider.entries.get(9508).score).toBe(since === 9 ? 0 : 7);
});

test('Check list overtaken by another tab it never hears from: pressed again, it can tell', async ({ signIn, context, world, guard }) => {
  const page = await signIn('rider');
  await deaf(page);
  await open(page);
  world.lose('anilist', { match: saves, times: 1 });
  const [show] = await rateAll(page, ['9']);
  const row = toConfirm(page).locator('li'), check = toConfirm(page).getByRole('button', { name: 'Check list' });
  const own = world.hold('anilist', { match: checks, times: 1 });
  await check.click();
  await own.arrived();
  await otherTabChecks(context, 'Saved');
  await page.bringToFront();
  own.release();
  await expect(check).not.toHaveAttribute('aria-disabled');
  await expect(row).toHaveText([`${show} Your 9 may or may not be saved.`]);
  await check.click();
  await expect(row).toHaveText([`${show} Saved: AniList has a score of 9.`]);
  await expect(page.locator('.rate-count')).toHaveText('3 to rate · 1 rated now');
  expect(guard.requests('anilist', checks)).toHaveLength(3);
  expect(guard.requests('anilist', saves)).toHaveLength(1);
});

// The 9 is this page's, but while Undo checks it another tab gives a 7, loses the answer and finds out it was saved.
// This page may not have heard, and the 7's record is gone again: only that one was settled meanwhile is still kept.
for (const word of ['before', 'after', 'never']) test(`Undo, while another tab gives a 7 and settles it, heard of ${word === 'never' ? word : `${word} the answer`}: the 7 is never cleared`, async ({ signIn, context, world, guard }) => {
  const page = await signIn('rider');
  if (word !== 'before') await deaf(page);
  await open(page);
  world.lose('anilist', { match: saves, times: 1 });
  const [show] = await rateAll(page, ['9']);
  const row = toConfirm(page).locator('li');
  await expect(row).toBeVisible();
  const own = world.hold('anilist', { match: checks, times: 1 }); // AniList has answered: 9
  await page.keyboard.press('u');
  await own.arrived();
  world.accounts.rider.entries.get(9508).score = 7;
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(now => {
    const old = Object.keys(localStorage).find(k => k.startsWith('animetro.unconfirmed.')), c = JSON.parse(localStorage.getItem(old)), id = 'theirs';
    localStorage.removeItem(old); // replaced by the newer score
    localStorage.setItem(`animetro.unconfirmed.${c.rider}.${id}`, JSON.stringify({ ...c, id, sent: { score: 7 }, before: {}, at: now, end: now }));
  }, await tab.evaluate(() => Date.now()));
  await tab.close();
  await otherTabChecks(context, 'Saved: AniList has a score of 7 out of 10');
  await page.bringToFront();
  own.release();
  await expect(page.getByText(`Couldn't check ${show} with AniList, so nothing was undone.`).first()).toBeVisible();
  if (word === 'after') await page.evaluate(() => globalThis.deliver());
  await expect(row).toHaveText([`${show} Your 9 may or may not be saved.`]);
  expect(guard.requests('anilist', ZERO)).toHaveLength(0);
  await page.keyboard.press('u'); // asked after all that: it can tell
  await expect(page.getByText(`AniList has 7 for ${show}, given somewhere else, so it was left as it is.`).first()).toBeVisible();
  await page.keyboard.press('u');
  await page.waitForTimeout(200);
  expect(guard.requests('anilist', ZERO)).toHaveLength(0);
  expect(world.accounts.rider.entries.get(9508).score).toBe(7);
});

// The same with nothing kept of this page's 9 when Undo asks: another tab had settled it, unheard.
for (const retry of [false, true]) test(`Undo of a 9 another tab settled unheard, while a third gives a 7 and settles it${retry ? ', heard of during a Check list that fails' : ''}: the 7 is never cleared`, async ({ signIn, context, world, guard }) => {
  const page = await signIn('rider');
  await deaf(page);
  await open(page);
  world.lose('anilist', { match: saves, times: 1 });
  const [show] = await rateAll(page, ['9']);
  const row = toConfirm(page).locator('li'), check = toConfirm(page).getByRole('button', { name: 'Check list' });
  const [change] = await kept(page);
  let own = world.hold('anilist', { match: checks, times: 1 });
  await check.click();
  await own.arrived();
  await otherTabChecks(context, 'Saved');
  await page.bringToFront();
  own.release();
  await expect(check).not.toHaveAttribute('aria-disabled');
  expect(await kept(page)).toEqual([]);
  own = world.hold('anilist', { match: checks, times: 1 }); // AniList has answered: 9
  await page.keyboard.press('u');
  await own.arrived();
  world.accounts.rider.entries.get(9508).score = 7;
  const tab = await context.newPage();
  await tab.goto('/packs/shadow-play/favicon.svg');
  await tab.evaluate(c => { const at = Date.now(); localStorage.setItem(`animetro.unconfirmed.${c.rider}.theirs`, JSON.stringify({ ...c, id: 'theirs', sent: { score: 7 }, before: {}, at, end: at })); }, change);
  await tab.close();
  await otherTabChecks(context, 'Saved: AniList has a score of 7 out of 10');
  await page.bringToFront();
  own.release();
  await expect(page.getByText(`Couldn't check ${show} with AniList, so nothing was undone.`).first()).toBeVisible();
  // "your 9 was saved", from before the 7: not this page's to undo by
  if (retry) {
    const failing = world.hold('anilist', { match: checks, times: 1, before: true });
    world.fail('anilist', { ...FAILED, match: checks, times: 1 });
    await check.click();
    await failing.arrived();
    await page.evaluate(() => globalThis.deliver());
    failing.release();
    await expect(check).not.toHaveAttribute('aria-disabled');
  } else await page.evaluate(() => globalThis.deliver());
  await expect(row).toHaveText([`${show} Your 9 may or may not be saved.`]);
  await page.keyboard.press('u'); // asked after all that: it can tell
  await expect(page.getByText(`AniList has 7 for ${show}, given somewhere else, so it was left as it is.`).first()).toBeVisible();
  expect(guard.requests('anilist', ZERO)).toHaveLength(0);
  expect(world.accounts.rider.entries.get(9508).score).toBe(7);
});

test('Undo of an unconfirmed 9, while another tab gives a 7 that AniList confirms: the 7 is never cleared', async ({ signIn, context, world, guard }) => {
  const page = await signIn('rider');
  await page.addInitScript(() => { globalThis.stored = 0; addEventListener('storage', e => { if (e.key?.startsWith('animetro.unconfirmed.')) globalThis.stored++; }); });
  await open(page);
  const tab = await open(await context.newPage()); // the same show is up there too
  await page.bringToFront();
  world.lose('anilist', { match: saves, times: 1 });
  const [show] = await rateAll(page, ['9']);
  await expect(toConfirm(page).locator('li')).toBeVisible();
  const own = world.hold('anilist', { match: checks, times: 1 }); // AniList has answered: 9
  await page.keyboard.press('u');
  await own.arrived();
  await tab.bringToFront();
  await expect(current(tab)).toHaveText(show);
  await tab.keyboard.press('7');
  await expect.poll(() => world.accounts.rider.entries.get(9508).score).toBe(7);
  await expect.poll(() => page.evaluate(() => globalThis.stored)).toBeGreaterThanOrEqual(2);
  await page.bringToFront();
  own.release();
  await expect(page.getByText(`Couldn't check ${show} with AniList, so nothing was undone.`).first()).toBeVisible();
  await page.keyboard.press('u');
  await expect(page.getByText(`AniList has 7 for ${show}, given somewhere else, so it was left as it is.`).first()).toBeVisible();
  expect(guard.requests('anilist', ZERO)).toHaveLength(0);
  expect(world.accounts.rider.entries.get(9508).score).toBe(7);
});

test('what another tab found out about an earlier 9 says nothing about a later one', async ({ signIn, context, world, guard }) => {
  const page = await signIn('rider');
  await deaf(page);
  await open(page);
  world.fail('anilist', { ...FAILED, match: saves, times: 1 });
  const [show] = await rateAll(page, ['9']);
  await expect(toConfirm(page).locator('li')).toBeVisible();
  await otherTabChecks(context, 'Not saved');
  await page.bringToFront();
  await page.keyboard.press('u'); // its own check: never saved, so back on the line
  await expect(current(page)).toHaveText(show);
  world.lose('anilist', { match: saves, times: 1 });
  await page.keyboard.press('9'); // this one is saved, its answer lost
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Your 9 may or may not be saved.`]);
  await page.evaluate(() => globalThis.deliver());
  await page.waitForTimeout(200);
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Your 9 may or may not be saved.`]);
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Saved: AniList has a score of 9.`]);
  await page.keyboard.press('u'); // this page's own: undone as usual
  await expect.poll(() => guard.requests('anilist', ZERO).length).toBe(1);
});

test('a score refused after another device gave one: back on the line, and Undo leaves that one alone', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider'));
  const [show] = await rateAll(page, ['9']);
  await expect.poll(() => scores(world)).toEqual([[9508, 9]]);
  world.fail('anilist', { ...FAILED, match: saves, times: 1 });
  await page.keyboard.press('u');
  await expect(toConfirm(page).locator('li')).toBeVisible();
  world.accounts.rider.entries.get(9508).score = 7; // on another device
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await expect(toConfirm(page).locator('li')).toHaveText([`${show} Not undone: AniList has 7 for it.`]);
  world.fail('anilist', { status: 400, body: '{"errors":[{"message":"Validation error.","status":400}],"data":null}', match: saves, times: 1 });
  await page.keyboard.press('8');
  await expect(page.getByText(`Couldn't save ${show}: Validation error.`)).toBeVisible();
  await expect(current(page)).toHaveText(show);
  await expect(page.locator('.rate-has')).toHaveText('AniList has 7 for it now.');
  await page.keyboard.press('u');
  await page.waitForTimeout(300);
  expect(guard.requests('anilist', ZERO)).toHaveLength(1); // the undo of the 9, which never got there
  expect(world.accounts.rider.entries.get(9508).score).toBe(7);
});

test('Done puts away what is settled; a score that wasn\'t saved stays, with its Rate again', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  world.fail('anilist', { ...FAILED, match: saves, times: 1 });
  const [first] = await rateAll(page, ['1']);
  await expect(page.locator('.rate-count')).toContainText('1 to confirm');
  world.lose('anilist', { match: saves, times: 1 });
  await rateAll(page, ['2', '3', '4']);
  const end = page.locator('.rate-done'), done = toConfirm(page).getByRole('button', { name: 'Done' });
  await expect(end).toContainText("2 shows' scores aren't confirmed yet");
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await expect(toConfirm(page).locator('li')).toHaveCount(2);
  await done.click();
  await expect(toConfirm(page).locator('li')).toHaveText([`${first} Not saved: AniList still has no score for it.Rate again`]);
  await expect(done).toHaveCount(0);
  await expect(end).toContainText("One score wasn't saved: you can rate it again below.");
  await expect(end).not.toContainText('Every show');
});

test('the end of the line doesn\'t say every show has a score while one is to confirm or wasn\'t saved', async ({ signIn, world }) => {
  const page = await open(await signIn('rider'));
  world.fail('anilist', { ...FAILED, match: saves, times: 1 });
  const [first] = await rateAll(page, ['1', '2', '3', '4']);
  const end = page.locator('.rate-done');
  await expect(end).toContainText("You rated 3 shows. One show's score isn't confirmed yet: check below.");
  await expect(end).not.toContainText('Every show');
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await expect(end).toContainText("You rated 3 shows. One score wasn't saved: you can rate it again below.");
  await toConfirm(page).getByRole('button', { name: 'Rate again' }).click();
  await expect(current(page)).toHaveText(first);
  await page.keyboard.press('5');
  await expect(end).toContainText("You rated 4 shows. Every show you've finished has a score.");
  await expect.poll(() => world.accounts.rider.entries.get(9508).score).toBe(5); // sent in the background, maybe still on its way
});

test('another account signing in during a check stops the page; what was asked is listed, not guessed', async ({ signIn, context, world, guard }) => {
  const { page, show } = await lostScore(signIn, world);
  page.on('dialog', d => void d.dismiss());
  const held = world.hold('anilist', { match: r => checks(r) || saves(r) });
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await rateAll(page, ['8']); // on its way, so the page stays up when the login changes
  await held.arrived(2);
  await signInElsewhere(context, world, 'other');
  await expect(stopped(page)).toContainText('Your AniList login changed');
  held.release();
  await expect(stopped(page).locator('.rate-sending')).toHaveCount(0);
  await expect(page.locator('.rate-maybe li')).toHaveText([`${show} · your 9`]);
  expect((await kept(page)).map(c => [c.rider, c.media])).toEqual([[101, 9508]]);
  expect(guard.requests('anilist', saves)).toHaveLength(2);
});

test('scores to confirm fit a 360 px window', async ({ signIn, world }) => {
  const page = await signIn('rider');
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  world.fail('anilist', { ...FAILED, match: saves, times: 2 });
  await rateAll(page, ['9', '8']);
  await expect(page.locator('.rate-count')).toHaveText('2 to rate · 2 to confirm');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await toConfirm(page).getByRole('button', { name: 'Check list' }).click();
  await expect(toConfirm(page).getByRole('button', { name: 'Rate again' })).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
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

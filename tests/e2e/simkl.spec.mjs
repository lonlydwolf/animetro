// Backup sync: a login that is cancelled stays cancelled, and a backup sends what it showed, at Simkl's pace.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

// Backup sync is paused in the app; these run it switched on, as it will be when it's back (simkl-paused.spec.mjs: off).
test.use({ backupSync: true });

const on = { 'animetro.sync': '1', 'animetro.simkl.client': 'synthetic-client' };
const connected = { ...on, 'animetro.simkl.token': JSON.stringify({ access: 'synthetic-simkl-access', refresh: 'synthetic-simkl-refresh', expires: Date.UTC(2030, 0, 1) }) };
const token = page => page.evaluate(() => localStorage.getItem('animetro.simkl.token'));
const polls = guard => guard.requests('simkl', r => r.url.includes('/oauth2/token'));
const open = async page => { await page.goto('/sync.html'); await settled(page); return page; };

test('cancelling the code stops asking, and a late approval is not taken', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider', on));
  await page.locator('#connect').click();
  await expect(page.locator('.pin-code')).toHaveText('TEST42');
  await expect.poll(() => polls(guard).length).toBeGreaterThan(0);
  await page.locator('#cancel').click();
  await expect(page.locator('#code')).toContainText('Cancelled.');
  const asked = polls(guard).length;
  world.simkl.login = 'approved';
  await page.waitForTimeout(2500); // two polls' worth
  expect(polls(guard)).toHaveLength(asked);
  expect(await token(page)).toBeNull();
  await expect(page.locator('#connect')).toBeEnabled();
});

test('turning sync off during the approval drops the token on its way', async ({ signIn, world }) => {
  const page = await open(await signIn('rider', on));
  world.simkl.login = 'approved';
  const held = world.hold('simkl', { match: r => r.url.pathname === '/oauth2/token' });
  await page.locator('#connect').click();
  await held.arrived();
  await page.locator('#off').click();
  held.release();
  await expect(page.locator('#on')).toBeVisible();
  await page.waitForTimeout(300);
  expect(await token(page)).toBeNull();
});

test('connect, check, send: one write at a time, at least 1.1 s apart', async ({ signIn, world, guard }) => {
  world.simkl.login = 'approved';
  world.simkl.unknown = [ID.planned];
  const page = await open(await signIn('rider', on));
  await page.locator('#connect').click();
  await page.locator('#check').click();
  await expect(page.locator('.sync-sum')).toContainText('titles to update');
  expect(world.simkl.writes).toEqual([]); // looking sends nothing
  await page.locator('#send').click();
  await expect(page.locator('#progress')).toContainText('Done.', { timeout: 15_000 });
  await expect(page.locator('#progress')).toContainText("couldn't find 1 title");
  const sent = guard.requests('simkl', r => r.url.includes('/sync/') && r.method === 'POST');
  expect(sent.length).toBeGreaterThanOrEqual(3);
  for (let i = 1; i < sent.length; i++) expect(sent[i].at - sent[i - 1].at).toBeGreaterThanOrEqual(1000);
  expect(world.writes).toEqual([]); // and AniList is never changed
});

test('a backup of one show counts 1 title, 1 episode and 1 score', async ({ signIn, world }) => {
  world.accounts.empty.entries.set(ID.harbor, { ...world.accounts.rider.entries.get(ID.harbor), progress: 1, score: 7 });
  const page = await open(await signIn('empty', connected));
  await page.locator('#check').click();
  await expect(page.locator('.sync-sum > div')).toHaveText(['1title to update', '1new on Simkl', '1episode', '1score']);
});

test('a renewed login and one Too Many Requests do not stop a backup', async ({ signIn, world }) => {
  const page = await open(await signIn('rider', { ...connected, 'animetro.simkl.token': JSON.stringify({ access: 'an-old-one', refresh: 'synthetic-simkl-refresh', expires: Date.UTC(2030, 0, 1) }) }));
  world.rateLimit('simkl', { seconds: 1, match: r => r.url.pathname === '/sync/history' });
  await page.locator('#check').click();
  await page.locator('#send').click();
  await expect(page.locator('#progress')).toContainText('Done.', { timeout: 15_000 });
  expect(JSON.parse(await token(page)).access).toBe('synthetic-simkl-access');
  expect(world.simkl.writes.filter(w => w.path === '/sync/history')).toHaveLength(1);
});

// A backup that stops partway leaves Simkl with what was sent before the stop. Nothing resends by itself; Check reads
// Simkl again and plans from what it has (the fixture's library doesn't take the writes in, so only the stop is shown).
const writes = (guard, path) => guard.requests('simkl', r => r.method === 'POST' && r.url.includes(path));

test('a backup Simkl fails partway stops there: what came before is kept, nothing after is sent, Check is offered', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider', connected));
  world.fail('simkl', { status: 500, body: '{"error":"server_error"}', match: r => r.url.pathname === '/sync/add-to-list' });
  await page.locator('#check').click();
  await page.locator('#send').click();
  await expect(page.locator('#progress')).toContainText('Simkl answered 500. Nothing after this point was sent. Press "Check what would change" again to pick up where it stopped.', { timeout: 15_000 });
  expect(world.simkl.writes.map(w => w.path)).toEqual(['/sync/history']);
  expect(writes(guard, '/sync/add-to-list')).toHaveLength(1); // sent once, not again
  expect(writes(guard, '/sync/ratings')).toHaveLength(0);
  await expect(page.locator('#check')).toBeEnabled();
  expect(world.writes).toEqual([]); // AniList is never changed
});

test('a write whose answer is cut off after Simkl took it counts as sent: the backup goes on, nothing twice', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider', connected));
  world.lose('simkl', { times: 1, match: r => r.url.pathname === '/sync/history' });
  await page.locator('#check').click();
  await page.locator('#send').click();
  await expect(page.locator('#progress')).toContainText('Done.', { timeout: 15_000 });
  expect(world.simkl.writes.map(w => w.path)).toEqual(['/sync/history', '/sync/add-to-list', '/sync/ratings']);
  expect(writes(guard, '/sync/history')).toHaveLength(1);
});

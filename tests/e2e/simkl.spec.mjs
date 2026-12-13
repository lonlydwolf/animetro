// Backup sync: a login that is cancelled stays cancelled, and a backup sends what it showed, at Simkl's pace.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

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

test('a renewed login and one Too Many Requests do not stop a backup', async ({ signIn, world }) => {
  const page = await open(await signIn('rider', { ...connected, 'animetro.simkl.token': JSON.stringify({ access: 'an-old-one', refresh: 'synthetic-simkl-refresh', expires: Date.UTC(2030, 0, 1) }) }));
  world.rateLimit('simkl', { seconds: 1, match: r => r.url.pathname === '/sync/history' });
  await page.locator('#check').click();
  await page.locator('#send').click();
  await expect(page.locator('#progress')).toContainText('Done.', { timeout: 15_000 });
  expect(JSON.parse(await token(page)).access).toBe('synthetic-simkl-access');
  expect(world.simkl.writes.filter(w => w.path === '/sync/history')).toHaveLength(1);
});

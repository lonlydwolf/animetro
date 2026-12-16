// Backup sync as it ships: paused. Nobody new is offered it, nothing is asked of Simkl, and someone who connected it
// before can still make this browser forget their Simkl client ID and login, signed in to AniList or not.
import { test, expect, settled } from './fixtures.mjs';

const KEYS = ['animetro.sync', 'animetro.simkl.client', 'animetro.simkl.token'];
const token = JSON.stringify({ access: 'synthetic-simkl-access', refresh: 'synthetic-simkl-refresh', expires: Date.UTC(2026, 4, 12, 12) }); // due for renewal
const LEFT = {
  connected: { 'animetro.sync': '1', 'animetro.simkl.client': 'synthetic-client', 'animetro.simkl.token': token },
  'only a client ID': { 'animetro.sync': '1', 'animetro.simkl.client': 'synthetic-client' },
  'a client ID with sync already off': { 'animetro.simkl.client': 'synthetic-client' },
  'only the switch': { 'animetro.sync': '1' },
};
const stored = page => page.evaluate(keys => keys.map(k => localStorage.getItem(k)), KEYS);
// every request for Simkl the guard saw: answered, refused or preflight
const simkl = guard => guard.log.filter(e => e.service === 'simkl');
const open = async (page, path) => { await page.goto(path); await settled(page); return page; };
const offered = page => page.locator('a[href*="simkl.com"], a[href*="bingers"], #on, #connect, #client, #check, #send');

for (const account of ['guest', 'rider']) {
  test(`sync.html for someone new, as ${account}: paused, nothing to set up, nothing asked of Simkl`, async ({ signIn, guard }) => {
    const page = await open(await signIn(account), '/sync.html');
    await expect(page.locator('main')).toContainText('Backup sync is paused');
    await expect(page.locator('main')).toContainText('Nothing from Simkl is kept in this browser');
    await expect(offered(page)).toHaveCount(0);
    await expect(page.locator('#forget')).toHaveCount(0);
    expect(simkl(guard)).toEqual([]);
  });

  test(`My pass for someone new, as ${account}: no Backup sync`, async ({ signIn, guard }) => {
    const page = await open(await signIn(account), '/pass.html');
    await expect(page.locator('main')).toContainText(account === 'rider' ? 'Rider since 2018' : 'Log in with AniList');
    await expect(page.locator('a[href="sync.html"]')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Backup sync');
    expect(simkl(guard)).toEqual([]);
  });
}

for (const [left, settings] of Object.entries(LEFT)) {
  for (const account of ['guest', 'rider']) {
    test(`with ${left} from before, as ${account}: My pass leads to forgetting it, and only that sends nothing and deletes it`, async ({ signIn, guard }) => {
      const page = await open(await signIn(account, settings), '/pass.html');
      const before = await stored(page);
      const link = page.locator('a[href="sync.html"]');
      await expect(link).toContainText('Backup sync is paused');
      await expect(link).toContainText('Forget Simkl');
      await link.click();
      await settled(page);
      await expect(page.locator('main')).toContainText('Backup sync is paused');
      await expect(offered(page)).toHaveCount(0);
      await page.reload(); // opening the pages forgets nothing by itself
      await settled(page);
      expect(await stored(page)).toEqual(before);
      await page.locator('#forget').click();
      await expect(page.locator('main')).toContainText('Nothing from Simkl is kept in this browser');
      await expect(page.locator('#forget')).toHaveCount(0);
      expect(await stored(page)).toEqual([null, null, null]);
      await open(page, '/pass.html');
      await expect(page.locator('a[href="sync.html"]')).toHaveCount(0);
      expect(simkl(guard)).toEqual([]);
    });
  }
}

test('forgetting Simkl leaves AniList, the write pacing and every other setting alone', async ({ signIn, world, guard }) => {
  const page = await open(await signIn('rider', { ...LEFT.connected, 'animetro.simkl.lastWrite': '1', 'animetro.adult': '1' }), '/sync.html');
  await page.locator('#forget').click();
  await expect(page.locator('#forget')).toHaveCount(0);
  const kept = await page.evaluate(() => ['animetro.token', 'animetro.simkl.lastWrite', 'animetro.adult'].map(k => localStorage.getItem(k)));
  expect(kept).toEqual([world.accounts.rider.token, '1', '1']);
  expect(simkl(guard)).toEqual([]);
});

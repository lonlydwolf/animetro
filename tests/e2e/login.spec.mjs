// Logging in: through AniList's page and back, and only with an answer to a login this browser started.
import { test, expect, settled } from './fixtures.mjs';

const stored = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const connect = async page => {
  await page.goto('/pass.html');
  await page.locator('#oauth input[name=client]').fill('12345');
  await page.locator('#oauth').getByRole('button').click();
};

test('log in through AniList, then disconnect', async ({ signIn, guard, world }) => {
  const page = await signIn('guest');
  await connect(page);
  await expect(page.locator('.ic-who')).toContainText('test_rider');
  expect(guard.requests('anilist-site')).toHaveLength(1);
  expect(new URL(page.url()).hash).toBe(''); // no token left in the address
  expect(await stored(page, 'animetro.token')).toBe(world.accounts.rider.token);
  await page.locator('#logout').click();
  await expect(page.locator('#uname')).toBeVisible();
  expect(await stored(page, 'animetro.token')).toBeNull();
});

test('an answer with another state is ignored', async ({ signIn, world }) => {
  world.loginState = 'not-the-one-it-was-given';
  const page = await signIn('guest');
  await connect(page);
  await expect(page.getByText(/Ignored a login link this app didn't start/)).toBeVisible();
  await expect(page.locator('#uname')).toBeVisible();
  expect(await stored(page, 'animetro.token')).toBeNull();
  expect(new URL(page.url()).hash).toBe('');
});

test('an answer that arrives while My pass is open is taken in', async ({ signIn, world }) => {
  const page = await signIn('guest');
  await page.goto('/pass.html');
  await settled(page);
  await page.evaluate(token => { localStorage.setItem('animetro.loginState', 'state-1'); location.hash = `access_token=${token}&state=state-1`; }, world.accounts.rider.token);
  await expect(page.locator('.ic-who')).toContainText('test_rider');
  expect(new URL(page.url()).hash).toBe('');
});

test('an answer that arrives while logged in changes nothing', async ({ signIn, world }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await page.evaluate(token => { localStorage.setItem('animetro.loginState', 'state-1'); location.hash = `access_token=${token}&state=state-1`; }, world.accounts.other.token);
  await expect.poll(() => new URL(page.url()).hash).toBe('');
  await expect(page.locator('.ic-who')).toContainText('test_rider');
  expect(await stored(page, 'animetro.token')).toBe(world.accounts.rider.token);
});

test('a username is enough to read a list', async ({ signIn }) => {
  const page = await signIn('guest');
  await page.goto('/pass.html');
  await page.locator('#uname input[name=name]').fill('quiet_reader');
  await page.locator('#uname').getByRole('button').click();
  await expect(page.locator('.ic-who')).toContainText('read only');
});

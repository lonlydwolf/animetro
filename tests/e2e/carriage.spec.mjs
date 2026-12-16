// Shared carriage (map.html?with=<friend>): a friend's list that can't be read says so, and leaves you signed in. Which
// answer AniList really gives for a private list, asked with a login, is unknown (issue #11): the fixtures answer it as
// "Private User" (404) next to the user, and the 401 below is made up, to show what the app would do with one.
import { test, expect, settled } from './fixtures.mjs';

const friendsList = world => r => r.fields?.includes('MediaListCollection') && r.variables?.u === world.accounts.private.id;
const lookUp = name => r => r.fields?.length === 1 && r.fields[0] === 'User' && r.variables?.n === name;
const UNAUTHORIZED = JSON.stringify({ errors: [{ message: 'Unauthorized.', status: 401 }], data: null });
// What reached AniList after the request `asked` picks out: nothing, when the page asks no more of it (no check on your login)
const after = (guard, asked) => { const all = guard.requests('anilist'); return all.slice(all.findIndex(asked) + 1); };
const token = page => page.evaluate(() => localStorage.getItem('animetro.token'));

test("a friend whose list is private, answered as the fixtures do: the page says so, and you stay signed in", async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  await page.goto('/map.html?with=private_rider');
  await settled(page);
  await expect(page.getByRole('alert')).toHaveText("private_rider's list is private, so there's nothing to ride along with.");
  expect(await token(page)).toBe(world.accounts.rider.token);
  await expect(page.getByRole('banner').getByRole('link', { name: 'test_rider' })).toBeVisible();
  expect(guard.requests('anilist', friendsList(world)).map(r => [r.status, r.personal])).toEqual([[404, true]]); // asked with your login
});

test("a 401 about a friend's list (simulated): the page says it couldn't load it, you stay signed in, and nothing else is asked", async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  world.fail('anilist', { status: 401, body: UNAUTHORIZED, match: friendsList(world), times: 1 });
  await page.goto('/map.html?with=private_rider');
  await settled(page);
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText("Couldn't load private_rider's map: Unauthorized. Retry"); // not "private": AniList didn't say so
  expect(await token(page)).toBe(world.accounts.rider.token);
  await expect(page.getByRole('banner').getByRole('link', { name: 'test_rider' })).toBeVisible();
  expect(guard.requests('anilist', friendsList(world)).map(r => [r.status, r.personal])).toEqual([[401, true]]);
  expect(after(guard, friendsList(world))).toEqual([]);
  // Retry asks again; this time the fixtures answer as for any private list
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(alert).toHaveText("private_rider's list is private, so there's nothing to ride along with.");
  expect(await token(page)).toBe(world.accounts.rider.token);
});

test("a 401 looking the friend up by name (simulated): the page says so and offers Retry, and you stay signed in", async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  world.fail('anilist', { status: 401, body: UNAUTHORIZED, match: lookUp('private_rider') });
  await page.goto('/map.html?with=private_rider');
  await settled(page);
  await expect(page.getByRole('alert')).toHaveText("Couldn't look up private_rider: Unauthorized. Retry");
  expect(await token(page)).toBe(world.accounts.rider.token);
  await expect(page.getByRole('banner').getByRole('link', { name: 'test_rider' })).toBeVisible();
  expect(guard.requests('anilist', lookUp('private_rider')).map(r => [r.status, r.personal])).toEqual([[401, true]]);
  expect(after(guard, lookUp('private_rider'))).toEqual([]);
});

test("a username-only rider: a 401 about a friend's list (simulated) keeps the saved username", async ({ signIn, world, guard }) => {
  const page = await signIn('reader');
  world.fail('anilist', { status: 401, body: UNAUTHORIZED, match: friendsList(world) });
  await page.goto('/map.html?with=private_rider');
  await settled(page);
  await expect(page.getByRole('alert')).toContainText("Couldn't load private_rider's map");
  expect(await page.evaluate(() => localStorage.getItem('animetro.user'))).toBe(world.accounts.reader.name);
  expect(guard.requests('anilist', friendsList(world)).map(r => [r.status, r.personal])).toEqual([[401, false]]); // no login to send
});

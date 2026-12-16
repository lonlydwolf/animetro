// Shared carriage (map.html?with=<friend>): a friend's list that can't be read says so, and leaves you signed in. Which
// answer AniList really gives for a private list, asked with a login, is unknown (issue #11): the fixtures answer it as
// "Private User" (404) next to the user, and the 401 below is made up, to show what the app would do with one.
import { test, expect, knownBug, settled } from './fixtures.mjs';

const friendsList = world => r => r.fields?.includes('MediaListCollection') && r.variables?.u === world.accounts.private.id;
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

test("a 401 about a friend's list (simulated) signs you out", async ({ signIn, world, guard }) => {
  const page = await signIn('rider');
  world.fail('anilist', { status: 401, body: JSON.stringify({ errors: [{ message: 'Unauthorized.', status: 401 }], data: null }), match: friendsList(world) });
  await page.goto('/map.html?with=private_rider');
  await expect(page.getByRole('link', { name: 'Connect AniList' }).first()).toBeVisible(); // the page started over, logged out
  expect(guard.requests('anilist', friendsList(world))).toHaveLength(1);
  await knownBug("an error about a friend's list is taken as your own login expiring: you are signed out instead of told the list can't be read",
    async () => expect(await token(page)).toBe(world.accounts.rider.token));
});

// Your profile, kept in this browser between visits (backend/account/identity.ts), as the pages use it. When it is asked
// again and what is never used of it: tests/backend/account/kept-profile.test.mjs.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const profiles = r => ['Viewer', 'User'].includes(r.fields?.join());
const asked = guard => guard.requests('anilist', profiles).length;
const kept = page => page.evaluate(() => localStorage.getItem('animetro.me'));

test('a new visit shows Home without waiting for who you are, and learns a new name behind it', async ({ signIn, context, world, guard }) => {
  const first = await signIn('rider');
  await first.goto('/index.html');
  await settled(first);
  await first.close();
  await context.clock.fastForward(3600_000);
  world.accounts.rider.name = 'renamed_rider';
  const held = world.hold('anilist', { match: profiles });
  const page = await context.newPage(); // a tab of its own: nothing left but what the browser keeps
  await page.goto('/index.html');
  await held.arrived();
  await expect(page.locator(`.ride[data-id="${ID.harbor}"] [data-plus]`)).toBeVisible();
  await expect(page.locator('main h1')).toHaveText('test_rider');
  held.release();
  await expect.poll(() => kept(page)).toContain('renamed_rider');
  await page.reload();
  await expect(page.locator('main h1')).toHaveText('renamed_rider');
  expect(asked(guard)).toBe(2); // one for each visit
});

test('an edited profile gives a username no way to save, and another rider\'s changes stay hidden', async ({ signIn, guard }) => {
  const change = { id: 'x', rider: 101, media: ID.harbor, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 }, at: 1778580000000 - 60_000, end: 1778580000000 - 59_000, until: 1778580000000 + 86_400_000 };
  const page = await signIn('reader', { 'animetro.unconfirmed.101.x': JSON.stringify(change) });
  await page.goto('/index.html');
  await settled(page);
  await page.evaluate(() => {
    const me = JSON.parse(localStorage.getItem('animetro.me'));
    localStorage.setItem('animetro.me', JSON.stringify({ ...me, canWrite: true, user: { ...me.user, id: 101, canWrite: true } }));
  });
  for (const path of ['/index.html', '/pass.html', `/anime.html?id=${ID.harbor}`]) {
    await page.goto(path);
    await settled(page);
    await expect(page.locator('[data-plus], [data-complete], [data-check], #pending:visible')).toHaveCount(0);
  }
  expect(asked(guard)).toBe(2); // the edited one was not used
  expect(guard.requests('anilist', r => r.mutation)).toHaveLength(0);
});

test('Disconnect in one tab: the profile is gone, and the other open tab does not bring it back', async ({ signIn, context, world }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await context.clock.fastForward(3600_000);
  const held = world.hold('anilist', { match: profiles });
  const other = await context.newPage();
  await other.goto('/index.html');
  await held.arrived(); // the other tab is asking who you are
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.locator('main')).toContainText('Log in with AniList');
  held.release();
  await expect(other.getByRole('heading', { name: 'All aboard' })).toBeVisible();
  await expect.poll(() => kept(other)).toBeNull();
});

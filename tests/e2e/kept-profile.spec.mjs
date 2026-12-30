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

// The edited copy names another rider and says it can write; that rider left an unconfirmed change in this browser too.
for (const [as, id] of [['reader', null], ['rider', 101]]) {
  test(`an edited profile changes nothing for ${as}: not who can save, nor whose changes show`, async ({ signIn, guard }) => {
    const change = (rider, media) => ({ id: `x${rider}`, rider, media, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 }, at: 1778580000000 - 60_000, end: 1778580000000 - 59_000, until: 1778580000000 + 86_400_000 });
    const page = await signIn(as);
    await page.goto('/index.html');
    await settled(page);
    const mine = await page.evaluate(() => JSON.parse(localStorage.getItem('animetro.me')).user.id);
    if (id) expect(mine).toBe(id);
    await page.evaluate(([mine, changes]) => {
      for (const c of changes) {
        localStorage.setItem(`animetro.unconfirmed.${c.rider}.${c.id}`, JSON.stringify(c));
        localStorage.setItem(`animetro.unconfirmed-checked.${c.rider}.${c.id}`, JSON.stringify({ at: c.end, until: c.until })); // or the automatic check may settle it first
      }
      const me = JSON.parse(localStorage.getItem('animetro.me'));
      const edited = JSON.stringify({ ...me, canWrite: true, user: { ...me.user, id: mine === 102 ? 101 : 102, canWrite: true } });
      for (const area of [localStorage, sessionStorage]) area.setItem('animetro.me', edited);
    }, [mine, [change(102, ID.harbor), change(101, ID.lantern)]]);
    await page.goto('/pass.html');
    await settled(page);
    await expect(page.locator('#pending li')).toHaveCount(id ? 1 : 0);
    await expect(page.locator(`#pending a[href*="id=${ID.lantern}"]`)).toHaveCount(id ? 1 : 0); // the rider's own
    expect(asked(guard)).toBe(2); // the edited one was not used
    await page.goto('/index.html');
    await settled(page);
    if (id) await expect(page.locator('[data-plus]').first()).toBeVisible();
    else await expect(page.locator('[data-plus], [data-complete]')).toHaveCount(0);
    expect(guard.requests('anilist', r => r.mutation)).toHaveLength(0);
  });
}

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

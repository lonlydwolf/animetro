// Every page, for someone who isn't logged in and for lists of every size: it finishes loading, shows what it is for and
// asks for nothing the fixtures don't know (fixtures.mjs checks that for every test).
import { test, expect, knownBug, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

// page: [what a guest sees, what a rider sees]
const PAGES = {
  'index.html': ['All aboard', 'Harbor of Small Gods'],
  'search.html?q=lantern': ['Paper Lantern Express', 'Paper Lantern Express'],
  'explore.html': ['Grand Circle Line', 'Hide anything I\'ve watched'],
  'foryou.html': ['Picks need a pass', 'Next stops'],
  'map.html': ['Connect AniList', 'stations ridden'],
  'history.html': ['Connect AniList', 'Ride calendar'],
  'rate.html': ['Connect AniList and log in', '4 to rate'],
  'departures.html': ['Paper Lantern Express: Terminus', 'Only shows on my list'],
  'gacha.html': ['Ticket class', 'Ticket class'],
  'quiz.html': ['Connect AniList', 'Turn on opening jingles'],
  'tickets.html': ['Connect AniList', '18 stubs collected'],
  'pass.html': ['Log in with AniList', 'Rider since 2018'],
  'sync.html': ['Backup sync is paused', 'Backup sync is paused'],
  [`line.html?id=${ID.lantern}`]: ['Second Departure', 'of the line ridden'],
  [`anime.html?id=${ID.lantern}`]: ['Connect AniList to track', 'Ep 12 / 12'],
};
const name = path => path.split('?')[0];
for (const [path, texts] of Object.entries(PAGES)) {
  for (const [i, account] of ['guest', 'rider'].entries()) {
    test(`${name(path)} as ${account}`, async ({ signIn }) => {
      const page = await signIn(account);
      await page.goto(`/${path}`);
      await settled(page);
      await expect(page.locator('main')).toContainText(texts[i], { useInnerText: true });
    });
  }
}

// too wide for the large account at 360 px, and why
const WIDE = {
  'index.html': "the greeting doesn't wrap a 20-letter username", 'foryou.html': "the heading doesn't wrap a 20-letter username",
  'pass.html': "a station stamp's tooltip sticks out past the edge",
};
// The lists that break layouts: none, a very long one with a long name, and one that can only be read.
for (const [account, width] of [['empty', 360], ['large', 360], ['reader', 768]]) {
  test(`no page is wider than the window, as ${account} at ${width} px`, async ({ signIn }) => {
    test.setTimeout(90_000);
    const page = await signIn(account);
    await page.setViewportSize({ width, height: 740 });
    for (const path of Object.keys(PAGES)) {
      await page.goto(`/${path}`);
      await settled(page);
      const { scroll, inner } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: innerWidth }));
      if (account === 'large' && WIDE[path]) await knownBug(`${path} is ${scroll} px wide in a ${inner} px window: ${WIDE[path]}`, () => expect(scroll).toBeLessThanOrEqual(inner));
      else expect.soft(scroll, `${name(path)} scrolls sideways`).toBeLessThanOrEqual(inner);
      expect.soft(await page.locator('main').innerText(), name(path)).not.toMatch(/\b(undefined|NaN|\[object Object\])\b/);
    }
  });
}

test('the app uses its own fonts', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/index.html');
  await settled(page);
  expect(await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replaceAll('"', '')))).toEqual(expect.arrayContaining(['Dela Gothic One', 'Zen Kaku Gothic New']));
});

test('a read-only rider gets no buttons that save', async ({ signIn, world }) => {
  const page = await signIn('reader');
  for (const path of ['index.html', 'pass.html', `line.html?id=${ID.lantern}`]) {
    await page.goto(`/${path}`);
    await settled(page);
    await expect(page.locator(':is([data-plus], [data-complete], #plan-all, [data-plan]):visible')).toHaveCount(0);
  }
  await page.goto('/rate.html');
  await expect(page.locator('main')).toContainText('a username alone can only read your list');
  expect(world.writes).toEqual([]);
});

// Every page, for someone who isn't logged in and for lists of every size: it finishes loading, shows what it is for and
// asks for nothing the fixtures don't know (fixtures.mjs checks that for every test).
import { test, expect, settled } from './fixtures.mjs';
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
      expect.soft(scroll, `${name(path)} scrolls sideways`).toBeLessThanOrEqual(inner);
      expect.soft(await page.locator('main').innerText(), name(path)).not.toMatch(/\b(undefined|NaN|\[object Object\])\b/);
    }
  });
}

// AniList's longest, with nowhere to break: an everyday one, and the widest there is
for (const [name, lines] of [['nightskywandererkun2', 1], ['W'.repeat(20), 2]]) {
  test(`Home and For you fit a narrow window, greeting ${name}`, async ({ signIn, world }) => {
    world.accounts.other.name = name;
    const page = await signIn('other'), heading = page.locator('main h1');
    for (const path of ['index.html', 'foryou.html']) {
      await page.setViewportSize({ width: 1280, height: 740 });
      await page.goto(`/${path}`);
      await settled(page);
      await expect(heading).toHaveText(name);
      for (const width of [768, 390, 360, 320]) { // ever narrower, so type still drawn for the last width is too big, not too small
        await page.setViewportSize({ width, height: 740 });
        await expect.poll(() => heading.evaluate(h => {
          const text = document.createRange(), box = h.getBoundingClientRect();
          text.selectNodeContents(h);
          return { page: document.documentElement.scrollWidth, inside: text.getBoundingClientRect().right <= box.right + 1, lines: Math.round(box.height / parseFloat(getComputedStyle(h).lineHeight)) };
        }), `${path} at ${width} px`).toEqual({ page: width, inside: true, lines });
      }
    }
  });
}

// The same in the rest of the big type, which wraps instead: 30 letters with nowhere to break, a real kind of title with
// one long word in it, and a friend with AniList's longest name in one of the widest letters
const WORD = 'Supercalifragilisticexpialidoc', TITLE = 'Yahari Ore no Seishun Love Comedy wa Machigatteiru. Kan', FRIEND = 'M'.repeat(20);
const quiz = async page => {
  await page.locator('[data-quiz="start"]').click();
  await page.locator('[data-pick]').first().click();
};
const LONG = [
  // where, page, the element that holds the text, the texts and what to click first; the whole page must fit too
  ['the show page', `anime.html?id=${ID.lantern}`, '.anime-top h1', [WORD, TITLE]],
  ['a line', `line.html?id=${ID.lantern}`, '.line-hero h1', [WORD]],
  ['the quiz', 'quiz.html', '.quiz-reveal h3', [WORD, TITLE], { act: quiz, storage: { 'animetro.jingles': '1' } }],
  ["My pass's pick for tonight", 'pass.html', '.tonight b', [WORD], { act: page => page.locator('#pick').click() }],
  ['a studio on My map', 'map.html', '.district-name', [WORD]],
  ['a friend on My map', `map.html?with=${FRIEND}`, '.district-name', [FRIEND]],
  ['History', 'history.html', '.log-row p', [WORD]],
  ['For you', 'foryou.html', '.because', [WORD]],
];
for (const [where, path, selector, texts, { act, storage } = {}] of LONG) {
  for (const text of texts) {
    test(`${where} fits a narrow window, with ${text}`, async ({ signIn, world }) => {
      for (const m of world.shows.values()) Object.assign(m, { title: { ...m.title, english: text }, studio: text });
      world.accounts.other.name = FRIEND;
      const page = await signIn('rider', storage);
      await page.setViewportSize({ width: 390, height: 740 });
      await page.goto(`/${path}`);
      await settled(page);
      await act?.(page);
      const box = page.locator(selector, { hasText: text }).first();
      await expect(box).toBeVisible();
      for (const width of [390, 360, 320]) {
        await page.setViewportSize({ width, height: 740 });
        await expect.poll(() => box.evaluate(el => {
          const text = document.createRange(), right = Math.min(el.getBoundingClientRect().right, innerWidth);
          text.selectNodeContents(el);
          return { page: document.documentElement.scrollWidth, inside: text.getBoundingClientRect().right <= right + 1 };
        }), `at ${width} px`).toEqual({ page: width, inside: true });
      }
    });
  }
}

// A line's transfer and branch rows on a phone, with both branches on your list: each name keeps at least half its row,
// and its status tag sits clear of it
test('a line\'s transfer and branch rows keep their names readable on a phone', async ({ signIn, world }) => {
  const list = world.accounts.rider.entries, lantern = list.get(ID.lantern);
  for (const [i, id, status] of [[1, ID.lanternAlt, 'COMPLETED'], [2, ID.lanternSpin, 'PAUSED']]) list.set(id, { ...lantern, id: 7000 + i, mediaId: id, media: world.shows.get(id), status, progress: 1 });
  const page = await signIn('rider');
  await page.goto(`/line.html?id=${ID.lantern}`);
  await settled(page);
  await expect(page.locator('.branch .tag')).toHaveCount(2);
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await expect.poll(() => page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      rows: [...document.querySelectorAll('.branch')].map(b => {
        const row = b.getBoundingClientRect(), name = b.querySelector('.branch-text').getBoundingClientRect(), tag = b.querySelector('.tag').getBoundingClientRect();
        const apart = tag.left >= name.right || tag.top >= name.bottom; // beside the name or under it, never on it
        return { name: name.width >= row.width / 2, apart, inside: row.right <= innerWidth };
      }),
    })), `at ${width} px`).toEqual({ page: width, rows: [{ name: true, apart: true, inside: true }, { name: true, apart: true, inside: true }] });
  }
});

// My map's Rewind on the narrowest phone: the page fits, and the year (Now) stays readable at the end of the slider's row
test('My map\'s Rewind fits a 320 px window, with Now beside the slider', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/map.html');
  await settled(page);
  await expect(page.locator('#rw-year')).toHaveText('Now');
  expect(await page.evaluate(() => {
    const box = el => el.getBoundingClientRect(), year = box(document.querySelector('#rw-year')), slider = box(document.querySelector('#rw'));
    const text = document.createRange();
    text.selectNodeContents(document.querySelector('#rw-year'));
    return {
      page: document.documentElement.scrollWidth,
      year: text.getBoundingClientRect().right <= year.right + 1 && year.right <= innerWidth - 16, // all of it, inside the page's margin
      beside: year.left >= slider.right && Math.abs((year.top + year.bottom) / 2 - (slider.top + slider.bottom) / 2) < 4,
      slider: slider.width >= 80, // still long enough to drag
    };
  })).toEqual({ page: 320, year: true, beside: true, slider: true });
});

test('a show\'s popularity is counted in words that fit the number', async ({ signIn, world }) => {
  const page = await signIn('guest'), popularity = page.locator('.side-box dt', { hasText: 'Popularity' }).locator('+ dd');
  for (const [n, words] of [[1, '1 user'], [0, '0 users'], [180000, '180,000 users']]) {
    world.shows.get(ID.lantern).popularity = n;
    await page.goto(`/anime.html?id=${ID.lantern}`);
    await settled(page);
    await expect(popularity).toHaveText(words);
    await page.evaluate(() => sessionStorage.clear()); // the show as it was is kept for a while
  }
  world.shows.get(ID.lantern).popularity = null; // AniList didn't say: no row, as for the other details
  await page.goto(`/anime.html?id=${ID.lantern}`);
  await settled(page);
  await expect(page.locator('.side-box')).toContainText('Favourites');
  await expect(popularity).toHaveCount(0);
});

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

test('in a browser there are no updates to look for: no badge, no button, nothing asked, even with one found before', async ({ signIn, guard }) => {
  const page = await signIn('rider', { 'animetro.update': '{"next":0,"release":{"version":"9.8.7","notes":""}}' });
  for (const path of ['index.html', 'about.html', 'pass.html']) {
    await page.goto(`/${path}`);
    await settled(page);
    await expect(page.locator('header.top .pass-name')).toHaveText('test_rider');
    await expect(page.locator('.update-badge, #check-updates, #updates')).toHaveCount(0);
  }
  expect(guard.requests('github')).toEqual([]);
  expect(guard.log.filter(e => e.kind === 'app' && e.url.includes('__update'))).toEqual([]);
});

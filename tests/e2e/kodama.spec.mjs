// Kodama, where docs/brand.md places her, at the size she was drawn for, beside real text; and never on an error,
// account or sign-in screen, not even while one is loading, nor the cab in its header: there the brand is text only.
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

const art = page => page.locator('img[src*="kodama-"]');
const shows = async (page, pose, size) => {
  const img = art(page);
  await expect(img).toHaveCount(1);
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('src', `img/brand/kodama-${pose}-${size}.png`);
  await expect(img).toHaveAttribute('srcset', `img/brand/kodama-${pose}-${size}@2x.png 2x`);
  await expect(img).toHaveAttribute('alt', ''); // the text beside her says it
  const box = await img.boundingBox();
  expect([box.width, box.height]).toEqual([size, size]);
  expect(await img.evaluate(i => i.complete && i.naturalWidth)).toBe(size);
};

test('a line loading: Kodama beckons above "Finding your line…", said once', async ({ signIn, world }) => {
  const page = await signIn('guest');
  const held = world.hold('anilist');
  await page.goto(`/line.html?id=${ID.lantern}`);
  await held.arrived();
  await shows(page, 'beckon', 144);
  await expect(page.getByRole('status')).toHaveText('Finding your line…');
  held.release();
  await settled(page);
  await expect(art(page)).toHaveCount(0);
});

test('nothing on the list yet: Kodama naps on Home, My map and the ticket album', async ({ signIn }) => {
  const page = await signIn('empty');
  for (const [path, heading, text] of [
    ['index.html', 'No journeys yet', 'Pick a series to start your map.'],
    ['map.html', 'No journeys yet', 'Pick a series to start your map.'],
    ['tickets.html', 'No ticket stubs yet', 'Finish a show and its stub turns up here.'],
  ]) {
    await page.goto(`/${path}`);
    await settled(page);
    await shows(page, 'nap', 256);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.locator('.kodama-empty')).toContainText(text);
    await expect(page.getByRole('link', { name: 'Discover anime →' })).toHaveAttribute('href', 'search.html');
  }
});

test('a list with shows on it has no nap, and the header keeps its cab', async ({ signIn }) => {
  const page = await signIn('rider');
  for (const path of ['index.html', 'map.html', 'tickets.html']) {
    await page.goto(`/${path}`);
    await settled(page);
    await expect(art(page)).toHaveCount(0);
    await expect(page.locator('.brand img.brand-mark')).toHaveAttribute('src', 'img/brand/mark-32.svg');
  }
});

test('completing a show on Home: Journey complete, Kodama pointing, the real counts and Share ticket', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/index.html');
  await settled(page);
  await page.locator(`.ride[data-id="${ID.last}"] [data-plus]`).click();
  const done = page.locator('.journey-done');
  await expect(done.getByRole('heading', { name: 'Journey complete' })).toBeVisible();
  await shows(page, 'point', 200);
  await expect(done).toContainText('One Stop Before Dawn');
  await expect(done).toContainText(/12 episodes · \d/);
  await expect(done.getByRole('link', { name: 'Share ticket' })).toHaveAttribute('href', `tickets.html?share=${ID.last}`);
  await done.getByRole('button', { name: 'Done' }).click();
  await expect(done).toHaveCount(0);
  await expect(art(page)).toHaveCount(0);
});

test('Share ticket opens the album with that stub ready to share', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/tickets.html');
  await settled(page);
  const stub = page.locator('.stub').nth(2), id = await stub.locator('[data-share]').getAttribute('data-share');
  const name = (await stub.getAttribute('aria-label')).replace(/^Stub \d+: /, '');
  await page.goto(`/tickets.html?share=${id}`);
  const save = page.locator('.share-dialog [data-save]');
  await expect(save).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toContain(`${name.replace(/\s+/g, '-')}-stub-`); // that show's stub
});

test('My pass: Kodama beckons beside the rider summary, and the foot links to About', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await shows(page, 'beckon', 144);
  await expect(page.locator('.persona-head')).toContainText('Your anime personality');
  await page.getByRole('link', { name: 'About Animetro' }).click();
  await expect(page).toHaveURL(/\/about\.html$/);
});

test('About: Kodama, the name, the tagline and the version, and no credits', async ({ signIn }) => {
  const page = await signIn('guest');
  await page.goto('/about.html');
  await settled(page);
  await shows(page, 'beckon', 256);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Animetro');
  await expect(page.locator('main')).toContainText('Anime watch orders as train lines.');
  await expect(page.locator('#version')).toHaveText(/^\d+\.\d+\.\d+$/);
  await expect(page.locator('body')).not.toContainText(/design|approved|GPT|Astra|lonlydwolf|Ko D\. Ama|Stationmaster/i); // credits are in docs/brand.md
});

// The screens she never appears on, in every state they can be in.
const NEVER = [
  ['signed out: My pass is sign-in', 'guest', 'pass.html', null],
  ['signed out: Home asks you to connect', 'guest', 'index.html', null],
  ['signed out: My map asks you to connect', 'guest', 'map.html', null],
  ['signed out: the album asks you to connect', 'guest', 'tickets.html', null],
  ['signed out: Rapid rating asks you to connect', 'guest', 'rate.html', null],
  ['signed out: For you asks you to connect', 'guest', 'foryou.html', null],
  ['signed out: History asks you to connect', 'guest', 'history.html', null],
  ['signed out: the quiz asks you to connect', 'guest', 'quiz.html', null],
  ['the backup sync account page', 'rider', 'sync.html', null],
  ['a private list on My map', 'private', 'map.html', null],
  ['AniList down: Home', 'rider', 'index.html', 'offline'],
  ['AniList down: My pass', 'rider', 'pass.html', 'offline'],
  ['AniList down: My map', 'rider', 'map.html', 'offline'],
  ['AniList down: the album', 'rider', 'tickets.html', 'offline'],
  ['AniList down: a line', 'guest', `line.html?id=${ID.lantern}`, 'offline'],
  ['AniList failing: a line', 'guest', `line.html?id=${ID.lantern}`, 'fail'],
  ['no such series', 'guest', 'line.html?q=nothing%20called%20this', null],
];
for (const [what, account, path, trouble] of NEVER) {
  test(`never on an error, account or sign-in screen: ${what}`, async ({ signIn, world }) => {
    const page = await signIn(account);
    if (trouble === 'offline') world.offline('anilist');
    if (trouble === 'fail') world.fail('anilist', { status: 500 });
    let seen = 0;
    page.on('request', r => { if (/kodama-/.test(r.url())) seen++; });
    await page.goto(`/${path}`);
    await settled(page);
    await expect(page.locator('main')).not.toBeEmpty();
    await expect(art(page)).toHaveCount(0);
    await expect(page.locator('.brand img, .brand svg')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Animetro home' })).toHaveText('Animetro');
    // a line beckons while it loads, and is gone once it turns out to be an error; any other screen never asks for her
    if (!path.startsWith('line.html')) expect(seen).toBe(0);
  });
}

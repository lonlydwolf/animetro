// Kodama's look: the pack in use from the first frame, on the header, the tab and the ticket stubs, and changed on an open
// page. Only the pack in use is asked for. (Which pack has which files: tests/frontend/brand/packs.test.mjs.)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, settled } from './fixtures.mjs';

// the app's own files a page asked for, with what they were answered
const files = (guard, match) => guard.log.filter(e => e.kind === 'app' && match.test(e.url)).map(e => [new URL(e.url, guard.origin).pathname, e.status]);
const web = path => readFileSync(join(process.env.ANIMETRO_TEST_WEB, path)); // this run's own build
const kodama = page => page.evaluate(() => document.documentElement.dataset.kodama);
const loaded = img => expect.poll(() => img.evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true);

test('Shadow Play is there before the first paint, and only its files are asked for', async ({ signIn, guard }) => {
  const page = await signIn('guest');
  // the first thing in <body> sees the pack and its styles already
  await page.addInitScript(() => new MutationObserver((_, o) => {
    if (!document.body) return;
    o.disconnect();
    globalThis.first = [document.documentElement.dataset.kodama, !!document.querySelector('head link[data-pack="shadow-play"]')];
  }).observe(document, { childList: true, subtree: true }));
  await page.goto('/index.html');
  await settled(page);
  expect(await page.evaluate(() => globalThis.first)).toEqual(['shadow-play', true]);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kodama-title'))).toContain('Zen Antique');
  const asked = files(guard, /\/packs\//);
  expect(asked.map(([f]) => f)).toContain('/packs/shadow-play/pack.css');
  expect(asked.filter(([f, status]) => status !== 200 || !/^\/packs\/(shared\.css|shadow-play\/)/.test(f))).toEqual([]);
  expect(asked.filter(([f]) => /pose-|cat-|icon-/.test(f)), 'her pictures wait for their moment').toEqual([]);
});

test('the header has her mark and the name, in the colors of light or dark mode', async ({ signIn }) => {
  const page = await signIn('guest');
  await page.goto('/search.html');
  const mark = page.locator('.brand .kodama-mark'), word = page.locator('.brand .kodama-word');
  await loaded(mark); await loaded(word);
  expect(await mark.getAttribute('src')).toBe('packs/shadow-play/header-dark.svg');
  expect((await mark.boundingBox()).width).toBe(36);
  expect((await word.boundingBox()).height).toBe(28);
  await page.locator('.mode-btn').click();
  expect(await mark.getAttribute('src')).toBe('packs/shadow-play/header-light.svg');
  expect(await word.getAttribute('src')).toBe('packs/shadow-play/wordmark-light.svg');
  await loaded(mark); await loaded(word);
  await expect(page.getByRole('link', { name: 'Animetro home' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(word).toBeHidden();
  await expect(mark).toBeVisible();
});

test('a saved pack this version lacks becomes Shadow Play, and is forgotten', async ({ signIn, expected }) => {
  expected.errors.push(/404/);
  const page = await signIn('guest', { 'animetro.kodama': 'no-such-pack' });
  await page.goto('/index.html');
  await expect.poll(() => kodama(page)).toBe('shadow-play');
  await settled(page);
  expect(await page.evaluate(() => [localStorage.getItem('animetro.kodama'), [...document.querySelectorAll('link[data-pack]')].map(l => l.dataset.pack)])).toEqual([null, ['shadow-play']]);
  await loaded(page.locator('.brand .kodama-mark'));
});

test('a value that couldn\'t be a folder is never put in an address', async ({ signIn, guard }) => {
  const page = await signIn('guest', { 'animetro.kodama': '../x"><script src=a>' });
  await page.goto('/index.html');
  await settled(page);
  expect(await kodama(page)).toBe('shadow-play');
  expect(files(guard, /\/packs\//).filter(([f]) => !/^\/packs\/(shared\.css|shadow-play\/[\w.-]+)$/.test(f))).toEqual([]);
});

test('every stub has its stamp, the first one Kodama, and no finish date leaves the ring open', async ({ signIn, guard }) => {
  const page = await signIn('rider');
  await page.goto('/tickets.html');
  await settled(page);
  const stubs = page.locator('.stub'), n = await stubs.count();
  expect(n).toBeGreaterThan(3);
  await expect(page.locator('.stub .stub-mark')).toHaveCount(n);
  await expect(page.locator('.stub.newest')).toHaveCount(1);
  await expect(stubs.first()).toHaveClass(/newest/);
  await expect(stubs.first().locator('.stub-no')).toHaveText(/^KDA-\d{4}$/);
  const undated = page.locator('#y-undated .stub'), open = page.locator('.stub.undated');
  expect(await undated.count()).toBeGreaterThan(0);
  await expect(open).toHaveCount(await undated.count());
  await expect(undated.first().locator('.stub-mark')).toHaveCSS('border-top-style', 'dashed');
  // her head, which the stamp cuts out of a picture in the pack's own folder
  await expect.poll(() => files(guard, /\/mark\.svg/)).toEqual([['/packs/shadow-play/mark.svg', 200]]);
});

// A second pack made of the first one's files, so what a change of pack does can be seen with only one in the app.
test('another pack on an open page: styles, tab, header and stubs follow, and the next page keeps it', async ({ signIn, context }) => {
  await context.route('**/packs/test-pack/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/test-pack/', '/shadow-play/'), body = web(path);
    const contentType = { css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff: 'font/woff' }[path.split('.').pop()];
    return route.fulfill({ contentType, body: path.endsWith('.css') ? String(body).replaceAll('shadow-play', 'test-pack') : body });
  });
  await context.route('**/js/frontend/brand/packs.js', route => route.fulfill({
    contentType: 'text/javascript', body: `${web('js/frontend/brand/packs.js')}\nPACKS.push({ id: 'test-pack', name: 'Test', cards: PACKS[0].cards, coverFirst: true });`,
  }));
  const page = await signIn('rider');
  await page.goto('/tickets.html');
  await settled(page);
  await page.evaluate(() => document.querySelectorAll('.stub').forEach(s => (s.old = true)));
  const set = id => page.evaluate(async id => (await import('./js/frontend/brand/kodama.js')).setPack(id), id);
  expect(await set('no-such-pack')).toBe(false);
  expect(await set('test-pack')).toBe(true);
  const state = () => page.evaluate(() => ({
    pack: document.documentElement.dataset.kodama, saved: localStorage.getItem('animetro.kodama'), sheets: [...document.querySelectorAll('link[data-pack]')].map(l => l.dataset.pack),
    icons: [...document.querySelectorAll('link[rel="icon"]')].map(l => l.getAttribute('href').split('/')[1]), mark: document.querySelector('.kodama-mark').getAttribute('src'),
    old: [...document.querySelectorAll('.stub')].filter(s => s.old).length, coverFirst: !!document.querySelector('.stub-paper > .stub-cover:first-child'),
  }));
  const on = id => ({ pack: id, saved: id === 'shadow-play' ? null : id, sheets: [id], icons: [id, id, id], mark: `packs/${id}/header-dark.svg`, old: 0, coverFirst: id === 'test-pack' });
  expect(await state()).toEqual(on('test-pack'));
  await expect(page.locator('.stub.newest')).toHaveCount(1);
  await page.reload();
  await settled(page);
  expect(await state()).toEqual(on('test-pack'));
  // the last of two quick choices wins, and choosing the first pack again forgets the choice
  await page.evaluate(async () => { const { setPack } = await import('./js/frontend/brand/kodama.js'); await Promise.all([setPack('shadow-play'), setPack('test-pack'), setPack('shadow-play')]); });
  expect(await state()).toEqual(on('shadow-play'));
});

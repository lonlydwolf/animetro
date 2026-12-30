// Kodama's look: the pack in use from the first frame, on the header, the tab and the ticket stubs, and changed on an open
// page. Only the pack in use is asked for. (Which pack has which files: tests/frontend/brand/packs.test.mjs.)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, settled, ownFrames } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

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

// more completed shows: ninety, or fewer where a few windows' worth will do (WebKit can take seconds to draw ninety on a busy machine)
const longAlbum = (world, more = 90) => {
  const u = world.accounts.rider, all = [...world.shows.values()].filter(m => !m.isAdult && m.status === 'FINISHED');
  for (let i = 0; i < more; i++) { // titles of one to three lines, so the stubs differ in height
    const m = all[i % all.length], id = 200000 + i, name = `${['Tide', 'The Lamplighters of the Seventh Harbor Line', 'The Lamplighters of the Seventh Harbor Line and the Long Way Home Through the Winter Rain'][i % 3]} ${i}`;
    const media = { ...m, id, title: { romaji: name, english: name, native: null } }, day = { year: 2020 + i % 3, month: 1 + i % 12, day: 1 + i % 28 };
    world.shows.set(id, media);
    u.entries.set(id, { id: 300000 + i, mediaId: id, media, status: 'COMPLETED', progress: m.episodes ?? 1, score: 8, repeat: 0, updatedAt: 1600000000 + i, startedAt: day, completedAt: day });
  }
};
// a page's length, and what it is with every stub drawn
const lengths = page => page.evaluate(async () => {
  const long = () => document.documentElement.scrollHeight, now = long(), all = document.createElement('style');
  all.textContent = '.stub { content-visibility: visible !important; }';
  document.head.append(all);
  await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); });
  const drawn = long();
  all.remove();
  return [now, drawn];
});

test('a long album: stubs off screen are skipped, and still nothing jumps, everything is found and nothing is cut off', async ({ signIn, world }) => {
  longAlbum(world);
  const page = await signIn('rider');
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/tickets.html');
    await settled(page);
    await expect(page.locator('#page.still')).toBeVisible();
    const size = () => page.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth]);
    const before = await size();
    expect(before[1]).toBe(width);
    const heights = () => page.locator('.stub-paper').evaluateAll(els => els.map(e => Math.round(e.parentElement.getBoundingClientRect().height)));
    const each = await heights();
    expect(new Set(each).size).toBeGreaterThan(1);
    for (const part of [.3, .6, 1, .5, 0]) {
      await page.evaluate(p => scrollTo(0, document.documentElement.scrollHeight * p), part);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect(await size()).toEqual(before);
    }
    expect(await heights()).toEqual(each);
  }
  // The browser really does skip one, except the newest, which has Kodama on top
  const drawn = page.locator('.stub h3 a');
  const visible = l => l.evaluate(e => e.checkVisibility({ contentVisibilityAuto: true }));
  expect(await visible(drawn.first())).toBe(true);
  await expect.poll(() => visible(drawn.last())).toBe(false); // the browser says a moment later that it's off screen
  // ...but none within a screen of the window, or a quick flick would show gaps
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2));
  const gaps = () => page.locator('.stub').evaluateAll(els => els.filter(e => {
    const { top, bottom } = e.getBoundingClientRect();
    return bottom > -innerHeight && top < 2 * innerHeight && !e.querySelector('h3').checkVisibility({ contentVisibilityAuto: true });
  }).length);
  await expect.poll(gaps).toBe(0);
  await page.evaluate(() => scrollTo(0, 0));
  // Find in page and the keyboard reach a skipped one
  const last = await drawn.last().textContent();
  expect(await page.evaluate(t => window.find(t), last)).toBe(true);
  await expect(drawn.last()).toBeInViewport();
  await page.evaluate(() => { getSelection().removeAllRanges(); scrollTo(0, 0); }); // what is selected stays drawn
  await expect.poll(() => visible(drawn.last())).toBe(false);
  await page.locator('[data-share]').last().focus();
  await expect(page.locator('[data-share]').last()).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('.share-dialog [data-save]')).toBeVisible();
  await page.locator('.share-dialog button[value="close"]').click();
  // Another width: measured again, and the page is as long as it would be with every stub drawn
  await page.evaluate(() => {
    const el = document.querySelector('#page');
    window.__again = new Promise(done => { new MutationObserver((_, o) => { if (!el.classList.contains('still')) { o.disconnect(); done(); } }).observe(el, { attributeFilter: ['class'] }); });
  });
  await page.setViewportSize({ width: 760, height: 800 });
  await page.evaluate(() => window.__again);
  await expect(page.locator('#page.still')).toBeVisible();
  const long = () => page.evaluate(() => document.documentElement.scrollHeight), resized = await long();
  const every = await page.addStyleTag({ content: '.stub { content-visibility: visible !important; }' });
  expect(await long()).toBe(resized);
  await every.evaluate(style => style.remove());
  // The room around a stub takes no clicks from the stub beside it
  await page.setViewportSize({ width: 1280, height: 800 });
  const link = page.locator('.stub').nth(2).locator('h3 a');
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page).toHaveURL(/anime\.html\?id=/);
});

test('a long album is measured again after a resize or Show all, however slow the page', async ({ signIn, world }) => {
  longAlbum(world);
  const page = await signIn('rider');
  await ownFrames(page);
  await page.addInitScript(() => { // so slow that a wait is over before the browser has drawn anything
    const wait = setTimeout;
    const atOnce = ms => globalThis.slow && ms === 200 && document.fonts.status !== 'loading'; // a font can't arrive in no time
    globalThis.setTimeout = (f, ms, ...rest) => (atOnce(ms) ? (queueMicrotask(f), 0) : wait(f, ms, ...rest));
    // the album has skipped stubs again, and for good; `after` says when to start looking
    globalThis.settledAgain = after => new Promise(done => {
      const el = document.querySelector('#page'); let timer = 0, ready = false;
      const look = () => { clearTimeout(timer); if (ready && el.classList.contains('still')) timer = wait(done, 300); };
      new MutationObserver(() => { if (after === 'resize' && !el.classList.contains('still')) ready = true; look(); }).observe(el, { attributeFilter: ['class'] });
      if (after !== 'resize') after.then(() => { ready = true; look(); });
    });
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/tickets.html');
  await page.waitForSelector('#page.still');
  const resize = async width => {
    await page.evaluate(() => { globalThis.again = globalThis.settledAgain('resize'); });
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => globalThis.again);
  };
  await page.evaluate(() => { globalThis.slow = true; });
  for (const at of [0, 1]) for (const width of [760, 390]) {
    await page.evaluate(y => { scrollTo(0, y * document.documentElement.scrollHeight); }, at);
    await resize(width);
    const [now, drawn] = await lengths(page);
    expect.soft(now, `${width} px, from the ${at ? 'end' : 'top'}`).toBe(drawn);
  }
  // Show all, pressed while the last round is ending: right after a frame it asked for, or once it's over
  for (let year = 0; year < 2; year++) {
    await page.evaluate(() => {
      const el = document.querySelector('#page'), frame = requestAnimationFrame;
      const pressed = new Promise(done => {
        const press = () => { globalThis.requestAnimationFrame = frame; over.disconnect(); wait.port1.close(); document.querySelector('[data-more]').click(); done(); };
        const wait = new MessageChannel(), over = new MutationObserver(() => { if (el.classList.contains('still')) wait.port2.postMessage(0); });
        wait.port1.onmessage = press;
        over.observe(el, { attributeFilter: ['class'] });
        globalThis.requestAnimationFrame = f => frame(t => { f(t); wait.port2.postMessage(0); });
      });
      globalThis.again = globalThis.settledAgain(pressed);
      dispatchEvent(new Event('kodama')); // starts a round, as another pack does
    });
    await page.evaluate(() => globalThis.again);
    const [now, drawn] = await lengths(page);
    expect.soft(now, `Show all ${year + 1}`).toBe(drawn);
  }
});

test('stubs in the window are never skipped after a change of look, however late the browser says which those are', async ({ signIn, world }) => {
  longAlbum(world, 40);
  const page = await signIn('rider');
  await ownFrames(page);
  await page.addInitScript(() => { // its reports come later than the album takes to settle
    const Real = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class extends Real { constructor(f, o) { super((seen, me) => setTimeout(f, globalThis.late ?? 0, seen, me), o); } };
  });
  await page.goto('/tickets.html');
  await page.waitForSelector('#page.still'); // only the way there: a WebKit just started can take 7 seconds to draw its first album
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2));
  const bare = await page.evaluate(() => new Promise(done => {
    globalThis.late = 600;
    const el = document.querySelector('#page');
    dispatchEvent(new Event('kodama'));
    new MutationObserver((_, o) => { // skipping starts again: which stubs in the window may the browser leave out?
      if (!el.classList.contains('still')) return;
      o.disconnect();
      done([...document.querySelectorAll('.stub:not(.newest, .near)')].filter(s => { const { top, bottom } = s.getBoundingClientRect(); return bottom > 0 && top < innerHeight; }).length);
    }).observe(el, { attributeFilter: ['class'] });
  }));
  expect(bare).toBe(0);
});

test('a long album is measured right with the pointer on a stub, which tilts it', async ({ signIn, world }) => {
  longAlbum(world, 40);
  const page = await signIn('rider');
  await ownFrames(page);
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto('/tickets.html');
  await page.waitForSelector('#page.still'); // only the way there: a WebKit just started can take 7 seconds to draw its first album
  const stub = page.locator('.stub').nth(3);
  await stub.scrollIntoViewIfNeeded();
  await stub.locator('.stub-top').hover();
  const tilted = () => stub.evaluate(e => e.matches(':hover') && getComputedStyle(e).transform !== 'none');
  await expect.poll(tilted).toBe(true);
  await page.evaluate(() => { // it is measured right before skipping starts again
    const el = document.querySelector('#page'), stub = document.querySelectorAll('.stub')[3];
    globalThis.again = new Promise(done => { new MutationObserver((_, o) => {
      if (!el.classList.contains('still')) return;
      o.disconnect();
      done(stub.matches(':hover') && getComputedStyle(stub).transform !== 'none');
    }).observe(el, { attributeFilter: ['class'] }); });
  });
  await page.setViewportSize({ width: 1090, height: 800 }); // a little narrower: the same stub stays under the pointer
  expect(await page.evaluate(() => globalThis.again), 'tilted while it was measured').toBe(true);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); // skipped once it's far away
  await expect.poll(() => stub.locator('h3').evaluate(e => e.checkVisibility({ contentVisibilityAuto: true }))).toBe(false);
  const [now, drawn] = await lengths(page);
  expect(now).toBe(drawn);
});

test('a long album waits for a title font that is late', async ({ signIn, world }) => {
  longAlbum(world);
  const page = await signIn('rider');
  let arrive;
  const late = new Promise(done => { arrive = done; });
  await page.route('**/title.woff', async route => { await late; await route.fallback(); });
  await page.goto('/tickets.html', { waitUntil: 'commit' });
  await expect(page.locator('.stub')).not.toHaveCount(0);
  await page.waitForTimeout(600); // long enough to have measured without it
  const before = await page.evaluate(() => document.documentElement.scrollHeight);
  arrive();
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded');
  await expect(page.locator('#page.still')).toBeVisible();
  await page.waitForTimeout(600);
  const [now, drawn] = await lengths(page);
  expect(drawn).not.toBe(before); // the font does change how long the titles are
  expect(now).toBe(drawn);
});

test('with no network the fonts and her pictures are there: all of it is the app\'s own', async ({ signIn, world, guard }) => {
  const page = await signIn('guest');
  world.offline('anilist');
  await page.goto('/about.html');
  await settled(page);
  await page.evaluate(async () => {
    const { line } = await import('./js/frontend/brand/cards/shadow-play.js');
    const card = await line({ name: 'Paper Lantern Express 夜行列車', color: '#4db6ac', banner: null, facts: ['2 stops'], progress: 50, rider: 'test_rider', stops: [{ name: '提灯', state: 'done' }, { name: 'Night Shift', state: 'here' }] });
    card.toDataURL(); // refused if a picture had come from elsewhere
  });
  expect(await page.evaluate(() => [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, '')))].sort()))
    .toEqual(['Dela Gothic One', 'DotGothic16', 'Zen Antique', 'Zen Kaku Gothic New']);
  expect(files(guard, /\/(packs|fonts)\//).filter(([, status]) => status !== 200)).toEqual([]);
  expect(guard.log.filter(e => e.kind !== 'app')).toEqual([]);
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

// ---- her pictures, and where she never is ----
const art = page => page.locator('.kodama-art');
const shows = async (page, pose, width) => {
  await expect(art(page)).toHaveCount(1);
  await expect(art(page)).toHaveAttribute('src', `packs/shadow-play/pose-${pose}.webp`);
  await expect(art(page)).toHaveAttribute('alt', ''); // the text beside her says it
  await loaded(art(page));
  expect((await art(page).boundingBox()).width).toBe(width);
};
const LANTERN = [ID.lantern, ID.lantern2, ID.lanternMovie, ID.lantern3, ID.lanternSide, ID.lanternRecap];
const LINE = `/line.html?id=${ID.lantern}`;

test('a line loading: Kodama above what it says, in the place she keeps while her picture loads', async ({ signIn, world, context }) => {
  const page = await signIn('guest');
  let draw;
  const go = new Promise(r => { draw = r; });
  await context.route('**/pose-loading.webp', async route => { await go; await route.fallback(); });
  const held = world.hold('anilist');
  await page.goto(LINE, { waitUntil: 'commit' });
  const says = page.locator('.loading p');
  await expect(says).toBeVisible();
  await held.arrived();
  const before = await says.boundingBox();
  draw();
  await shows(page, 'loading', 400);
  await page.evaluate(() => document.fonts.ready);
  expect(Math.abs((await says.boundingBox()).y - before.y)).toBeLessThan(2);
  held.release();
  await settled(page);
  await expect(art(page)).toHaveCount(0);
});

// who can turn out to be asked to log in sees the train instead: that is a sign-in screen
for (const [account, pages] of [['rider', { 'tickets.html': 1, 'rate.html': 1, 'pass.html': 0 }], ['reader', { 'map.html': 1, 'rate.html': 0 }], ['guest', { 'map.html': 0 }]]) {
  test(`loading for ${account}: ${Object.entries(pages).map(([path, her]) => `${path} has ${her ? 'Kodama' : 'the train'}`).join(', ')}`, async ({ signIn }) => {
    const page = await signIn(account);
    // seen as the page is read, before any of the app runs: there may be nothing to wait for after that
    await page.addInitScript(() => new MutationObserver((_, o) => {
      if (!document.querySelector('.loading p')) return;
      o.disconnect();
      queueMicrotask(() => { globalThis.first = [document.querySelectorAll('.loading .kodama-loading').length, document.querySelectorAll('.loading .train').length]; }); // after the page's own observer
    }).observe(document, { childList: true, subtree: true }));
    for (const [path, her] of Object.entries(pages)) {
      await page.goto(`/${path}`);
      expect(await page.evaluate(() => globalThis.first), path).toEqual([her, 1 - her]);
      await settled(page);
    }
  });
}

test('nothing here yet: Kodama sleeps under the message in an empty album or list', async ({ signIn }) => {
  const page = await signIn('empty');
  for (const [path, text] of [['tickets.html', 'No completed shows on your list yet.'], ['map.html', 'Your map has no lines yet.'], ['index.html', 'Start something from'], ['history.html', 'No activity on AniList yet.']]) {
    await page.goto(`/${path}`);
    await settled(page);
    await shows(page, 'empty', 400);
    await expect(page.locator('.empty', { has: art(page) })).toContainText(text);
  }
});

test('Journey complete: under the last stop of a line ridden to its end, with its card', async ({ signIn, world }) => {
  const page = await signIn('rider');
  await page.goto(LINE);
  await settled(page);
  await expect(page.locator('#done')).toBeHidden();
  // the last season has ended and the rider has seen all of it
  Object.assign(world.shows.get(ID.lantern3), { status: 'FINISHED', airing: [] });
  for (const id of LANTERN) world.accounts.rider.entries.set(id, { ...world.accounts.rider.entries.get(ID.lantern), id: 80000 + id, mediaId: id, media: world.shows.get(id), progress: world.shows.get(id).episodes });
  await page.goto(`${LINE}&stops=local`);
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await settled(page);
  const done = page.getByRole('region', { name: 'Journey complete' });
  await expect(done).toContainText(/You have ridden the whole line\. All 6 stops, \d+h( \d+m)?\./);
  await shows(page, 'complete', 320);
  const last = await page.locator('#stops > li.stop').last().boundingBox();
  expect((await done.boundingBox()).y).toBeGreaterThan(last.y + last.height);
  // the heading, the words (at their longest) and the button have room inside the panel: at every width of a small tablet,
  // on both sides of each change of layout, beside the planner too, and on a phone
  await done.locator('p').evaluate(p => { p.innerHTML = 'You have ridden the whole line. All 1,088 stops, <small class="q">about</small> 999d 23h.'; });
  const small = Array.from({ length: 102 }, (_, i) => 600 + i);
  for (const width of [...small, 760, 761, 900, 901, 1000, 1120, 1121, 1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(async () => {
      const at = await done.evaluate(async panel => {
        // Chromium can apply the new width, or one stylesheet's rules for it, a frame late: don't measure the old layout
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
        const right = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; };
        const box = panel.getBoundingClientRect();
        return {
          window: innerWidth, panel: box.right, room: box.right - parseFloat(getComputedStyle(panel).paddingRight), words: panel.querySelector('p').clientWidth,
          ends: [right(panel.querySelector('h2')), right(panel.querySelector('p')), panel.querySelector('button').getBoundingClientRect().right],
        };
      });
      expect(at.window).toBe(width);
      expect(at.words, `${width}`).toBeGreaterThan(180);
      expect(Math.max(...at.ends), `${width}`).toBeLessThanOrEqual(at.room + 0.5);
      expect(at.panel, `${width}`).toBeLessThanOrEqual(width);
    }).toPass({ timeout: 3000 });
  }
  await done.getByRole('button', { name: 'Share card' }).click();
  // Chromium makes the card's PNG while the page is idle. When it isn't, as after all these widths, that can take 6.7
  // seconds (#102)
  await expect(page.locator('.share-dialog [data-save]')).toBeVisible({ timeout: 15_000 });
});

test('Journey complete at a width that is a fraction of a pixel, as zooming the page makes it', async ({ signIn, world, browserName }) => {
  const page = await signIn('rider');
  Object.assign(world.shows.get(ID.lantern3), { status: 'FINISHED', airing: [] });
  for (const id of LANTERN) world.accounts.rider.entries.set(id, { ...world.accounts.rider.entries.get(ID.lantern), id: 80000 + id, mediaId: id, media: world.shows.get(id), progress: world.shows.get(id).episodes });
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/packs/shadow-play/pack.css'); // a page of the same site that may hold a frame, as the app's own may not
  // the frame's width in the window's pixels, its zoom, and whether the picture is above the words
  for (const [px, zoom, stacked] of [[900, 1, false], [901, 1, true], [1351, 1.5, true], [1126, 1.25, true], [991, 1.1, true], [1051, 1.5, false], [1401, 1.25, false]]) {
    const width = px / zoom, what = width.toFixed(2);
    await page.evaluate(([src, w, zoom]) => { document.body.innerHTML = `<iframe src="${src}" style="border:0;zoom:${zoom};width:${w}px;height:500px"></iframe>`; }, [`${LINE}&stops=local`, width, zoom]);
    const done = page.frameLocator('iframe').getByRole('region', { name: 'Journey complete' });
    await expect(done).toBeVisible();
    const at = await done.evaluate(async panel => {
      await document.fonts.ready;
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      const end = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; }, box = panel.getBoundingClientRect();
      return {
        between: !matchMedia('(max-width: 900px)').matches && !matchMedia('(min-width: 901px)').matches, columns: getComputedStyle(panel).gridTemplateColumns.split(' ').length,
        panel: box.right, room: box.right - parseFloat(getComputedStyle(panel).paddingRight), ends: [end(panel.querySelector('h2')), end(panel.querySelector('p')), panel.querySelector('button').getBoundingClientRect().right],
      };
    });
    // WebKit counts a width in between as 901
    if (browserName === 'chromium') expect(at.between, `${what} is in between`).toBe(width > 900 && width < 901);
    expect.soft(at.columns, what).toBe(stacked ? 1 : 2);
    expect.soft(Math.max(...at.ends), what).toBeLessThanOrEqual(at.room + 0.5);
    expect.soft(at.panel, what).toBeLessThanOrEqual(width);
  }
});

test('five stars fit the end of a stub, on a phone too', async ({ signIn, world }) => {
  const { rider } = world.accounts;
  rider.scoreFormat = 'POINT_5';
  for (const e of rider.entries.values()) if (e.status === 'COMPLETED') e.score = 5;
  const page = await signIn('rider');
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/tickets.html');
    await settled(page);
    const score = page.locator('.stub-score b').first();
    await expect(score).toHaveText('★★★★★');
    const [text, tail] = await score.evaluate(b => { const r = document.createRange(); r.selectNodeContents(b); return [r, b.closest('.stub-tail')].map(x => { const { left, right } = x.getBoundingClientRect(); return { left, right }; }); });
    expect(text.left, `${width}`).toBeGreaterThanOrEqual(tail.left + 8);
    expect(text.right, `${width}`).toBeLessThanOrEqual(tail.right - 8);
  }
});

test('About: reached from the foot of My pass, with the icon, the name, the tagline and the version, and no credits', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await page.getByRole('link', { name: 'About Animetro' }).click();
  await expect(page).toHaveURL(/\/about\.html$/);
  await settled(page);
  await loaded(page.locator('.about-icon'));
  await expect(page.locator('.about-icon')).toHaveAttribute('src', 'packs/shadow-play/icon-macos.svg');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Animetro');
  await expect(page.locator('main')).toContainText('Anime watch orders as train lines.');
  await expect(page.locator('#version')).toHaveText(/^\d+\.\d+\.\d+$/);
  await expect(page.locator('body')).not.toContainText(/design|approved|Claude|GPT|lonlydwolf|Ama|Stationmaster/i);
});

// The screens she never appears on, in every state they can be in: the header there has the name without her.
const NEVER = [
  ['signed out, every page that asks you to connect', 'guest', ['pass.html', 'index.html', 'map.html', 'tickets.html', 'rate.html', 'foryou.html', 'history.html', 'quiz.html'], false],
  ['a private list on My map', 'private', ['map.html'], false],
  ['AniList down: Home, My pass, My map and the album', 'rider', ['index.html', 'pass.html', 'map.html', 'tickets.html'], true],
  ['AniList down: a line, Departures and Explore', 'guest', [`line.html?id=${ID.lantern}`, 'departures.html', 'explore.html'], true],
  ['no such series', 'guest', ['line.html?q=nothing%20called%20this'], false],
];
for (const [what, account, paths, down] of NEVER) {
  test(`never on an error, account or sign-in screen: ${what}`, async ({ signIn, world, guard }) => {
    const page = await signIn(account);
    if (down) world.offline('anilist');
    for (const path of paths) {
      const from = guard.log.length;
      await page.goto(`/${path}`);
      await settled(page);
      await expect(page.locator('main'), path).not.toBeEmpty();
      await expect(art(page), path).toHaveCount(0);
      for (const width of [1280, 390]) { // the name shows on a phone too, where the mark would be instead
        await page.setViewportSize({ width, height: 800 });
        await expect(page.locator('.brand .kodama-mark'), path).toBeHidden();
        await expect(page.locator('.brand .kodama-word'), path).toBeVisible();
      }
      await expect(page.getByRole('link', { name: 'Animetro home' }), path).toBeVisible();
      // she may be there while a page loads that then turns out to be an error; a sign-in screen never asks for her
      if (account === 'guest' && !path.startsWith('line.html') || path.startsWith('pass')) expect(files({ ...guard, log: guard.log.slice(from) }, /pose-/), path).toEqual([]);
    }
  });
}

test('a new try that works brings her back to the header: Departures, Explore and the quiz', async ({ signIn, world }) => {
  const page = await signIn('rider', { 'animetro.jingles': '1' });
  const mark = page.locator('.brand .kodama-mark');
  for (const [path, again] of [['departures.html', () => page.getByRole('button', { name: 'Tomorrow' }).click()], ['explore.html', () => page.getByLabel('Title').fill('lantern')]]) {
    const back = world.offline('anilist');
    await page.goto(`/${path}`);
    await expect(mark, path).toBeHidden();
    back();
    await again();
    await expect(mark, path).toBeVisible();
  }
  // the quiz finds out only once it has asked for the clips
  const back = world.offline('animethemes');
  await page.goto('/quiz.html');
  await settled(page);
  await page.locator('[data-quiz="start"]').click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(mark).toBeHidden();
  back();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('[data-pick]')).toHaveCount(4);
  await expect(mark).toBeVisible();
});

test('jingles off and on again after an error in the quiz: neither screen is an error, so the header has her', async ({ signIn, world }) => {
  const page = await signIn('rider', { 'animetro.jingles': '1' });
  const mark = page.locator('.brand .kodama-mark');
  world.offline('animethemes');
  await page.goto('/quiz.html');
  await settled(page);
  await page.locator('[data-quiz="start"]').click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(mark).toBeHidden();
  await page.locator('[data-quiz="off"]').click();
  await expect(page.getByRole('heading', { name: 'Opening jingles is off' })).toBeVisible();
  await expect.soft(mark, 'off').toBeVisible();
  await page.locator('[data-quiz="on"]').click();
  await expect(page.getByRole('button', { name: 'Depart' })).toBeVisible();
  await expect.soft(mark, 'on again').toBeVisible();
});

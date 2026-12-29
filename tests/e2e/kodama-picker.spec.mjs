// "Choose your Kodama" on My pass, and what a choice does to pages that are open or opened later.
import { test, expect, settled } from './fixtures.mjs';

const LOOKS = [['shadow-play', 'Shadow Play'], ['signal', 'Signal'], ['night-network', 'Night Network'], ['paper-lantern', 'Paper Lantern']];
const now = page => page.evaluate(() => ({ look: document.documentElement.dataset.kodama, livery: document.documentElement.dataset.theme, saved: [localStorage.getItem('animetro.kodama'), localStorage.getItem('animetro.theme')] }));
const look = (page, name) => page.getByRole('group', { name: 'Choose your Kodama' }).getByRole('button', { name });
// how many different colors an example has: a frame nothing was drawn in has one
const colors = (page, of) => page.locator(`canvas[data-example="${of}"]`).evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < d.length; i += 404) s.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); return s.size; });

test('four looks above the liveries, and a choice counts at once and stays', async ({ signIn, browserName }) => {
  const page = await signIn('rider', { 'animetro.theme': 'nord' });
  await page.goto('/pass.html');
  await settled(page);
  await expect(page.locator('#kodama + #livery')).toHaveCount(1);
  const all = page.getByRole('group', { name: 'Choose your Kodama' }).getByRole('button');
  await expect(all).toHaveText(LOOKS.map(([, name]) => new RegExp(name)));
  await expect(all.filter({ hasText: 'Default' })).toHaveText(/Shadow Play/);
  await expect(look(page, /Shadow Play/)).toHaveAttribute('aria-pressed', 'true');
  // by keyboard: the focus stays on the look that was chosen
  await look(page, /Shadow Play/).focus();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab'); // WebKit on a Mac tabs to buttons with Option held
  await page.keyboard.press('Enter');
  await expect(look(page, /Signal/)).toHaveAttribute('aria-pressed', 'true');
  await expect(look(page, /Signal/)).toBeFocused();
  await expect(page.locator('#kodama [aria-pressed="true"]')).toHaveCount(1);
  expect(await now(page)).toEqual({ look: 'signal', livery: 'nord', saved: ['signal', 'nord'] });
  await expect(page.locator('.kodama-mark')).toHaveAttribute('src', 'packs/signal/header-dark.svg');
  await page.reload();
  await settled(page);
  await expect(look(page, /Signal/)).toHaveAttribute('aria-pressed', 'true');
  expect((await now(page)).look).toBe('signal');
  await look(page, /Shadow Play/).click();
  await expect.poll(() => now(page)).toEqual({ look: 'shadow-play', livery: 'nord', saved: [null, 'nord'] });
});

test('a username alone gets the four looks too, and a choice stays', async ({ signIn }) => {
  const page = await signIn('reader');
  await page.goto('/pass.html');
  await settled(page);
  await look(page, /Signal/).click();
  await expect(look(page, /Signal/)).toHaveAttribute('aria-pressed', 'true'); // kept once its styles are there
  await page.reload();
  await settled(page);
  await expect(look(page, /Signal/)).toHaveAttribute('aria-pressed', 'true');
  expect((await now(page)).look).toBe('signal');
});

for (const [what, who] of [['signed out', 'guest'], ['AniList can\'t be reached', 'rider']]) {
  test(`${what}: My pass has the liveries but not her`, async ({ signIn, world }) => {
    const page = await signIn(who);
    if (who === 'rider') world.offline('anilist');
    await page.goto('/pass.html');
    await settled(page);
    await expect(page.locator('#livery')).toBeVisible();
    await expect(page.locator('#kodama')).toHaveCount(0);
  });
}

test('the matching livery is a choice of its own, and the livery picker takes it back', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await look(page, /Paper Lantern/).click();
  const match = page.locator('#kodama [data-match]');
  await expect(match).toHaveText('Use the Paper Lantern livery');
  expect((await now(page)).saved).toEqual(['paper-lantern', null]);
  await match.focus();
  await page.keyboard.press('Space');
  await expect(match).toHaveText('Using the Paper Lantern livery');
  await expect(match).toBeFocused();
  await expect(match).toHaveAttribute('aria-disabled', 'true');
  // it is on already, so pressing it does nothing, not even to what another tab has saved since
  await page.evaluate(() => localStorage.setItem('animetro.theme', 'nord'));
  await page.keyboard.press('Space');
  expect((await now(page)).saved).toEqual(['paper-lantern', 'nord']);
  await page.evaluate(() => localStorage.setItem('animetro.theme', 'paper-lantern'));
  expect((await now(page)).saved).toEqual(['paper-lantern', 'paper-lantern']);
  await page.locator('[data-livery="last-train"]').click();
  await expect(match).toHaveText('Use the Paper Lantern livery');
  expect(await now(page)).toEqual({ look: 'paper-lantern', livery: 'last-train', saved: ['paper-lantern', null] });
});

// Two tests in one browser, one after the other: what a browser draws for the first time is slow (WebKit without a graphics
// card took 15 s over a look's two cards, and 2 s once it had drawn some), so each has a time limit of its own.
test.describe.serial('the examples', () => {
  const asked = guard => guard.log.filter(e => /\/brand\/cards\/|example-cover/.test(e.url));
  const drawn = new Map(); // what each look drew, kept from the first test for the second
  const draws = async (page, id) => {
    const name = LOOKS.find(l => l[0] === id)[1];
    await look(page, new RegExp(name)).click();
    for (const of of ['ticket', 'line']) {
      const example = page.locator(`canvas[data-example="${of}"]`);
      await expect(example).toHaveAttribute('aria-label', `An example ${of === 'line' ? 'watch order' : 'ticket'}, drawn in ${name}`);
      expect(await colors(page, of), `${id} ${of}`).toBeGreaterThan(40);
      drawn.set(`${id} ${of}`, await example.evaluate(c => c.toDataURL()));
    }
  };

  test('wait until they can be seen, and then the look that is on draws them', async ({ signIn, guard }) => {
    const page = await signIn('rider', { 'animetro.kodama': 'signal' });
    await page.goto('/pass.html');
    await settled(page);
    expect(asked(guard)).toEqual([]);
    await page.locator('.k-show').scrollIntoViewIfNeeded();
    await draws(page, 'signal');
  });

  test('are every look\'s own, and after quick choices the last one\'s', async ({ signIn, guard }) => {
    const page = await signIn('rider');
    await page.goto('/pass.html');
    await settled(page);
    expect(asked(guard), 'the look everybody starts with asks for nothing yet').toEqual([]);
    await page.locator('.k-show').scrollIntoViewIfNeeded();
    const before = drawn.has('signal line'); // not when this test is run by itself
    for (const [id] of LOOKS) if (id !== 'signal' || !before) await draws(page, id);
    expect([...drawn.keys()]).toHaveLength(8);
    expect(new Set(drawn.values()).size).toBe(8);
    await page.evaluate(() => { for (const id of ['signal', 'night-network', 'shadow-play', 'signal', 'signal']) document.querySelector(`[data-look="${id}"]`).click(); });
    await expect(page.locator('canvas[data-example="line"]')).toHaveAttribute('aria-label', /drawn in Signal$/);
    expect((await now(page)).saved[0]).toBe('signal');
    await expect(page.getByRole('status').filter({ hasText: "Couldn't load" })).toHaveCount(0); // giving up an earlier choice isn't a failure
  });
});

test('examples that can\'t be loaded leave no other look\'s cards behind, and choosing the look again tries again', async ({ signIn, context }) => {
  const page = await signIn('rider'), example = page.locator('canvas[data-example="ticket"]'), code = '**/brand/cards/signal.js';
  await page.goto('/pass.html');
  await settled(page);
  await page.locator('.k-show').scrollIntoViewIfNeeded();
  await expect(example).toHaveAttribute('aria-label', /drawn in Shadow Play$/);
  await context.route(code, route => route.abort());
  await look(page, /Signal/).click();
  await expect(page.getByRole('status').filter({ hasText: "Couldn't load the examples for Signal" })).toBeVisible();
  expect(await colors(page, 'ticket')).toBe(1);
  expect(await example.getAttribute('aria-label')).toBe(null);
  await context.unroute(code);
  await look(page, /Signal/).click();
  await expect(example).toHaveAttribute('aria-label', /drawn in Signal$/);
  expect(await colors(page, 'ticket')).toBeGreaterThan(40);
});

for (const ends of ['arrive', 'fail']) {
  test(`examples of a look given up while nobody sees them ${ends}: nothing is said, and scrolling back shows the look that is on`, async ({ signIn, context }) => {
    // Signal's cards, finished when the test says so
    await context.route('**/brand/cards/signal.js', route => route.fulfill({ contentType: 'text/javascript', body: `
      const card = async () => { if (await window.cardsEnd === 'fail') throw new Error('no cards'); return Object.assign(document.createElement('canvas'), { width: 1200, height: 675 }); };
      window.cardsAsked = true;
      export { card as ticket, card as line };` }));
    const page = await signIn('rider'), example = page.locator('canvas[data-example="ticket"]'), show = page.locator('.k-show');
    const choose = async id => { await page.evaluate(id => document.querySelector(`[data-look="${id}"]`).click(), id); await expect.poll(async () => (await now(page)).look).toBe(id); }; // without scrolling to it
    await page.goto('/pass.html');
    await settled(page);
    await show.scrollIntoViewIfNeeded();
    await expect(example).toHaveAttribute('aria-label', /drawn in Shadow Play$/);
    await page.evaluate(() => { window.cardsEnd = new Promise(r => { window.endCards = r; }); });
    await choose('signal');
    await expect.poll(() => page.evaluate(() => window.cardsAsked)).toBe(true);
    await page.evaluate(() => new Promise(gone => {
      scrollTo(0, 0);
      new IntersectionObserver((seen, o) => { if (!seen.at(-1).isIntersecting) { o.disconnect(); gone(); } }, { rootMargin: '200px' }).observe(document.querySelector('.k-show')); // told after the picker's own
    }));
    await choose('shadow-play');
    await page.evaluate(ends => new Promise(done => { window.endCards(ends); setTimeout(done, 50); }), ends);
    await expect(page.getByRole('status').filter({ hasText: "Couldn't load" })).toHaveCount(0);
    await page.evaluate(() => { window.cardsEnd = 'arrive'; });
    await choose('signal');
    await show.scrollIntoViewIfNeeded();
    await expect(example).toHaveAttribute('aria-label', /drawn in Signal$/);
  });
}

test('a look that can\'t be loaded says so, and everything stays as it was', async ({ signIn, context }) => {
  await context.route('**/packs/night-network/pack.css', route => route.abort());
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await look(page, /Night Network/).click();
  await expect(page.getByRole('status').filter({ hasText: "Couldn't load Night Network" })).toBeVisible();
  await expect(look(page, /Shadow Play/)).toHaveAttribute('aria-pressed', 'true');
  expect((await now(page)).saved[0]).toBe(null);
});

test('nothing in the picker is cut off or overlaps, from a phone to a wide window', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  for (const width of [320, 390, 700, 701, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(async () => {
      document.body.getBoundingClientRect();
      await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))); // with reduced motion every change still takes a frame (style.css)
      const text = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }, out = [];
      for (const b of document.querySelectorAll('.k-look')) {
        const box = b.getBoundingClientRect(), parts = [...b.querySelectorAll('b, small, em')].map(text);
        if (parts.some(p => p.left < box.left || p.right > box.right || p.bottom > box.bottom)) out.push(`${b.dataset.look}: outside`);
        parts.forEach((p, i) => { for (const q of parts.slice(i + 1)) if (p.left < q.right && q.left < p.right && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${b.dataset.look}: overlap`); });
      }
      const show = document.querySelector('.k-show');
      if (show.scrollWidth > show.clientWidth || document.documentElement.scrollWidth > innerWidth) out.push('too wide');
      return out;
    }), `${width}px`).toEqual([]);
  }
});

// Her pictures around the app, in the packs beside Shadow Play (kodama.spec.mjs has where they are, and where she never is).
for (const [id, name, width] of [['signal', 'Signal', 360], ['night-network', 'Night Network', 280], ['paper-lantern', 'Paper Lantern', 290]]) {
  test(`${name} from the first frame: loading, an empty list, About and the tab`, async ({ signIn, world, guard }) => {
    const page = await signIn('empty', { 'animetro.kodama': id }), art = page.locator('.kodama-art');
    const held = world.hold('anilist');
    await page.goto('/tickets.html', { waitUntil: 'commit' });
    await held.arrived();
    await expect(art).toHaveAttribute('src', `packs/${id}/pose-loading.webp`);
    await expect.poll(() => art.evaluate(i => i.naturalWidth)).toBe(960);
    const box = await art.boundingBox(), shape = await art.evaluate(i => [i.naturalWidth / i.naturalHeight, getComputedStyle(i).aspectRatio.match(/[\d.]+/g).map(Number)]);
    expect(box.width).toBe(width);
    expect(shape[1][0] / shape[1][1], 'the room kept for it has its shape').toBeCloseTo(shape[0], 3);
    held.release();
    await settled(page);
    await expect(art).toHaveAttribute('src', `packs/${id}/pose-empty.webp`);
    await page.goto('/about.html');
    await expect(page.locator('.about-icon')).toHaveAttribute('src', `packs/${id}/icon-macos.svg`);
    expect(await page.evaluate(() => [...document.querySelectorAll('link[rel="icon"]')].map(l => l.getAttribute('href').split('/')[1]))).toEqual([id, id, id]);
    expect(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'), 'what is installed is always Shadow Play').toContain('packs/shadow-play/');
    expect(guard.log.filter(e => e.kind === 'app' && /\/packs\//.test(e.url) && e.status !== 200)).toEqual([]);
  });
}

// All four on one open album, on their own livery and on another: the stamp never covers a word, and no title is cut.
for (const width of [1280, 390]) {
  test(`the album changes with every look, and no stamp touches a word (${width}px)`, async ({ signIn }) => {
    const page = await signIn('rider');
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/tickets.html');
    await settled(page);
    for (const [id] of [...LOOKS, LOOKS[1], LOOKS[0]]) {
      await page.evaluate(async id => { await (await import('./js/frontend/brand/kodama.js')).setPack(id); await document.fonts.ready; }, id);
      for (const [theme, mode] of [[id, 'dark'], ['rose-pine', 'light']]) {
        const { bad, first, title } = await page.evaluate(async ([theme, mode]) => {
          Object.assign(document.documentElement.dataset, { theme, mode });
          await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})));
          const bad = [], hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          document.querySelectorAll('.stub').forEach((s, i) => {
            const m = s.querySelector('.stub-mark').getBoundingClientRect(), h = s.querySelector('h3');
            for (const e of s.querySelectorAll('.stub-top span, h3 a, .stub-route b, .stub-route small, .stub-facts dt, .stub-facts dd, .stub-score b, .stub-score span, .stub-share, .stub-stamp')) {
              const r = document.createRange(); r.selectNodeContents(e);
              if ([...r.getClientRects()].some(q => q.width > 1 && hit(q, m))) bad.push(`stub ${i}: stamp on "${e.textContent.trim().slice(0, 20)}"`);
            }
            if (h.scrollHeight > h.clientHeight + 8) bad.push(`stub ${i}: title cut`);
          });
          if (document.documentElement.scrollWidth > innerWidth) bad.push('page wider than the window');
          return { bad, first: document.querySelector('.stub-paper').firstElementChild.className, title: getComputedStyle(document.querySelector('.stub h3')).fontFamily };
        }, [theme, mode]);
        expect(bad, `${id} on ${theme}, ${mode}`).toEqual([]);
        expect(first.includes('stub-cover')).toBe(id === 'paper-lantern');
        expect(title).toBeTruthy();
      }
    }
  });
}

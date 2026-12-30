// Share cards: the picture that is saved is a whole PNG with the art in it.
import { readFileSync } from 'node:fs';
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';
import { lastCard, watchCards } from './cards.mjs';

// The size in a PNG's header, and how many different colors a browser finds in it (a blank card has one or two).
const size = png => { expect(png.subarray(0, 8).toString('latin1')).toBe('\x89PNG\r\n\x1a\n'); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
const colors = (page, png) => page.evaluate(async b64 => {
  const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const c = new OffscreenCanvas(160, 90).getContext('2d');
  c.drawImage(img, 0, 0, 160, 90);
  const d = c.getImageData(0, 0, 160, 90).data, seen = new Set();
  for (let i = 0; i < d.length; i += 4) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  return seen.size;
}, png.toString('base64'));

for (const [what, path, button] of [['my pass', '/pass.html', '#card'], ['a watch order', `/line.html?id=${ID.lantern}`, '#card']]) {
  test(`saving ${what} downloads a PNG`, async ({ signIn, guard }) => {
    const page = await signIn('rider');
    await page.goto(path);
    await settled(page);
    await page.locator(button).click();
    const save = page.locator('.share-dialog [data-save]');
    await expect(save).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
    expect(download.suggestedFilename()).toMatch(/\.png$/);
    const png = readFileSync(await download.path());
    expect(size(png)).toEqual([2400, 1350]);
    expect(await colors(page, png)).toBeGreaterThan(40);
    if (what === 'my pass') expect(guard.requests('images', r => r.url.includes('?card')).length).toBeGreaterThan(0); // the portrait and banner
  });
}

test('copying the picture puts a PNG on the clipboard (a stand-in for it)', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/pass.html');
  await settled(page);
  await page.locator('#card').click();
  await page.locator('.share-dialog [data-copy]').click();
  await expect(page.getByText('Image copied.')).toBeVisible();
  const copied = await page.evaluate(() => window.__test.clipboard);
  expect(copied).toEqual([{ type: 'image/png', size: expect.any(Number) }]);
  expect(copied[0].size).toBeGreaterThan(10_000);
});

// Chromium makes a page's own PNG only while the page is idle, so on a busy one that took up to 7 seconds (#102). Here it
// never comes, as if the page were busy for good.
test('a card shows on a page that is never idle, and is the picture the page drew', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.toBlob = function () { globalThis.__drawn = this; };
    const draw = globalThis.createImageBitmap;
    globalThis.createImageBitmap = (from, ...rest) => { if (from instanceof HTMLCanvasElement) globalThis.__drawn = from; return draw(from, ...rest); };
  });
  await page.goto('/pass.html');
  await settled(page);
  await page.locator('#card').click();
  const card = page.locator('.share-dialog img');
  await expect(card).toBeVisible();
  const off = await card.evaluate(async img => {
    await img.decode();
    const { width, height } = globalThis.__drawn, seen = new OffscreenCanvas(width, height).getContext('2d');
    seen.drawImage(img, 0, 0);
    const a = seen.getImageData(0, 0, width, height).data, b = globalThis.__drawn.getContext('2d').getImageData(0, 0, width, height).data;
    return [img.naturalWidth === width, a.reduce((n, v, i) => Math.max(n, Math.abs(v - b[i])), 0)];
  });
  expect(off[0]).toBe(true);
  expect(off[1], 'the largest difference in a color').toBeLessThanOrEqual(1);
});

test('a browser that starts no worker still makes the card', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.addInitScript(() => { globalThis.Worker = class { constructor() { throw new Error('no workers here'); } }; });
  await page.goto('/pass.html');
  await settled(page);
  await page.locator('#card').click();
  await expect(page.locator('.share-dialog [data-save]')).toBeVisible();
});

// A title that is one long word, and AniList's longest username in one of the widest letters: on every card each is
// broken or cut short within the room its card gives it (brand/cards/common.ts: title(), line1()), instead of running off
// the card or into the next column. Where each has to end in Shadow Play, counted in the drawing it is part of: a watch
// order's names 34 before the card's edge, the pass's name and the ticket's title inside the screen (300 + 720, 52 + 708)
// and the year's busiest line before the districts column (62 + 500).
const LONG_WORD = 'Hyperlongitudinalexpresswayterminalconnectionrailroadstory', NAME = 'W'.repeat(20);
const CARDS = [
  ['a watch order', `/line.html?id=${ID.lantern}`, null, '#card', LONG_WORD, 1166],
  ['my pass', '/pass.html', null, '#card', NAME, 1020],
  ['a ticket stub', '/tickets.html', null, '[data-share]', LONG_WORD, 760],
  ['the year poster', '/history.html', '#yr-go', '#yr-share', LONG_WORD, 562],
];
for (const [what, path, first, button, text, end] of CARDS) {
  test(`${what}'s card keeps a long word on the card`, async ({ signIn, world }) => {
    for (const m of world.shows.values()) Object.assign(m, { title: { ...m.title, english: LONG_WORD, romaji: LONG_WORD } });
    world.accounts.rider.name = NAME;
    const page = await signIn('rider');
    await watchCards(page);
    await page.goto(path);
    await settled(page);
    if (first) await page.locator(first).click();
    await page.locator(button).first().click();
    await expect(page.locator('.share-dialog img[alt="Share card preview"]')).toBeVisible();
    const pieces = (await lastCard(page)).texts.filter(({ t }) => {
      const bare = t.replace(/…$/, '');
      return bare.length >= 3 && text.includes(bare);
    });
    expect(pieces.length, 'the text is on the card').toBeGreaterThan(0);
    expect(text.startsWith(pieces[0].t.replace(/…$/, '')), 'it starts where the word starts').toBe(true);
    for (const { t, right } of pieces) expect(right, `"${t}" ends inside its room`).toBeLessThanOrEqual(end + 1);
  });
}

const drawn = async (page, path, button) => {
  await page.goto(path);
  await settled(page);
  await page.locator(button).first().click();
  await expect(page.locator('.share-dialog [data-save]')).toBeVisible();
  return (await lastCard(page)).texts.map(({ t }) => t);
};
test('a ticket says what its stub says, with the pack\'s own pictures in it', async ({ signIn, guard }) => {
  const page = await signIn('rider');
  await watchCards(page);
  const said = await drawn(page, '/tickets.html', '[data-share]'), stub = page.locator('.stub').first();
  const serial = await stub.locator('.stub-no').textContent();
  expect(serial).toMatch(/^KDA-\d{4}$/);
  expect(said.join('')).toContain(serial); // spaced letters, drawn one by one
  for (const t of await stub.locator('.stub-route b, .stub-facts dt, .stub-score small').allTextContents()) expect(said).toContain(t);
  expect(said).toContain((await stub.locator('.stub-facts dd').first().textContent()).trim());
  expect(said).toContain('Anime watch orders as train lines');
  expect(said.some(t => /^test_rider's \d+(st|nd|rd|th) completed show$/.test(t))).toBe(true);
  for (const f of ['mark.svg', 'cat-line.webp']) expect(guard.log.some(e => e.kind === 'app' && e.url === `/packs/shadow-play/${f}` && e.status === 200), f).toBe(true);
});

test('a card without the pack\'s pictures or any other is still drawn', async ({ signIn, context, world, expected }) => {
  expected.errors.push(/Failed to load resource|403/);
  await context.route(/\/packs\/shadow-play\/(mark\.svg|cat-.*)$/, route => route.fulfill({ status: 404, body: '' }));
  const page = await signIn('rider');
  await watchCards(page);
  world.offline('images');
  for (const [path, button] of [['/tickets.html', '[data-share]'], ['/pass.html', '#card'], [`/line.html?id=${ID.lantern}`, '#card']]) expect(await drawn(page, path, button)).toContain('Animetro' + (path === '/pass.html' ? ' pass' : ''));
});

// A line's card, from what the page would hand it: which stops have a lamp lit, and what it says of the ride.
const lineOf = (page, states, progress) => page.evaluate(async ({ states, progress }) => {
  const { lineCard } = await import('./js/frontend/sharing/share.js');
  const P = CanvasRenderingContext2D.prototype, real = { arc: P.arc, fill: P.fill, fillText: P.fillText }, lamps = [], texts = [];
  let at;
  P.arc = function (...a) { at = { x: a[0], r: a[2] }; return real.arc.apply(this, a); };
  P.fill = function (...a) { if (at?.r === 13) lamps.push([at.x, this.fillStyle]); return real.fill.apply(this, a); };
  P.fillText = function (...a) { texts.push(String(a[0])); return real.fillText.apply(this, a); };
  try { await lineCard({ name: 'Copper Orchestra', color: '#e4572e', banner: null, stops: states.map((state, i) => ({ name: `Part ${i + 1}`, state })), facts: [], progress, rider: 'test_rider' }); } finally { Object.assign(P, real); }
  const lit = { '#ff5fae': 'here', '#fff6d8': 'ridden', '#4b3a72': 'dark' };
  return { lamps: lamps.map(([, c]) => lit[c]), places: new Set(lamps.map(([x]) => x)).size, note: texts.find(t => t.includes('of the line')), soon: texts.includes('Coming soon') };
}, { states, progress });
test('a watch order\'s card is complete only when every stop is ridden, and draws one stop once', async ({ signIn }) => {
  const page = await signIn('guest');
  await page.goto('/index.html');
  await settled(page);
  const says = pct => `test_rider has ridden ${pct}% of the line`;
  expect(await lineOf(page, ['done', 'done', 'here'], 100), '999 of 1,000 episodes').toEqual({ lamps: ['ridden', 'ridden', 'here'], places: 3, note: says(99), soon: false });
  expect(await lineOf(page, ['done', 'done', 'soon'], 100), 'a sequel still to air').toEqual({ lamps: ['ridden', 'ridden', 'dark'], places: 3, note: says(99), soon: true });
  expect(await lineOf(page, ['done', 'done', 'done'], 100)).toEqual({ lamps: ['ridden', 'ridden', 'ridden'], places: 3, note: says(100), soon: false });
  expect(await lineOf(page, ['done'], 100), 'no station that isn\'t on the line').toEqual({ lamps: ['ridden'], places: 1, note: says(100), soon: false });
});

// Only its ends and your stop are named on a line of more than 8 stops, whose poles can be closer than their names are wide
// (docs/brand.md, "Three long names").
test('the three names of a long line never touch, wherever you are on it', async ({ signIn }) => {
  const page = await signIn('rider');
  await watchCards(page);
  await page.goto('/line.html');
  await settled(page);
  for (const [stops, here, long] of [[20, 1, true], [12, 6, true], [20, 18, true], [20, 19, true], [9, 1, false], [20, 18, false]]) {
    const { texts } = await page.evaluate(async ([stops, here, long]) => {
      const { line } = await import('/js/frontend/brand/cards/shadow-play.js');
      const name = i => (long ? `The Apprentice Lighthouse Keeper Who Was Reborn as the Last Tram Driver, Part ${i + 1}` : `Season ${i + 1}`);
      await line({ name: 'Lighthouse', color: '#4db6ac', banner: null, facts: [], progress: 40, rider: 'test_rider',
        stops: Array.from({ length: stops }, (_, i) => ({ name: name(i), state: i < here ? 'done' : i === here ? 'here' : 'todo' })) });
      return window.__cards.at(-1);
    }, [stops, here, long]);
    const row = texts.filter(t => t.y > 480 && t.y < 600), at = `${stops} stops, at ${here + 1}`;
    for (const n of new Set([1, here + 1, stops])) expect(row.map(t => t.t).join(' '), at).toContain(long ? `Part ${n}` : `Season ${n}`);
    for (const t of row) {
      expect(t.left, `${at}: "${t.t}"`).toBeGreaterThanOrEqual(75.5);
      expect(t.right, `${at}: "${t.t}"`).toBeLessThanOrEqual(1124.5);
      for (const u of row) if (u !== t && Math.abs(u.y - t.y) < 12) expect(t.right + 15.5 < u.left || u.right + 15.5 < t.left, `${at}: "${t.t}" and "${u.t}"`).toBe(true);
    }
  }
});

test('a long line\'s card tells a stop that isn\'t out yet from one still to ride, named or not', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.goto('/line.html');
  await settled(page);
  const cards = await page.evaluate(async () => {
    const { line } = await import('/js/frontend/brand/cards/shadow-play.js');
    const P = CanvasRenderingContext2D.prototype, { arc, stroke, fillText } = P, out = [];
    let at = 0;
    P.arc = function (x, ...a) { at = Math.round(x); return arc.call(this, x, ...a); };
    P.stroke = function (...a) { if (this.getLineDash().length) out.at(-1).rings.push(at); return stroke.apply(this, a); };
    P.fillText = function (t, ...a) { out.at(-1).words.push(t); return fillText.call(this, t, ...a); };
    for (const [n, soon] of [[9, []], [9, [6]], [9, [7]], [9, [6, 8]], [5, [4]]]) {
      out.push({ rings: [], words: [] });
      await line({ name: 'Lighthouse', color: '#4db6ac', banner: null, facts: [], progress: 40, rider: 'test_rider',
        stops: Array.from({ length: n }, (_, i) => ({ name: `Season ${i + 1}`, state: soon.includes(i) ? 'soon' : i < 2 ? 'done' : i === 2 ? 'here' : 'todo' })) });
    }
    Object.assign(P, { arc, stroke, fillText });
    return out;
  });
  expect(cards.map(c => c.rings.length)).toEqual([0, 1, 1, 2, 0]);
  expect(cards[2].rings[0]).toBeGreaterThan(cards[1].rings[0]);
  expect(cards[0].words).toContain('Stop 9');
  expect(cards[3].words).toContain('Stop 9, coming soon');
  expect(cards[4].words).toContain('Coming soon'); // a short line names every stop, and says so in words
});

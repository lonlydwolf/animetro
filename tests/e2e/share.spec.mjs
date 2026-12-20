// Share cards: the picture that is saved is a whole PNG with the art in it.
import { readFileSync } from 'node:fs';
import { test, expect, settled } from './fixtures.mjs';
import { ID } from '../support/catalog.mjs';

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
    if (what === 'my pass') expect(guard.requests('images', r => r.url.includes('?card')).length).toBeGreaterThan(0); // the avatar and banner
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

// A title that is one long word, and AniList's longest username in one of the widest letters: on every card each is
// broken or cut short within the room its card gives it (share.ts: lines()), instead of running off the card or into
// the next column. Where each one has to end, in the card's own pixels: a journey card's title (the line's and the
// stub's) before Kodama (48 + 560), the pass's name at the IC card's edge (210 + 370) and the year poster's busiest line
// before the districts column (120 + 480).
const LONG_WORD = 'Hyperlongitudinalexpresswayterminalconnectionrailroadstory', NAME = 'W'.repeat(20);
const CARDS = [
  ['a watch order', `/line.html?id=${ID.lantern}`, null, '#card', LONG_WORD, 608],
  ['my pass', '/pass.html', null, '#card', NAME, 580],
  ['a ticket stub', '/tickets.html', null, '[data-share]', LONG_WORD, 608],
  ['the year poster', '/history.html', '#yr-go', '#yr-share', LONG_WORD, 600],
];
for (const [what, path, first, button, text, end] of CARDS) {
  test(`${what}'s card keeps a long word on the card`, async ({ signIn, world }) => {
    for (const m of world.shows.values()) Object.assign(m, { title: { ...m.title, english: LONG_WORD, romaji: LONG_WORD } });
    world.accounts.rider.name = NAME;
    const page = await signIn('rider');
    // every piece of text the card draws level (not the slanted station names), with where it ends on the card
    await page.addInitScript(() => {
      window.__drawn = [];
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...rest) {
        const m = this.getTransform(), w = this.measureText(t).width, at = this.textAlign;
        const left = at === 'right' || at === 'end' ? x - w : at === 'center' ? x - w / 2 : x;
        if (Math.abs(m.b) < .05 * Math.abs(m.a)) window.__drawn.push({ t: String(t), right: m.transformPoint({ x: left + w, y }).x / 2 });
        return fill.call(this, t, x, y, ...rest);
      };
    });
    await page.goto(path);
    await settled(page);
    if (first) await page.locator(first).click();
    await page.locator(button).first().click();
    await expect(page.locator('.share-dialog img[alt="Share card preview"]')).toBeVisible();
    const pieces = (await page.evaluate(() => window.__drawn)).filter(({ t }) => {
      const bare = t.replace(/…$/, '');
      return bare.length >= 3 && text.includes(bare);
    });
    expect(pieces.length, 'the text is on the card').toBeGreaterThan(0);
    expect(text.startsWith(pieces[0].t.replace(/…$/, '')), 'it starts where the word starts').toBe(true);
    for (const { t, right } of pieces) expect(right, `"${t}" ends inside its room`).toBeLessThanOrEqual(end + 1);
  });
}

// A journey card (a stub, a line) in Animetro's own colors, or in the rider's livery: the same layout, Kodama pointing,
// the KDA- serial on a stub, the rider and the tagline along the foot.
const corner = (page, png) => page.evaluate(async b64 => {
  const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
  c.drawImage(img, 0, 0);
  return [...c.getImageData(8, 8, 1, 1).data.slice(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('');
}, png.toString('base64'));
test('a ticket stub is a journey card, in Animetro colors or in the rider\'s livery', async ({ signIn, guard }) => {
  const page = await signIn('rider', { 'animetro.theme': 'sakura', 'animetro.mode': 'light' });
  await page.addInitScript(() => {
    window.__drawn = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...rest) { window.__drawn.push(String(t)); return fill.call(this, t, ...rest); };
  });
  await page.goto('/tickets.html');
  await settled(page);
  const serial = await page.locator('.stub-no').first().textContent();
  expect(serial).toMatch(/^KDA-\d{4}$/);
  await page.locator('[data-share]').first().click();
  const save = page.locator('.share-dialog [data-save]');
  await expect(save).toBeVisible();
  const drawn = await page.evaluate(() => window.__drawn);
  for (const t of ['Animetro', `${serial}   /   乗車券`, 'JOURNEY COMPLETE', '@test_rider', 'Anime watch orders as train lines.']) expect(drawn).toContain(t);
  for (const art of ['/img/brand/kodama-point-540@2x.png', '/img/brand/mark-32.svg']) expect(guard.log.some(e => e.kind === 'app' && e.url === art && e.status === 200), art).toBe(true);
  const saved = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
    const png = readFileSync(await download.path());
    expect(size(png)).toEqual([2400, 1350]);
    expect(download.suggestedFilename()).toContain(`-stub-${serial}.png`);
    return corner(page, png);
  };
  const colors = page.getByRole('radiogroup', { name: 'Card colors' });
  await expect(colors.getByRole('radio', { name: 'Animetro colors' })).toBeChecked();
  expect(await saved()).toBe('131833'); // Animetro's night, whatever the page's livery
  await colors.getByRole('radio', { name: 'My livery' }).click();
  await expect.poll(saved).toBe('fff6f6'); // Sakura light's night
});

test('the pass and the year poster carry the tagline at the foot', async ({ signIn }) => {
  const page = await signIn('rider');
  await page.addInitScript(() => {
    window.__drawn = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...rest) { window.__drawn.push(String(t)); return fill.call(this, t, ...rest); };
  });
  await page.goto('/pass.html');
  await settled(page);
  await page.locator('#card').click();
  await expect(page.locator('.share-dialog [data-save]')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Card colors' })).toHaveCount(0); // only journey cards follow a livery
  expect(await page.evaluate(() => window.__drawn)).toContain('Anime watch orders as train lines.');
});

// A watch-order card, drawn from what the line page would hand it, read from what the canvas is asked to draw: its text,
// and each stop as the circles at one place along the route (where the rider is: a double ring; not out yet: dashed).
const lineCardOf = (page, stops, progress) => page.evaluate(async ({ stops, progress }) => {
  const { lineCard } = await import('./js/frontend/sharing/share.js');
  const P = CanvasRenderingContext2D.prototype, real = { fillText: P.fillText, arc: P.arc }, log = [];
  P.fillText = function (...a) { log.push({ text: String(a[0]) }); return real.fillText.apply(this, a); };
  P.arc = function (...a) { log.push({ x: a[0], dashed: this.getLineDash().length > 0 }); return real.arc.apply(this, a); };
  try {
    await lineCard({ name: 'Copper Orchestra', stops: stops.map((state, i) => ({ name: `Stop ${i + 1}`, state })), facts: [`${stops.length} stops`], progress, rider: 'test_rider' });
  } finally { Object.assign(P, real); }
  const at = new Map();
  for (const e of log.filter(e => 'x' in e)) at.set(e.x, [...(at.get(e.x) ?? []), e]);
  return { texts: log.filter(e => 'text' in e).map(e => e.text), stops: [...at.values()].map(a => (a.length > 2 ? 'end' : a.some(e => e.dashed) ? 'dashed' : 'ring')) };
}, { stops, progress });

test('a watch-order card is complete only when every stop is ridden, keeps a stop still to air dashed, and draws one stop once', async ({ signIn }) => {
  const page = await signIn('guest');
  await page.goto('/about.html');
  await settled(page);
  const caught = (texts, status, check) => { expect(texts).toContain(status); expect(texts.includes('✓'), 'a check only for a journey that is over').toBe(check); };

  const nearly = await lineCardOf(page, ['done', 'done', 'here'], 100); // 999 of 1,000 episodes rounds to 100%
  caught(nearly.texts, '99% RIDDEN', false);
  expect(nearly.texts).not.toContain('JOURNEY COMPLETE');
  expect(nearly.stops).toEqual(['ring', 'ring', 'end']);

  const waiting = await lineCardOf(page, ['done', 'done', 'soon'], 100); // all that is out, with a sequel still to air
  caught(waiting.texts, 'CAUGHT UP', false);
  expect(waiting.stops).toEqual(['ring', 'ring', 'dashed']);

  const over = await lineCardOf(page, ['done', 'done', 'done'], 100);
  caught(over.texts, 'JOURNEY COMPLETE', true);
  expect(over.stops).toEqual(['ring', 'ring', 'end']);

  const one = await lineCardOf(page, ['done'], 100);
  caught(one.texts, 'JOURNEY COMPLETE', true);
  expect(one.stops, 'no station that is not on the line').toEqual(['end']);
});

test('picking card colors twice quickly: the card shows the last pick, and saving waits for it', async ({ signIn }) => {
  const page = await signIn('rider', { 'animetro.theme': 'sakura', 'animetro.mode': 'light' });
  await page.goto('/tickets.html');
  await settled(page);
  await page.locator('[data-share]').first().click();
  const save = page.locator('.share-dialog [data-save]'), colors = page.getByRole('radiogroup', { name: 'Card colors' });
  await expect(save).toBeEnabled();
  // from here each drawing waits to be turned into a picture until the test lets it
  await page.evaluate(() => {
    window.__held = [];
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...a) { window.__held.push(() => real.apply(this, a)); };
  });
  await colors.getByRole('radio', { name: 'My livery' }).click();
  await colors.getByRole('radio', { name: 'Animetro colors' }).click();
  await expect.poll(() => page.evaluate(() => window.__held.length)).toBe(2);
  await expect(save, 'not while the card is being redrawn').toBeDisabled();
  await page.evaluate(() => { window.__held[1](); }); // the last pick, Animetro colors, is drawn first
  await expect(save).toBeEnabled();
  await page.evaluate(() => { window.__held[0](); }); // then the earlier one, which must not replace it
  await page.waitForTimeout(300);
  await expect(colors.getByRole('radio', { name: 'Animetro colors' })).toBeChecked();
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(await corner(page, readFileSync(await download.path()))).toBe('131833');
});

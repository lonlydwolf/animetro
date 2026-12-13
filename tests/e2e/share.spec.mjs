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
    expect(guard.requests('images', r => r.url.includes('?card')).length).toBeGreaterThan(0);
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

// The tooltips of My pass's station stamps. They are wider than a narrow column, so at the edges of the grid they could
// hang out of the window. The columns follow the window's width, so this looks at several: the usual ones, and 326 and
// 950 px, where the columns are at their narrowest (140 px) with the smaller and the larger page margin.
import { test, expect, settled } from './fixtures.mjs';

const WIDTHS = [320, 326, 360, 390, 768, 950, 1280];
const collected = page => page.locator('.stamp.got');

async function open(page, width) {
  await page.setViewportSize({ width, height: 740 });
  await page.goto('/pass.html');
  await settled(page);
  // every tooltip gets the longest text there is, so each column is checked with it, whichever stamps the account has
  const longest = await page.evaluate(() => {
    const tips = [...document.querySelectorAll('.stamps .tip')], texts = [...tips, ...document.querySelectorAll('.stamp:not(.got) small:not(.stamp-n)')].map(x => x.textContent);
    const text = texts.reduce((a, b) => (b.length > a.length ? b : a));
    for (const t of tips) t.textContent = text;
    return text;
  });
  expect(longest.length, 'the longest text').toBeGreaterThan(40);
}

/** The collected stamps in the grid's first and last column, as indexes into collected(). */
const edges = page => collected(page).evaluateAll(all => {
  const left = all.map(s => s.getBoundingClientRect().left);
  return [left.indexOf(Math.min(...left)), left.indexOf(Math.max(...left))];
});

/** The stamp's tooltip is shown, whole, inside the window and pointing at its stamp, and the page is no wider for it. */
async function fits(stamp, how) {
  const tip = stamp.getByRole('tooltip');
  await expect(tip, how).toHaveCSS('opacity', '1');
  const at = await tip.evaluate(t => {
    const middle = r => r.left + r.width / 2, box = t.getBoundingClientRect(), arrow = getComputedStyle(t, '::after');
    const words = document.createRange(), clips = [];
    words.selectNodeContents(t);
    const text = words.getBoundingClientRect();
    for (let e = t.parentElement; e !== document.body; e = e.parentElement) if (getComputedStyle(e).overflow !== 'visible') clips.push(e.className || e.localName);
    return {
      left: box.left, right: innerWidth - box.right, clips, wider: document.documentElement.scrollWidth - innerWidth,
      spills: Math.max(box.left - text.left, text.right - box.right, box.top - text.top, text.bottom - box.bottom),
      off: box.left + parseFloat(arrow.left) + parseFloat(arrow.marginLeft) + parseFloat(arrow.borderLeftWidth) - middle(t.closest('.stamp').querySelector('.ink').getBoundingClientRect()),
    };
  });
  expect.soft(at.left, `${how}: room on the left`).toBeGreaterThanOrEqual(0);
  expect.soft(at.right, `${how}: room on the right`).toBeGreaterThanOrEqual(0);
  expect.soft(at.spills, `${how}: the text doesn't fit the tooltip`).toBeLessThanOrEqual(0);
  expect.soft(at.clips, `${how}: something around the tooltip can cut it off`).toEqual([]);
  expect.soft(Math.abs(at.off), `${how}: the arrow is off its stamp`).toBeLessThanOrEqual(1);
  expect.soft(at.wider, `${how}: the page is wider than the window`).toBeLessThanOrEqual(0);
}

test('a stamp\'s tooltip stays inside the window, by keyboard and by mouse', async ({ signIn }) => {
  test.setTimeout(90_000);
  const page = await signIn('large');
  for (const width of WIDTHS) {
    await open(page, width);
    const stamps = collected(page), count = await stamps.count();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} px, none shown`).toBeLessThanOrEqual(width);
    await stamps.first().focus();
    for (let i = 0; i < count; i++) {
      if (i) await page.keyboard.press('Tab');
      await expect(stamps.nth(i)).toBeFocused();
      await fits(stamps.nth(i), `${width} px, stamp ${i + 1} focused`);
    }
    await page.evaluate(() => document.activeElement.blur());
    for (const i of await edges(page)) {
      await stamps.nth(i).hover();
      await fits(stamps.nth(i), `${width} px, stamp ${i + 1} hovered`);
    }
  }
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('a tapped stamp\'s tooltip stays inside the window', async ({ signIn }) => {
    const page = await signIn('large');
    for (const width of [326, 360]) {
      await open(page, width);
      for (const i of await edges(page)) {
        await collected(page).nth(i).tap();
        await fits(collected(page).nth(i), `${width} px, stamp ${i + 1} tapped`);
      }
    }
  });
});

// Text that stands in for a field's own has to be readable too, in every livery, dark and light. Measured as the browser
// paints it, since a browser's own gray, or its own opacity, takes over wherever the styles don't say.
import { test, expect, settled } from './fixtures.mjs';

// page, who sees it, and the fields on it that have a placeholder
const PAGES = [
  ['index.html', 'rider', ['Find a series…', 'Minutes']],
  ['search.html', 'guest', ['Attack on Titan, Fate, Monogatari…']],
  ['explore.html', 'guest', ['Find a series…', 'Any title', 'Type a tag, e.g. Time Loop', 'Any']],
  ['map.html', 'rider', ['Find a series…', 'Their AniList username']],
  ['pass.html', 'guest', ['Find a series…', 'Client ID', 'AniList username']],
];

/** Every placeholder on the page in every livery: its contrast with its field, and whether typed text looks different. */
const measure = page => page.evaluate(async () => {
  const { LIVERIES } = await import('/js/frontend/shell/themes.js');
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  // what the pixels are once each [color, opacity] is painted over the one before
  const paint = layers => {
    ctx.clearRect(0, 0, 1, 1);
    for (const [color, opacity] of layers) { ctx.globalAlpha = opacity; ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); }
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const lum = rgb => { const [r, g, b] = rgb.map(x => x / 255).map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const root = document.documentElement, out = [];
  root.append(Object.assign(document.createElement('style'), { textContent: '*, ::placeholder { transition: none !important; }' }));
  for (const [id] of LIVERIES.flatMap(([, list]) => list)) for (const mode of ['dark', 'light']) {
    Object.assign(root.dataset, { theme: id, mode });
    for (const input of document.querySelectorAll('input[placeholder]')) {
      const own = getComputedStyle(input), hint = getComputedStyle(input, '::placeholder');
      const field = [getComputedStyle(document.body).backgroundColor, 1], back = [own.backgroundColor, 1];
      const under = paint([field, back]), text = paint([field, back, [hint.color, Number(hint.opacity)]]), typed = paint([field, back, [own.color, 1]]);
      out.push({ livery: id, mode, placeholder: input.placeholder, contrast: Math.round(contrast(text, under) * 100) / 100, differs: `${text}` !== `${typed}` });
    }
  }
  return out;
});

for (const [path, account, fields] of PAGES) {
  test(`${path}: placeholders are readable in every livery`, async ({ signIn }) => {
    const page = await signIn(account);
    await page.goto(`/${path}`);
    await settled(page);
    for (const f of fields) await expect(page.getByPlaceholder(f, { exact: true })).toBeVisible();
    const all = await measure(page);
    expect([...new Set(all.map(m => m.placeholder))].sort()).toEqual([...fields].sort());
    expect(all.filter(m => m.contrast < 4.5), 'too pale').toEqual([]);
    expect(all.filter(m => !m.differs), 'the same as typed text').toEqual([]);
  });
}

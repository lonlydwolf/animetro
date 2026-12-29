// The browser's part of tools/pr-compare.mjs, run by Playwright with the tests' accounts, data, clock and closed network:
// takes one half of each picture, and with the second half puts the pair together.
/* global document, scrollX, scrollY, scrollTo, getComputedStyle */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { test, expect, settled } from '../tests/e2e/fixtures.mjs';
import { NOW } from '../tests/support/catalog.mjs';

const ask = JSON.parse(process.env.ANIMETRO_PR_COMPARE), half = process.env.ANIMETRO_PR_HALF;
const COLORS = ['#e5484d', '#0090ff', '#30a46c', '#f76b15', '#8e4ec6', '#d6409f'];
const file = (which, width, end) => `${process.env.ANIMETRO_TEST_RESULTS}/${which}-${width}.${end}`;
const around = boxes => {
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return { x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x, height: Math.max(...boxes.map(b => b.y + b.height)) - y };
};

for (const width of ask.widths) {
  test(`${half} at ${width} px`, async ({ signIn, world, context, guard, expected }) => {
    test.setTimeout(60_000);
    // the older app may ask for something the fixtures no longer have: said, but no reason to have no picture
    if (half === 'before') expected.blocked.push(/./);
    const page = await signIn(ask.as, { 'animetro.mode': ask.mode });
    await page.setViewportSize({ width, height: width < 600 ? 844 : 800 });
    await page.goto(`/${ask.page}`);
    await settled(page);
    if (ask.do) await new (async () => {}).constructor('page', 'world', 'expect', ask.do)(page, world, expect);
    const wanted = [...ask.crop ? [ask.crop] : [], ...ask.marks.map(m => m.selector)], shown = selector => page.locator(selector).filter({ visible: true });
    // seen once, so that pictures below the window load too, then every scrolling part back where it was
    const places = await page.evaluateHandle(() => [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth).map(e => [e, e.scrollLeft, e.scrollTop]));
    for (const s of wanted) for (const one of await shown(s).all()) await one.scrollIntoViewIfNeeded();
    await places.evaluate(all => { for (const [e, x, y] of all) { e.scrollLeft = x; e.scrollTop = y; } });
    await page.evaluate(() => scrollTo(0, 0));
    await settled(page);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => Promise.all([...document.images].filter(i => i.currentSrc).map(i => i.decode().catch(() => {}))).then(() => null));
    await page.clock.pauseAt(NOW + 60_000);
    // where each one is on the page, without what a scrolling part around it hides
    const boxes = selector => shown(selector).evaluateAll(all => all.map(e => {
      let { left, top, right, bottom } = e.getBoundingClientRect();
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflow === 'visible') continue;
        const by = p.getBoundingClientRect();
        [left, top, right, bottom] = [Math.max(left, by.left), Math.max(top, by.top), Math.min(right, by.right), Math.min(bottom, by.bottom)];
      }
      return { x: left + scrollX, y: top + scrollY, width: right - left, height: bottom - top };
    }).filter(b => b.width > 0 && b.height > 0));
    const crop = ask.crop ? await boxes(ask.crop) : [], marks = [];
    for (const m of ask.marks) marks.push(await boxes(m.selector));
    const whole = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: document.documentElement.scrollHeight }));
    await page.screenshot({ path: file(half, width, 'png'), fullPage: true, animations: 'disabled', caret: 'hide' });
    writeFileSync(file(half, width, 'json'), JSON.stringify({ crop, marks, whole, refused: [...new Set(guard.blocked.map(e => `${e.url}: ${e.reason}`))] }));
    if (half === 'after' && existsSync(file('before', width, 'json'))) await lay(await context.newPage(), width);
  });
}

async function lay(page, width) {
  const halves = ['before', 'after'].map(which => ({ which, ...JSON.parse(readFileSync(file(which, width, 'json'), 'utf8')), png: readFileSync(file(which, width, 'png')).toString('base64') }));
  ask.marks.forEach((m, i) => { if (!halves.some(h => h.marks[i].length)) throw new Error(`--mark ${m.name}: nothing on the page matches ${m.selector}, before or after`); });
  if (ask.crop && !halves.some(h => h.crop.length)) throw new Error(`--crop: nothing on the page matches ${ask.crop}, before or after`);
  // the same columns of both halves; each its own rows, since what is above may have grown
  const PAD = 24, areas = halves.map(h => (h.crop.length ? h.crop : h.marks.flat()));
  const across = areas.some(a => a.length) ? around(areas.flat()) : { x: 0, width: halves[0].whole.width };
  const left = Math.max(0, Math.floor(across.x - PAD)), right = Math.min(halves[0].whole.width, Math.ceil(across.x + across.width + PAD));
  halves.forEach((h, i) => {
    const own = around(areas[i].length ? areas[i] : areas[1 - i].length ? areas[1 - i] : [{ x: 0, y: 0, ...h.whole }]);
    const top = Math.max(0, Math.floor(own.y - PAD)), bottom = Math.min(h.whole.height, Math.ceil(own.y + own.height + PAD));
    h.area = { left, top, width: right - left, height: Math.max(1, bottom - top) };
  });
  // a mark that isn't in the picture would leave a name in its key for something nobody can see
  const outside = [];
  for (const h of halves) for (const [i, m] of ask.marks.entries()) {
    const { left, top, width: w, height: t } = h.area, all = h.marks[i], seen = all.filter(b => b.x < left + w && b.x + b.width > left && b.y < top + t && b.y + b.height > top);
    if (all.length && !seen.length) throw new Error(`--mark ${m.name}: outside --crop ${h.which}, so the picture wouldn't show it`);
    if (seen.length < all.length) outside.push(`--crop leaves out ${all.length - seen.length} of the ${all.length} places of ${m.name} ${h.which}.`);
  }
  const same = await page.evaluate(async halves => {
    const [a, b] = await Promise.all(halves.map(async ({ png, area: { left, top, width, height } }) => {
      const i = new globalThis.Image(), draw = new globalThis.OffscreenCanvas(width, height).getContext('2d');
      i.src = `data:image/png;base64,${png}`;
      await i.decode();
      draw.drawImage(i, -left, -top);
      return draw.getImageData(0, 0, width, height);
    }));
    return a.width === b.width && a.height === b.height && a.data.every((x, i) => x === b.data[i]);
  }, halves);
  writeFileSync(file('pair', width, 'json'), JSON.stringify({ same, outside }));
  await page.evaluate(({ halves, ask, width, COLORS }) => {
    const el = (tag, style, ...inside) => { const e = document.createElement(tag); e.style.cssText = style; e.append(...inside); return e; };
    const px = o => Object.entries(o).map(([k, v]) => `${k}:${Math.round(v)}px`).join(';');
    const key = ask.marks.map((m, i) => el('span', 'display:inline-flex;align-items:center;gap:7px;white-space:nowrap', el('i', `width:14px;height:14px;border:3px solid ${COLORS[i]};border-radius:3px`), m.name));
    const strip = el('div', 'display:flex;flex-wrap:wrap;gap:6px 22px;align-items:center;padding:12px 16px;background:#1c2024;color:#fff', el('b', 'font-size:17px', ask.title), el('span', 'color:#b0b4ba', `${width} px wide, ${ask.mode}, as ${ask.as}`), ...key);
    const stacked = halves[0].area.width > 640;
    const pair = el('div', `display:grid;gap:16px;padding:16px;justify-content:start;align-items:start;grid-template-columns:${stacked ? 'auto' : 'auto auto'}`, ...halves.map(h => {
      const name = h.which === 'before' ? 'Before' : 'After', { left, top, width, height } = h.area;
      const view = el('div', `position:relative;overflow:hidden;${px({ width, height })};background:url(data:image/png;base64,${h.png}) ${-left}px ${-top}px no-repeat`);
      h.marks.forEach((boxes, i) => boxes.forEach((b, n) => {
        const at = { x: Math.max(1, b.x - left - 5), y: Math.max(1, b.y - top - 5) };
        const w = Math.min(width - 1 - at.x, b.x - left + b.width + 5 - at.x), t = Math.min(height - 1 - at.y, b.y - top + b.height + 5 - at.y);
        if (w <= 0 || t <= 0) return; // outside --crop
        view.append(el('div', `position:absolute;box-sizing:border-box;border:3px solid ${COLORS[i]};border-radius:6px;box-shadow:0 0 0 1px #fff9;${px({ left: at.x, top: at.y, width: w, height: t })}`));
        if (n) return;
        const tag = el('span', `position:absolute;background:${COLORS[i]};color:#fff;font-size:12px;font-weight:700;line-height:18px;padding:0 6px;border-radius:4px;white-space:nowrap`, ask.marks[i].name);
        tag.dataset.tag = ''; tag.dataset.box = JSON.stringify([at.x, at.y, w, t]);
        view.append(tag);
      }));
      return el('div', '', el('div', 'margin-bottom:8px;font-size:15px;color:#1c2024', el('b', '', name), ` ${ask[h.which]}`), el('div', `display:inline-block;box-shadow:0 0 0 1px #8b8d98`, view));
    }));
    document.body.style.cssText = 'margin:0;background:#fff';
    const all = el('div', 'display:inline-block;min-width:360px;background:#f0f0f3;font:15px/1.4 system-ui,sans-serif', strip, pair);
    all.id = 'pair';
    document.body.replaceChildren(all);
    strip.style.maxWidth = `${Math.max(360, pair.scrollWidth) - 32}px`;
    // a tag sits above its box, or below, or inside it: the first place in the picture where it covers no other tag
    for (const view of document.querySelectorAll('[data-tag]')) {
      const [x, y, w, t] = JSON.parse(view.dataset.box), { offsetWidth: tw, offsetHeight: th } = view, room = view.parentElement;
      const taken = [...room.querySelectorAll('[data-tag][data-put]')].map(o => [o.offsetLeft, o.offsetTop, o.offsetWidth, o.offsetHeight]);
      const spots = [y - th - 1, y + t + 1, y + 4, y + t - th - 4].flatMap(ty => [x, x + w - tw].map(tx => [Math.min(Math.max(0, tx), room.clientWidth - tw), ty]));
      const free = ([tx, ty]) => ty >= 0 && ty + th <= room.clientHeight && taken.every(([a, b, c, d]) => tx >= a + c || tx + tw <= a || ty >= b + d || ty + th <= b);
      const [tx, ty] = spots.find(free) ?? spots[4];
      view.style.left = `${tx}px`; view.style.top = `${ty}px`; view.dataset.put = '';
    }
  }, { halves, ask, width, COLORS });
  await page.setViewportSize({ width: 3000, height: 1000 });
  await page.evaluate(() => Promise.all([...document.querySelectorAll('#pair div')].map(d => d.style.backgroundImage.match(/^url\("(.*)"\)$/)?.[1]).filter(Boolean).map(src => { const i = new globalThis.Image(); i.src = src; return i.decode(); })).then(() => null));
  await page.locator('#pair').screenshot({ path: file('pair', width, 'png') });
}

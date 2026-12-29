// Text a rule colors against a background of the same rule stays readable (4.5:1) in every livery, dark and light. The
// liveries' own colors are checked in tests/frontend/shell/themes.test.mjs; this is what the styles mix out of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { knownBug } from './support/known-bug.mjs';

const css = readFileSync(new URL('../web/css/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const NOT_TEXT = {
  '.ep-check': 'a check mark in a badge, with a label of its own',
  '.recap-n': 'stands in for a picture; the text beside it has the number',
};
// Found when this test was written, in some liveries each (#108). Take one out when its colors are fixed.
const PALE = ['.tag', '.tag.live', '.tag.soon', '.s-COMPLETED', '.s-CURRENT, .s-REPEATING', '.s-PLANNING', '.s-DROPPED', '.s-PAUSED', '.stat .coming', '.tag.added', '.days button[aria-pressed="true"]'];

const variables = body => Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2]]));
const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const shared = Object.assign({}, ...rules.filter(r => r.selector === ':root').map(r => variables(r.body)));
const palettes = rules.filter(r => /^\[data-theme="[\w-]+"\](\[data-mode="light"\])?$/.test(r.selector)).map(r => ({ name: r.selector, ...shared, ...variables(r.body) }));

/** [red, green, blue, opacity] of a hex color, a variable or a color-mix() of those; null for anything else. */
function color(value, vars) {
  const hex = value.match(/^#([0-9a-f]{3,8})$/i)?.[1], name = value.match(/^var\(--([\w-]+)\)$/)?.[1], mix = value.match(/^color-mix\(in srgb, (.+)\)$/)?.[1];
  if (value === 'transparent') return [0, 0, 0, 0];
  if (hex) {
    const pairs = hex.length < 6 ? [...hex].map(c => c + c) : hex.match(/../g);
    return [0, 1, 2].map(i => parseInt(pairs[i], 16)).concat(pairs[3] ? parseInt(pairs[3], 16) / 255 : 1);
  }
  if (name) return vars[name] ? color(vars[name], vars) : null;
  if (!mix) return null;
  const sides = mix.split(/,\s*(?![^(]*\))/).map(s => ({ of: color(s.replace(/\s+[\d.]+%$/, ''), vars), share: s.match(/\s([\d.]+)%$/)?.[1] / 100 }));
  if (sides.length !== 2 || sides.some(s => !s.of)) return null;
  // a share that isn't given is the rest; two that don't add up to 100% are scaled to it, and less than that is see-through
  const [a, b] = sides, first = Number.isNaN(a.share) ? (Number.isNaN(b.share) ? .5 : 1 - b.share) : a.share, sum = first + (Number.isNaN(b.share) ? 1 - first : b.share);
  if (!sum) return null;
  const part = first / sum, opacity = a.of[3] * part + b.of[3] * (1 - part);
  return [0, 1, 2].map(i => (opacity ? (a.of[i] * a.of[3] * part + b.of[i] * b.of[3] * (1 - part)) / opacity : 0)).concat(opacity * Math.min(1, sum));
}
const over = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
const light = c => { const [r, g, b] = c.map(x => x / 255).map(x => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

/** The rules whose text is too pale somewhere: [selector, the worst livery and its contrast], and how many could be read. */
function measure(list) {
  const pale = [];
  let read = 0;
  for (const { selector, body } of list) {
    if (/:disabled/.test(selector) || /data-theme/.test(selector)) continue;
    const said = property => body.match(new RegExp(`(?:^|[;\\s])${property}:\\s*([^;]+?)\\s*(?:!important\\s*)?(?:;|$)`))?.[1];
    const back = said('background(?:-color)?'), text = said('color');
    if (!back || !text) continue;
    const worst = palettes.map(p => {
      const b = color(back, p), t = color(text, p);
      // a see-through background lies on the page or on a card: only what is too pale on both is certainly too pale
      return b && t ? { p: p.name, c: Math.max(...['night', 'tunnel'].map(u => { const under = over(b, color(p[u], p)); return contrast(over(t, under), under); })) } : null;
    });
    if (worst.includes(null)) continue; // a cover's color, a gradient: not known from the styles
    read++;
    const { p, c } = worst.reduce((a, b) => (b.c < a.c ? b : a));
    if (c < 4.5) pale.push([selector, `${c.toFixed(2)} in ${p}`]);
  }
  return { pale, read };
}

test('text on a color of its own is readable in every livery', async t => {
  assert.ok(palettes.length >= 40, 'found the liveries');
  const { pale, read } = measure(rules);
  assert.ok(read > 40, 'found rules with both colors');
  assert.deepEqual(pale.filter(([s]) => !(s in NOT_TEXT) && !PALE.includes(s)), []);
  assert.deepEqual([...PALE, ...Object.keys(NOT_TEXT)].filter(s => !pale.some(p => p[0] === s)), [], 'readable now, or gone: take it out of the lists above');
  if (PALE.length) await knownBug(t, `${PALE.length} kinds of small text on a color of their own are too pale in some liveries (#108; PALE in tests/contrast.test.mjs)`, () => assert.deepEqual(pale.filter(([s]) => PALE.includes(s)), []));
});

test('the check works out colors as a browser does', () => {
  const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < .01, `${a} is not ${b}`));
  near(color('#e6001233', {}), [230, 0, 18, .2]);
  near(color('color-mix(in srgb, #000 25%, var(--x))', { x: '#fff' }), [191.25, 191.25, 191.25, 1]);
  near(color('color-mix(in srgb, #f00 20%, transparent)', {}), [255, 0, 0, .2]);
  near(color('color-mix(in srgb, #000 20%, #fff 20%)', {}), [127.5, 127.5, 127.5, .4]);
  near(color('color-mix(in srgb, #000 60%, #fff 180%)', {}), [191.25, 191.25, 191.25, 1]);
  assert.equal(color('var(--c)', {}), null);
  assert.equal(measure([{ selector: '.x', body: 'background: #777; color: #888;' }]).pale.length, 1);
  assert.equal(measure([{ selector: '.x', body: 'background: #000; border-color: #000; color: #fff !important' }]).pale.length, 0);
});

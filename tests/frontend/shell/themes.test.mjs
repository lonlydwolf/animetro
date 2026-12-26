import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PACKS } from '../../../web/js/frontend/brand/packs.js';
import { LIVERIES } from '../../../web/js/frontend/shell/themes.js';

const web = new URL('../../../web/', import.meta.url);
const css = readFileSync(new URL('css/style.css', web), 'utf8');
const ids = LIVERIES.flatMap(([, list]) => list.map(l => l[0]));

// the colors one [data-theme] block sets
const palette = sel => {
  const body = css.match(new RegExp(`^${sel.replace(/[[\]"]/g, '\\$&')} \\{([^}]*)\\}`, 'm'))?.[1];
  return body && Object.fromEntries([...body.matchAll(/--(\w+): (#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
};
const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4));
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

test('every livery has a dark and a light mode that stay readable', () => {
  for (const id of ids) for (const sel of [`[data-theme="${id}"]`, `[data-theme="${id}"][data-mode="light"]`]) {
    const p = palette(sel);
    assert.ok(p, `${sel} is missing from style.css`);
    assert.ok(contrast(p.ink, p.night) >= 4.5, `${sel}: text on the page`);
    assert.ok(contrast(p.dim, p.tunnel) >= 4.5, `${sel}: secondary text on cards`);
    assert.ok(contrast(p.night, p.platform) >= 4.5, `${sel}: button text`);
  }
});

// Fields are the color of a card or of the page. tests/e2e/placeholders.spec.mjs measures the ones there are, as painted.
test('a placeholder takes its color from the livery, and is readable in every one', () => {
  const rule = css.match(/^::placeholder \{([^}]*)\}/m)?.[1] ?? '';
  const color = rule.match(/color: var\(--(\w+)\)/)?.[1];
  assert.ok(color, "without a color of the livery's, each browser uses a gray of its own");
  assert.match(rule, /opacity: 1;/, 'browsers may fade a placeholder on top of its color');
  for (const id of ids) for (const sel of [`[data-theme="${id}"]`, `[data-theme="${id}"][data-mode="light"]`]) {
    const p = palette(sel);
    for (const field of ['tunnel', 'night']) assert.ok(contrast(p[color], p[field]) >= 4.5, `${sel}: a placeholder on --${field}`);
    assert.notEqual(p[color], p.ink, `${sel}: a placeholder looks like typed text`);
  }
});

test('every page applies the saved livery before it paints', () => {
  for (const page of readdirSync(web).filter(f => f.endsWith('.html'))) {
    assert.match(readFileSync(new URL(page, web), 'utf8'), /<head>[\s\S]*<script src="js\/frontend\/shell\/boot.js"><\/script>[\s\S]*<\/head>/, page);
  }
});

test("Shadow Play's matching livery is one more choice, and Last Train stays the default", () => {
  assert.deepEqual(palette('[data-theme="shadow-play"]'), { night: '#150a2e', tunnel: '#24124a', rail: '#45287e', ink: '#fff4ea', dim: '#c3b0ea', platform: '#ff7ab6', led: '#35e0d0' });
  assert.deepEqual(palette('[data-theme="shadow-play"][data-mode="light"]'), { night: '#fdf5fc', tunnel: '#f3e3f7', rail: '#dcbfe6', ink: '#1e0d3f', dim: '#5f477e', platform: '#b01464', led: '#0a6c74' });
  assert.deepEqual(LIVERIES[0], ['Animetro', [['last-train', 'Last Train', 'Morning Commute']]]);
  assert.match(readFileSync(new URL('../../../src/frontend/shell/boot.ts', import.meta.url), 'utf8'), /get\('animetro\.theme'\) \|\| 'last-train'/);
});

test('every pack has a matching livery, under the same id', () => {
  const kodama = LIVERIES.find(([group]) => group === 'Kodama')?.[1].map(l => l[0]);
  assert.deepEqual(kodama, PACKS.map(p => p.id));
});

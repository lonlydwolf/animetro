import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cover, tint, card, nsfw } from '../../../web/js/frontend/shell/cards.js';
import { esc } from '../../../web/js/frontend/shell/escape.js';

const HOSTILE = 'https://s4.anilist.co/x.jpg" onerror="alert(localStorage.getItem(\'animetro.token\'))';

test('missing covers fall back to a blank image instead of crashing', () => {
  assert.match(cover({ coverImage: null }), /^data:image\/gif/);
  // the fallback must be a complete image, or browsers show it as broken
  const gif = Buffer.from(cover({}).split(',')[1], 'base64');
  assert.match(gif.subarray(0, 6).toString(), /^GIF8[79]a$/);
  assert.equal(gif.readUInt16LE(6), 1, 'width 1');
  assert.equal(gif.at(-1), 0x3b, 'ends with the GIF trailer');
  assert.match(cover({}), /^data:image\/gif/);
  assert.equal(cover({ coverImage: { large: 'https://a.co/l.jpg' } }, 'extraLarge'), 'https://a.co/l.jpg');
  assert.equal(tint({ coverImage: null }, '#123'), '#123');
});

test('a card built from hostile API data carries no injected attributes', () => {
  const html = card({ id: 1, title: { english: '<img src=x onerror=alert(1)>' }, coverImage: { large: HOSTILE, color: '"><script>' }, format: 'TV' });
  assert.ok(!/onerror=/i.test(html.replace(/&lt;img src=x onerror=alert\(1\)&gt;/, '')), html);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes(esc('<img src=x onerror=alert(1)>')), 'the title is shown as text');
});

test('18+ covers are blurred until the rider turns that off', () => {
  assert.equal(nsfw({ isAdult: true }), ' nsfw');
  assert.equal(nsfw({ isAdult: false }), '');
  localStorage.setItem('animetro.blur', '0');
  assert.equal(nsfw({ isAdult: true }), '');
  localStorage.removeItem('animetro.blur');
});

test("a card doesn't say how many episodes there are once the show has aired past that", () => {
  const m = { id: 1, format: 'TV', status: 'RELEASING', episodes: 12 };
  assert.match(card({ ...m, nextAiringEpisode: { episode: 12 } }), /12 ep/);
  assert.doesNotMatch(card({ ...m, nextAiringEpisode: { episode: 15 } }), /12 ep/);
});

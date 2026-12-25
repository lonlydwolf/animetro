// The facts the share cards of every pack say, and how they pick colors and lines (src/frontend/brand/cards/common.ts).
// The drawing itself is checked in a browser (tests/e2e/share.spec.mjs).
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../../../web/js/frontend/brand/cards/common.js';

const stops = (...states) => states.map((state, i) => ({ name: `Stop ${'ABCDEFGHIJKL'[i]}`, state }));
const line = (states, more = {}) => ({ name: 'Kumo', color: '#e4572e', banner: null, facts: [], progress: 50, rider: 'test_rider', stops: stops(...states), ...more });

test('a line is complete only when every stop is ridden to its end', () => {
  assert.equal(c.lineNote(line(['done', 'done'], { progress: 100 })), 'test_rider has ridden 100% of the line');
  assert.equal(c.lineNote(line(['done', 'here'], { progress: 100 })), 'test_rider has ridden 99% of the line', 'rounded up on the last stop');
  assert.equal(c.lineNote(line(['done', 'soon'], { progress: 100 })), 'test_rider has ridden 99% of the line', 'one more is coming');
  assert.equal(c.lineNote(line(['here'], { approx: true })), 'test_rider has ridden about 50% of the line');
  assert.equal(c.lineNote(line(['todo'], { progress: null })), '', 'nobody signed in');
  assert.ok(c.finished(line(['done'])) && !c.finished(line([])) && !c.finished(line(['done', 'soon'])));
});

test('she stands at your stop, else at the last one ridden, else at the first', () => {
  assert.equal(c.hereOf(line(['done', 'here', 'todo'])), 1);
  assert.equal(c.hereOf(line(['done', 'done', 'soon'])), 1);
  assert.equal(c.hereOf(line(['todo', 'todo'])), 0);
});

test('up to 8 stops are all named; a longer line names its ends and where you are', () => {
  const named = l => l.stops.map((_, i) => i).filter(i => c.shown(l, i));
  assert.equal(named(line(Array(8).fill('todo'))).length, 8);
  assert.deepEqual(named(line(['done', 'done', 'here', ...Array(7).fill('todo')])), [0, 2, 9]);
});

test('names that share a row stay in order, apart and inside it, and only move when they touch', () => {
  assert.deepEqual(c.shares([100, 200, 300], 700), [100, 200, 300]);
  assert.deepEqual(c.shares([100, 400, 500], 700), [100, 300, 300]);
  const at = (...labels) => c.apart(labels.map(([x, w]) => ({ x, w })), 0, 1000, 20);
  assert.deepEqual(at([0, 300], [400, 200], [700, 300]), [0, 400, 700]);
  assert.deepEqual(at([0, 300], [40, 200], [700, 300]), [0, 320, 700], 'near the first');
  assert.deepEqual(at([0, 300], [900, 300], [700, 300]), [0, 380, 700], 'near the last');
});

test('a stop drops the name of its series, and one not out yet says so', () => {
  const l = c.tidy(line(['done', 'soon'], { stops: [{ name: 'Kumo', state: 'done' }, { name: 'Kumo: The Weather Station', state: 'soon', kind: 'Movie' }] }));
  assert.deepEqual(l.stops.map(p => p.name), ['Kumo', 'The Weather Station']);
  assert.deepEqual(l.stops.map(c.kindOf), ['Stop 1', 'Coming soon']);
});

const stub = { no: '0214', kind: 'TV · 24 stops', single: false, boarded: '3 Feb 2026', arrived: 'Aug 2024', ride: '9h 36m', days: 1, score: null };
test('a ticket\'s words: serial, stamp, days, stops, and dates taken apart', () => {
  assert.equal(c.kda(stub), 'KDA-0214');
  assert.deepEqual([c.stampTop(stub), c.stampDate(stub)], ['Terminus', 'Aug 2024']);
  assert.deepEqual([c.stampTop({ single: true }), c.stampDate({ single: true, arrived: null })], ['End credits', 'Date unknown']);
  assert.deepEqual(c.three(stub), [['Boarded', '3 Feb 2026', ''], ['Arrived', 'Aug 2024', ''], ['Ride time', '9h 36m', 'in 1 day']]);
  assert.deepEqual([c.stopsOf(stub), c.stopsOf({ ...stub, stops: 6 }), c.stopsOf({ kind: 'Movie' })], [24, 6, 12]);
  assert.deepEqual([c.day('3 Feb 2026'), c.day('Aug 2024'), c.day('2019'), c.day(null)], [{ y: 2026, m: 2, d: 3 }, { y: 2024, m: 8, d: null }, { y: 2019, m: null, d: null }, null]);
});

test('every way of scoring comes out from 1 to 10', () => {
  const s = (text, out = '') => c.score10({ score: { text, out } });
  assert.deepEqual([s('8.5', '/10'), s('91', '/100'), s('★★★★☆'), s('🙂'), s('😐'), s('🙁'), s('0', '/10')], [8.5, 9.1, 8, 9, 6, 3, 1]);
  assert.equal(c.score10({ score: null }), null);
});

test('any color a show has ends up visible, and none at all is the app\'s yellow', () => {
  assert.deepEqual([c.hx('#fff'), c.hx('#102030'), c.hx(null), c.hx('var(--platform)')], [[255, 255, 255], [16, 32, 48], [255, 210, 63], [255, 210, 63]]);
  for (const color of ['#000000', '#1d2536', '#f7e8a4', '#ffffff', '#4db6ac']) {
    const l = c.lum(c.lively(color, .1, .42));
    assert.ok(l >= .09 && l <= .5, `${color}: ${l}`);
    assert.ok(c.ratio(c.reads(color, '#f3eee0'), '#f3eee0') >= 4.5, `${color} on paper`);
  }
});

// a canvas's measuring, with every letter one em wide (half for Latin)
const ruler = { font: '', measureText(t) { const px = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)[1]); return { width: [...t].reduce((w, ch) => w + (ch.codePointAt(0) > 0x2e80 ? px : px / 2), 0) }; } };
test('Japanese breaks between words, never before a closing mark or after an opening one', () => {
  ruler.font = '10px x';
  for (const max of [40, 60, 90, 130]) {
    const [lines] = c.wrap(ruler, '星屑郵便局 Orbit Mail 第2期 「最後の配達」、灯台の夜', max);
    for (const l of lines.slice(1)) assert.doesNotMatch(l, /^[、。」ー]/, `${max}: ${lines.join(' | ')}`);
    for (const l of lines.slice(0, -1)) assert.doesNotMatch(l, /「$/, `${max}: ${lines.join(' | ')}`);
  }
});

test('a title shrinks until it fits, and is only cut at the smallest size', () => {
  const box = (text, h) => c.title(ruler, text, 'x', 0, 0, 200, h, 40, 10, '#000', { dry: true });
  assert.deepEqual([box('Kumo', 50).size, box('Kumo', 50).cut], [40, false]);
  const long = box('The Apprentice Lighthouse Keeper', 50);
  assert.ok(long.size < 40 && long.size > 10 && !long.cut && long.width <= 200);
  const cut = box('The Apprentice Lighthouse Keeper '.repeat(20), 30);
  assert.ok(cut.size === 10 && cut.cut && cut.width <= 200);
});

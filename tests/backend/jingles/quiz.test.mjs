import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quizPool, showKey, shuffle, quizOrder, quizChoices, pickOpening, clipStart, clipEnd, verdict, CLIP, SURE_END } from '../../../web/js/backend/jingles/quiz.js';
import { themeList } from '../../../web/js/backend/jingles/themes.js';
import { FRIEREN } from './frieren.mjs';

// Runs in plain Node: no tests/setup.mjs, so no page address, document or window.
test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
});

const media = (id, name, extra = {}) => ({ id, title: { english: name, romaji: name }, coverImage: { large: `https://s4.anilist.co/${id}.jpg`, color: '#123456' }, isAdult: false, ...extra });
const ENTRIES = [
  { status: 'COMPLETED', media: media(1, 'Frieren: Beyond Journey’s End') },
  { status: 'CURRENT', media: media(2, 'Attack on Titan') },
  { status: 'PLANNING', media: media(3, 'Monster') },
  { status: 'DROPPED', media: media(4, 'Mob Psycho 100') },
  { status: 'PAUSED', media: media(5, 'Attack on Titan Season 2') },
  { status: 'REPEATING', media: media(6, 'Cowboy Bebop') },
  { status: 'COMPLETED', media: media(7, 'Night Shift', { isAdult: true }) },
  { status: 'COMPLETED', media: media(8, 'The Apothecary Diaries') },
  { status: 'COMPLETED', media: media(9, 'Spy x Family') },
  { status: 'COMPLETED', media: media(1, 'Frieren: Beyond Journey’s End') },
];
// a seeded generator, so a "random" round is the same every run
const seeded = (seed = 1) => () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('the quiz pool: started or finished shows, no Planning, 18+ only when it is on', () => {
  assert.deepEqual(quizPool(ENTRIES).map(m => m.id), [1, 2, 4, 5, 6, 8, 9]);
  assert.deepEqual(quizPool(ENTRIES, true).map(m => m.id), [1, 2, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(quizPool(ENTRIES)[0], { id: 1, name: 'Frieren: Beyond Journey’s End', cover: 'https://s4.anilist.co/1.jpg', color: '#123456', isAdult: false });
});

test('franchise keys keep seasons of one show together', () => {
  assert.equal(showKey('Attack on Titan Season 2'), showKey('Attack on Titan'));
  assert.equal(showKey('The Apothecary Diaries'), 'apothecary diaries');
  assert.equal(showKey('Pokémon'), 'pokemon');
  assert.notEqual(showKey('Mob Psycho 100'), showKey('Monster'));
});

test('shuffle and quiz order are random but reproducible with a seed, one show per franchise', () => {
  const pool = quizPool(ENTRIES);
  assert.deepEqual(shuffle(pool, seeded(3)), shuffle(pool, seeded(3)));
  assert.deepEqual(shuffle(pool, seeded(3)).map(m => m.id).sort(), pool.map(m => m.id).sort(), 'nothing lost');
  for (let s = 1; s < 30; s++) {
    const order = quizOrder(pool, seeded(s));
    assert.equal(order.length, 6, 'the two Attack on Titan seasons count once');
    assert.equal(order.filter(m => [2, 5].includes(m.id)).length, 1);
  }
});

test('quiz rounds: 4 distinct choices with the answer among them, never a sibling season', () => {
  const pool = quizPool(ENTRIES);
  for (let s = 1; s < 60; s++) {
    for (const answer of pool) {
      const c = quizChoices(answer, pool, seeded(s));
      assert.equal(c.length, 4);
      assert.equal(new Set(c.map(m => m.id)).size, 4, 'distinct shows');
      assert.equal(new Set(c.map(m => m.name)).size, 4, 'distinct names');
      assert.ok(c.some(m => m.id === answer.id), 'the answer is a choice');
      assert.equal(new Set(c.map(m => showKey(m.name))).size, 4, 'one per franchise');
    }
  }
  // where the answer lands depends on the randomness
  const spots = new Set(Array.from({ length: 40 }, (_, s) => quizChoices(pool[0], pool, seeded(s + 1)).findIndex(m => m.id === pool[0].id)));
  assert.ok(spots.size > 1);
  // a tiny pool still fills up with whatever is left
  const small = quizPool(ENTRIES.slice(0, 5));
  assert.equal(quizChoices(small[1], small, seeded(2)).length, 4);
});

test('the quiz plays a random opening that can play here, and a clip that fits', () => {
  const themes = themeList(FRIEREN);
  const ops = new Set(Array.from({ length: 30 }, (_, s) => pickOpening(themes, () => 'probably', seeded(s + 1)).label));
  assert.deepEqual([...ops].sort(), ['OP1', 'OP2']);
  assert.equal(pickOpening(themes.filter(t => t.type === 'ED'), () => 'probably'), null, 'endings are not openings');
  let draws = 0;
  assert.equal(pickOpening([], () => 'probably', () => { draws++; return 0.5; }), null);
  assert.equal(draws, 0, 'nothing to pick: no random number is used up');
  assert.equal(pickOpening(themes, () => ''), null, 'nothing playable');
  assert.equal(clipStart(89.5, () => 0.999999), 89 - CLIP);
  assert.equal(clipStart(240, () => 0.999999), 90 - CLIP - 1, 'stays in the TV-size part');
  assert.equal(clipStart(89.5, () => 0), 0);
  assert.equal(clipStart(NaN, () => 0.5), 0, 'length unknown');
  assert.equal(clipStart(12, () => 0.5), 0, 'shorter than a clip');
});

test('unsure of the length, a clip stays within the first 30 seconds, so it fits any opening', () => {
  assert.equal(clipEnd(88, true), 88, 'trusted: anywhere in what has arrived');
  assert.equal(clipEnd(150, false), SURE_END);
  assert.equal(clipEnd(20, false), 20, 'never past what has arrived');
  for (let s = 1; s < 50; s++) {
    const start = clipStart(clipEnd(150, false), seeded(s));
    assert.ok(start >= 0 && start + CLIP <= SURE_END, `clip ${start}–${start + CLIP} ends by ${SURE_END}s`);
  }
});

test('the rank at the end of a round', () => {
  assert.equal(verdict(10, 10).name, 'Galaxy Express');
  assert.equal(verdict(8, 10).name, 'Shinkansen');
  assert.equal(verdict(5, 10).name, 'Rapid');
  assert.equal(verdict(0, 10).name, 'Platform Ticket');
  assert.equal(verdict(0, 0).name, 'Platform Ticket');
});

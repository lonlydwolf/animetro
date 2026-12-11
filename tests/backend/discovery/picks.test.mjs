// For you's picks run in plain Node: no tests/setup.mjs, so no page address, document or window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askedTags, sequelsAfter, pickSections } from '../../../web/js/backend/discovery/picks.js';
import { taste } from '../../../web/js/backend/discovery/taste.js';

const t = taste({ meanScore: 75, genres: [{ genre: 'Drama', count: 20, meanScore: 80 }],
  tags: ['Tragedy', 'Time Skip', 'Ensemble Cast', 'Military', 'War', 'Politics'].map((name, i) => ({ count: 30 - i, meanScore: 80, tag: { name, category: 'Theme' } })) });
const show = (id, more = {}) => ({ id, title: { english: `Show ${id}` }, format: 'TV', genres: ['Drama'], tags: [{ name: 'Tragedy', rank: 80 }], averageScore: 75, ...more });
const lists = (...media) => ({ lists: [{ entries: media.map(media => ({ media })) }] });
const you = (over = {}) => ({ User: { statistics: { anime: { meanScore: 75 } } }, loved: { mediaList: [] }, done: lists(), plan: lists(), ...over });
const found = (over = {}) => ({ next: { media: [] }, ...over });

test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
});

test('the second request asks about the five strongest taste tags', () => {
  assert.deepEqual(askedTags(t), ['Tragedy', 'Time Skip', 'Ensemble Cast', 'Military', 'War']);
});

test('sequels after: aired anime sequels to finished shows that you have not started', () => {
  const edge = (relationType, node) => ({ relationType, node: { type: 'ANIME', status: 'FINISHED', format: 'TV', ...node } });
  const done = lists(
    { id: 1, title: { romaji: 'First' }, relations: { edges: [edge('SEQUEL', { id: 10 }), edge('PREQUEL', { id: 11 }), edge('SEQUEL', { id: 12, status: 'NOT_YET_RELEASED' }), edge('SEQUEL', { id: 13, format: 'MUSIC' }), edge('SEQUEL', { id: 14, type: 'MANGA' }), edge('SEQUEL', { id: 15 })] } },
    { id: 2, title: { english: 'Second' }, relations: { edges: [edge('SEQUEL', { id: 10 }), edge('SEQUEL', { id: 16 })] } },
  );
  const list = new Map([[15, 'DROPPED'], [16, 'PLANNING']]);
  assert.deepEqual([...sequelsAfter(done, list)], [[10, 'First'], [16, 'Second']], 'Planning still counts as not started; the first show to name a sequel keeps it');
});

test('each show appears in one section only, and only where its story starts', () => {
  const p = pickSections(you(), found({
    next: { media: [show(1)] },
    line0: { media: [show(1), show(2), show(3, { relations: { edges: [{ relationType: 'PREQUEL' }] } }), show(4, { format: 'SPECIAL' })] },
    gem0: { media: [show(2), show(5)] },
  }), t, new Map(), new Map([[1, 'Before']]), { adult: false });
  assert.deepEqual(p.next.map(x => x.m.id), [1]);
  assert.deepEqual(p.line.map(x => x.m.id), [2], 'a sequel, a special and a show already in Next stops are left out');
  assert.deepEqual(p.gems.map(x => x.m.id), [5]);
});

test('18+ shows are picked only with 18+ on', () => {
  const sections = adult => pickSections(you({ plan: lists(show(7, { isAdult: true })) }), found({ line0: { media: [show(6, { isAdult: true })] } }), t, new Map([[7, 'PLANNING']]), new Map(), { adult });
  assert.deepEqual([sections(false).line, sections(false).plan], [[], []]);
  assert.deepEqual([sections(true).line.map(x => x.m.id), sections(true).plan.map(x => x.m.id)], [[6], [7]]);
});

test('sections are ranked by fit, best first', () => {
  const p = pickSections(you(), found({ line0: { media: [show(1, { tags: [], genres: [] }), show(2)] } }), t, new Map(), new Map(), { adult: false });
  assert.deepEqual(p.line.map(x => x.m.id), [2, 1]);
  assert.ok(p.line[0].r.pct >= p.line[1].r.pct);
});

test("fans: weighted by your score, never what's on your list or already shown", () => {
  const rec = (rating, m) => ({ rating, mediaRecommendation: m });
  const loved = { mediaList: [
    { score: 90, media: { id: 100, title: { english: 'Loved' }, recommendations: { nodes: [rec(50, show(20)), rec(5, show(21)), rec(0, show(22)), rec(40, show(23)), rec(30, show(2))] } } },
    { score: 60, media: { id: 101, title: { english: 'Liked' }, recommendations: { nodes: [rec(5, show(21)), rec(10, null)] } } },
  ] };
  const p = pickSections(you({ loved }), found({ line0: { media: [show(2)] } }), t, new Map([[23, 'CURRENT']]), new Map(), { adult: false });
  assert.deepEqual(p.fans.map(x => x.m.id), [20, 21], 'no rating, on your list, or already on the taste line: left out');
  assert.deepEqual(p.fans[1].because, ['Loved', 'Liked']);
});

test('scored and tags describe the rider', () => {
  assert.equal(pickSections(you(), found(), t, new Map(), new Map(), { adult: false }).scored, true);
  const unscored = you({ User: { statistics: { anime: { meanScore: 0 } } } });
  assert.equal(pickSections(unscored, found(), t, new Map(), new Map(), { adult: false }).scored, false);
  assert.deepEqual(pickSections(you(), found(), t, new Map(), new Map(), { adult: false }).tags.slice(0, 2), ['Tragedy', 'Time Skip']);
});

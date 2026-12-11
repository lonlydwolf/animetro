// What the History screen asks AniList for (backend/history/feed.ts). AniList is a stand-in fetch, so this goes
// through the real gql() (and its cache).
process.env.TZ = 'America/New_York'; // the year's bounds are the rider's local year
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityPage, rideDays, yearPage, activeYears, yearList } from '../../../web/js/backend/history/index.js';

const asked = [];
let answer = () => ({});
globalThis.fetch = async (_, opts) => {
  const body = JSON.parse(opts.body);
  asked.push(body);
  return new Response(JSON.stringify({ data: answer(body) }), { headers: { 'X-RateLimit-Remaining': '80' } });
};
const act = (id, isAdult = false) => ({ id, status: 'watched episode', progress: '1', createdAt: 1000 + id, media: { id, isAdult, title: { english: `Show ${id}` } } });
const feed = (more, ...activities) => ({ Page: { pageInfo: { hasNextPage: more }, activities } });

test('a feed page keeps the list updates it can show: no other activity, no deleted show, 18+ only with 18+ on', async () => {
  answer = () => feed(true, act(1), {}, null, { id: 2, status: 'watched episode', media: null }, act(3, true));
  const off = await activityPage(7, 2, { adult: () => false });
  assert.deepEqual(asked.at(-1).variables, { u: 7, p: 2 });
  assert.deepEqual([off.acts.map(a => a.id), off.more], [[1], true]);
  const on = await activityPage(7, 2, { adult: () => true });
  assert.deepEqual(on.acts.map(a => a.id), [1, 3], 'asked again: the feed is never served from the cache');
});

test('ride days: the activity history, or none when AniList has none', async () => {
  answer = () => ({ User: { stats: { activityHistory: [{ date: 86400, amount: 3 }] } } });
  assert.deepEqual(await rideDays(7), [{ date: 86400, amount: 3 }]);
  answer = () => ({ User: { stats: { activityHistory: null } } });
  assert.deepEqual(await rideDays(7), []);
});

test("a year's page asks between the year's first second and the next year's", async () => {
  answer = () => feed(false, act(5));
  const got = await yearPage(7, 2025, 3, { adult: () => false });
  const from = new Date(2025, 0, 1).getTime() / 1000, to = new Date(2026, 0, 1).getTime() / 1000;
  assert.deepEqual(asked.at(-1).variables, { u: 7, p: 3, a: from - 1, b: to });
  assert.deepEqual([got.acts.map(a => a.id), got.more], [[5], false]);
});

test('active years: the years with any activity, in one request; none asked, no request', async () => {
  answer = () => ({ y2015: { activities: [{ id: 1 }] }, y2016: { activities: [] }, y2017: null });
  assert.deepEqual(await activeYears(7, [2015, 2016, 2017]), [2015]);
  assert.match(asked.at(-1).query, /y2015: Page[\s\S]*y2016: Page[\s\S]*y2017: Page/);
  const before = asked.length;
  assert.deepEqual(await activeYears(7, []), []);
  assert.equal(asked.length, before);
});

test('the year\'s list: each show once, 18+ shows and 18+ neighbours only with 18+ on, as franchise lines', async () => {
  const node = (id, isAdult = false) => ({ id, type: 'ANIME', format: 'TV', status: 'FINISHED', isAdult, title: { english: `Show ${id}` }, startDate: { year: 2020 } });
  const entry = (id, isAdult, edges = []) => ({ status: 'COMPLETED', progress: 12, media: { ...node(id, isAdult), episodes: 12, relations: { edges } } });
  // a custom list repeats show 1; the later copy is the one kept
  answer = () => ({ MediaListCollection: { lists: [
    { entries: [entry(1, false)] },
    { entries: [entry(1, false, [{ relationType: 'SEQUEL', node: node(2) }, { relationType: 'SIDE_STORY', node: node(3, true) }]), entry(4, true)] },
  ] } });
  const off = await yearList(7, { adult: () => false });
  assert.deepEqual(off.entries.map(e => e.media.id), [1]);
  assert.deepEqual(off.entries[0].media.relations.edges.map(e => e.node.id), [2]);
  assert.ok(off.lines.length >= 1 && off.lines.every(l => l.color == null), 'lines come uncoloured');
  const on = await yearList(8, { adult: () => true });
  assert.deepEqual(on.entries.map(e => e.media.id), [1, 4]);
});

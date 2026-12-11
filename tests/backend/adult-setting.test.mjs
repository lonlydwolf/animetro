// Every operation that leaves 18+ shows out reads the setting when AniList has answered, not when it was asked: another
// tab can switch 18+ off in between. Here the stand-in AniList switches it off as it answers.
import '../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { departures } from '../../web/js/backend/episodes/index.js';
import { quizShows } from '../../web/js/backend/jingles/index.js';
import { forYou, whatsOn, filterOptions } from '../../web/js/backend/discovery/index.js';
import { activityPage, yearPage, yearList, ticketStubs } from '../../web/js/backend/history/index.js';
import { pickPlanned } from '../../web/js/backend/profile/index.js';
import { getLine } from '../../web/js/backend/watch-order/index.js';

let on, answer, left = 1; // switched off with the `left`th answer from here
const adult = () => on;
globalThis.fetch = async (_, opts) => {
  const data = answer(JSON.parse(opts.body).query);
  if (!--left) on = false;
  return new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
};
// show 1 is for everyone, show 2 is 18+
const media = id => ({ id, isAdult: id === 2, type: 'ANIME', format: 'TV', status: 'FINISHED', episodes: 12, duration: 24, popularity: 20000, averageScore: 80,
  title: { english: `Show ${id}` }, coverImage: {}, startDate: { year: 2010 + id }, genres: [], tags: [], studios: { nodes: [] },
  relations: { edges: id === 1 ? [{ relationType: 'SEQUEL', node: { id: 2, type: 'ANIME', format: 'TV', status: 'FINISHED', isAdult: true, title: { english: 'Show 2' }, startDate: {} } }] : [] } });
const entries = [1, 2].map(id => ({ status: 'COMPLETED', progress: 12, score: 8, repeat: 0, updatedAt: id, startedAt: {}, completedAt: { year: 2024, month: 1, day: id }, media: media(id) }));
const airings = [1, 2].map(id => ({ episode: 1, airingAt: id, media: media(id) }));
const list = { lists: [{ entries }] };
const feed = { Page: { pageInfo: { hasNextPage: false }, activities: [1, 2].map(id => ({ id, status: 'watched episode', progress: '1', createdAt: 1, media: media(id) })) } };
const ids = list => list.map(x => (x.media ?? x).id);

const cases = {
  departures: [() => ({ p1: { airingSchedules: airings }, p2: { airingSchedules: [] } }), async () => ids(await departures({ from: 0, to: 9 }, { adult }))],
  quizShows: [() => ({ MediaListCollection: list }), async () => ids(await quizShows(7, { adult }))],
  'whatsOn, episodes about to air': [() => ({ trending: { media: [] }, soon: { airingSchedules: airings } }), async () => ids((await whatsOn({ adult, now: 0 })).soon())],
  activityPage: [() => feed, async () => ids((await activityPage(7, 1, { adult })).acts)],
  yearPage: [() => feed, async () => ids((await yearPage(7, 2024, 1, { adult })).acts)],
  ticketStubs: [() => ({ User: {}, list }), async () => ids(await ticketStubs(7, { adult }))],
  getLine: [q => ({ Page: { media: q.includes('id_in') ? [media(1), media(2)] : [] } }), async () => { const l = await getLine(1, { adult }); return ids([...l.stops, ...l.transfers]); }],
  'yearList, with its neighbouring stops': [() => ({ MediaListCollection: list }), async () => { const y = await yearList(7, { adult }); return [...ids(y.entries), ...y.entries.flatMap(e => e.media.relations.edges.map(x => x.node.id))]; }],
  'forYou, shows from your Planning list': [q => (q.includes('statistics') ? { User: { statistics: { anime: { meanScore: 70, genres: [], tags: [] } } }, loved: { mediaList: [] }, done: { lists: [] }, plan: list } : { next: { media: [] } }),
    async () => { const p = await forYou(7, { adult }); return [...new Set(Object.values(p).filter(Array.isArray).flat().map(x => x.m?.id).filter(Boolean))]; }],
};
for (const [name, [reply, ask]] of Object.entries(cases)) {
  test(name, async () => {
    on = true;
    left = 1;
    answer = reply;
    assert.deepEqual(await ask(), [1]);
    assert.equal(on, false, 'AniList was asked');
  });
}

test('forYou, switched off during its second request, for the shows on your tags', async () => {
  on = true;
  left = 2;
  const tags = [{ count: 9, meanScore: 80, tag: { name: 'War', category: 'Theme' } }];
  answer = q => (q.includes('statistics') ? { User: { statistics: { anime: { meanScore: 70, genres: [], tags } } }, loved: { mediaList: [] }, done: { lists: [] }, plan: { lists: [] } }
    : { next: { media: [] }, line0: { media: [1, 2].map(id => ({ ...media(id), tags: [{ name: 'War', rank: 90, category: 'Theme' }] })) }, gem0: { media: [] } });
  const p = await forYou(8, { adult });
  assert.equal(on, false, 'both requests were answered');
  assert.deepEqual(p.line.map(x => x.m.id), [1]);
});

test("filterOptions: Explore's genres and tags", async () => {
  on = true;
  left = 1;
  answer = () => ({ GenreCollection: ['Action', 'Hentai'], MediaTagCollection: [{ name: 'Magic', isAdult: false }, { name: 'Nudity', isAdult: true }] });
  const o = await filterOptions({ adult });
  assert.deepEqual([o.genres, o.tags], [['Action'], ['Magic']]);
});

test("pickPlanned: tonight's pick", async () => {
  on = true;
  left = 1;
  answer = () => ({ Page: { mediaList: [{ media: media(2) }] } });
  await assert.rejects(pickPlanned(7, 1, { adult }), /Everything left on your Planning list is 18\+/);
});

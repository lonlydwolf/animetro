// Watch-order rules (backend/watch-order/order.ts), in plain Node: no tests/setup.mjs, as they need no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crawl, classify, storyOrder, byDate, service, MAX_STOPS } from '../../../web/js/backend/watch-order/order.js';

const m = (id, format, year, rel = {}, popularity = 100) => ({
  id, format, popularity, isAdult: false, startDate: { year, month: 1, day: 1 }, tags: [],
  relations: { edges: Object.entries(rel).flatMap(([type, ids]) => ids.map(n => ({ relationType: type, node: { id: n, type: 'ANIME' } }))) },
});
// A tiny fake franchise: 1 and 2 are the TV series, 3 a prequel movie released later, 4 an OVA side story,
// 5 a recap film, 6 a spin-off (whose sequel 8 must never be fetched), 7 an alternate version, 9 a music video.
const db = new Map([
  m(1, 'TV', 2009, { SEQUEL: [2], SIDE_STORY: [4, 9], SUMMARY: [5], PREQUEL: [3], SPIN_OFF: [6], ALTERNATIVE: [7] }, 900),
  m(2, 'TV', 2012, { PREQUEL: [1] }),
  m(3, 'MOVIE', 2016, { SEQUEL: [1] }),
  m(4, 'OVA', 2010, { PARENT: [1] }),
  m(5, 'MOVIE', 2013, { PARENT: [1] }),
  m(6, 'TV', 2015, { SEQUEL: [8] }),
  m(7, 'TV', 2020),
  m(8, 'TV', 2018),
  m(9, 'MUSIC', 2011, { PARENT: [1] }),
].map(x => [x.id, x]));

test('crawl and classify a franchise into main, side, recap and transfers', async () => {
  const asked = [];
  const graph = await crawl(2, async ids => { asked.push(...ids); return ids.map(id => db.get(id)); });
  assert.ok(!asked.includes(8), 'spin-off relations are not walked');
  const { stops, transfers, anchor } = classify(2, graph);
  const role = id => stops.concat(transfers).find(s => s.id === id)?.role;
  assert.equal(anchor.id, 1);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(role), ['main', 'main', 'main', 'side', 'recap', 'Spin-off', 'Alternate version']);
  assert.equal(role(9), undefined, 'music videos are hidden');
  assert.deepEqual([...stops].sort(byDate).map(s => s.id), [1, 4, 2, 5, 3], 'release order');
  assert.deepEqual(storyOrder(stops).map(s => s.id), [3, 1, 4, 2, 5], 'story order puts the prequel film first');
});

test('18+ entries only appear when asked for', () => {
  const graph = { media: new Map([[1, { ...m(1, 'TV', 2020), popularity: 5 }], [2, { ...m(2, 'OVA', 2021), isAdult: true }]]), want: new Map([[1, true], [2, true]]), expanded: new Set([1, 2]) };
  assert.equal(classify(1, graph).stops.length, 1);
  assert.equal(classify(1, graph, { adult: true }).stops.length, 2);
});

test('an upcoming sequel without a format yet is still main story', () => {
  const graph = { media: new Map([[1, { ...m(1, 'TV', 2020, { SEQUEL: [2] }), popularity: 9 }], [2, { ...m(2, null, 2027, { PREQUEL: [1] }), status: 'NOT_YET_RELEASED' }]]), want: new Map([[1, true], [2, true]]), expanded: new Set([1, 2]) };
  assert.equal(classify(1, graph).stops.find(s => s.id === 2).role, 'main');
});

test('Express, Rapid and Local services judge extras by how many lists they are on', () => {
  const anchor = { popularity: 740000 };
  const stop = (role, popularity, extra = {}) => ({ role, popularity, format: 'MOVIE', duration: 100, ...extra });
  const now = new Date(2026, 10, 6);
  assert.equal(service(stop('main', 400000), anchor).level, 'express');
  assert.equal(service(stop('main', 20000), anchor).level, 'local', 'a "sequel" movie almost nobody listed is probably a compilation');
  assert.equal(service(stop('main', 20000, { format: 'TV' }), anchor).level, 'express', 'a TV season is never demoted');
  assert.deepEqual(service(stop('side', 60000), anchor), { level: 'local', why: 'lists vs main show: 8%' });
  assert.equal(service(stop('side', 300000), anchor).level, 'rapid');
  assert.equal(service(stop('side', 400000, { duration: 12, format: 'SPECIAL' }), anchor).why, '12-minute extra');
  assert.equal(service(stop('side', 400000, { tags: [{ name: 'Chibi' }] }), anchor).level, 'local');
  assert.equal(service(stop('recap', 400000), anchor).level, 'local');
  assert.equal(service(stop('side', 100), anchor).why, 'lists vs main show: <1%');
  assert.equal(service(stop('side', 2000, { status: 'NOT_YET_RELEASED' }), anchor).level, 'rapid', 'too early to judge');
  assert.equal(service(stop('main', 20000, { startDate: { year: 2026, month: 8 } }), anchor, now).level, 'express', 'a new movie with few adds yet');
  assert.equal(service(stop('side', 20000, { startDate: { year: 2026, month: 8 } }), anchor, now).why, 'new, too early to judge');
  assert.equal(service(stop('main', 20000, { startDate: { year: 2025, month: 11 } }), anchor, now).level, 'local', 'a year out and still unwatched');
});

test('a missing list count is unknown, not zero: it never takes a main-story film off Express or Rapid', () => {
  const old = (role, popularity, extra = {}) => ({ role, popularity, format: 'MOVIE', status: 'FINISHED', duration: 100, startDate: { year: 2012, month: 4 }, ...extra });
  const now = new Date(2026, 10, 6);
  for (const [popularity, anchor, why] of [
    [undefined, { popularity: 1000 }, 'the movie\'s count left out'],
    [null, { popularity: 1000 }, 'the movie\'s count sent as null'],
    [80, { popularity: undefined }, 'the main show\'s count left out'],
    [80, { popularity: null }, 'the main show\'s count sent as null'],
    [80, { popularity: 0 }, 'nothing to divide by'],
    [80, {}, 'an anchor without a count'],
    [80, null, 'no anchor'],
    [80, undefined, 'no anchor'],
    [null, null, 'nothing known'],
  ]) {
    assert.deepEqual(service(old('main', popularity), anchor, now), { level: 'express' }, why);
  }
  // an extra is only on the Rapid with a count that shows it, so unknown stays on the Local, without a made-up share
  for (const anchor of [{ popularity: 1000 }, null]) {
    assert.deepEqual(service(old('side', anchor ? undefined : 80), anchor, now), { level: 'local', why: 'list count unknown' });
  }
  assert.deepEqual(service(old('side', NaN), { popularity: 1000 }, now), { level: 'local', why: 'list count unknown' }, 'not a number is not a count');
  // the rules that don't need a count still hold without one
  assert.equal(service(old('recap', null), null, now).why, 'recap of earlier episodes');
  assert.deepEqual(service(old('side', null, { status: 'NOT_YET_RELEASED' }), null, now), { level: 'rapid', why: 'not out yet' });
  assert.deepEqual(service(old('side', null, { startDate: { year: 2026, month: 8 } }), null, now), { level: 'rapid', why: 'new, too early to judge' });
  assert.deepEqual(service(old('side', null, { duration: 12, format: 'SPECIAL' }), null, now), { level: 'local', why: '12-minute extra' });
  assert.deepEqual(service(old('side', null, { tags: [{ name: 'Chibi' }] }), null, now), { level: 'local', why: 'chibi comedy short' });
});

test('a measured count is evidence, zero included: 0, 80, 750 and 1500 lists against the main show\'s 1000', () => {
  const anchor = { popularity: 1000 };
  const old = (role, popularity) => ({ role, popularity, format: 'MOVIE', status: 'FINISHED', duration: 100, startDate: { year: 2012, month: 4 } });
  const now = new Date(2026, 10, 6);
  assert.deepEqual(service(old('main', 0), anchor, now), { level: 'local', why: 'few lists vs main show: <1%' });
  assert.deepEqual(service(old('main', 80), anchor, now), { level: 'local', why: 'few lists vs main show: 8%' });
  assert.deepEqual(service(old('main', 750), anchor, now), { level: 'express' });
  assert.deepEqual(service(old('side', 0), anchor, now), { level: 'local', why: 'lists vs main show: <1%' });
  assert.deepEqual(service(old('side', 80), anchor, now), { level: 'local', why: 'lists vs main show: 8%' });
  assert.deepEqual(service(old('side', 750), anchor, now), { level: 'rapid', why: 'lists vs main show: 75%' });
  // more lists than the main show: the real ratio, not a capped 100%
  assert.deepEqual(service(old('side', 1500), anchor, now), { level: 'rapid', why: 'lists vs main show: 150%' });
  assert.deepEqual(service(old('main', 1500), anchor, now), { level: 'express' });
  // the share compares two totals; it says nothing about who has both on their list
  for (const p of [0, 80, 750, 1500]) for (const role of ['main', 'side']) {
    const { why = '' } = service(old(role, p), anchor, now);
    assert.doesNotMatch(why, /fans|viewers|audience|watched/, `${role} ${p}: ${why}`);
    // and a count can't tell a compilation from a story film, so the reason doesn't claim either
    assert.doesNotMatch(why, /compilation|recap|story/, `${role} ${p}: ${why}`);
  }
});

test('an extra rides the Rapid from 15% as many lists as the main show', () => {
  const anchor = { popularity: 1000 };
  const now = new Date(2026, 10, 6);
  const ova = (popularity, extra = {}) => ({ role: 'side', popularity, format: 'OVA', status: 'FINISHED', duration: 25, startDate: { year: 2015, month: 4 }, ...extra });
  // a liked film or OVA most fans watch sits at 13-21% (a standalone series film at 18%), skippable extras below 12%
  assert.deepEqual(service(ova(140), anchor, now), { level: 'local', why: 'lists vs main show: 14%' });
  assert.deepEqual(service(ova(150), anchor, now), { level: 'rapid', why: 'lists vs main show: 15%' });
  assert.deepEqual(service(ova(160), anchor, now), { level: 'rapid', why: 'lists vs main show: 16%' });
  assert.deepEqual(service(ova(149), anchor, now), { level: 'local', why: 'lists vs main show: 15%' }, 'the cut is on the count, not the rounded share');
  assert.deepEqual(service(ova(200), anchor, now), { level: 'rapid', why: 'lists vs main show: 20%' }, 'was Local under the old 25% cut');
  // the rules that don't need a count still come first
  assert.deepEqual(service(ova(200, { duration: 12 }), anchor, now), { level: 'local', why: '12-minute extra' });
  assert.deepEqual(service(ova(200, { tags: [{ name: 'Chibi' }] }), anchor, now), { level: 'local', why: 'chibi comedy short' });
});

test('a new extra below the Rapid cut rides it anyway, and one above it is judged by its count', () => {
  const anchor = { popularity: 1000 };
  const now = new Date(2026, 10, 6);
  const fresh = (popularity, extra = {}) => ({ role: 'side', popularity, format: 'MOVIE', status: 'FINISHED', duration: 90, startDate: { year: 2026, month: 8 }, ...extra });
  assert.deepEqual(service(fresh(100), anchor, now), { level: 'rapid', why: 'new, too early to judge' });
  assert.deepEqual(service(fresh(149), anchor, now), { level: 'rapid', why: 'new, too early to judge' });
  assert.deepEqual(service(fresh(null), anchor, now), { level: 'rapid', why: 'new, too early to judge' });
  // already past the cut: on the Rapid by its count, which says more than "too early"
  assert.deepEqual(service(fresh(200), anchor, now), { level: 'rapid', why: 'lists vs main show: 20%' });
  assert.deepEqual(service(fresh(400), anchor, now), { level: 'rapid', why: 'lists vs main show: 40%' });
  // six months on, the same count is judged like any other
  assert.deepEqual(service(fresh(100, { startDate: { year: 2026, month: 5 } }), anchor, now), { level: 'local', why: 'lists vs main show: 10%' });
  assert.deepEqual(service(fresh(100, { startDate: { year: 2026, month: 6 } }), anchor, now), { level: 'rapid', why: 'new, too early to judge' });
});

// A whole line as a finished crawl leaves it (every stop fetched, followed and walked), and what each stop becomes.
const graphOf = stops => ({ media: new Map(stops.map(s => [s.id, s])), want: new Map(stops.map(s => [s.id, true])), expanded: new Set(stops.map(s => s.id)) });
const services = (root, stops, now = new Date(2026, 10, 6)) => {
  const { stops: out, anchor } = classify(root, graphOf(stops));
  return Object.fromEntries(out.map(s => [s.id, { role: s.role, ...service(s, anchor, now) }]));
};
const on = (stop, month, extra = {}) => ({ ...stop, status: 'FINISHED', startDate: { ...stop.startDate, month }, ...extra });

test('a film chained as a sequel that AniList also lists as a summary or compilation is a recap', () => {
  // Deepwell: a TV series, two theatrical summaries of it chained between it and the story film that follows
  const line = [
    m(101, 'TV', 2017, { SUMMARY: [102, 103], SEQUEL: [102] }, 400000),
    on(m(102, 'MOVIE', 2019, { PREQUEL: [101], SEQUEL: [103] }, 42000), 1),
    on(m(103, 'MOVIE', 2019, { PREQUEL: [102], SEQUEL: [104] }, 47000), 1),
    on(m(104, 'MOVIE', 2020, { PREQUEL: [103] }, 168000), 1),
  ];
  assert.deepEqual(services(101, line), {
    101: { role: 'main', level: 'express' },
    102: { role: 'recap', level: 'local', why: 'recap of earlier episodes' },
    103: { role: 'recap', level: 'local', why: 'recap of earlier episodes' },
    104: { role: 'main', level: 'express' },
  }, 'on 10.5% and 11.8% as many lists, above the cut for a film on few lists');
  // a compilation the same, and an ONA too
  const ona = [m(111, 'TV', 2017, { COMPILATION: [112], SEQUEL: [112] }, 1000), m(112, 'ONA', 2019, { PREQUEL: [111] }, 500)];
  assert.deepEqual(services(111, ona)[112], { role: 'recap', level: 'local', why: 'recap of earlier episodes' });
  // linked as a summary by a stop that was never walked (a transfer): not evidence, as for recaps off the chain
  const leaf = { ...graphOf([m(121, 'TV', 2017, { SEQUEL: [122] }, 1000), m(122, 'MOVIE', 2019, { PREQUEL: [121] }, 500), m(123, 'TV', 2018, { SUMMARY: [122] })]) };
  leaf.expanded.delete(123);
  assert.equal(classify(121, leaf).stops.find(s => s.id === 122).role, 'main');
});

test('a TV season stays main story whatever links to it, and a recap film not out yet is still a recap', () => {
  const tv = [m(131, 'TV', 2017, { SUMMARY: [132], SEQUEL: [132] }, 1000), m(132, 'TV', 2019, { PREQUEL: [131] }, 50)];
  assert.deepEqual(services(131, tv)[132], { role: 'main', level: 'express' });
  const short = [m(141, 'TV', 2017, { SUMMARY: [142], SEQUEL: [142] }, 1000), m(142, 'TV_SHORT', 2019, { PREQUEL: [141] }, 50)];
  assert.deepEqual(services(141, short)[142], { role: 'main', level: 'express' });
  const soon = [m(151, 'TV', 2017, { SUMMARY: [152], SEQUEL: [152] }, 1000), { ...m(152, 'MOVIE', 2027, { PREQUEL: [151] }, 20), status: 'NOT_YET_RELEASED' }];
  assert.deepEqual(services(151, soon)[152], { role: 'recap', level: 'local', why: 'recap of earlier episodes' }, 'AniList\'s link says what it is, out or not');
  // a format AniList hasn't filled in yet stays main story, as before
  const blank = [m(161, 'TV', 2017, { SUMMARY: [162], SEQUEL: [162] }, 1000), { ...m(162, null, 2027, { PREQUEL: [161] }), status: 'NOT_YET_RELEASED' }];
  assert.equal(services(161, blank)[162].role, 'main');
});

test('a film AniList lists as another version of a series on the line, made after it, is a film version: Local', () => {
  // Lamplight: a TV series, two films that are another version of it a year later, chained into the story film after
  const line = [
    on(m(201, 'TV', 2011, { ALTERNATIVE: [202, 203], SEQUEL: [204] }, 300000), 1),
    on(m(202, 'MOVIE', 2012, { ALTERNATIVE: [201], SEQUEL: [203] }, 50000), 10, { startDate: { year: 2012, month: 10, day: 6 } }),
    on(m(203, 'MOVIE', 2012, { PREQUEL: [202], SEQUEL: [204] }, 49000), 10, { startDate: { year: 2012, month: 10, day: 13 } }),
    on(m(204, 'MOVIE', 2013, { PREQUEL: [203, 201] }, 110000), 10),
  ];
  const film = { role: 'main', level: 'local', why: 'film version of a series on this line' };
  assert.deepEqual(services(201, line), { 201: { role: 'main', level: 'express' }, 202: film, 203: film, 204: { role: 'main', level: 'express' } },
    'on 16.7% and 16.3% as many lists, linked from either side');
  const { stops } = classify(201, graphOf(line));
  assert.deepEqual(stops.filter(s => s.versionOf).map(s => [s.id, s.versionOf]), [[202, 201], [203, 201]], 'which series it is a version of');
});

test('a film that came first keeps its place, and so does a version of a series off the line, or one not out yet', () => {
  // Ember Blade: the film came out first and AniList lists the TV cut made from it a year later as another version
  const ember = [
    on(m(301, 'TV', 2019, { SEQUEL: [302] }, 1000000), 4),
    on(m(302, 'MOVIE', 2020, { PREQUEL: [301], SEQUEL: [303], ALTERNATIVE: [303] }, 500000), 10),
    on(m(303, 'TV', 2021, { PREQUEL: [302], ALTERNATIVE: [302], SEQUEL: [304] }, 370000), 10),
    on(m(304, 'TV', 2021, { PREQUEL: [303] }, 300000), 12),
  ];
  assert.deepEqual(Object.values(services(301, ember)).map(s => s.level), ['express', 'express', 'express', 'express']);
  // a sequel film, then a new TV series AniList links to it as another version: the film is first, so it stays
  const bridge = [on(m(311, 'TV', 2002, { SEQUEL: [312] }, 750000), 10), on(m(312, 'MOVIE', 2015, { PREQUEL: [311], SEQUEL: [313], ALTERNATIVE: [313] }, 100000), 8), on(m(313, 'TV', 2017, { PREQUEL: [312] }, 230000), 4)];
  assert.equal(services(311, bridge)[312].level, 'express');
  // another version of an older adaptation that isn't on the main line: not a film version of this line's series
  const remake = [on(m(321, 'TV', 2015, { SEQUEL: [322], ALTERNATIVE: [323] }, 1000), 4), on(m(322, 'MOVIE', 2018, { PREQUEL: [321], ALTERNATIVE: [323] }, 300), 4), on(m(323, 'TV', 2005, { ALTERNATIVE: [321, 322] }, 200), 4)];
  assert.deepEqual(services(321, remake)[322], { role: 'main', level: 'express' });
  const late = (film, extra = {}) => [on(m(331, 'TV', 2015, { SEQUEL: [332], ALTERNATIVE: [332] }, 1000), 4), { ...on(m(332, film, 2018, { PREQUEL: [331] }, 300), 4), ...extra }];
  assert.deepEqual(services(331, late('MOVIE', { status: 'NOT_YET_RELEASED' }))[332], { role: 'main', level: 'express' }, 'not out yet: its date may still move');
  assert.deepEqual(services(331, late('MOVIE', { startDate: { year: 2015, month: 4, day: 1 } }))[332], { role: 'main', level: 'express' }, 'out the same day: not after it');
  assert.deepEqual(services(331, late('MOVIE', { startDate: {} }))[332], { role: 'main', level: 'express' }, 'no date to compare');
  assert.deepEqual(services(331, late('ONA'))[332], { role: 'main', level: 'express' }, 'only a film');
  assert.deepEqual(services(331, late('MOVIE'))[332], { role: 'main', level: 'local', why: 'film version of a series on this line' });
  // a film off the chain that is another version is an extra, judged by its count as before
  const side = [on(m(341, 'TV', 2013, { ALTERNATIVE: [342], SIDE_STORY: [342] }, 1000), 4), on(m(342, 'MOVIE', 2014, { PARENT: [341] }, 30), 11)];
  assert.deepEqual(services(341, side)[342], { role: 'side', level: 'local', why: 'lists vs main show: 3%' });
});

test('a TV special on the chain that clears the Rapid cut is main story, as a finale AniList files as a special is', () => {
  // Iron Wall: two TV seasons, then the ending in two specials an hour or more each
  const line = [
    m(501, 'TV', 2013, { SEQUEL: [502] }, 1000),
    m(502, 'TV', 2020, { PREQUEL: [501], SEQUEL: [503] }, 600),
    { ...on(m(503, 'SPECIAL', 2023, { PREQUEL: [502], SEQUEL: [504] }, 240), 3), duration: 61 },
    { ...on(m(504, 'SPECIAL', 2023, { PREQUEL: [503] }, 160), 11), duration: 85 },
  ];
  assert.deepEqual(services(501, line), {
    501: { role: 'main', level: 'express' }, 502: { role: 'main', level: 'express' },
    503: { role: 'main', level: 'express' }, 504: { role: 'main', level: 'express' },
  });
  // one special after a season, on 14, 15 and 16% as many lists as the main show
  const after = (popularity, extra = {}) => services(511, [m(511, 'TV', 2013, { SEQUEL: [512] }, 1000), { ...on(m(512, 'SPECIAL', 2016, { PREQUEL: [511] }, popularity), 6), duration: 45, ...extra }])[512];
  assert.deepEqual(after(140), { role: 'side', level: 'local', why: 'lists vs main show: 14%' });
  assert.deepEqual(after(150), { role: 'main', level: 'express' });
  assert.deepEqual(after(160), { role: 'main', level: 'express' });
  // what still keeps one off the main story: a short or chibi extra, one not out yet, no count, a summary link
  assert.deepEqual(after(400, { duration: 12 }), { role: 'side', level: 'local', why: '12-minute extra' });
  assert.deepEqual(after(400, { tags: [{ name: 'Chibi' }] }), { role: 'side', level: 'local', why: 'chibi comedy short' });
  assert.deepEqual(after(400, { status: 'NOT_YET_RELEASED' }), { role: 'side', level: 'rapid', why: 'not out yet' });
  assert.deepEqual(after(null), { role: 'side', level: 'local', why: 'list count unknown' });
  // tags missing from the answer: nothing rules out a chibi short, so it rides by its count as an extra
  assert.deepEqual(after(400, { tags: undefined }), { role: 'side', level: 'rapid', why: 'lists vs main show: 40%' });
  const summary = [m(521, 'TV', 2013, { SEQUEL: [522], SUMMARY: [522] }, 1000), { ...on(m(522, 'SPECIAL', 2016, { PREQUEL: [521] }, 400), 6), duration: 100 }];
  assert.deepEqual(services(521, summary)[522], { role: 'recap', level: 'local', why: 'recap of earlier episodes' });
  // only a special: an OVA on the chain is an extra and rides the Rapid on its count; so does a special off the chain
  assert.deepEqual(after(400, { format: 'OVA' }), { role: 'side', level: 'rapid', why: 'lists vs main show: 40%' });
  const off = [m(531, 'TV', 2013, { SIDE_STORY: [532] }, 1000), { ...on(m(532, 'SPECIAL', 2016, { PARENT: [531] }, 400), 6), duration: 45 }];
  assert.deepEqual(services(531, off)[532], { role: 'side', level: 'rapid', why: 'lists vs main show: 40%' });
});

test('junctions hang spin-offs and other versions off the stop they branch from', async () => {
  const { junctions } = await import('../../../web/js/backend/watch-order/order.js');
  const st = (id, year, edges = []) => ({ id, startDate: { year }, relations: { edges: edges.map(([relationType, node]) => ({ relationType, node: { id: node } })) } });
  const s1 = st(1, 2003, [['ALTERNATIVE', 9]]), s2 = st(2, 2005, [['SIDE_STORY', 3]]), s3 = st(3, 2006, [['SPIN_OFF', 8]]), s4 = st(4, 2010);
  const remake = { ...st(9, 2009), role: 'Alternate version' }, spin = { ...st(8, 2007), role: 'Spin-off' }, loose = { ...st(7, 2008), role: 'Spin-off' };
  const all = [s1, s2, s3, s4];
  const j = junctions(all, all, [remake, spin, loose]);
  assert.deepEqual(j.get(1).map(x => [x.media.id, x.kind, x.earlier]), [[9, 'alt', false]]);
  assert.deepEqual(j.get(3).map(x => [x.media.id, x.kind]), [[8, 'spin'], [7, 'spin']], 'no link: placed by date');
  const express = junctions([s1, s4], all, [spin]);
  assert.deepEqual([...express.keys()], [1], 'a hidden branch stop hands its junction to the stop before it');
});

test('in story order, a hidden stop hands its junction to the stop before it on screen, not by release date', async () => {
  const { junctions } = await import('../../../web/js/backend/watch-order/order.js');
  const st = (id, year, edges = []) => ({ id, startDate: { year }, relations: { edges: edges.map(([relationType, node]) => ({ relationType, node: { id: node } })) } });
  const A = st(1, 2001), B = st(2, 2005), C = st(3, 2008, [['SPIN_OFF', 9]]);
  const story = [B, C, A]; // a prequel released last comes first in story order
  const j = junctions([B, A], story, [{ ...st(9, 2010), role: 'Spin-off' }]);
  assert.deepEqual([...j.keys()], [2], 'C is hidden; the stop before it on screen is B');
});

// A root with `kids - 1` followed children (so the map holds exactly `kids` nodes once they're all fetched),
// each child with `grand` followed grandchildren of its own: the crawl reaches the cap with that many nodes in hand.
async function fan(kids, grand) {
  const node = (id, rel) => ({ id, format: 'TV', popularity: 1, isAdult: false, startDate: { year: 2000 }, relations: { edges: rel.map(n => ({ relationType: 'SEQUEL', node: { id: n, type: 'ANIME' } })) } });
  const children = Array.from({ length: kids - 1 }, (_, i) => 2 + i);
  const graph = new Map([[1, node(1, children)]]);
  children.forEach((c, i) => graph.set(c, node(c, Array.from({ length: grand }, (_, j) => 10000 + i * grand + j))));
  const batches = [];
  const out = await crawl(1, async ids => { batches.push(ids.length); return ids.map(id => graph.get(id) || node(id, [])); });
  return { ...out, batches, fetched: batches.reduce((a, b) => a + b, 0) };
}

test('crawl never fetches past the stop cap, whatever size it reaches the last batch at', async () => {
  assert.equal(MAX_STOPS, 120);
  for (const kids of [100, 101, 119, 120]) {
    const r = await fan(kids, 3); // plenty more to walk than there's room for
    assert.equal(r.media.size, MAX_STOPS, `${kids} nodes in hand: stops exactly at the cap`);
    assert.equal(r.fetched, MAX_STOPS, `${kids}: no id fetched beyond the cap`);
    assert.ok(r.batches.every(n => n > 0 && n <= 50), `${kids}: batches stay within 50 (${r.batches})`);
    assert.ok(r.capped, `${kids}: franchise left unwalked, so capped`);
  }
});

test('crawl is not capped when the franchise fits exactly, or just under', async () => {
  for (const kids of [100, 119, 120]) {
    const r = await fan(kids, 0);
    assert.equal(r.media.size, kids);
    assert.ok(!r.capped, `${kids}: everything fetched, nothing cut off`);
  }
  const over = await fan(121, 0);
  assert.equal(over.media.size, MAX_STOPS);
  assert.ok(over.capped, 'one stop over the cap is cut off and flagged');
});

// What AniList answers with: each show's relations, and with `hops` 2 their relations too, as line.ts asks.
const answers = (graph, hops) => {
  const near = (m, n) => ({ ...m, relations: { edges: m.relations.edges.map(e => { const far = graph.get(e.node.id); return { ...e, node: { ...e.node, ...(n > 1 && { relations: far ? near(far, n - 1).relations : { edges: [] } }) } }; }) } });
  return ids => ids.map(id => graph.get(id)).filter(m => m && !m.hidden).map(m => near(m, hops));
};
// The same line, one step at a time and two: [the crawl as classify() and the page see it, rounds, ids asked for]
async function both(graph, root) {
  return Promise.all([1, 2].map(async hops => {
    const asked = [], give = answers(graph, hops);
    const g = await crawl(root, async ids => { asked.push(ids); return give(ids); });
    return { line: { media: [...g.media.keys()], missing: [...g.media].filter(([, m]) => !m).map(([id]) => id), want: [...g.want], expanded: [...g.expanded], capped: g.capped }, rounds: asked.length, asked: asked.flat() };
  }));
}

test('a long series takes about half the rounds, and never asks for a show twice', async () => {
  const graph = new Map(Array.from({ length: 12 }, (_, i) => [i + 1, m(i + 1, 'TV', 2000 + i, { ...(i && { PREQUEL: [i] }), ...(i < 11 && { SEQUEL: [i + 2] }) })]));
  for (const [root, rounds] of [[1, [12, 7]], [6, [7, 4]], [12, [12, 7]]]) {
    const [one, two] = await both(graph, root);
    assert.deepEqual(two.line, one.line);
    assert.deepEqual([one.rounds, two.rounds], rounds, `from ${root}`);
    assert.equal(new Set(two.asked).size, two.asked.length);
  }
});

test('looking two steps ahead finds the same line: shows AniList leaves out, transfers, other media and loops', async () => {
  const KINDS = ['SEQUEL', 'PREQUEL', 'SIDE_STORY', 'PARENT', 'SUMMARY', 'SPIN_OFF', 'ALTERNATIVE', 'CHARACTER', 'OTHER'];
  let seed = 7; // the same "random" families on every run
  const pick = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  let fewer = 0, hidden = 0;
  for (let family = 0; family < 300; family++) {
    const size = 2 + pick(25), graph = new Map();
    for (let id = 1; id <= size; id++) {
      const x = m(id, 'TV', 2000 + id);
      x.relations = { edges: Array.from({ length: 1 + pick(3) }, () => ({ relationType: KINDS[pick(KINDS.length)], node: { id: 1 + pick(size), type: pick(8) ? 'ANIME' : 'MANGA' } })) };
      if (id > 1 && !pick(6)) x.hidden = true; // AniList names it in a relation, but never returns it
      graph.set(id, x);
    }
    const [one, two] = await both(graph, 1);
    assert.deepEqual(two.line, one.line, `family ${family}`);
    assert.ok(two.rounds <= one.rounds, `family ${family}: ${two.rounds} rounds, not ${one.rounds}`);
    if (two.rounds < one.rounds) fewer++;
    if (one.line.missing.length) hidden++;
  }
  assert.ok(fewer > 50 && hidden > 50, `the families have to be worth it: ${fewer} with fewer rounds, ${hidden} with a show left out`);
});

test('the order shows are found in stays that of one step at a time, as a tie in popularity goes to the first', async () => {
  const graph = new Map([m(1, 'TV', 2001, { SPIN_OFF: [2], SIDE_STORY: [3] }), m(2, 'TV', 2002, { SIDE_STORY: [4] }), m(3, 'TV', 2003, { SPIN_OFF: [4], SIDE_STORY: [2, 5] }),
    m(4, 'TV', 2004, { SIDE_STORY: [6] }), m(5, 'TV', 2005, { SIDE_STORY: [7] }), m(6, 'TV', 2006, {}, 900), m(7, 'TV', 2007, {}, 900)].map(x => [x.id, x]));
  for (const hops of [1, 2]) {
    const g = await crawl(1, async ids => answers(graph, hops)(ids));
    assert.deepEqual([...g.media.keys()], [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(classify(1, g).anchor.id, 6);
  }
});

test('a franchise past the cap is cut at the same stops, two steps at a time', async () => {
  const graph = new Map([[1, m(1, 'TV', 2000, { SIDE_STORY: Array.from({ length: 30 }, (_, i) => 2 + i) })]]);
  for (let i = 0; i < 30; i++) {
    graph.set(2 + i, m(2 + i, 'OVA', 2001, { PARENT: [1], SEQUEL: Array.from({ length: 5 }, (_, j) => 100 + i * 5 + j) }));
    for (let j = 0; j < 5; j++) graph.set(100 + i * 5 + j, m(100 + i * 5 + j, 'OVA', 2002, { PREQUEL: [2 + i] }));
  }
  const [one, two] = await both(graph, 1);
  assert.deepEqual([one.line.media.length, one.line.capped], [MAX_STOPS, true]);
  assert.deepEqual(two.line, one.line);
  assert.ok(two.asked.length <= MAX_STOPS);
});

test('a TV entry whose popularity AniList sends as null can still anchor the line, as 0 popularity', () => {
  // the TV series' popularity is null; the movie is more popular but isn't TV, so the series stays the anchor
  const tv = { ...m(1, 'TV', 2020, { SEQUEL: [2] }), popularity: null };
  const movie = { ...m(2, 'MOVIE', 2021, { PREQUEL: [1] }), popularity: 50 };
  const graph = { media: new Map([[1, tv], [2, movie]]), want: new Map([[1, true], [2, true]]), expanded: new Set([1, 2]) };
  const { anchor, stops } = classify(1, graph);
  assert.equal(anchor.id, 1);
  assert.deepEqual(stops.map(s => [s.id, s.role]).sort(), [[1, 'main'], [2, 'main']]);
});

test('relations AniList sends without a node or a relation type are skipped, not followed', async () => {
  const a = { ...m(1, 'TV', 2020, { SEQUEL: [2] }) };
  a.relations.edges.push(null, { relationType: 'SEQUEL', node: null }, { relationType: null, node: { id: 3, type: 'ANIME' } });
  const graph = await crawl(1, async ids => ids.map(id => (id === 1 ? a : m(id, 'TV', 2021, { PREQUEL: [1] }))));
  const { stops } = classify(1, graph);
  assert.deepEqual(stops.map(s => s.id).sort(), [1, 2]);
  assert.deepEqual(storyOrder(stops).map(s => s.id), [1, 2]);
});

test('runs without the browser stand-ins', () => {
  for (const name of ['location', 'document', 'window']) assert.equal(name in globalThis, false, name);
});

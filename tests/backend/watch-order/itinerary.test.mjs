// The line as one rider rides it (backend/watch-order/itinerary.ts), in plain Node: on Signal Tower
// (tests/support/watch-order.mjs) with the rider's history the line page's browser tests use, the same numbers as
// tests/e2e/watch-order.spec.mjs worked out by hand from the fixture's table; then each edge on small made-up lines.
// Expected values come from those tables, not from the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crawl, classify, service } from '../../../web/js/backend/watch-order/order.js';
import { buildItinerary, episodeCount, episodeLength, episodesSeen } from '../../../web/js/backend/watch-order/itinerary.js';
import { makeShows, NOW } from '../../support/catalog.mjs';
import { addSignalTower, addHugeFranchise, riderHistory, asAnswer, TOWER, HUB } from '../../support/watch-order.mjs';

const NOW_MS = new Date(NOW).getTime(), DAY = 864e5;
const NAME = Object.fromEntries(Object.entries(TOWER).map(([k, id]) => [id, k]));

// A line as getLine() hands it over: stops with their train service, transfers, and whether the crawl was capped.
async function line(shows, root) {
  const graph = await crawl(root, async ids => ids.map(id => asAnswer(shows.get(id))).filter(Boolean));
  const { stops, transfers, anchor } = classify(root, graph);
  return { stops: stops.map(m => Object.assign(m, { svc: service(m, anchor, new Date(NOW)) })), transfers, capped: graph.capped };
}
const shows = makeShows(), tower = addSignalTower(shows);
const signalTower = await line(shows, TOWER.tower);
// riderHistory() as the page's list has it: the rider's entries for the line's stops and transfers, by show id
const rider = { entries: new Map() };
riderHistory(rider, tower);
const HISTORY = new Map([...rider.entries].map(([id, e]) => [id, { status: e.status, progress: e.progress }]));

const ride = (order, service, extra = {}) => buildItinerary({ ...signalTower, order, service, list: HISTORY, uncertain: new Set(), perDay: 3, now: NOW_MS, ...extra });
const names = list => list.map(s => NAME[s.stop.id]);
const states = it => it.stops.map(s => s.card).join(' ');
const at = it => Object.fromEntries(it.stops.filter(s => s.junctions.length).map(s => [NAME[s.stop.id], s.junctions.map(j => `${NAME[j.media.id]} ${j.kind}${j.earlier ? ' earlier' : ''}`)]));

// tests/e2e/watch-order.spec.mjs's table: stops, episodes, minutes, minutes ridden, % ridden, episodes left
const TOTALS = {
  express: { stops: 4, episodes: 25, minutes: 676, ridden: 408, progress: 60, left: 8, days: 3, omitted: 8 },
  rapid: { stops: 7, episodes: 28, minutes: 806, ridden: 408, progress: 51, left: 11, days: 4, omitted: 5 },
  local: { stops: 12, episodes: 37, minutes: 997, ridden: 432, progress: 43, left: 19, days: 7, omitted: 0 },
};
// each view's stops, "You are here", the share card, + Planning offered, and junctions (as the e2e rows have them)
const VIEWS = {
  'release express': {
    stops: ['tower', 'tower2', 'zero', 'tower3'], here: 'tower2', card: 'done here todo soon', plan: ['zero', 'tower3'],
    junctions: { tower: ['alt alt earlier'], tower2: ['spin spin'] },
  },
  'release rapid': {
    stops: ['tower', 'nightShift', 'tower2', 'zero', 'fresh', 'upcoming', 'tower3'], here: 'nightShift',
    card: 'done here todo todo todo soon soon', plan: ['zero', 'fresh', 'upcoming', 'tower3'],
    junctions: { tower: ['alt alt earlier'], tower2: ['spin spin'] },
  },
  'release local': {
    stops: ['tower', 'staticSpecial', 'nightShift', 'recap', 'tower2', 'digest', 'shorts', 'zero', 'archive', 'fresh', 'upcoming', 'tower3'], here: 'nightShift',
    card: 'done done here done todo todo todo todo todo todo soon soon', plan: ['digest', 'shorts', 'zero', 'archive', 'fresh', 'upcoming', 'tower3'],
    junctions: { tower: ['alt alt earlier'], shorts: ['spin spin'] },
  },
  'story express': {
    stops: ['zero', 'tower', 'tower2', 'tower3'], here: 'zero', card: 'here done todo soon', plan: ['zero', 'tower3'],
    junctions: { tower: ['alt alt earlier'], tower2: ['spin spin'] },
  },
  'story rapid': {
    stops: ['zero', 'tower', 'tower2', 'nightShift', 'fresh', 'upcoming', 'tower3'], here: 'zero',
    card: 'here done todo todo todo soon soon', plan: ['zero', 'fresh', 'upcoming', 'tower3'],
    junctions: { tower: ['alt alt earlier'], nightShift: ['spin spin'] },
  },
  'story local': {
    stops: ['zero', 'tower', 'staticSpecial', 'recap', 'tower2', 'nightShift', 'digest', 'shorts', 'archive', 'fresh', 'upcoming', 'tower3'], here: 'zero',
    card: 'here done done done todo todo todo todo todo todo soon soon', plan: ['zero', 'digest', 'shorts', 'archive', 'fresh', 'upcoming', 'tower3'],
    junctions: { tower: ['alt alt earlier'], shorts: ['spin spin'] },
  },
};

for (const [view, want] of Object.entries(VIEWS)) {
  const [order, svc] = view.split(' ');
  test(`Signal Tower, ${view}: stops, next stop, totals, progress, share card, Planning and junctions as the page shows them`, () => {
    const it = ride(order, svc), t = TOTALS[svc];
    assert.equal(it.order, order);
    assert.equal(it.service, svc);
    assert.deepEqual(names(it.stops), want.stops);
    assert.equal(it.stops.length, t.stops);
    assert.equal(NAME[it.stops[it.here].stop.id], want.here);
    assert.deepEqual(it.stops.filter(s => s.here).map(s => NAME[s.stop.id]), [want.here]);
    assert.equal(states(it), want.card);
    assert.deepEqual(it.stops.filter(s => s.slot === 'absent').map(s => NAME[s.stop.id]), want.plan, 'every unlisted stop offers + Planning');
    assert.deepEqual(it.planning.map(id => NAME[id]), want.plan, 'Add all: the same here, as the rider has the recap on their list');
    assert.deepEqual(at(it), want.junctions);
    assert.equal(it.episodes, t.episodes);
    assert.equal(it.minutes, t.minutes);
    assert.equal(it.ridden.minutes, t.ridden);
    assert.equal(it.left.minutes, t.minutes - t.ridden);
    assert.equal(it.progress, t.progress);
    assert.equal(it.left.episodes, t.left);
    assert.deepEqual(it.arrival, { perDay: 3, days: t.days, at: NOW_MS + t.days * DAY });
    assert.equal(it.omitted.length, t.omitted);
    assert.equal(it.stops.length + it.omitted.length, 12, 'every stop is either shown or omitted');
    assert.equal(it.history, true);
    assert.deepEqual(it.years, { first: 2018, last: 2027 });
    assert.deepEqual(it.transfers, { alternate: 1, spinOff: 1 });
    assert.equal(it.capped, false);
  });
}

test('omitted stops keep their order and the reason their service gives', () => {
  const express = ride('release', 'express').omitted.map(o => [NAME[o.stop.id], o.level, o.why]);
  assert.deepEqual(express, [
    ['staticSpecial', 'local', 'lists vs main show: 3%'],
    ['nightShift', 'rapid', 'lists vs main show: 40%'],
    ['recap', 'local', 'recap of earlier episodes'],
    ['digest', 'local', 'inferred compilation; lists vs main show: 4%'],
    ['shorts', 'local', '8-minute extra'],
    ['archive', 'local', 'list count unknown'],
    ['fresh', 'rapid', 'new, too early to judge'],
    ['upcoming', 'rapid', 'not out yet'],
  ]);
  assert.deepEqual(ride('story', 'rapid').omitted.map(o => NAME[o.stop.id]), ['staticSpecial', 'recap', 'digest', 'shorts', 'archive']);
});

test('ridden in full: completed, and rewatching from episode 0, count every episode; Watching counts its progress', () => {
  const it = ride('release', 'local'), stop = name => it.stops.find(s => NAME[s.stop.id] === name);
  assert.deepEqual([stop('tower').seen, stop('tower').ridden], [12, true]);
  assert.deepEqual([stop('staticSpecial').seen, stop('staticSpecial').ridden], [1, true], 'REPEATING at 0');
  assert.deepEqual([stop('tower2').seen, stop('tower2').ridden], [5, false]);
  assert.deepEqual([stop('nightShift').seen, stop('nightShift').slot], [0, 'listed'], 'Planning is on the list, with nothing seen');
  assert.deepEqual([stop('recap').counted, stop('recap').ridden, stop('recap').card], [false, true, 'done'], 'a ridden recap is done on the card, though never counted');
});

test('missing runtimes and counts: what the line assumes is said, and counted as the page does', () => {
  const it = ride('release', 'local'), stop = name => it.stops.find(s => NAME[s.stop.id] === name);
  const basis = name => { const s = stop(name); return [s.episodes, s.episodesFrom, s.length, s.lengthFrom]; };
  assert.deepEqual(basis('tower'), [12, 'anilist', 24, 'anilist']);
  assert.deepEqual(basis('tower2'), [12, 'anilist', 24, 'assumed']);
  assert.deepEqual(basis('zero'), [1, 'movie', 100, 'assumed']);
  assert.deepEqual(basis('archive'), [1, 'anilist', 24, 'assumed']);
  assert.deepEqual(basis('tower3'), [0, 'unreleased', 24, 'assumed']);
  assert.deepEqual(basis('upcoming'), [0, 'unreleased', 24, 'anilist'], 'not out yet: its planned 4 episodes are not counted');
});

test('an empty history: no progress or next stop, every stop offered + Planning, recaps left out of Add all', () => {
  const it = ride('release', 'local', { list: new Map() });
  assert.equal(it.history, false);
  assert.equal(it.here, -1);
  assert.ok(it.stops.every(s => !s.here && !s.ridden && s.slot === 'absent'));
  assert.equal(it.progress, null);
  assert.equal(it.ridden.minutes, 0);
  assert.equal(it.left.episodes, 37);
  assert.deepEqual(it.arrival, { perDay: 3, days: 13, at: NOW_MS + 13 * DAY });
  assert.equal(states(it), 'todo todo todo recap todo todo todo todo todo todo soon soon');
  assert.equal(it.planning.length, 11);
  assert.ok(!it.planning.includes(TOWER.recap));
});

test('the pace and the clock are inputs: arrival moves with them, nothing else does', () => {
  const later = NOW_MS + 5 * DAY;
  const it = ride('story', 'local', { perDay: 6, now: later });
  assert.deepEqual(it.arrival, { perDay: 6, days: 4, at: later + 4 * DAY });
  const base = ride('story', 'local');
  assert.deepEqual({ ...it, arrival: base.arrival }, base);
});

test('an uncertain + Planning offers Check list and stays out of Add all; a listed show stays listed', () => {
  const it = ride('story', 'rapid', { uncertain: new Set([TOWER.zero, TOWER.tower]) });
  const slot = name => it.stops.find(s => NAME[s.stop.id] === name).slot;
  assert.equal(slot('zero'), 'uncertain');
  assert.equal(slot('tower'), 'listed', 'its entry is what the page draws');
  assert.equal(slot('fresh'), 'absent');
  assert.deepEqual(it.planning.map(id => NAME[id]), ['fresh', 'upcoming', 'tower3']);
});

test('any entry for the line, a transfer\'s included, is history: progress 0%, and the first stop is next', () => {
  const it = ride('release', 'express', { list: new Map([[TOWER.alt, { status: 'COMPLETED', progress: 12 }]]) });
  assert.equal(it.history, true);
  assert.equal(it.progress, 0);
  assert.equal(it.here, 0);
  assert.equal(it.left.episodes, 25);
});

test('the input is left as it was', () => {
  const stops = [...signalTower.stops], list = new Map(HISTORY), uncertain = new Set([TOWER.zero]);
  buildItinerary({ ...signalTower, order: 'story', service: 'express', list, uncertain, perDay: 3, now: NOW_MS });
  assert.deepEqual(signalTower.stops, stops);
  assert.deepEqual(list, HISTORY);
  assert.deepEqual([...uncertain], [TOWER.zero]);
});

test('a franchise too big to map: the cap is carried through, and the totals are those of the stops it has', async () => {
  const big = makeShows();
  addHugeFranchise(big, 130);
  const huge = await line(big, HUB);
  const local = buildItinerary({ ...huge, order: 'release', service: 'local', list: new Map(), perDay: 3, now: NOW_MS });
  assert.equal(local.capped, true);
  assert.deepEqual([local.stops.length, local.episodes, local.minutes], [120, 131, 3144]);
  const express = buildItinerary({ ...huge, order: 'release', service: 'express', list: new Map(), perDay: 3, now: NOW_MS });
  assert.deepEqual([express.stops.length, express.episodes, express.minutes, express.omitted.length], [1, 12, 288, 119]);
});

// ---- small made-up lines ----------------------------------------------------------------------------------------
let next = 1;
const stop = (extra = {}) => ({
  id: next++, format: 'TV', status: 'FINISHED', episodes: 12, duration: 24, startDate: { year: 2020, month: 1, day: next },
  role: 'main', svc: { level: 'express' }, relations: { edges: [] }, ...extra,
});
const plain = (stops, list = new Map(), extra = {}) => buildItinerary({ stops, transfers: [], order: 'release', service: 'local', list, perDay: 3, now: NOW_MS, ...extra });

test('rewatching part-way still counts the whole show as ridden; progress past the end counts only the end', () => {
  const a = stop(), b = stop(), c = stop(), d = stop();
  const it = plain([a, b, c, d], new Map([
    [a.id, { status: 'REPEATING', progress: 3 }],
    [b.id, { status: 'CURRENT', progress: 20 }],
    [c.id, { status: 'DROPPED', progress: 4 }],
    [d.id, { status: 'PAUSED', progress: null }],
  ]));
  assert.deepEqual(it.stops.map(s => [s.seen, s.ridden]), [[12, true], [12, true], [4, false], [0, false]]);
  assert.equal(it.here, 2);
  assert.deepEqual([it.episodes, it.left.episodes, it.ridden.minutes, it.progress], [48, 20, 28 * 24, 58]);
  assert.equal(episodesSeen({ status: 'COMPLETED', progress: 0 }, 7), 7);
  assert.equal(episodesSeen(undefined, 7), 0);
});

test('airing: the episodes out so far without a total, the total when AniList has one (unaired ones included)', () => {
  const noTotal = stop({ status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 6, timeUntilAiring: 3600 } });
  const withTotal = stop({ status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 6, timeUntilAiring: 3600 } });
  const premiere = stop({ status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 1, timeUntilAiring: 3600 } });
  assert.deepEqual(episodeCount(noTotal), { count: 5, from: 'aired' });
  assert.deepEqual(episodeCount(withTotal), { count: 12, from: 'anilist' });
  assert.deepEqual(episodeCount(premiere), { count: 0, from: 'aired' });
  const caughtUp = plain([noTotal, withTotal, premiere], new Map([[noTotal.id, { status: 'CURRENT', progress: 5 }], [withTotal.id, { status: 'CURRENT', progress: 5 }]]));
  assert.deepEqual(caughtUp.stops.map(s => [s.seen, s.ridden, s.here]), [[5, true, false], [5, false, true], [0, false, false]]);
  assert.deepEqual([caughtUp.episodes, caughtUp.left.episodes], [17, 7]);
  // caught up with everything aired: nothing is next, though new episodes are on their way
  const all = plain([noTotal, premiere], new Map([[noTotal.id, { status: 'CURRENT', progress: 5 }]]));
  assert.equal(all.here, -1);
  assert.equal(all.left.episodes, 0);
});

test('nothing to go on: an episode count of 0 or none at all, and an episode length of 0, are unknown', () => {
  assert.deepEqual(episodeCount({ status: 'FINISHED', episodes: 0, format: 'OVA' }), { count: 0, from: 'unknown' });
  assert.deepEqual(episodeCount({ status: 'FINISHED', episodes: null, format: 'MOVIE' }), { count: 1, from: 'movie' });
  assert.deepEqual(episodeLength({ duration: 0, format: 'TV' }), { minutes: 24, from: 'assumed' });
  assert.deepEqual(episodeLength({ duration: null, format: 'MOVIE' }), { minutes: 100, from: 'assumed' });
  assert.deepEqual(episodeLength({ duration: 45, format: 'MOVIE' }), { minutes: 45, from: 'anilist' });
});

test('a line with no minutes yet: no progress to share, no next stop, nothing left', () => {
  const soon = stop({ status: 'NOT_YET_RELEASED', episodes: 12 }), unknown = stop({ episodes: null, format: 'OVA' });
  const it = plain([soon, unknown], new Map([[soon.id, { status: 'PLANNING', progress: 0 }]]));
  assert.deepEqual([it.episodes, it.minutes, it.left.episodes, it.progress, it.here, it.history], [0, 0, 0, null, -1, true]);
  assert.deepEqual(it.arrival, { perDay: 3, days: 0, at: NOW_MS });
  assert.equal(states(it), 'soon todo');
  assert.deepEqual(it.planning, [unknown.id]);
});

test('a recap is a stop but never counted, never next, and never in Add all', () => {
  const recap = stop({ role: 'recap', svc: { level: 'local', why: 'recap of earlier episodes' } }), main = stop();
  const it = plain([recap, main], new Map([[main.id, { status: 'CURRENT', progress: 1 }]]));
  assert.deepEqual(it.stops.map(s => [s.counted, s.here, s.card, s.slot]), [[false, false, 'recap', 'absent'], [true, true, 'here', 'listed']]);
  assert.deepEqual([it.episodes, it.left.episodes], [12, 11]);
  assert.deepEqual(it.planning, []);
});

test('no stop on this service: nothing shown, everything omitted, no years', () => {
  const side = stop({ role: 'side', svc: { level: 'local', why: 'chibi comedy short' }, startDate: null });
  const it = plain([side], new Map(), { service: 'express' });
  assert.deepEqual([it.stops.length, it.omitted.length, it.years, it.here, it.progress], [0, 1, null, -1, null]);
  assert.deepEqual(it.omitted.map(o => o.why), ['chibi comedy short']);
});

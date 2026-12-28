// The line as one rider rides it (backend/watch-order/itinerary.ts), in plain Node: on Signal Tower
// (tests/support/watch-order.mjs) with the rider's history the line page's browser tests use, the same numbers as
// tests/e2e/watch-order.spec.mjs worked out by hand from the fixture's table; then each edge on small made-up lines.
// Expected values come from those tables, not from the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crawl, classify, service } from '../../../web/js/backend/watch-order/order.js';
import { buildItinerary, episodeCount, episodeLength, episodesSeen, skipReason, readAdded, writeAdded } from '../../../web/js/backend/watch-order/itinerary.js';
import { makeShows, NOW } from '../../support/catalog.mjs';
import { addSignalTower, addHugeFranchise, airSignalTower, riderHistory, asAnswer, TOWER, HUB, HUB_SIDE } from '../../support/watch-order.mjs';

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

// tests/e2e/watch-order.spec.mjs's table: stops counted and not out yet ("coming"), episodes, minutes, minutes ridden,
// % ridden, episodes left, and the counted stops whose length is assumed (Signal Tower II and Zero, and on the Local
// Archive Reel too). Signal Tower III and Relay Point aren't out, so count for nothing; on the Local, Tower Recap
// (Completed, 1 x 24) counts like any other stop.
const TOTALS = {
  express: { stops: 3, coming: 1, episodes: 25, minutes: 676, ridden: 408, progress: 60, left: 8, days: 3, omitted: 8, estimated: ['tower2', 'zero'] },
  rapid: { stops: 5, coming: 2, episodes: 28, minutes: 806, ridden: 408, progress: 51, left: 11, days: 4, omitted: 5, estimated: ['tower2', 'zero'] },
  local: { stops: 10, coming: 2, episodes: 38, minutes: 1021, ridden: 456, progress: 45, left: 19, days: 7, omitted: 0, estimated: ['tower2', 'zero', 'archive'] },
};
// each view's stops, "You are here", the share card, + Planning offered (`absent`: a stop not out yet keeps its own),
// what Add all asks about (`plan`: only stops out already), and junctions (as the e2e rows have them)
const VIEWS = {
  'release express': {
    stops: ['tower', 'tower2', 'zero', 'tower3'], here: 'tower2', card: 'done here todo soon', absent: ['zero', 'tower3'], plan: ['zero'],
    junctions: { tower: ['alt alt earlier'], tower2: ['spin spin'] },
  },
  'release rapid': {
    stops: ['tower', 'nightShift', 'tower2', 'zero', 'fresh', 'upcoming', 'tower3'], here: 'nightShift',
    card: 'done here todo todo todo soon soon', absent: ['zero', 'fresh', 'upcoming', 'tower3'], plan: ['zero', 'fresh'],
    junctions: { tower: ['alt alt earlier'], tower2: ['spin spin'] },
  },
  'release local': {
    stops: ['tower', 'staticSpecial', 'nightShift', 'recap', 'tower2', 'digest', 'shorts', 'zero', 'archive', 'fresh', 'upcoming', 'tower3'], here: 'nightShift',
    card: 'done done here done todo todo todo todo todo todo soon soon', absent: ['digest', 'shorts', 'zero', 'archive', 'fresh', 'upcoming', 'tower3'], plan: ['digest', 'shorts', 'zero', 'archive', 'fresh'],
    junctions: { tower: ['alt alt earlier'], shorts: ['spin spin'] },
  },
  'story express': {
    stops: ['zero', 'tower', 'tower2', 'tower3'], here: 'zero', card: 'here done todo soon', absent: ['zero', 'tower3'], plan: ['zero'],
    junctions: { tower: ['alt alt earlier'], tower2: ['spin spin'] },
  },
  'story rapid': {
    stops: ['zero', 'tower', 'tower2', 'nightShift', 'fresh', 'upcoming', 'tower3'], here: 'zero',
    card: 'here done todo todo todo soon soon', absent: ['zero', 'fresh', 'upcoming', 'tower3'], plan: ['zero', 'fresh'],
    junctions: { tower: ['alt alt earlier'], nightShift: ['spin spin'] },
  },
  'story local': {
    stops: ['zero', 'tower', 'staticSpecial', 'recap', 'tower2', 'nightShift', 'digest', 'shorts', 'archive', 'fresh', 'upcoming', 'tower3'], here: 'zero',
    card: 'here done done done todo todo todo todo todo todo soon soon', absent: ['zero', 'digest', 'shorts', 'archive', 'fresh', 'upcoming', 'tower3'], plan: ['zero', 'digest', 'shorts', 'archive', 'fresh'],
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
    assert.deepEqual(it.count, { stops: t.stops, coming: t.coming });
    assert.deepEqual(it.stops.filter(s => !s.counted).map(s => NAME[s.stop.id]), ['upcoming', 'tower3'].filter(n => want.stops.includes(n)), 'only the stops not out yet go uncounted');
    assert.equal(NAME[it.stops[it.here].stop.id], want.here);
    assert.deepEqual(it.stops.filter(s => s.here).map(s => NAME[s.stop.id]), [want.here]);
    assert.equal(states(it), want.card);
    assert.deepEqual(it.stops.filter(s => s.slot === 'absent').map(s => NAME[s.stop.id]), want.absent, 'every unlisted stop offers + Planning');
    assert.deepEqual(it.planning.map(id => NAME[id]), want.plan, 'Add all: those that are out already');
    assert.deepEqual(at(it), want.junctions);
    assert.equal(it.episodes, t.episodes);
    assert.equal(it.minutes, t.minutes);
    assert.equal(it.ridden.minutes, t.ridden);
    assert.equal(it.left.minutes, t.minutes - t.ridden);
    assert.equal(it.progress, t.progress);
    assert.deepEqual(it.stops.filter(s => s.guessed === 'length').map(s => NAME[s.stop.id]).sort(), [...t.estimated].sort());
    assert.ok(it.stops.every(s => s.guessed !== 'episodes'));
    assert.deepEqual([it.estimated, it.unknown, it.partial], [t.estimated.length, 0, false], 'estimated lengths: about, not partial');
    assert.equal(it.ridden.estimated, true, 'Signal Tower II, 5 x 24 assumed, is ridden in part');
    assert.equal(it.left.episodes, t.left);
    assert.equal(it.left.out, t.left, 'nothing is still airing');
    assert.deepEqual(it.toAir, { episodes: 0, stops: 0 });
    assert.ok(it.stops.every(s => s.aired === null));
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
    ['digest', 'local', 'few lists vs main show: 4%'],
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
  assert.deepEqual([stop('recap').counted, stop('recap').ridden, stop('recap').card, stop('recap').seen], [true, true, 'done', 1], 'a recap already watched counts as ridden on the Local');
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
  const guessed = Object.fromEntries(it.stops.map(s => [NAME[s.stop.id], s.guessed]));
  assert.deepEqual(guessed, {
    tower: null, staticSpecial: null, nightShift: null, recap: null, tower2: 'length', digest: null, shorts: null, zero: 'length',
    archive: 'length', fresh: null, upcoming: null, tower3: null, // not out yet: counted for nothing, so nothing guessed
  });
});

test('an empty history: no progress or next stop, every stop offered + Planning; Add all has the recap, not what isn\'t out', () => {
  for (const order of ['release', 'story']) {
    const it = ride(order, 'local', { list: new Map() });
    assert.equal(it.history, false);
    assert.equal(it.here, -1);
    assert.ok(it.stops.every(s => !s.here && !s.ridden && s.slot === 'absent'));
    assert.equal(it.progress, null);
    assert.equal(it.ridden.minutes, 0);
    assert.equal(it.left.episodes, 38);
    assert.deepEqual(it.arrival, { perDay: 3, days: 13, at: NOW_MS + 13 * DAY });
    assert.equal(states(it), 'todo todo todo todo todo todo todo todo todo todo soon soon');
    assert.equal(it.planning.length, 10);
    assert.ok(it.planning.includes(TOWER.recap), 'on the Local a recap is a stop like any other');
    assert.ok(!it.planning.includes(TOWER.upcoming) && !it.planning.includes(TOWER.tower3), 'not out yet');
  }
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
  assert.deepEqual(it.planning.map(id => NAME[id]), ['fresh']);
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
  assert.deepEqual([local.partial, local.unknown, local.estimated, local.progress], [true, 0, 0, null], 'every length known, but more stops than these');
  const express = buildItinerary({ ...huge, order: 'release', service: 'express', list: new Map(), perDay: 3, now: NOW_MS });
  assert.deepEqual([express.stops.length, express.episodes, express.minutes, express.omitted.length], [1, 12, 288, 119]);
  assert.equal(express.partial, true, 'one stop shown, still a capped line');
  // ridden on the hub: minutes ridden, but no share of a line whose end isn't known
  const ridden = buildItinerary({ ...huge, order: 'release', service: 'local', list: new Map([[HUB, { status: 'COMPLETED', progress: 12 }]]), perDay: 3, now: NOW_MS });
  assert.deepEqual([ridden.history, ridden.ridden.minutes, ridden.progress], [true, 288, null]);
});

test('a huge franchise with lengths missing: partial and estimated at once', async () => {
  const big = makeShows();
  addHugeFranchise(big, 130);
  for (const id of [HUB_SIDE, HUB_SIDE + 1]) big.get(id).duration = null; // two platforms with no length on AniList
  const huge = await line(big, HUB);
  const it = buildItinerary({ ...huge, order: 'release', service: 'local', list: new Map([[HUB_SIDE, { status: 'COMPLETED', progress: 1 }]]), perDay: 3, now: NOW_MS });
  assert.deepEqual([it.capped, it.partial, it.estimated, it.unknown], [true, true, 2, 0]);
  assert.deepEqual([it.episodes, it.minutes], [131, 3144], 'the same guesses: 24 minutes an episode');
  assert.deepEqual([it.ridden.minutes, it.ridden.estimated, it.progress], [24, true, null]);
});

// ---- stops added back -------------------------------------------------------------------------------------------
// A rider adds skipped stops back to one route and keeps the service. Worked out by hand from the e2e spec's table:
//   Express + Night Shift (Planning, 2 x 30), Tower Recap (Completed, 1 x 24, now counted), Relay Point (not out, so
//   shown but not counted) and Archive Reel (no runtime: 1 x 24 assumed): 3 + 3 stops counted (8 shown),
//   25 + 2 + 1 + 0 + 1 = 29 episodes,
//   676 + 60 + 24 + 0 + 24 = 784 minutes, 408 + 24 = 432 ridden (55%), 8 + 2 + 0 + 0 + 1 = 11 left, 4 days at 3 a day
//   Rapid + Tower Recap, Signal Tower Digest (1 x 95) and Archive Reel: 5 + 3 stops counted (10 shown), 28 + 3 = 31 episodes,
//   806 + 24 + 95 + 24 = 949 minutes, 432 ridden (46%), 11 + 2 = 13 left, 5 days
// Every set also names stops the service already rides, a transfer and an id not on the line: they change nothing.
const IGNORED = [TOWER.tower, TOWER.alt, 424242];
const ADDED = {
  express: { ids: [TOWER.nightShift, TOWER.recap, TOWER.upcoming, TOWER.archive, TOWER.tower2], totals: { stops: 6, shown: 8, episodes: 29, minutes: 784, ridden: 432, progress: 55, left: 11, days: 4 }, skipped: 8 },
  rapid: { ids: [TOWER.recap, TOWER.digest, TOWER.archive, TOWER.nightShift], totals: { stops: 8, shown: 10, episodes: 31, minutes: 949, ridden: 432, progress: 46, left: 13, days: 5 }, skipped: 5 },
};
const ADDED_VIEWS = {
  'release express': {
    stops: ['tower', 'nightShift', 'recap', 'tower2', 'zero', 'archive', 'upcoming', 'tower3'], added: ['nightShift', 'recap', 'archive', 'upcoming'],
    here: 'nightShift', card: 'done here done todo todo todo soon soon', plan: ['zero', 'archive'], omitted: ['staticSpecial', 'digest', 'shorts', 'fresh'],
  },
  'story express': {
    stops: ['zero', 'tower', 'recap', 'tower2', 'nightShift', 'archive', 'upcoming', 'tower3'], added: ['recap', 'nightShift', 'archive', 'upcoming'],
    here: 'zero', card: 'here done done todo todo todo soon soon', plan: ['zero', 'archive'], omitted: ['staticSpecial', 'digest', 'shorts', 'fresh'],
  },
  'release rapid': {
    stops: ['tower', 'nightShift', 'recap', 'tower2', 'digest', 'zero', 'archive', 'fresh', 'upcoming', 'tower3'], added: ['recap', 'digest', 'archive'],
    here: 'nightShift', card: 'done here done todo todo todo todo todo soon soon', plan: ['digest', 'zero', 'archive', 'fresh'], omitted: ['staticSpecial', 'shorts'],
  },
  'story rapid': {
    stops: ['zero', 'tower', 'recap', 'tower2', 'nightShift', 'digest', 'archive', 'fresh', 'upcoming', 'tower3'], added: ['recap', 'digest', 'archive'],
    here: 'zero', card: 'here done done todo todo todo todo todo soon soon', plan: ['zero', 'digest', 'archive', 'fresh'], omitted: ['staticSpecial', 'shorts'],
  },
};
for (const [view, want] of Object.entries(ADDED_VIEWS)) {
  const [order, svc] = view.split(' ');
  test(`Signal Tower, ${view} with stops added back: the service stays, and every total, the card and Planning count them`, () => {
    const { ids, totals: t, skipped } = ADDED[svc];
    const it = ride(order, svc, { added: new Set([...ids, ...IGNORED]) });
    assert.equal(it.service, svc, 'the service as chosen');
    assert.deepEqual(names(it.stops), want.stops);
    assert.deepEqual(it.stops.filter(s => s.added).map(s => NAME[s.stop.id]), want.added, 'marked: only the ones the service skips');
    assert.deepEqual(it.added.map(id => NAME[id]), want.added, 'the ones that count, in the route\'s order');
    assert.deepEqual(it.omitted.map(o => NAME[o.stop.id]), want.omitted);
    assert.equal(it.skipped.length, skipped, 'the service skips as many as ever');
    assert.deepEqual(it.skipped.filter(s => s.added).map(s => NAME[s.stop.id]), want.added);
    assert.equal(NAME[it.stops[it.here].stop.id], want.here);
    assert.equal(states(it), want.card);
    assert.deepEqual(it.planning.map(id => NAME[id]), want.plan);
    assert.deepEqual([it.count.stops, it.stops.length, it.episodes, it.minutes, it.ridden.minutes, it.progress, it.left.episodes], [t.stops, t.shown, t.episodes, t.minutes, t.ridden, t.progress, t.left]);
    assert.equal(it.left.minutes, t.minutes - t.ridden);
    assert.deepEqual(it.arrival, { perDay: 3, days: t.days, at: NOW_MS + t.days * DAY });
  });
}

test('stops added back: one the service rides anyway, a transfer, an id not on the line or no set at all change nothing', () => {
  for (const [order, svc] of [['release', 'express'], ['story', 'rapid'], ['story', 'local']]) {
    const plain = ride(order, svc);
    assert.deepEqual(ride(order, svc, { added: new Set(IGNORED) }), plain);
    assert.deepEqual(ride(order, svc, { added: new Set() }), plain);
    assert.deepEqual(plain.added, []);
    assert.ok(plain.stops.every(s => !s.added) && plain.skipped.every(s => !s.added));
  }
  assert.deepEqual(ride('release', 'rapid', { added: new Set([TOWER.nightShift, TOWER.fresh]) }), ride('release', 'rapid'), 'Rapid stops, on the Rapid');
  assert.deepEqual(ride('release', 'local', { added: new Set([TOWER.recap]) }), ride('release', 'local'), 'on the Local a recap is ridden anyway');
});

test('a recap added back is counted, offered to Planning and still to ride on the card, whoever rides', () => {
  const it = ride('release', 'rapid', { list: new Map(), added: new Set([TOWER.recap]) }), recap = it.stops.find(s => s.stop.id === TOWER.recap);
  assert.deepEqual([recap.added, recap.counted, recap.card, recap.slot], [true, true, 'todo', 'absent']);
  assert.ok(it.planning.includes(TOWER.recap));
  assert.deepEqual([it.count.stops, it.stops.length, it.episodes, it.minutes], [6, 8, 29, 830]); // the Rapid's 28 episodes and 806 minutes, plus 1 x 24
});

test('the stops added back are left as they were', () => {
  const added = new Set([TOWER.recap, 424242]);
  ride('story', 'express', { added });
  assert.deepEqual([...added], [TOWER.recap, 424242]);
});

test('why a stop is skipped: a sentence for each reason its service gives, with nothing about the story', () => {
  const express = ride('release', 'express').skipped.map(s => [NAME[s.stop.id], s.reason]);
  assert.deepEqual(express, [
    ['staticSpecial', 'A side story on 3% as many lists as the main show, so most riders skip it.'],
    ['nightShift', 'A side story on 40% as many lists as the main show. Express keeps to the main story.'],
    ['recap', 'A recap of earlier episodes.'],
    ['digest', 'Linked to the main story, but on only 4% as many lists as the main show.'],
    ['shorts', 'A short extra, 8 minutes an episode.'],
    ['archive', 'A side story with no list count to judge it by.'],
    ['fresh', 'A new side story: too early to tell how many fans watch it.'],
    ['upcoming', 'A side story that isn\'t out yet.'],
  ]);
  assert.deepEqual(ride('story', 'rapid').skipped.map(s => s.reason), [express[0][1], express[2][1], express[3][1], express[4][1], express[5][1]], 'the same reasons on the Rapid');
  const side = (level, why) => skipReason({ role: 'side', svc: { level, why } });
  assert.equal(side('local', 'lists vs main show: <1%'), 'A side story on under 1% as many lists as the main show, so most riders skip it.');
  assert.equal(side('local', 'chibi comedy short'), 'A chibi comedy short.');
  assert.equal(side('local', '12-minute extra'), 'A short extra, 12 minutes an episode.');
  assert.equal(side('local', '1-minute extra'), 'A short extra, 1 minute an episode.');
  const main = why => skipReason({ role: 'main', svc: { level: 'local', why } });
  assert.equal(main('few lists vs main show: <1%'), 'Linked to the main story, but on only under 1% as many lists as the main show.');
  assert.equal(main('film version of a series on this line'), 'A film version of a series on this line, made after it.');
  assert.equal(side('local', 'something new'), 'Something new.', 'a reason it doesn\'t know is said as it is');
  assert.equal(side('local', undefined), 'Not on this service.');
});

test('the stops a link adds back: whole ids, each once, at most 120, and nothing else', () => {
  assert.deepEqual(readAdded('9806,9810'), [9806, 9810]);
  assert.deepEqual(readAdded('9810,9806,9810'), [9810, 9806], 'each once');
  for (const bad of [null, undefined, '', ',', 'abc', '0', '007', '-5', '1e3', '9.5', ' 9806', '9806 ', '9806;9810', '0x10', '99999999999', '2147483648'])
    assert.deepEqual(readAdded(bad), [], JSON.stringify(bad));
  assert.deepEqual(readAdded('2147483647'), [2147483647]);
  assert.deepEqual(readAdded('x,9806,,9806,abc,9810,'), [9806, 9810], 'what is malformed goes, the rest stays');
  assert.equal(readAdded(Array.from({ length: 200 }, (_, i) => i + 1).join(',')).length, 120);
  assert.equal(writeAdded([9810, 9806, 12]), '12,9806,9810');
  assert.equal(writeAdded(new Set()), '');
  assert.deepEqual(readAdded(writeAdded(new Set([9810, 9806]))), [9806, 9810]);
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

test('airing: the episodes out so far without a total, the total when AniList has one its schedule hasn\'t passed (unaired ones included)', () => {
  const noTotal = stop({ status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 6, timeUntilAiring: 3600 } });
  const withTotal = stop({ status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 6, timeUntilAiring: 3600 } });
  const passed = stop({ status: 'RELEASING', episodes: 4, nextAiringEpisode: { episode: 6, timeUntilAiring: 3600 } });
  const premiere = stop({ status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 1, timeUntilAiring: 3600 } });
  assert.deepEqual(episodeCount(noTotal), { count: 5, from: 'aired' });
  assert.deepEqual(episodeCount(withTotal), { count: 12, from: 'anilist' });
  assert.deepEqual(episodeCount(passed), { count: 5, from: 'aired' }, 'a total its schedule has passed is no total');
  assert.deepEqual(episodeCount(premiere), { count: 0, from: 'aired' });
  const caughtUp = plain([noTotal, withTotal, premiere], new Map([[noTotal.id, { status: 'CURRENT', progress: 5 }], [withTotal.id, { status: 'CURRENT', progress: 5 }]]));
  assert.deepEqual(caughtUp.stops.map(s => [s.seen, s.ridden, s.here, s.aired]), [[5, true, false, null], [5, false, true, 5], [0, false, false, null]]);
  assert.deepEqual([caughtUp.episodes, caughtUp.left.episodes, caughtUp.left.out], [17, 7, 0]);
  assert.deepEqual(caughtUp.toAir, { episodes: 7, stops: 1 }, 'only a total says how many are still to air');
  // caught up with everything aired: nothing is next, though new episodes are on their way
  const all = plain([noTotal, premiere], new Map([[noTotal.id, { status: 'CURRENT', progress: 5 }]]));
  assert.equal(all.here, -1);
  assert.equal(all.left.episodes, 0);
  // so the line isn't ridden to its end, and its share stops short of all of it
  const alone = m => plain([m], new Map([[m.id, { status: 'CURRENT', progress: 5 }]]));
  assert.deepEqual([alone(noTotal).progress, alone(noTotal).complete], [99, false]);
  assert.equal(alone({ ...noTotal, status: 'FINISHED', episodes: 5, nextAiringEpisode: null }).complete, true);
  assert.equal(alone(withTotal).complete, false);
  assert.equal(plain([], new Map()).complete, false);
});

test('ridden to its end: not while an episode past the total is scheduled, and nobody who got there loses it', () => {
  const at = (over, entry) => {
    const first = stop(), m = stop({ status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 13, timeUntilAiring: 3600 }, ...over });
    const it = plain([first, m], new Map([[first.id, { status: 'COMPLETED', progress: 12 }], [m.id, entry]]));
    return [it.complete, it.progress, it.stops[1].card];
  };
  const next = episode => ({ nextAiringEpisode: { episode, timeUntilAiring: 3600 } }), seen = progress => ({ status: 'CURRENT', progress });
  // the total is out of date: every episode it knows is seen, as without a total, but the line goes on
  assert.deepEqual(at({}, seen(12)), [false, 99, 'done']);
  assert.deepEqual(at(next(15), seen(14)), [false, 99, 'done']);
  assert.deepEqual(at({ status: 'HIATUS' }, seen(12)), [false, 99, 'done'], 'on a break, with its next episode announced');
  assert.deepEqual(at({ episodes: null }, seen(12)), [false, 99, 'done'], 'no total at all');
  // over: a scheduled episode left behind says nothing
  for (const status of ['FINISHED', 'CANCELLED']) assert.deepEqual(at({ status }, seen(12)), [true, 100, 'done'], status);
  // the rider's own list says they finished it
  for (const status of ['COMPLETED', 'REPEATING']) for (const over of [{}, next(6), { episodes: null }]) {
    assert.deepEqual(at(over, { status, progress: 0 }), [true, 100, 'done'], `${status} ${JSON.stringify(over)}`);
  }
  // the next episode is within the total: seen to the end (ahead of the schedule) is the end, and up to date isn't
  assert.deepEqual(at(next(12), seen(12)), [true, 100, 'done']);
  assert.deepEqual(at(next(12), seen(11)), [false, 96, 'here']);
  assert.deepEqual(at({ nextAiringEpisode: null }, seen(12)), [true, 100, 'done'], 'nothing more is scheduled');
});

test('100% is the end of the line and nothing else: a share that rounds up to it, or a next season not out yet, is 99%', () => {
  const long = stop({ episodes: 1000 }), soon = stop({ status: 'NOT_YET_RELEASED', episodes: null });
  const at = (stops, progress) => { const it = plain(stops, new Map([[long.id, { status: 'CURRENT', progress }]])); return [it.progress, it.complete]; };
  assert.deepEqual(at([long], 999), [99, false], '999 of 1,000 episodes');
  assert.deepEqual(at([long, soon], 1000), [99, false], 'everything out is seen, and more is coming');
  assert.deepEqual(at([long], 1000), [100, true]);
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
  assert.deepEqual(it.stops.map(s => s.guessed), [null, 'episodes'], 'not out yet guesses nothing; no count is a guess');
  assert.deepEqual([it.unknown, it.estimated, it.partial], [1, 0, true]);
  assert.deepEqual(it.arrival, { perDay: 3, days: 0, at: NOW_MS });
  assert.equal(states(it), 'soon todo');
  assert.deepEqual(it.count, { stops: 1, coming: 1 });
  assert.deepEqual(it.planning, [unknown.id]);
});

test('on the Local a recap counts like any other stop: in the totals, next, and in Add all; Express and Rapid skip it', () => {
  const recap = stop({ role: 'recap', svc: { level: 'local', why: 'recap of earlier episodes' } }), main = stop();
  const list = new Map([[main.id, { status: 'CURRENT', progress: 1 }]]);
  for (const order of ['release', 'story']) {
    const it = plain([recap, main], list, { order });
    assert.deepEqual(it.stops.map(s => [s.counted, s.here, s.card, s.slot]), [[true, true, 'here', 'absent'], [true, false, 'todo', 'listed']]);
    assert.deepEqual([it.count.stops, it.episodes, it.minutes, it.left.episodes, it.arrival.days], [2, 24, 576, 23, 8]);
    assert.deepEqual(it.planning, [recap.id]);
    for (const service of ['express', 'rapid']) {
      const skips = plain([recap, main], list, { order, service });
      assert.deepEqual([skips.count.stops, skips.episodes, skips.left.episodes, skips.planning], [1, 12, 11, []], service);
      assert.deepEqual(skips.omitted.map(o => o.stop.id), [recap.id]);
    }
  }
});

test('a recap already watched on the Local is ridden: its episode and minutes count as seen', () => {
  const main = stop(), recap = stop({ role: 'recap', episodes: 1, svc: { level: 'local', why: 'recap of earlier episodes' } });
  const it = plain([main, recap], new Map([[main.id, { status: 'CURRENT', progress: 6 }], [recap.id, { status: 'COMPLETED', progress: 1 }]]));
  assert.deepEqual(it.stops.map(s => [s.counted, s.ridden, s.here, s.card]), [[true, false, true, 'here'], [true, true, false, 'done']]);
  assert.deepEqual([it.episodes, it.minutes, it.ridden.minutes, it.left.episodes, it.progress], [13, 312, 168, 6, 54]);
  assert.deepEqual(it.planning, []);
});

// ---- not out yet ----------------------------------------------------------------------------------------------
test('Signal Tower: a stop not out yet is shown, keeps its own + Planning, and counts for nothing, on every service', () => {
  for (const order of ['release', 'story']) for (const svc of ['express', 'rapid', 'local']) {
    const it = ride(order, svc), tower3 = it.stops.find(s => s.stop.id === TOWER.tower3);
    assert.deepEqual([tower3.counted, tower3.card, tower3.slot, tower3.here, tower3.episodes], [false, 'soon', 'absent', false, 0], `${order} ${svc}`);
    assert.ok(!it.planning.includes(TOWER.tower3), 'not in Add all');
    assert.equal(it.count.coming, svc === 'express' ? 1 : 2, 'the main story\'s next season stays on the Express');
  }
});

test('a stop not out yet that is on Planning stays listed and uncounted; Relay Point added back to the Express too', () => {
  const list = new Map([...HISTORY, [TOWER.upcoming, { status: 'PLANNING', progress: 0 }]]);
  for (const order of ['release', 'story']) {
    const rapid = ride(order, 'rapid', { list }), upcoming = rapid.stops.find(s => s.stop.id === TOWER.upcoming);
    assert.deepEqual([upcoming.counted, upcoming.card, upcoming.slot, upcoming.ridden], [false, 'soon', 'listed', false]);
    assert.deepEqual(rapid.count, { stops: 5, coming: 2 });
    assert.deepEqual([rapid.episodes, rapid.minutes, rapid.left.episodes], [28, 806, 11], 'its 4 planned episodes count for nothing');
    const express = ride(order, 'express', { list, added: new Set([TOWER.upcoming]) });
    assert.deepEqual(express.count, { stops: 3, coming: 2 }, 'added back, still not counted');
    assert.deepEqual(express.added, [TOWER.upcoming]);
    assert.deepEqual(express.planning.map(id => NAME[id]), ['zero']);
  }
});

// ---- still airing ----------------------------------------------------------------------------------------------
// Signal Tower II on air (airSignalTower): 7 of its 12 episodes out, the rider at 5 of them. Of each view's episodes
// left (TOTALS), the 5 not aired are still to air, the rest are out: Express 8 - 5 = 3 out, 1 day at 3 a day; Rapid
// 11 - 5 = 6, 2 days; Local 19 - 5 = 14, 5 days. The totals stay those of the whole line.
const airShows = makeShows(), airTower = addSignalTower(airShows);
airSignalTower(airTower, { out: 7 });
const airing = await line(airShows, TOWER.tower);
const air = (order, service, extra = {}) => buildItinerary({ ...airing, order, service, list: HISTORY, uncertain: new Set(), perDay: 3, now: NOW_MS, ...extra });
const OUT = { express: { out: 3, days: 1 }, rapid: { out: 6, days: 2 }, local: { out: 14, days: 5 } };

for (const [view, want] of Object.entries(VIEWS)) {
  const [order, svc] = view.split(' ');
  test(`Signal Tower II still airing, ${view}: its whole length counts, and arrival is when the rider is caught up`, () => {
    const it = air(order, svc), t = TOTALS[svc], o = OUT[svc], tower2 = it.stops.find(s => s.stop.id === TOWER.tower2);
    assert.deepEqual([tower2.episodes, tower2.episodesFrom, tower2.aired, tower2.seen, tower2.counted, tower2.ridden], [12, 'anilist', 7, 5, true, false]);
    assert.equal(tower2.stop.nextAiringEpisode.episode, 8);
    assert.deepEqual([it.count.stops, it.episodes, it.minutes, it.ridden.minutes, it.progress], [t.stops, t.episodes, t.minutes, t.ridden, t.progress]);
    assert.deepEqual(it.left, { episodes: t.left, minutes: t.minutes - t.ridden, out: o.out });
    assert.deepEqual(it.toAir, { episodes: 5, stops: 1 });
    assert.deepEqual(it.arrival, { perDay: 3, days: o.days, at: NOW_MS + o.days * DAY });
    assert.equal(NAME[it.stops[it.here].stop.id], want.here, 'next is where it was: the rider has episodes out to see');
    assert.equal(states(it), want.card);
    assert.deepEqual(it.planning.map(id => NAME[id]), want.plan);
  });
}

test('still airing, not started: a guest\'s arrival counts the episodes out, the rest are still to air', () => {
  for (const order of ['release', 'story']) {
    const it = air(order, 'express', { list: new Map() }), tower2 = it.stops.find(s => s.stop.id === TOWER.tower2);
    assert.deepEqual([tower2.aired, tower2.seen, it.here], [7, 0, -1]);
    assert.deepEqual(it.left, { episodes: 25, minutes: 676, out: 20 });
    assert.deepEqual(it.toAir, { episodes: 5, stops: 1 });
    assert.deepEqual(it.arrival, { perDay: 3, days: 7, at: NOW_MS + 7 * DAY });
    assert.deepEqual(it.planning.map(id => NAME[id]), order === 'story' ? ['zero', 'tower', 'tower2'] : ['tower', 'tower2', 'zero'], 'an airing show is out: Add all offers it');
  }
});

test('still airing, caught up: nothing out is left, next is the stop on air, and arrival is today', () => {
  const list = new Map([...HISTORY, [TOWER.tower2, { status: 'CURRENT', progress: 7 }], [TOWER.zero, { status: 'COMPLETED', progress: 1 }]]);
  for (const order of ['release', 'story']) {
    const it = air(order, 'express', { list });
    assert.deepEqual(it.left, { episodes: 5, minutes: 120, out: 0 });
    assert.deepEqual(it.toAir, { episodes: 5, stops: 1 });
    assert.deepEqual(it.arrival, { perDay: 3, days: 0, at: NOW_MS });
    assert.equal(it.stops[it.here].stop.id, TOWER.tower2, 'You are here: waiting for the next episode');
    assert.equal(it.stops.find(s => s.stop.id === TOWER.tower2).ridden, false);
    assert.equal(it.progress, 82); // (676 - 120) / 676
  }
  // seen more than AniList says is out: what was seen was out, and only the rest is still to air
  const ahead = air('release', 'express', { list: new Map([...list, [TOWER.tower2, { status: 'CURRENT', progress: 9 }]]) });
  assert.deepEqual([ahead.left.episodes, ahead.left.out, ahead.toAir.episodes], [3, 0, 3]);
});

test('still airing, rewatching or completed: ridden in full, as before, with nothing still to air for this rider', () => {
  for (const status of ['REPEATING', 'COMPLETED']) {
    const it = air('release', 'express', { list: new Map([...HISTORY, [TOWER.tower2, { status, progress: 2 }]]) });
    const tower2 = it.stops.find(s => s.stop.id === TOWER.tower2);
    assert.deepEqual([tower2.seen, tower2.ridden, tower2.card, tower2.aired], [12, true, 'done', 7], status);
    assert.deepEqual([it.left.episodes, it.left.out, it.toAir.episodes, it.toAir.stops], [1, 1, 0, 0]);
    assert.deepEqual(it.arrival, { perDay: 3, days: 1, at: NOW_MS + DAY });
  }
});

test('still airing with a recap added back: the recap counts, out already, beside the episodes still to air', () => {
  for (const order of ['release', 'story']) for (const service of ['express', 'rapid']) {
    const it = air(order, service, { list: new Map(), added: new Set([TOWER.recap]) }), recap = it.stops.find(s => s.stop.id === TOWER.recap);
    assert.deepEqual([recap.counted, recap.added, recap.aired], [true, true, null]);
    const plainLeft = service === 'express' ? 25 : 28;
    assert.deepEqual([it.left.episodes, it.left.out, it.toAir.episodes], [plainLeft + 1, plainLeft + 1 - 5, 5], `${order} ${service}`);
    assert.ok(it.planning.includes(TOWER.recap));
  }
});

test('two stops still airing: each adds what is out and what is still to air, and the first with an episode out is next', () => {
  const a = stop({ status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 6, timeUntilAiring: 3600 } });
  const b = stop({ status: 'RELEASING', episodes: 10, nextAiringEpisode: { episode: 3, timeUntilAiring: 86400 } });
  for (const order of ['release', 'story']) {
    const it = plain([a, b], new Map([[a.id, { status: 'CURRENT', progress: 5 }]]), { order });
    assert.deepEqual(it.stops.map(s => [s.aired, s.seen, s.here]), [[5, 5, false], [2, 0, true]]);
    assert.deepEqual(it.left, { episodes: 17, minutes: 408, out: 2 });
    assert.deepEqual(it.toAir, { episodes: 15, stops: 2 });
    assert.deepEqual(it.arrival, { perDay: 3, days: 1, at: NOW_MS + DAY });
  }
});

test('airing without a usable schedule: no next episode, or a show that is over, and everything AniList counts is out', () => {
  const noNext = stop({ status: 'RELEASING', episodes: 12, nextAiringEpisode: null });
  const finished = stop({ status: 'FINISHED', episodes: 12, nextAiringEpisode: { episode: 6, timeUntilAiring: 3600 } });
  const it = plain([noNext, finished]);
  assert.deepEqual(it.stops.map(s => s.aired), [null, null]);
  assert.deepEqual([it.left.episodes, it.left.out, it.toAir.episodes, it.airsOn], [24, 24, 0, 0]);
});

// #90: one stop on air, 24 minutes an episode, at 3 a day. AniList's total, its next episode, how many the rider has
// seen; then what the stop counts, what is left, how much of that is out, what is still to air within the total, whether
// more is coming than it counts, and the days to see what is out.
for (const [total, next, seen, want] of [
  // the issue's table
  [12, 15, 12, { episodes: 14, left: 2, out: 2, toAir: 0, airsOn: 1, days: 1 }],
  [12, 15, 6, { episodes: 14, left: 8, out: 8, toAir: 0, airsOn: 1, days: 3 }],
  [null, 15, 6, { episodes: 14, left: 8, out: 8, toAir: 0, airsOn: 1, days: 3 }],
  [24, 15, 6, { episodes: 24, left: 18, out: 8, toAir: 10, airsOn: 0, days: 3 }],
  // around it: the schedule reaches the total, passes it by one and by two; and the rider has seen all that is out
  [12, 12, 6, { episodes: 12, left: 6, out: 5, toAir: 1, airsOn: 0, days: 2 }],
  [12, 13, 6, { episodes: 12, left: 6, out: 6, toAir: 0, airsOn: 1, days: 2 }],
  [12, 14, 6, { episodes: 13, left: 7, out: 7, toAir: 0, airsOn: 1, days: 3 }],
  [12, 15, 14, { episodes: 14, left: 0, out: 0, toAir: 0, airsOn: 1, days: 0 }],
  [12, 15, 20, { episodes: 14, left: 0, out: 0, toAir: 0, airsOn: 1, days: 0 }],
  [0, 15, 6, { episodes: 14, left: 8, out: 8, toAir: 0, airsOn: 1, days: 3 }],
]) {
  test(`on air, AniList's total ${total ?? 'missing'}, next episode ${next}, ${seen} seen: ${want.left} left, ${want.out} of them out`, () => {
    const m = stop({ status: 'RELEASING', episodes: total, nextAiringEpisode: { episode: next, timeUntilAiring: 3600 } });
    const it = plain([m], new Map([[m.id, { status: 'CURRENT', progress: seen }]])), ridden = want.episodes - want.left;
    assert.deepEqual({ episodes: it.episodes, left: it.left.episodes, out: it.left.out, toAir: it.toAir.episodes, airsOn: it.airsOn, days: it.arrival.days }, want);
    assert.deepEqual([it.minutes, it.left.minutes, it.ridden.minutes], [want.episodes * 24, want.left * 24, ridden * 24]);
    assert.equal(it.progress, Math.min(99, Math.round(ridden / want.episodes * 100)));
    assert.deepEqual([it.stops[0].here, it.stops[0].card, it.complete], want.left ? [true, 'here', false] : [false, 'done', false]);
  });
}

test('a schedule past the total: a show on a break counts what is out too; one that is over, not out yet or finished by the rider doesn\'t go on', () => {
  const at = (over, entry) => {
    const m = stop({ status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 15, timeUntilAiring: 3600 }, ...over });
    const it = plain([m], entry && new Map([[m.id, entry]]));
    return [it.stops[0].episodesFrom, it.episodes, it.left.episodes, it.airsOn];
  };
  assert.deepEqual(at({}), ['aired', 14, 14, 1], 'a guest');
  assert.deepEqual(at({ status: 'HIATUS' }), ['aired', 14, 14, 1]);
  for (const status of ['FINISHED', 'CANCELLED']) assert.deepEqual(at({ status }), ['anilist', 12, 12, 0], status);
  for (const status of ['FINISHED', 'CANCELLED']) for (const episodes of [null, 0]) {
    assert.deepEqual(at({ status, episodes }), ['aired', 14, 14, 0], `${status}, total ${episodes}: a schedule left behind gives the count, and promises nothing`);
    const m = stop({ status, episodes, nextAiringEpisode: { episode: 15, timeUntilAiring: 3600 } });
    const it = plain([m], new Map([[m.id, { status: 'CURRENT', progress: 14 }]]));
    assert.deepEqual([it.complete, it.progress], [true, 100], `${status}, total ${episodes}: every episode seen is its end`);
  }
  assert.deepEqual(at({ status: 'NOT_YET_RELEASED' }), ['unreleased', 0, 0, 0]);
  for (const status of ['COMPLETED', 'REPEATING']) assert.deepEqual(at({}, { status, progress: 12 }), ['aired', 14, 0, 0], status);
  assert.deepEqual(at({ episodes: null, nextAiringEpisode: null }), ['unknown', 0, 0, 1], 'on air, and AniList has neither');
});

test('no stop on this service: nothing shown, everything omitted, no years', () => {
  const side = stop({ role: 'side', svc: { level: 'local', why: 'chibi comedy short' }, startDate: null });
  const it = plain([side], new Map(), { service: 'express' });
  assert.deepEqual([it.stops.length, it.omitted.length, it.years, it.here, it.progress], [0, 1, null, -1, null]);
  assert.deepEqual(it.omitted.map(o => o.why), ['chibi comedy short']);
});

// ---- how far the totals rest on guesses ----------------------------------------------------------------------------
test('an assumed length: the stop says so, and the ride time and share of it are estimates; the totals stay whole', () => {
  const known = stop(), guess = stop({ duration: null }), movie = stop({ format: 'MOVIE', episodes: null, duration: null });
  const it = plain([known, guess, movie], new Map([[known.id, { status: 'COMPLETED', progress: 12 }]]));
  assert.deepEqual(it.stops.map(s => [s.guessed, s.length, s.lengthFrom]), [[null, 24, 'anilist'], ['length', 24, 'assumed'], ['length', 100, 'assumed']], 'the same guesses: 24 minutes, 100 for a movie');
  assert.deepEqual([it.estimated, it.unknown, it.partial], [2, 0, false]);
  assert.deepEqual([it.minutes, it.ridden.minutes, it.ridden.estimated, it.progress], [12 * 24 * 2 + 100, 288, false, 43], 'what was ridden has a known length: 288 of 676');
  const part = plain([known, guess], new Map([[guess.id, { status: 'CURRENT', progress: 3 }]]));
  assert.deepEqual([part.ridden.minutes, part.ridden.estimated, part.progress], [72, true, 13]);
});

test('an unknown episode count: the stop says so, the totals are partial, and there is no share of them', () => {
  const show = stop(), noCount = stop({ status: 'HIATUS', episodes: null, format: 'TV' });
  const it = plain([show, noCount], new Map([[show.id, { status: 'COMPLETED', progress: 12 }], [noCount.id, { status: 'CURRENT', progress: 4 }]]));
  assert.deepEqual(it.stops.map(s => [s.episodes, s.episodesFrom, s.guessed]), [[12, 'anilist', null], [0, 'unknown', 'episodes']]);
  assert.deepEqual([it.unknown, it.estimated, it.partial, it.capped], [1, 0, true, false]);
  assert.deepEqual([it.episodes, it.minutes, it.ridden.minutes, it.progress], [12, 288, 288, null]);
  assert.deepEqual([it.left.episodes, it.arrival.days], [0, 0], 'nothing counted is left, though more may be out');
});

test('an unknown count beside a stop still airing: partial, and arrival is when the rider is caught up at the earliest', () => {
  const airing = stop({ status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 8, timeUntilAiring: 3600 } });
  const noCount = stop({ status: 'RELEASING', episodes: null, nextAiringEpisode: null });
  const it = plain([airing, noCount], new Map([[airing.id, { status: 'CURRENT', progress: 1 }]]));
  assert.deepEqual(it.stops.map(s => [s.guessed, s.aired]), [[null, 7], ['episodes', null]]);
  assert.deepEqual([it.partial, it.unknown, it.left.out, it.toAir.episodes, it.arrival.days], [true, 1, 6, 5, 2]);
  assert.equal(it.progress, null);
});

test('zero minutes: nothing estimated or partial, and no share without minutes; one stop counts as one', () => {
  const soon = stop({ status: 'NOT_YET_RELEASED', duration: null });
  const none = plain([soon], new Map([[soon.id, { status: 'PLANNING', progress: 0 }]]));
  assert.deepEqual([none.minutes, none.estimated, none.unknown, none.partial, none.progress, none.history], [0, 0, 0, false, null, true]);
  const one = plain([stop()], new Map());
  assert.deepEqual([one.count.stops, one.estimated, one.partial, one.minutes], [1, 0, false, 288]);
});

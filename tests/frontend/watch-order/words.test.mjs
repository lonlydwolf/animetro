// What the line page says about a line, and the view its address asks for (frontend/watch-order/words.ts), in plain
// Node: on Signal Tower, Night Ferry and a huge franchise (tests/support/watch-order.mjs). Every number is worked out by
// hand from the table in tests/e2e/watch-order.spec.mjs, which checks that the page and its share card show these words.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crawl, classify, service, buildItinerary } from '../../../web/js/backend/watch-order/index.js';
import { arrival, cardFacts, facts, guesses, onAir, progressed, readView, skipCount, stopMeta, withView } from '../../../web/js/frontend/watch-order/words.js';
import { makeShows, ID, NOW } from '../../support/catalog.mjs';
import { addSignalTower, addNightFerry, addHugeFranchise, airSignalTower, riderHistory, putEntries, asAnswer, TOWER, FERRY, HUB, HUB_SIDE } from '../../support/watch-order.mjs';

const NOW_MS = new Date(NOW).getTime(), sec = NOW_MS / 1000, DAY = 86400;
// the day so many days from now, as this computer writes it
const day = days => `<b>${new Date(NOW_MS + days * DAY * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</b>, ${days} day${days === 1 ? '' : 's'} from now.`;

// A line from the test's shows, as the page asks for it, ridden by whoever has `list`.
async function lineOf(shows, root) {
  const graph = await crawl(root, async ids => ids.map(id => asAnswer(shows.get(id))).filter(Boolean));
  const { stops, transfers, anchor } = classify(root, graph);
  const line = { stops: stops.map(m => Object.assign(m, { svc: service(m, anchor, new Date(NOW)) })), transfers, capped: graph.capped };
  return (service, { order = 'release', list = [], added = [], perDay = 3 } = {}) =>
    buildItinerary({ ...line, order, service, list: new Map(list.map(([id, status, progress]) => [id, { status, progress }])), added: new Set(added), perDay, now: NOW_MS });
}
async function tower(change = () => {}) {
  const shows = makeShows(), s = addSignalTower(shows), rider = { entries: new Map() };
  change(s);
  riderHistory(rider, s);
  return { ride: await lineOf(shows, TOWER.tower), history: [...rider.entries].map(([id, e]) => [id, e.status, e.progress]) };
}
const on = (it, id) => it.stops.find(s => s.stop.id === id);

test('the totals, their guesses, the share ridden, the arrival and the skipped stops, on each service and in both orders', async () => {
  const { ride, history } = await tower();
  for (const [service, totals, coming, notes, ridden, left, skipped] of [
    ['express', ['3 stops', '25 episodes', 'about 11h 16m ride time'], 1, "2 stops' lengths are estimated", 'about 60% of the line ridden (about 6h 48m).', `8 episodes left. At 3 a day you arrive on ${day(3)}`, '8 stops skipped'],
    ['rapid', ['5 stops', '28 episodes', 'about 13h 26m ride time'], 2, "2 stops' lengths are estimated", 'about 51% of the line ridden (about 6h 48m).', `11 episodes left. At 3 a day you arrive on ${day(4)}`, '5 stops skipped'],
    ['local', ['10 stops', '38 episodes', 'about 17h 1m ride time'], 2, "3 stops' lengths are estimated", 'about 45% of the line ridden (about 7h 36m).', `19 episodes left. At 3 a day you arrive on ${day(7)}`, null],
  ]) for (const order of ['release', 'story']) {
    const it = ride(service, { order, list: history });
    assert.deepEqual(facts(it), totals);
    assert.deepEqual(cardFacts(it), [`${totals[0]} (+${coming} coming)`, ...totals.slice(1), `${order} order`]);
    assert.equal(guesses(it), notes);
    assert.equal(progressed(it), ridden);
    assert.equal(arrival(it), left);
    if (skipped) assert.equal(skipCount(it), skipped);
  }
  assert.equal(arrival(ride('local', { order: 'story', list: history, perDay: 6 })), `19 episodes left. At 6 a day you arrive on ${day(4)}`);
});

test('nothing of the line on the list: when they\'d arrive, without what is left', async () => {
  const { ride } = await tower();
  assert.equal(arrival(ride('local')), `At 3 a day you arrive on ${day(13)}`); // 38 episodes
  assert.equal(arrival(ride('express')), `At 3 a day you arrive on ${day(9)}`); // 25
});

test('stops added back: how many the service still skips, and the totals with them', async () => {
  const { ride } = await tower();
  const it = ride('express', { added: [TOWER.nightShift, TOWER.recap] });
  assert.equal(skipCount(it), '6 stops skipped, 2 added back');
  assert.deepEqual(facts(it), ['5 stops', '28 episodes', 'about 12h 40m ride time']);
  assert.equal(skipCount(ride('express', { added: [TOWER.recap] })), '7 stops skipped, 1 added back');
  const all = ride('express').skipped.map(s => s.stop.id);
  assert.equal(skipCount(ride('express', { added: all })), '8 skipped stops added back');
  assert.equal(skipCount(ride('express', { added: all.slice(1) })), '1 stop skipped, 7 added back');
});

test('each stop says its format, season and length, and when its length or episode count is a guess', async () => {
  const { ride } = await tower(s => Object.assign(s.nightShift, { status: 'HIATUS', episodes: null }));
  const meta = id => stopMeta(on(ride('local'), id));
  assert.deepEqual(meta(TOWER.tower2), ['TV', 'Winter 2020', '12 episodes', 'length unknown, assumed 24 min']);
  assert.deepEqual(meta(TOWER.archive), ['OVA', 'Winter 2023', '1 episode', 'length unknown, assumed 24 min']);
  assert.deepEqual(meta(TOWER.zero), ['Movie', 'Summer 2022', 'length unknown, assumed 100 min'], 'a movie is one sitting');
  assert.deepEqual(meta(TOWER.digest), ['Movie', 'Spring 2021', '95 min']);
  assert.deepEqual(meta(TOWER.tower3), ['TV', 'Winter 2027'], 'not out yet: nothing counted, so nothing guessed');
  assert.deepEqual(meta(TOWER.shorts), ['ONA', 'Fall 2021', '6 × 8m']);
  assert.equal(meta(TOWER.nightShift).at(-1), 'episode count unknown');
});

test('a line of one stop, and one with nothing out yet: no ride time, not 0%, and no arrival', async () => {
  const shows = makeShows(), seen = [[ID.harbor, 'CURRENT', 4]];
  const one = (await lineOf(shows, ID.harbor))('rapid', { list: seen });
  assert.deepEqual(cardFacts(one), ['1 stop', '12 episodes', '4h 48m ride time', 'release order']);
  assert.equal(progressed(one), '33% of the line ridden (1h 36m).');
  assert.equal(guesses(one), '');
  shows.get(ID.harbor).status = 'NOT_YET_RELEASED';
  const none = (await lineOf(shows, ID.harbor))('rapid', { list: seen });
  assert.deepEqual(cardFacts(none), ['0 stops (+1 coming)', '0 episodes', '0m ride time', 'release order']);
  assert.equal(progressed(none), 'no ride time yet.');
  assert.equal(arrival(none), '', 'nothing out is nothing ridden');
});

test('a franchise too big to map: its totals are a floor, its arrival the earliest, and there is no share of it', async () => {
  const shows = makeShows();
  addHugeFranchise(shows, 130);
  const known = await lineOf(shows, HUB);
  assert.deepEqual(facts(known('local')), ['120+ stops', 'at least 131 episodes', 'at least 2d 4h ride time']);
  assert.equal(guesses(known('local')), '');
  assert.equal(arrival(known('local')), `At 3 a day you arrive no earlier than ${day(44)}`);
  assert.deepEqual(facts(known('express')), ['1+ stops', 'at least 12 episodes', 'at least 4h 48m ride time']);
  for (const id of [HUB_SIDE, HUB_SIDE + 1]) shows.get(id).duration = null; // two platforms with no length
  const it = (await lineOf(shows, HUB))('local', { list: [[HUB, 'COMPLETED', 12]] });
  assert.deepEqual(cardFacts(it), ['120+ stops', 'at least 131 episodes', 'at least 2d 4h ride time', 'release order'], 'a floor is not also "about"');
  assert.equal(guesses(it), "2 stops' lengths are estimated");
  assert.equal(it.progress, null);
  assert.equal(progressed(it), '4h 48m ridden of at least 2d 4h.');
  assert.equal(arrival(it), `At least 119 episodes left. At 3 a day you arrive no earlier than ${day(40)}`);
  assert.equal(progressed((await lineOf(shows, HUB))('local', { list: [[HUB, 'PLANNING', 0]] })), 'nothing ridden yet.');
});

// ---- still airing: Signal Tower II with 7 of 12 out, episode 8 in 2 days
const onTheAir = s => airSignalTower(s, { out: 7, days: 2 });

test('a stop still airing: how many are out, and arrival is when the rider is caught up, with the rest still to air', async () => {
  const { ride, history } = await tower(onTheAir);
  for (const order of ['release', 'story']) {
    const it = ride('express', { order, list: history });
    assert.equal(onAir(on(it, TOWER.tower2)), '7 of 12 out · Ep 8 in 2d 0h');
    assert.equal(onAir(on(it, TOWER.tower)), '');
    assert.deepEqual(facts(it), ['3 stops', '25 episodes', 'about 11h 16m ride time'], 'the whole season counts');
    // 8 left: 2 of Signal Tower II's out and Zero, 3 at 3 a day; its last 5 are still to air
    assert.equal(arrival(it), `8 episodes left. At 3 a day you'll be caught up on ${day(1)} 5 episodes are still to air, one a week.`);
  }
  // a guest: 25 episodes, 20 of them out
  assert.equal(arrival(ride('express')), `At 3 a day you'll be caught up on ${day(7)} 5 episodes are still to air, one a week.`);
  // caught up with everything out: 556 of 676 minutes
  const caughtUp = ride('express', { list: [...history, [TOWER.tower2, 'CURRENT', 7], [TOWER.zero, 'COMPLETED', 1]] });
  assert.equal(arrival(caughtUp), "You're caught up. 5 episodes are still to air, one a week.");
  assert.equal(progressed(caughtUp), 'about 82% of the line ridden (about 9h 16m).');
});

test('two stops still airing: arrival counts both, one a week on each', async () => {
  const { ride } = await tower(s => { // Tower Shorts too: 3 of 6 out, episode 4 in 5 days
    onTheAir(s);
    Object.assign(s.shorts, { status: 'RELEASING', airing: [4, 5, 6].map((episode, i) => ({ episode, airingAt: sec + (5 + i * 7) * DAY })) });
  });
  const it = ride('local');
  assert.equal(onAir(on(it, TOWER.shorts)), '3 of 6 out · Ep 4 in 5d 0h');
  // 38 episodes: 5 + 3 still to air, 30 out
  assert.equal(arrival(it), `At 3 a day you'll be caught up on ${day(10)} 8 episodes are still to air on 2 stops, one a week on each.`);
});

test('an episode count AniList doesn\'t have, beside a stop still airing: the totals and the arrival are a floor', async () => {
  const { ride, history } = await tower(s => { onTheAir(s); Object.assign(s.archive, { status: 'RELEASING', episodes: null }); });
  const it = ride('local', { list: history });
  // the Local less Archive Reel's 1 x 24: 37 episodes, 997 minutes; its length no longer counts, so 2 lengths are guessed
  assert.deepEqual(cardFacts(it), ['10 stops (+2 coming)', 'at least 37 episodes', 'at least 16h 37m ride time', 'release order']);
  assert.equal(guesses(it), "2 stops' lengths are estimated · 1 stop has no episode count");
  assert.equal(it.progress, null);
  assert.equal(progressed(it), 'about 7h 36m ridden of at least 16h 37m.');
  // 18 left: 13 out and Signal Tower II's last 5 still to air
  assert.equal(arrival(it), `At least 18 episodes left. At 3 a day you'll be caught up no earlier than ${day(5)} At least 5 episodes are still to air, one a week.`);
});

// ---- Night Ferry on the Express: 12 + 12 + 2 episodes, whose finale is where the cases differ
async function ferry(over, seen, change = () => {}) {
  const shows = makeShows(), s = addNightFerry(shows), { next, ...finale } = over;
  Object.assign(s.finale, finale, next && { airing: [{ episode: next, airingAt: sec + 2 * DAY }] });
  change(s);
  const rider = { entries: new Map() };
  if (seen) putEntries(rider, [[s.ferry, 'COMPLETED', 12], [s.ferry2, 'COMPLETED', 12], [s.finale, ...seen]]);
  return (await lineOf(shows, FERRY.ferry))('express', { list: [...rider.entries].map(([id, e]) => [id, e.status, e.progress]) });
}

test('every episode out seen: 100% and "ridden the whole line" together, or neither while more is coming', async () => {
  for (const [over, status, ends] of [
    [{ status: 'RELEASING', episodes: null, next: 3 }, 'CURRENT', false],
    [{ status: 'RELEASING', episodes: 2, next: 3 }, 'CURRENT', false],
    [{}, 'COMPLETED', true],
  ]) {
    const it = await ferry(over, [status, 2]);
    assert.equal(it.complete, ends); // draws the "Journey complete" panel
    assert.equal(progressed(it), `${ends ? 100 : 99}% of the line ridden (11h 36m).`);
    assert.equal(arrival(it), ends ? 'You have ridden the whole line. Nice.' : "You're caught up. More of this line is still to come.");
  }
});

// #90: episode 15 in 2 days, past AniList's total or without one, so 14 are out and counted: 12 + 12 + 14
test('episode 15 next: every episode out counts, and arrival is when the rider is caught up', async () => {
  for (const [episodes, seen, left, days, share] of [[12, 12, 2, 1, '92% of the line ridden (21h 36m).'], [12, 6, 8, 3, '66% of the line ridden (15h 36m).'], [null, 6, 8, 3, '66% of the line ridden (15h 36m).']]) {
    const it = await ferry({ status: 'RELEASING', episodes, next: 15 }, ['CURRENT', seen]), finale = on(it, FERRY.finale);
    assert.deepEqual(facts(it), ['3 stops', '38 episodes', '23h 36m ride time']);
    assert.equal(arrival(it), `${left} episodes left. At 3 a day you'll be caught up on ${day(days)} More of this line is still to come.`);
    assert.deepEqual([finale.here, finale.ridden, finale.episodes, it.complete], [true, false, 14, false]);
    assert.equal(onAir(finale), 'Ep 15 in 2d 0h', 'no "of 12" once the schedule is past it');
    assert.equal(progressed(it), share);
  }
});

test('over, with no total and an episode still on its schedule: the rider arrives, and nothing more is promised', async () => {
  for (const status of ['FINISHED', 'CANCELLED']) {
    assert.equal(arrival(await ferry({ status, episodes: null, next: 15 }, ['CURRENT', 6])), `8 episodes left. At 3 a day you arrive on ${day(3)}`, status);
  }
});

test('a stop with episodes still to air beside one that airs on without a total: at least that many are still to air', async () => {
  const it = await ferry({ status: 'RELEASING', episodes: null, next: 15 }, null, s => Object.assign(s.ferry2, { status: 'RELEASING', airing: [{ episode: 8, airingAt: sec + 2 * DAY }] }));
  // 38 episodes: 5 of Night Ferry II's still to air, 33 out
  assert.equal(arrival(it), `At 3 a day you'll be caught up on ${day(11)} At least 5 episodes are still to air, one a week.`);
});

// ---- the view an address asks for ----------------------------------------------------------------------------------
test('a link\'s view: a value the page doesn\'t know becomes the default, and what it didn\'t ask for stays out of the address', () => {
  for (const [link, view, address] of [
    ['q=Signal%20Tower', 'release rapid', {}], // a link without a view stays one
    ['q=Signal%20Tower&stops=express', 'release express', { stops: 'express' }], // only what it asked for
    ['q=Signal%20Tower&order=story', 'story rapid', { order: 'story' }],
    ['q=Signal%20Tower&stops=all', 'release local', { stops: 'local' }], // old links said all
    ['q=Signal%20Tower&order=sideways&stops=everything', 'release rapid', { order: 'release', stops: 'rapid' }],
    ['q=Signal%20Tower&order=Story&stops=LOCAL', 'release rapid', { order: 'release', stops: 'rapid' }], // values are exact
    ['id=9701&order=story&stops=nope', 'story rapid', { order: 'story', stops: 'rapid' }], // the valid one stays
    ['id=9701&order=&stops=all', 'release local', { order: 'release', stops: 'local' }],
    ['id=9701&order=1&stops=', 'release rapid', { order: 'release', stops: 'rapid' }],
    ['id=9701&add=9704,9702', 'release rapid', { add: '9702,9704' }],
    ['id=9701&add=abc,,-1', 'release rapid', {}],
  ]) {
    const asked = new URLSearchParams(link), read = readView(asked);
    assert.equal(`${read.order} ${read.service}`, view, link);
    // once a search has found its series, the address names that and keeps the view
    const kept = withView(new URLSearchParams({ id: '9701' }), read, asked);
    assert.deepEqual(Object.fromEntries(kept), { id: '9701', ...address }, link);
    assert.equal(String(withView(new URLSearchParams(kept), readView(kept))), String(kept), `${link}: a reload draws the same`);
  }
});

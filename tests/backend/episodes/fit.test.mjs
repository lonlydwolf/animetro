import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fit, remaining } from '../../../web/js/backend/episodes/fit.js';

// Runs in plain Node: no tests/setup.mjs, so no page address, document or window.
test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
});

const show = (id, extra) => ({ id, format: 'TV', status: 'FINISHED', episodes: 12, duration: 24, averageScore: 70, ...extra });
const airing = show(2, { status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 6 } }); // 5 episodes out
const riding = [{ progress: 2, media: show(1) }, { progress: 10, media: show(3) }, { progress: 3, media: airing }];
const planning = [{ progress: 0, media: show(4, { averageScore: 90 }) }, { progress: 0, media: show(5, { format: 'MOVIE', episodes: 1, duration: 110 }) },
  { progress: 0, media: show(6, { averageScore: 80 }) }, { progress: 0, media: show(7, { averageScore: 75 }) }];

test('what is left of a show, and when it is the last episode', () => {
  assert.deepEqual(remaining({ progress: 11, media: show(1) }), { out: 12, left: 1, airing: false, unknown: false, last: true, more: true, minutes: 24, length: 24, estimated: false });
  assert.equal(remaining({ progress: 5, media: airing }).left, 0, 'caught up with an airing show');
  assert.equal(remaining({ progress: 3, media: airing }).last, false, 'airing shows have no last episode');
});

test('the show closest to finishing goes first', () => {
  const f = fit(60, riding, planning);
  assert.deepEqual(f.picks.map(x => [x.media.id, x.from, x.to]), [[3, 11, 12]]);
  assert.ok(f.picks[0].finishes);
});

test('the budget is filled episode by episode across shows', () => {
  const f = fit(120, riding, planning);
  assert.deepEqual(f.picks.map(x => [x.media.id, x.eps]), [[3, 2], [2, 2], [1, 1]]);
  assert.equal(f.used, 120);
});

test('at most two new starts, and an airing show is never "finished"', () => {
  const f = fit(2000, riding, planning);
  assert.equal(f.picks.filter(x => x.fresh).length, 2);
  assert.ok(!f.picks.some(x => x.media.id === 2 && x.finishes));
});

test('nothing fits a too-short budget; a movie fits whole or not at all', () => {
  assert.equal(fit(20, riding, planning).picks.length, 0);
  assert.deepEqual(fit(110, [], [{ progress: 0, media: show(5, { format: 'MOVIE', episodes: 1, duration: 110 }) }]).picks.map(x => x.eps), [1]);
});

test('an airing show with no schedule on AniList: aired count unknown, never "all watched" or "all ready"', () => {
  const noSchedule = extra => show(8, { status: 'RELEASING', episodes: null, nextAiringEpisode: null, ...extra });
  const unknown = remaining({ progress: 3, media: noSchedule() });
  assert.deepEqual(unknown, { out: null, left: 0, airing: true, unknown: true, last: false, more: true, minutes: 0, length: 24, estimated: false });
  const counted = remaining({ progress: 3, media: noSchedule({ episodes: 12 }) });
  assert.equal(counted.left, 0, 'a known final count is not a count of episodes out');
  assert.ok(counted.airing && counted.unknown && counted.more, 'still airing, and +1 stays open');
  assert.equal(remaining({ progress: 3, media: noSchedule({ status: 'HIATUS', episodes: 12 }) }).unknown, true, 'on hiatus');
  const reached = remaining({ progress: 12, media: noSchedule({ episodes: 12 }) });
  assert.deepEqual([reached.airing, reached.left, reached.more], [false, 0, false], 'reaching the final count ends it');
  assert.equal(fit(2000, [{ progress: 3, media: noSchedule({ episodes: 12 }) }], []).picks.length, 0, 'no unknown episodes in a time budget');
});

test('a show that has not aired yet is waiting, not finished', () => {
  const r = remaining({ progress: 0, media: show(9, { status: 'NOT_YET_RELEASED', nextAiringEpisode: null }) });
  assert.deepEqual([r.out, r.left, r.airing, r.more], [0, 0, true, false]);
});

test('an airing show with a schedule: what has aired is out, capped at the final count', () => {
  assert.deepEqual(remaining({ progress: 3, media: airing }).out, 5);
  assert.equal(remaining({ progress: 3, media: { ...airing, episodes: 12 } }).left, 2);
  assert.equal(remaining({ progress: 0, media: show(10, { format: 'MOVIE', episodes: null }) }).left, 1, 'a finished movie with no count is one sitting');
});

test('a show on air past its total: every episode out is ready, and it is never the last one', () => {
  const past = extra => show(17, { status: 'RELEASING', nextAiringEpisode: { episode: 15 }, ...extra }); // AniList says 12, 14 are out
  const at = (progress, m = past()) => { const { out, left, airing, last, more } = remaining({ progress, media: m }); return [out, left, airing, last, more]; };
  assert.deepEqual(at(6), [14, 8, true, false, true]);
  assert.deepEqual(at(11), [14, 3, true, false, true]);
  assert.deepEqual(at(12), [14, 2, true, false, true]);
  assert.deepEqual(at(14), [14, 0, true, false, false], 'caught up');
  assert.deepEqual(at(12, past({ status: 'HIATUS' })), [14, 2, true, false, true], 'on a break');
  assert.deepEqual(at(1, past({ format: 'MOVIE', episodes: 2, nextAiringEpisode: { episode: 4 } })), [3, 2, true, false, true], 'a movie in parts');
  for (const status of ['FINISHED', 'CANCELLED']) assert.equal(at(6, past({ status }))[0], 12, `${status}: its total stands`);
  const f = fit(120, [{ progress: 12, media: past() }], []);
  assert.deepEqual(f.picks.map(x => [x.from, x.to, x.finishes]), [[13, 14, false]]);
});

test('a length AniList doesn\'t have: the same guess (24 minutes, 100 for a movie), and the plan says which picks rest on it', () => {
  const noLength = { progress: 11, media: show(11, { duration: null }) }, movie = { progress: 0, media: show(12, { format: 'MOVIE', episodes: 1, duration: null, averageScore: 95 }) };
  const f = fit(180, [noLength, { progress: 10, media: show(3) }], [movie]);
  assert.deepEqual(f.picks.map(x => [x.media.id, x.eps, x.minutes, x.estimated]), [[11, 1, 24, true], [3, 2, 48, false], [12, 1, 100, true]]); // closest to finishing first, then the movie
  assert.equal(f.estimated, 2);
  assert.equal(f.used, 172);
  const known = fit(60, riding, planning);
  assert.equal(known.estimated, 0, 'every length known: nothing estimated');
  assert.ok(known.picks.every(x => !x.estimated));
  assert.deepEqual(fit(5, riding, planning), { picks: [], used: 0, estimated: 0 });
});

test('what is left of a show with no length on AniList: the same guess, and it says the minutes are one', () => {
  const tv = remaining({ progress: 4, media: show(13, { duration: null }) });
  assert.deepEqual([tv.left, tv.length, tv.minutes, tv.estimated], [8, 24, 192, true]);
  const movie = remaining({ progress: 0, media: show(14, { format: 'MOVIE', episodes: 1, duration: null }) });
  assert.deepEqual([movie.left, movie.length, movie.minutes, movie.estimated], [1, 100, 100, true]);
  const known = remaining({ progress: 4, media: show(15, { duration: 45 }) });
  assert.deepEqual([known.length, known.minutes, known.estimated], [45, 360, false], 'AniList\'s length: nothing estimated');
  const done = remaining({ progress: 12, media: show(16, { duration: null }) });
  assert.deepEqual([done.minutes, done.estimated], [0, false], 'nothing left: no minutes to guess');
});

// Home's Next departure (backend/episodes/next-departure.ts): which one show to watch next, with and without a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDeparture } from '../../../web/js/backend/episodes/next-departure.js';
import { fit, fitting, remaining } from '../../../web/js/backend/episodes/fit.js';

// Runs in plain Node: no tests/setup.mjs, so no page address, document or window.
test('runs without the browser stand-ins', () => {
  assert.equal(typeof location, 'undefined');
  assert.equal(typeof document, 'undefined');
});

const show = (id, extra) => ({ id, format: 'TV', status: 'FINISHED', episodes: 12, duration: 24, averageScore: 70, nextAiringEpisode: null, ...extra });
const entry = (id, progress, updatedAt, extra) => ({ progress, updatedAt, media: show(id, extra) });
const ids = list => nextDeparture(list)?.pick?.entry.media.id;

test('the show watched most recently, of those with an episode out you have not seen', () => {
  const list = [entry(1, 3, 100), entry(2, 5, 300), entry(3, 1, 200)];
  const d = nextDeparture(list);
  assert.equal(d.pick.entry, list[1], 'the entry itself, so Mark watched saves the one shown');
  assert.deepEqual({ ...d.pick, entry: undefined }, { entry: undefined, episode: 6, minutes: 24, last: false });
});

test('shows with nothing out to watch never qualify, however recent', () => {
  const caughtUp = entry(1, 5, 900, { status: 'RELEASING', nextAiringEpisode: { episode: 6, airingAt: 1 } }); // 5 out, 5 seen
  const noSchedule = entry(2, 8, 800, { status: 'RELEASING', episodes: null }); // can't tell what is out
  const allSeen = entry(3, 12, 700); // still on Watching, every episode seen
  const notYet = entry(4, 0, 600, { status: 'NOT_YET_RELEASED' });
  const older = entry(5, 2, 10);
  assert.equal(ids([caughtUp, noSchedule, allSeen, notYet, older]), 5);
  assert.equal(nextDeparture([caughtUp, noSchedule, allSeen, notYet]), null, 'nothing to suggest: no card at all');
  assert.equal(nextDeparture([]), null);
});

test('an airing show counts once its next episode has aired', () => {
  const airing = entry(1, 4, 500, { status: 'RELEASING', episodes: 24, nextAiringEpisode: { episode: 7, airingAt: 1 } }); // 6 out
  assert.equal(nextDeparture([airing, entry(2, 1, 100)]).pick.episode, 5);
});

test('with a time: the most recent show whose next episode fits, by the planner\'s rule', () => {
  const long = entry(1, 0, 300, { duration: 45 }), short = entry(2, 3, 200, { duration: 24 }), shorter = entry(3, 3, 100, { duration: 12 });
  assert.equal(nextDeparture([long, short, shorter], 30).pick.entry.media.id, 2, 'the 45-minute episode does not fit');
  assert.equal(nextDeparture([long, short, shorter], 20).pick.entry.media.id, 3);
  assert.equal(nextDeparture([long, short, shorter], 45).pick.entry.media.id, 1, 'exactly the time you have fits');
  assert.equal(nextDeparture([long, short, shorter], 0).pick.entry.media.id, 1, '0 is no time picked');
  const movie = entry(4, 0, 900, { format: 'MOVIE', episodes: 1, duration: 110 });
  assert.equal(nextDeparture([movie, short], 100).pick.entry.media.id, 2, 'a movie fits whole or not at all');
  assert.equal(nextDeparture([movie, short], 120).pick.entry.media.id, 4);
});

test('nothing fits: there is a departure, but no pick', () => {
  assert.deepEqual(nextDeparture([entry(1, 0, 300, { duration: 45 }), entry(2, 3, 200)], 20), { pick: null });
});

test('ties keep the order given (Home passes Ready to watch\'s)', () => {
  assert.equal(ids([entry(1, 1, 300), entry(2, 1, 300), entry(3, 1, 100)]), 1);
  assert.equal(ids([entry(2, 1, 300), entry(1, 1, 300)]), 2);
});

test('a list without updatedAt (an older answer) falls back to the order given, never an error', () => {
  assert.equal(ids([entry(1, 1, undefined), entry(2, 1, undefined), entry(3, 1, null)]), 1);
  assert.equal(ids([entry(1, 1, undefined), entry(2, 1, null), entry(3, 1, 5)]), 3, 'a known time goes before unknown ones');
  assert.equal(ids([entry(1, 1, 'soon'), entry(2, 1, Number.NaN), entry(3, 1, 0)]), 3, 'what is not a time counts as unknown');
  const bare = [{ media: show(7) }, { progress: null, media: show(8) }]; // no progress, no updatedAt
  assert.deepEqual({ ...nextDeparture(bare).pick, entry: undefined }, { entry: undefined, episode: 1, minutes: 24, last: false });
});

test('a missing runtime: no length is shown, and it fits the way the planner counts it', () => {
  const unknown = entry(1, 2, 300, { duration: null });
  const d = nextDeparture([unknown]);
  assert.equal(d.pick.minutes, null, 'never the guessed 24 minutes');
  assert.equal(nextDeparture([unknown], 30).pick.entry, unknown, 'the planner counts an unknown episode as 24 minutes');
  assert.deepEqual(nextDeparture([unknown], 20), { pick: null });
  assert.deepEqual(fit(30, [unknown], []).picks.map(p => p.media.id), [1], 'and the plan below agrees');
  const film = entry(2, 0, 300, { format: 'MOVIE', episodes: 1, duration: null });
  assert.deepEqual(nextDeparture([film], 90), { pick: null }, 'a movie of unknown length counts as 100 minutes');
});

test('Last episode exactly when Ready to watch says "Last episode!", so the two never disagree', () => {
  const cases = [
    entry(1, 11, 1), // 11 of 12 seen: the last one is next
    entry(1, 10, 1),
    entry(1, 0, 1, { format: 'MOVIE', episodes: 1, duration: 110 }), // a movie is one sitting, not a last episode
    entry(1, 10, 1, { status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 12, airingAt: 1 } }), // 11 out
    entry(1, 23, 1, { status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 25, airingAt: 1 } }), // no final count
  ];
  assert.deepEqual(cases.map(e => nextDeparture([e]).pick.last), [true, false, false, false, false]);
  for (const e of cases) assert.equal(nextDeparture([e]).pick.last, remaining(e).last);
});

test('fitting(): how many of the next episodes fit, the one rule the planner and the card share', () => {
  assert.equal(fitting({ format: 'TV', duration: 24 }, 5, 60), 2);
  assert.equal(fitting({ format: 'TV', duration: 24 }, 1, 60), 1, 'never more than are left');
  assert.equal(fitting({ format: 'TV', duration: 24 }, 1, 23), 0);
  assert.equal(fitting({ format: 'MOVIE', duration: 110 }, 1, 109), 0);
  assert.equal(fitting({ format: 'MOVIE', duration: null }, 1, 100), 1);
});

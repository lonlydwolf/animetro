// Rapid rating's side of the list (backend/library/rating.ts): which shows are waiting for a score, in what order,
// and the score save itself. AniList is a stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unscored, saveScore, AccountChanged, finishedOn } from '../../../web/js/backend/library/index.js';
import { RateLimited } from '../../../web/js/backend/integrations/anilist/gql.js';

const asked = [];
function answer(data) {
  globalThis.fetch = async (_, opts) => {
    asked.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
  };
}
const show = (id, extra = {}) => ({ score: 0, updatedAt: 0, completedAt: {}, media: { id, title: { romaji: `Show ${id}` } }, ...extra });

test('finished on: the completion date if AniList has one, else when the entry last changed', () => {
  assert.equal(finishedOn({ completedAt: { year: 2024, month: 3, day: 9 } }).getTime(), new Date(2024, 2, 9).getTime());
  assert.equal(finishedOn({ completedAt: { year: 2024 } }).getTime(), new Date(2024, 0, 1).getTime(), 'year only: January 1st');
  assert.equal(finishedOn({ completedAt: { year: null }, updatedAt: 1700000000 }).getTime(), 1700000000 * 1000);
});

test('unscored: finished shows without a score, once each, most recently finished first, with the score format', async () => {
  answer({
    Viewer: { mediaListOptions: { scoreFormat: 'POINT_5' } },
    list: { lists: [
      { entries: [show(1, { completedAt: { year: 2020 } }), show(2, { score: 8 }), show(3, { completedAt: { year: 2023 } })] },
      { entries: [show(1, { completedAt: { year: 2020 } }), show(4, { updatedAt: 1700000000 })] }, // a custom list repeats 1
    ] },
  });
  const d = await unscored(42);
  assert.equal(d.scoreFormat, 'POINT_5');
  assert.deepEqual(d.shows.map(e => e.media.id), [4, 3, 1], '2 has a score; 4 changed in 2023-11, after 3 finished in 2023-01');
  const q = asked.at(-1);
  assert.deepEqual(q.variables, { u: 42 });
  assert.match(q.query, /status_in:\[COMPLETED,REPEATING\]/);
});

const rider = Object.freeze({ riderId: 101, canWrite: true, account: 't:rider' });
const other = Object.freeze({ riderId: 102, canWrite: true, account: 't:other' });
const loggedOut = undefined;

test("unscored: a kept profile that is not who AniList says you are gives no shows to score", async () => {
  answer({ Viewer: { id: 101 }, list: { lists: [{ entries: [show(1)] }] } });
  await assert.rejects(unscored(102, { identity: () => other }), /wrong AniList account/);
  assert.equal((await unscored(101, { identity: () => rider })).shows.length, 1);
  answer({ Viewer: { mediaListOptions: { scoreFormat: 'POINT_5' } }, list: { lists: [{ entries: [show(1)] }] } });
  await assert.rejects(unscored(101, { identity: () => rider }), /wrong AniList account/, 'nor does an answer that does not say who you are');
});

test('saveScore sends that one score and nothing else', async () => {
  answer({ SaveMediaListEntry: { id: 9, score: 7 } });
  await saveScore(21, 7, rider, { identity: () => rider });
  const q = asked.at(-1);
  assert.match(q.query, /SaveMediaListEntry\(mediaId:\$id,score:\$s\)/);
  assert.doesNotMatch(q.query, /status|progress/);
  assert.deepEqual(q.variables, { id: 21, s: 7 });
});

// A stand-in AniList for saveScore: who is signed in (now), the rate-limit room it waits for, and what it sends.
function stand(now, answers = []) {
  const log = [];
  return {
    log,
    switchTo(who) { now = who; },
    deps: {
      identity: () => now,
      room: async n => { log.push(`room ${n}`); },
      query: async (query, variables, options) => {
        log.push({ variables, options, as: now?.account });
        const a = answers.shift();
        if (a instanceof Error) throw a;
        return a ?? { SaveMediaListEntry: { id: 1, score: variables.s } };
      },
    },
  };
}

test('saveScore sends once, now, as the account it was given as', async () => {
  const s = stand(rider);
  await saveScore(21, 7, rider, s.deps);
  assert.deepEqual(s.log, ['room 1', { variables: { id: 21, s: 7 }, options: { retry: false, reserved: true }, as: 't:rider' }],
    'room booked first; no wait and no resend inside gql(), where nothing would check the account again');
});

test('saveScore sends nothing when the account it was given as is no longer signed in', async () => {
  for (const [given, now, why] of [[rider, other, 'another account'], [rider, loggedOut, 'signed out'], [undefined, rider, 'no identity when it was given'],
    [{ ...rider, canWrite: false }, { ...rider, canWrite: false }, 'a username only']]) {
    const s = stand(now);
    await assert.rejects(saveScore(21, 7, given, s.deps), AccountChanged, why);
    assert.deepEqual(s.log.filter(x => typeof x !== 'string'), [], why);
  }
});

test('saveScore checks the account again after waiting for rate-limit room', async () => {
  const s = stand(rider);
  s.deps.room = async () => { s.switchTo(other); }; // another tab signs in while this waits
  await assert.rejects(saveScore(21, 7, rider, s.deps), AccountChanged);
  assert.deepEqual(s.log, [], 'nothing went out as the other account');
});

test('saveScore waits for room again after a 429 and checks the account before resending', async () => {
  const s = stand(rider, [new RateLimited()]);
  const room = s.deps.room;
  let waits = 0;
  s.deps.room = async n => { await room(n); if (++waits === 2) s.switchTo(loggedOut); }; // signed out during the pause
  await assert.rejects(saveScore(21, 7, rider, s.deps), AccountChanged);
  assert.deepEqual(s.log.map(x => (typeof x === 'string' ? x : x.as)), ['room 1', 't:rider', 'room 1'], 'refused once as the rider, never resent');
});

test('saveScore resends after a 429 when the account is still the same, and gives up after three resends', async () => {
  const ok = stand(rider, [new RateLimited()]);
  await saveScore(21, 7, rider, ok.deps);
  assert.deepEqual(ok.log.filter(x => typeof x !== 'string').map(x => x.as), ['t:rider', 't:rider']);
  const busy = stand(rider, Array.from({ length: 9 }, () => new RateLimited()));
  await assert.rejects(saveScore(21, 7, rider, busy.deps), RateLimited);
  assert.equal(busy.log.filter(x => typeof x !== 'string').length, 4, 'once and three resends, as gql() would');
});

test('saveScore passes any other error on without resending it', async () => {
  const s = stand(rider, [new Error('Internal Server Error')]);
  await assert.rejects(saveScore(21, 7, rider, s.deps), /Internal Server Error/);
  assert.equal(s.log.filter(x => typeof x !== 'string').length, 1);
});

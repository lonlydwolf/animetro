// The automatic check is one request, even when AniList turns it away (429): through the real gql() and rate limit,
// counting what reaches AniList. Check list, asked for, still waits out the pause and asks again as before.
// Its own file: a 429 pauses every request of the module for the rest of the run.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchUnconfirmed, checkUnconfirmed, unconfirmedStore } from '../../../web/js/backend/library/index.js';
import { SETTLE, FLIGHT, KEEP } from '../../../web/js/backend/library/unconfirmed-rules.js';

const A = { riderId: 101, canWrite: true, account: 't:a' };
const B = { riderId: 102, canWrite: true, account: 't:b' };

test('one automatic check per change, even turned away with a 429: never resent, across reloads, tabs and logins', async () => {
  localStorage.setItem('animetro.token', 'tok-a');
  const sent = []; // every request that reached AniList
  let busy = true;
  globalThis.fetch = async (_, opts) => {
    const { variables } = JSON.parse(opts.body);
    sent.push({ ids: variables.ids, busy });
    if (busy) return new Response('{"errors":[{"message":"Too Many Requests.","status":429}],"data":null}', { status: 429, headers: { 'Retry-After': '1' } });
    return new Response(JSON.stringify({ data: { Viewer: { id: 101 }, p0: { mediaList: [{ mediaId: 7, status: 'PLANNING', progress: 0, score: 0 }] } } }), { headers: { 'X-RateLimit-Remaining': '80' } });
  };
  let t = Date.now();
  const timers = [];
  const timer = { set: (fn, ms) => { const x = { fn, at: t + ms }; timers.push(x); return x; }, clear: x => { timers.splice(timers.indexOf(x) >>> 0, 1); } };
  const run = async ms => { // the stand-in clock, running the watcher's timers (gql's own pause waits for real)
    const end = t + ms;
    for (;;) {
      await new Promise(r => setTimeout(r, 20));
      const next = timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers.splice(timers.indexOf(next), 1);
      t = Math.max(t, next.at);
      next.fn();
    }
    t = end;
    await new Promise(r => setTimeout(r, 50));
  };
  let who = A;
  const page = () => {
    const changes = unconfirmedStore({ storage: () => localStorage, now: () => t, locks: null });
    const lock = { request: (_, cb) => Promise.resolve().then(cb) }; // each stand-in page is the checking one in turn
    return { changes, stop: watchUnconfirmed({ changes, identity: () => who, ready: async () => {}, locks: lock, now: () => t, timer }) };
  };
  const first = page();
  first.changes.sending(A, [{ media: 7, sent: { status: 'PLANNING' }, before: null }]).settle(7, 'unconfirmed');
  await run(SETTLE);
  assert.deepEqual(sent, [{ ids: [7], busy: true }], 'one request, turned away, and not sent again');
  assert.equal(first.changes.list(A).length, 1, 'still open: a 429 says nothing about the save');
  await new Promise(r => setTimeout(r, 1200)); // the pause gql() took from the 429 runs out
  await run(FLIGHT);
  first.stop();
  assert.equal(sent.length, 1);

  busy = false;
  const reload = page(), tab = page(); // the page reloads; another tab opens
  await run(KEEP / 2);
  assert.equal(sent.length, 1, 'no second automatic check after a reload or in another tab');
  who = B; // another account signs in, then A again
  await run(SETTLE * 3);
  who = { ...A, account: 't:a2' };
  await run(SETTLE * 3);
  assert.equal(sent.length, 1, 'nor for another account, or A logging in again');
  reload.stop(); tab.stop();

  // Check list, asked for: as before, a 429 is waited out and asked again
  busy = true;
  const asked = checkUnconfirmed({ changes: unconfirmedStore({ storage: () => localStorage, now: () => t, locks: null }), identity: () => who });
  await new Promise(r => setTimeout(r, 200));
  busy = false;
  const r = await asked;
  assert.equal(sent.length, 3, 'turned away once, then answered');
  assert.deepEqual(r.settled.map(s => s.outcome), ['saved']);
});

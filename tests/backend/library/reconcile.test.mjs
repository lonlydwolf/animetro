// The one automatic check each unconfirmed change gets: done by one tab at a time, batched, after the page's own reads
// had their chance, never twice for a change across tabs and restarts, and never as another account. Check list on
// demand. Tabs are stand-in watchers sharing one storage, one Web Locks and one clock; the lookups are counted.
import '../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { watchUnconfirmed, checkUnconfirmed, unconfirmedStore, checkList, BATCH as BATCH_SIZE } from '../../../web/js/backend/library/index.js';
import { SETTLE, FLIGHT, KEEP } from '../../../web/js/backend/library/unconfirmed-rules.js';

const A = { riderId: 101, canWrite: true, account: 't:a' };
const A2 = { riderId: 101, canWrite: true, account: 't:a2' }; // logged in again as A
const B = { riderId: 102, canWrite: true, account: 't:b' };
const T0 = Date.UTC(2026, 4, 12, 10);

// One browser: its storage, its clock (timers run only when the test moves it), Web Locks, and AniList's list.
function browser({ list = new Map(), locks = true } = {}) {
  const b = { t: T0, timers: [], asked: [], list, offline: false, who: A, flights: null };
  const held = new Map(); // lock name -> queue of waiting grants
  b.locks = locks ? {
    request(name, cb) {
      return new Promise(done => {
        const q = held.get(name) ?? [];
        held.set(name, q);
        const run = () => Promise.resolve().then(cb).finally(() => { q.shift(); q[0]?.(); done(); });
        q.push(run);
        if (q.length === 1) run();
      });
    },
  } : null;
  b.timer = { set: (fn, ms) => { const x = { fn, at: b.t + ms }; b.timers.push(x); return x; }, clear: x => { b.timers = b.timers.filter(y => y !== x); } };
  // every tab hears what another one stores (a browser's storage events)
  b.heard = new Set();
  b.store = () => {
    const s = unconfirmedStore({ storage: () => localStorage, now: () => b.t, locks: b.flights });
    s.on({ changed: () => { for (const f of b.heard) f(); } });
    return s;
  };
  // AniList's side of a fresh, account-checked lookup: counted, and asked as whoever is signed in now
  b.lookup = async (user, ids) => {
    b.asked.push({ as: user.id, ids: [...ids] });
    if (b.offline) return null;
    return new Map(ids.filter(id => b.list.has(id)).map(id => [id, b.list.get(id)]));
  };
  b.tab = (changes = b.store()) => {
    const deps = { changes, identity: () => b.who, ready: async () => {}, locks: b.locks, now: () => b.t, timer: b.timer, listen: fn => { b.heard.add(fn); return () => b.heard.delete(fn); },
      check: (ids, d) => checkList(ids, { ...d, lookup: b.lookup, room: async () => {} }) };
    return { changes, deps, stop: watchUnconfirmed(deps) };
  };
  // moves the clock, running each timer as it comes due, and lets what it started finish
  b.wait = async ms => {
    const end = b.t + ms;
    for (;;) {
      await flush();
      const next = b.timers.filter(x => x.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!next) break;
      b.t = Math.max(b.t, next.at);
      b.timers = b.timers.filter(x => x !== next);
      next.fn();
    }
    b.t = end;
    await flush();
  };
  return b;
}
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const lost = (changes, who, ...media) => { const f = changes.sending(who, media.map(m => ({ media: m, sent: { status: 'PLANNING' }, before: null }))); for (const m of media) f.settle(m, 'unconfirmed'); };
const planning = id => [id, { mediaId: id, status: 'PLANNING', progress: 0 }];
beforeEach(() => { for (let i = localStorage.length; i--;) if (localStorage.key(i)?.startsWith('animetro.unconfirmed')) localStorage.removeItem(localStorage.key(i)); });

test('one automatic check, SETTLE after the save was over, for every change due then, in one request', async () => {
  const b = browser({ list: new Map([planning(1)]) });
  const t = b.tab();
  lost(t.changes, A, 1, 2, 3);
  await b.wait(SETTLE - 1);
  assert.deepEqual(b.asked, [], 'the page\'s own reads go first');
  await b.wait(1);
  assert.deepEqual(b.asked, [{ as: 101, ids: [1, 2, 3] }]);
  assert.deepEqual(t.changes.list(A), [], '1 saved; 2 and 3 not saved: all settled');
  await b.wait(KEEP);
  assert.equal(b.asked.length, 1);
  t.stop();
});

test('a change a page\'s own read settles first gets no check of its own', async () => {
  const b = browser({ list: new Map([planning(1)]) });
  const t = b.tab();
  lost(t.changes, A, 1);
  await b.wait(1000);
  await checkList([1], { identity: () => A, lookup: b.lookup, room: async () => {}, changes: t.changes, now: () => b.t }); // Check list, say
  await b.wait(KEEP);
  assert.deepEqual(b.asked, [{ as: 101, ids: [1] }]);
  t.stop();
});

test('a check AniList doesn\'t answer leaves the change open, and spends its one try: never again, here or after a restart', async () => {
  const b = browser();
  const t = b.tab();
  lost(t.changes, A, 4);
  b.offline = true;
  await b.wait(SETTLE);
  assert.equal(b.asked.length, 1);
  assert.equal(t.changes.list(A).length, 1, 'still unconfirmed: no answer is not an answer');
  b.offline = false;
  await b.wait(60 * 60_000);
  t.stop();
  const restarted = b.tab(); // the app starts again
  await b.wait(60 * 60_000);
  assert.equal(b.asked.length, 1);
  // what is left: a fresh read, or Check list, which spends nothing
  const r = await checkUnconfirmed({ ...restarted.deps });
  assert.deepEqual([r.read, r.settled.map(s => s.outcome)], [true, ['not-saved']]);
  assert.equal(b.asked.length, 2);
  restarted.stop();
});

test('several tabs: only one checks; when it closes, the next one takes over and checks only what was never checked', async () => {
  const b = browser();
  const one = b.tab(), two = b.tab(), three = b.tab();
  lost(one.changes, A, 1);
  lost(two.changes, A, 2);
  await b.wait(SETTLE);
  assert.deepEqual(b.asked, [{ as: 101, ids: [1, 2] }]);
  b.offline = true;
  lost(three.changes, A, 3);
  await b.wait(SETTLE); // the first tab checks 3 as well (no answer)
  one.stop(); // it closes
  lost(two.changes, A, 5);
  b.offline = false;
  await b.wait(SETTLE);
  assert.deepEqual(b.asked, [{ as: 101, ids: [1, 2] }, { as: 101, ids: [3] }, { as: 101, ids: [5] }]);
  assert.deepEqual(two.changes.list(A).map(c => c.media), [3], '3 had its check; it waits for a read or Check list');
  two.stop(); three.stop();
});

test('a save still on its way is not checked; once its page is gone, it is checked FLIGHT after it went out', async () => {
  const b = browser();
  const t = b.tab();
  const sender = b.store();
  sender.sending(A, [{ media: 6, sent: { status: 'PLANNING' }, before: null }]); // its page never hears back
  await b.wait(FLIGHT + SETTLE - 1);
  assert.deepEqual(b.asked, []);
  await b.wait(1);
  assert.deepEqual(b.asked, [{ as: 101, ids: [6] }]);
  t.stop();
});

test('this page\'s own save still on its way after FLIGHT is not checked, nor tried again and again; its answer wakes the check', async () => {
  const b = browser();
  const t = b.tab();
  const f = t.changes.sending(A, [{ media: 6, sent: { score: 9 }, before: { score: 0 } }]); // a score that hangs
  await b.wait(FLIGHT + SETTLE + 60_000);
  assert.deepEqual(b.asked, []);
  assert.equal(b.timers.length, 0, 'nothing scheduled while it is on its way');
  f.settle(6, 'unconfirmed'); // its answer, lost
  await b.wait(SETTLE);
  assert.deepEqual(b.asked, [{ as: 101, ids: [6] }]);
  t.stop();
});

test('another page\'s save still on its way after FLIGHT is not checked; once that page closes, it is, once', async () => {
  const b = browser();
  const held = new Set();
  b.flights = { request: (name, cb) => { held.add(name); return Promise.resolve().then(cb).finally(() => held.delete(name)); }, query: async () => ({ held: [...held].map(name => ({ name })) }) };
  const t = b.tab();
  b.store().sending(A, [{ media: 6, sent: { score: 9 }, before: { score: 0 } }]); // another tab's score, hanging
  await b.wait(FLIGHT + SETTLE + 60_000);
  assert.deepEqual(b.asked, []);
  assert.ok(b.timers.every(x => x.at - b.t >= 0) && b.timers.length === 1, 'only a look every SETTLE, no request');
  held.clear(); // that tab closes
  await b.wait(SETTLE);
  assert.deepEqual(b.asked, [{ as: 101, ids: [6] }]);
  await b.wait(KEEP);
  assert.equal(b.asked.length, 1);
  t.stop();
});

test(`at most ${BATCH_SIZE} shows a request; more wait for the next one`, async () => {
  const b = browser();
  const t = b.tab();
  lost(t.changes, A, ...Array.from({ length: BATCH_SIZE + 10 }, (_, i) => 1000 + i));
  await b.wait(SETTLE);
  assert.deepEqual(b.asked.map(a => a.ids.length), [BATCH_SIZE, 10]);
  t.stop();
});

test('only the signed-in account\'s changes, asked as that account; another account\'s wait for it to come back', async () => {
  const b = browser();
  const t = b.tab();
  lost(t.changes, A, 1);
  b.who = B;
  lost(t.changes, B, 2);
  await b.wait(SETTLE * 3);
  assert.deepEqual(b.asked, [{ as: 102, ids: [2] }]);
  b.who = A2; // A logs in again: their change is theirs again, and had no check yet
  lost(t.changes, A2, 3); // (a page starts over on a new login; here, a new change wakes the watcher)
  await b.wait(SETTLE);
  assert.deepEqual(b.asked.slice(1), [{ as: 101, ids: [1] }, { as: 101, ids: [3] }], '1 was due already; 3 when its turn came');
  t.stop();
});

test('the account changing while the check waits its turn: nothing is asked, and nothing is spent', async () => {
  const b = browser();
  const t = b.tab();
  lost(t.changes, A, 1);
  let room;
  const blocked = new Promise(r => { room = r; });
  t.stop();
  const deps = { ...t.deps, check: (ids, d) => checkList(ids, { ...d, lookup: b.lookup, room: () => blocked }) };
  const stop = watchUnconfirmed(deps);
  await b.wait(SETTLE);
  b.who = B; // signs in elsewhere while the check waits for rate-limit room
  room();
  await b.wait(1);
  assert.deepEqual(b.asked, []);
  assert.equal(t.changes.list(A)[0].auto, undefined, 'its check is still to come');
  stop();
});

test('without Web Locks, no automatic checks at all; Check list still works', async () => {
  const b = browser({ locks: false });
  const t = b.tab();
  lost(t.changes, A, 1);
  await b.wait(KEEP - 1);
  assert.deepEqual(b.asked, []);
  const r = await checkUnconfirmed(t.deps);
  assert.deepEqual(r.settled.map(s => s.outcome), ['not-saved']);
  t.stop();
});

test('Check list for every unconfirmed change: as the signed-in account, in batches; nothing for someone without a login', async () => {
  const b = browser({ list: new Map([planning(1)]) });
  const t = b.tab();
  t.stop();
  lost(t.changes, A, ...Array.from({ length: BATCH_SIZE + 1 }, (_, i) => 1 + i));
  await b.wait(FLIGHT);
  const r = await checkUnconfirmed(t.deps);
  assert.deepEqual(b.asked.map(a => a.ids.length), [BATCH_SIZE, 1]);
  assert.deepEqual([r.read, r.settled.length], [true, BATCH_SIZE + 1]);
  b.who = { riderId: 101, canWrite: false, account: 'u:test_rider' };
  lost(t.changes, A, 2);
  assert.deepEqual(await checkUnconfirmed(t.deps), { settled: [], read: false });
  assert.equal(b.asked.length, 2);
});

test('Check list for all of them: a batch AniList doesn\'t answer keeps its changes open, and the rest are settled', async () => {
  const all = Array.from({ length: BATCH_SIZE + 1 }, (_, i) => 1 + i), b = browser({ list: new Map(all.map(planning)) }), t = b.tab();
  t.stop();
  lost(t.changes, A, ...all);
  const lookup = b.lookup;
  b.lookup = async (user, ids) => { const r = await lookup(user, ids); return ids.length === BATCH_SIZE ? null : r; };
  const r = await checkUnconfirmed(t.deps);
  assert.deepEqual([r.read, r.settled.map(s => s.outcome)], [false, ['saved']]);
  assert.equal(t.changes.list(A).length, BATCH_SIZE);
  assert.equal(b.asked.length, 2, 'asked once each');
});

test('Check list for all of them stops when another account signs in between two lookups: nothing is asked as it', async () => {
  const b = browser(), t = b.tab();
  t.stop();
  lost(t.changes, A, ...Array.from({ length: BATCH_SIZE + 1 }, (_, i) => 1 + i));
  const check = async (ids, d) => { const r = await t.deps.check(ids, d); b.who = B; return r; };
  assert.deepEqual(await checkUnconfirmed({ ...t.deps, check }).then(r => [r.read, r.accountChanged]), [false, true]);
  assert.deepEqual(b.asked.map(a => a.as), [101]);
});

test('Check list for all of them leaves out a save still on its way, and asks nothing if that is all there is', async () => {
  const b = browser(), t = b.tab();
  t.stop();
  t.changes.sending(A, [{ media: 9, sent: { status: 'PLANNING' }, before: null }]);
  assert.deepEqual(await checkUnconfirmed(t.deps), { settled: [], read: true });
  assert.equal(b.asked.length, 0);
  lost(t.changes, A, 1);
  await checkUnconfirmed(t.deps);
  assert.deepEqual(b.asked.map(a => a.ids), [[1]]);
});

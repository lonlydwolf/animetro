// What a screen shows about unconfirmed changes (backend/library/pending.ts): which are open, which are still on their way,
// and when to look again; and what the shows are called, asked together. No request is made to keep any of it current.
import '../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { pendingChanges, openChanges, watchPending, showNames, unconfirmedStore, KEEP } from '../../../web/js/backend/library/index.js';
import { FLIGHT, SETTLE } from '../../../web/js/backend/library/unconfirmed-rules.js';

const T0 = Date.UTC(2026, 4, 12, 10);
const A = { riderId: 101, canWrite: true, account: 't:a' }, B = { riderId: 102, canWrite: true, account: 't:b' };
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const plus = media => ({ media, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } });
// one browser: its clock and timers, the Web Locks its tabs hold, and who is signed in
function browser() {
  const b = { t: T0, who: A, held: [], timers: [], looks: 0 };
  const locks = { request: (name, cb) => { b.held.push(name); return Promise.resolve(cb()).then(() => { b.held = b.held.filter(x => x !== name); }); }, query: async () => { b.looks++; return { held: b.held.map(name => ({ name })) }; } };
  b.tab = () => unconfirmedStore({ storage: () => localStorage, now: () => b.t, locks });
  b.deps = changes => ({ changes, identity: () => b.who, now: () => b.t, listen: fn => { b.stored = fn; return () => { b.stored = undefined; }; },
    timer: { set: (fn, ms) => { const x = { fn, at: b.t + ms }; b.timers.push(x); return x; }, clear: x => { b.timers = b.timers.filter(y => y !== x); } } });
  b.wait = async ms => { b.t += ms; for (const x of b.timers.filter(x => x.at <= b.t)) { b.timers = b.timers.filter(y => y !== x); x.fn(); } await flush(); };
  return b;
}
beforeEach(() => { for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))) localStorage.removeItem(k); });

test('a change is open once its request is over; one on its way isn\'t; one whose page closed is, after FLIGHT', async () => {
  const b = browser(), here = b.tab(), there = b.tab(), stages = async () => { await here.refresh(); return pendingChanges(b.deps(here)).map(p => [p.change.media, p.stage]).sort((x, y) => x[0] - y[0]); };
  here.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  here.sending(A, [plus(2)]);
  there.sending(A, [plus(3)]);
  b.t += 5000;
  assert.deepEqual(await stages(), [[1, 'open'], [2, 'sending'], [3, 'sending']]);
  b.held = []; // the other tab closes before its answer
  assert.deepEqual(await stages(), [[1, 'open'], [2, 'sending'], [3, 'early']]);
  b.t = T0 + FLIGHT;
  assert.deepEqual(await stages(), [[1, 'open'], [2, 'sending'], [3, 'open']]);
  b.who = B;
  assert.deepEqual(await stages(), [], 'never another account\'s');
  b.who = { ...A, canWrite: false };
  assert.deepEqual(await stages(), [], 'nor for a username');
});

test('openChanges: a show\'s latest open change of status or progress, not its score', () => {
  const b = browser(), t = b.tab(), d = b.deps(t);
  t.sending(A, [{ media: 1, sent: { score: 8 }, before: { score: 0 } }]).settle(1, 'unconfirmed');
  assert.equal(openChanges(d).size, 0);
  t.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  b.t++;
  t.sending(A, [{ media: 1, sent: { status: 'PAUSED' }, before: { status: 'CURRENT', progress: 4 } }]).settle(1, 'unconfirmed');
  assert.deepEqual([...openChanges(d)].map(([id, c]) => [id, c.sent]), [[1, { status: 'PAUSED' }]]);
});

test('watchPending: told when a change comes, can be checked, is settled in another tab, or is forgotten; then it rests', async () => {
  const b = browser(), here = b.tab(), there = b.tab(), seen = [];
  const stop = watchPending(() => seen.push(pendingChanges(b.deps(here)).map(p => p.stage).join()), b.deps(here));
  await flush();
  assert.deepEqual([seen, b.timers.length], [[''], 0], 'nothing kept: nothing to wait for');
  there.sending(A, [plus(1)]);
  await flush();
  b.stored(); // the storage event
  await flush();
  assert.equal(seen.at(-1), 'sending');
  b.held = []; // that tab closes, which tells nobody
  await b.wait(SETTLE);
  assert.equal(seen.at(-1), 'early');
  await b.wait(FLIGHT);
  assert.equal(seen.at(-1), 'open');
  const looks = b.looks;
  await b.wait(KEEP / 2);
  assert.equal(b.looks, looks, 'an open change is waited out, not looked at again and again');
  await b.wait(KEEP / 2);
  assert.equal(seen.at(-1), '');
  assert.equal(b.timers.length, 0);
  stop();
  const n = seen.length;
  here.sending(A, [plus(2)]);
  await flush();
  assert.equal(seen.length, n);
});

test('showNames: the names this tab lacks, 50 at most in each public request; never waited for or sent again', async () => {
  const asked = [];
  let status = 200;
  globalThis.fetch = async (_, o) => {
    const { variables: v } = JSON.parse(o.body);
    asked.push([v.ids, o.headers.Authorization]);
    if (status !== 200) return new Response('{}', { status, headers: { 'Retry-After': '30' } });
    return new Response(JSON.stringify({ data: { Page: { media: v.ids.filter(id => id !== 2).map(id => ({ id, title: { english: `Show ${id}` }, isAdult: false })) } } }));
  };
  localStorage.setItem('animetro.token', 'secret');
  assert.deepEqual([...(await showNames([3, 1, 2, 3])).keys()], [3, 1], 'one AniList has no name for is left out');
  assert.deepEqual(asked, [[[3, 1, 2], undefined]], 'one request, without the login');
  assert.deepEqual([...(await showNames([1, 3])).keys()], [1, 3]);
  assert.equal(asked.length, 1, 'names the tab has are not asked for');
  await showNames([1, ...Array.from({ length: 60 }, (_, i) => i + 10)]);
  assert.deepEqual(asked.slice(1).map(a => a[0].length), [50, 10]);
  assert.equal((await showNames([])).size, 0);
  status = 500;
  assert.equal((await showNames([999])).size, 0);
  assert.equal(asked.length, 4, 'a failed one is not sent again');
  status = 429;
  assert.equal((await showNames([999, 1])).size, 1, 'rate-limited: it has what it had');
  assert.equal(asked.length, 5, 'and is not sent again');
  await showNames([999]);
  assert.equal(asked.length, 5, 'nor sent at all while AniList asks for a pause');
  localStorage.removeItem('animetro.token');
});

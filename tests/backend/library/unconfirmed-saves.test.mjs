// Every list save is written down before it goes out and crossed off when AniList answers; one whose answer is lost
// stays, for its account, until a fresh read as that account says what it did. Nothing is ever sent again for it.
// AniList is a stand-in fetch behind the real gql(), so a lost answer is the page's real experience of one.
import '../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { saveChecked, addToPlanning, checkList, listedStatus, saveScore, unscored, NotConfirmed, unconfirmedStore } from '../../../web/js/backend/library/index.js';
import { session } from '../../../web/js/backend/account/session.js';
import { gql, RateLimited } from '../../../web/js/backend/integrations/anilist/gql.js';
import { planReport, afterPlan } from '../../../web/js/frontend/library/plan.js';

const A = { riderId: 101, canWrite: true, account: 't:a' };
const B = { riderId: 102, canWrite: true, account: 't:b' };

// AniList for one rider: their entries (Map mediaId -> entry), who the token belongs to, and what goes wrong next.
// Counts every read and write that reached it; `writes` are the saves it made, answered or not.
function aniList({ viewer = 101, list = new Map() } = {}) {
  const s = { viewer, list, reads: 0, writes: [], next: [] };
  const ok = data => new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
  globalThis.fetch = async (_, opts) => {
    const { query, variables } = JSON.parse(opts.body);
    const trouble = s.next.shift();
    if (trouble === 'unreachable') throw new TypeError('Failed to fetch'); // never got there
    if (trouble?.status) return new Response(JSON.stringify({ data: null, errors: trouble.errors ?? [{ message: trouble.message, status: trouble.status }] }), { status: trouble.status });
    if (/^\s*mutation/.test(query)) {
      const answer = {};
      if (variables.id != null) { // a score
        const e = s.list.get(variables.id);
        s.list.set(variables.id, { ...e, mediaId: variables.id, score: variables.s });
        s.writes.push({ mediaId: variables.id, score: variables.s });
        answer.SaveMediaListEntry = { id: 1, score: trouble === 'no echo' ? null : variables.s };
      } else {
        for (const [, alias, id, rest] of query.matchAll(/(m\d+): SaveMediaListEntry\(mediaId:(\d+)([^)]*)\)/g)) {
          if (trouble?.skip?.includes(+id)) { answer[alias] = null; continue; }
          const status = rest.match(/status:(\w+)/)?.[1], progress = rest.match(/progress:(\d+)/)?.[1];
          const e = { mediaId: +id, status: 'CURRENT', progress: 0, score: 0, ...s.list.get(+id), ...(status && { status }), ...(progress && { progress: +progress }) };
          s.list.set(+id, e);
          s.writes.push({ mediaId: +id, ...(status && { status }), ...(progress && { progress: +progress }) });
          answer[alias] = e;
        }
      }
      if (trouble === 'lose') return { status: 200, headers: new Headers({ 'X-RateLimit-Remaining': '80' }), json: () => Promise.reject(new TypeError('network error')) };
      if (trouble?.skip) return new Response(JSON.stringify({ data: answer, errors: [{ message: 'Internal Server Error', status: 500 }] }));
      return ok(answer);
    }
    s.reads++;
    if (trouble === 'lose') return { status: 200, headers: new Headers(), json: () => Promise.reject(new TypeError('network error')) };
    if (/MediaListCollection/.test(query)) {
      const entries = [...s.list.values()].filter(e => e.status === 'COMPLETED').map(e => ({ score: e.score, updatedAt: 1, completedAt: {}, media: { id: e.mediaId, title: {} } }));
      return ok({ Viewer: { id: s.viewer, mediaListOptions: { scoreFormat: 'POINT_10' } }, list: { lists: [{ entries }] } });
    }
    return ok({ Viewer: { id: s.viewer }, p0: { mediaList: variables.ids.filter(id => s.list.has(id)).map(id => s.list.get(id)) } });
  };
  return s;
}
let clock = 0;
const store = () => unconfirmedStore({ storage: () => localStorage, now: () => Date.now() + clock, locks: null });
const watching = (id, progress) => [id, { mediaId: id, status: 'CURRENT', progress, score: 0 }];
const as = who => ({ identity: () => who, room: async () => {} });
beforeEach(() => { localStorage.setItem('animetro.token', 'tok-a'); for (let i = localStorage.length; i--;) if (localStorage.key(i)?.startsWith('animetro.unconfirmed')) localStorage.removeItem(localStorage.key(i)); });

test('a +1 whose answer is lost is kept; the next +1\'s own fresh check settles it, and nothing is sent again', async () => {
  const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store();
  al.next.push(undefined, 'lose'); // the check answers; the save is made, then its answer is cut off
  const first = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }], { ...as(A), changes });
  assert.deepEqual(first.unconfirmed, [1]);
  assert.deepEqual(changes.list(A).map(c => [c.media, c.sent, c.before]), [[1, { progress: 5 }, { status: 'CURRENT', progress: 4, score: 0 }]]);
  // the page still shows episode 4 and the rider clicks +1 again: the fresh check finds 5, which also settles the first
  const again = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }], { ...as(A), changes });
  assert.deepEqual([...again.changed.keys()], [1]);
  assert.deepEqual(changes.list(A), []);
  assert.deepEqual({ reads: al.reads, writes: al.writes }, { reads: 2, writes: [{ mediaId: 1, progress: 5 }] }, 'two checks, one save, no resend');
});

test('+ Planning that never reached AniList: Check list finds it absent, says so, and sends nothing', async () => {
  const al = aniList(), changes = store();
  al.next.push(undefined, 'unreachable');
  const r = await addToPlanning([7], { ...as(A), changes });
  assert.deepEqual(r.unconfirmed, [7], "the page can't tell it never got there");
  const c = await checkList([7], { ...as(A), changes });
  assert.deepEqual(c.settled.map(s => [s.change.media, s.outcome, s.now]), [[7, 'not-saved', null]]);
  assert.deepEqual(changes.list(A), []);
  assert.deepEqual({ reads: al.reads, writes: al.writes.length }, { reads: 2, writes: 0 });
});

test('a batch AniList partly saved: what it confirmed is crossed off, the rest is kept as unconfirmed', async () => {
  const al = aniList(), changes = store();
  al.next.push(undefined, { skip: [9] });
  const r = await addToPlanning([8, 9], { ...as(A), changes });
  assert.deepEqual([[...r.saved.keys()], r.unconfirmed], [[8], [9]]);
  assert.deepEqual(changes.list(A).map(c => c.media), [9]);
  assert.equal(al.writes.length, 1);
});

test('AniList refusing a save (every error a 4xx) is not saved: nothing is kept, and the page is told it was refused', async () => {
  const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store();
  al.next.push(undefined, { status: 400, message: 'validation' });
  const r = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }], { ...as(A), changes });
  assert.deepEqual([r.refused, r.unconfirmed, r.error?.message], [[1], [], 'validation']);
  assert.deepEqual(changes.list(A), []);
  al.next.push(undefined, { status: 500, message: 'Internal Server Error' }); // a 5xx may come after the save ran
  const s = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }], { ...as(A), changes });
  assert.deepEqual([s.refused, s.unconfirmed], [[], [1]]);
  assert.equal(changes.list(A).length, 1);
});

test('+ Planning AniList refuses says so and why, and the show can be added again (it is not uncertain)', async () => {
  const al = aniList(), changes = store();
  al.next.push(undefined, { status: 400, message: 'Validation failed.' });
  const r = await addToPlanning([7], { ...as(A), changes });
  assert.equal(planReport(r, 1), "AniList didn't add it: Validation failed.");
  const view = { list: new Map(), uncertain: new Set() };
  afterPlan(view, r);
  assert.deepEqual([view.list.size, view.uncertain.size], [0, 0]);
  al.next.push(undefined, { status: 400, errors: [{ message: 'Validation failed.', status: 400 }] });
  const two = await addToPlanning([7, 8], { ...as(A), changes });
  assert.equal(planReport(two, 2), "AniList didn't add the 2: Validation failed.");
  assert.deepEqual(changes.list(A), []);
  assert.equal(al.writes.length, 0);
});

test('a save gql() refuses to send because the login changed in another tab: never sent, nothing kept', async () => {
  aniList({ list: new Map([watching(1, 4)]) });
  const changes = store();
  const reload = location.reload;
  location.reload = () => {};
  session.madeFor = 't:someone-else'; // the page was built for another login than the one stored now
  try {
    const r = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }], { ...as(A), changes });
    assert.equal(r.accountChanged, true);
    assert.deepEqual([r.unknown, r.unconfirmed], [[1], []]);
    assert.deepEqual(changes.list(A), []);
  } finally { session.madeFor = undefined; location.reload = reload; }
});

test('another account signing in while the check is out: its answer settles nothing and nothing is sent', async () => {
  const al = aniList({ list: new Map([watching(1, 5)]) }), changes = store();
  // A has a +1 kept from before; the check below would show it saved, but B signs in while it is out
  changes.sending(A, [{ media: 1, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } }]).settle(1, 'unconfirmed');
  let now = A;
  const lookup = async (...args) => { const r = await listedStatus(...args); now = B; return r; };
  const r = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 5 }, change: { progress: 6 } }], { identity: () => now, room: async () => {}, lookup, changes });
  assert.equal(r.accountChanged, true);
  assert.equal(changes.list(A).length, 1, 'still open for A');
  assert.deepEqual(changes.list(B), []);
  assert.deepEqual(al.writes, []);
});

test('a lookup that left before a lost save ended settles nothing, even when it answers after', async () => {
  const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store();
  // A read leaves now; while it is out, a save's answer is lost (its change ends after the read left)
  let release;
  const held = new Promise(r => { release = r; });
  const lookup = async (u, ids, q, o) => { const out = await listedStatus(u, ids, q, o); await held; return out; };
  const reading = checkList([1], { ...as(A), changes, lookup });
  await new Promise(r => setTimeout(r, 5)); // the read has left
  changes.sending(A, [{ media: 1, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } }]).settle(1, 'unconfirmed');
  release();
  const r = await reading;
  assert.deepEqual(r.settled, []);
  assert.equal(changes.list(A).length, 1);
  assert.equal(al.reads, 1);
});

test('a check says which changes another read settled while it was on its way; not those settled before it was asked', async () => {
  const al = aniList({ list: new Map([watching(1, 5), watching(2, 5)]) }), changes = store();
  for (const id of [1, 2]) changes.sending(A, [{ media: id, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } }]).settle(id, 'unconfirmed');
  await new Promise(r => setTimeout(r, 5));
  let release;
  const held = new Promise(r => { release = r; });
  const slow = async (u, ids, q, o) => { const out = await listedStatus(u, ids, q, o); await held; return out; };
  const reading = checkList([1, 2], { ...as(A), changes, lookup: slow });
  await new Promise(r => setTimeout(r, 5)); // the read has left
  changes.observe(A.riderId, Date.now(), new Map([[1, { status: 'PAUSED', progress: 2, score: 0 }]]), []);
  release();
  const r = await reading;
  assert.deepEqual([r.overtaken.map(c => c.media), r.settled.map(s => s.change.media)], [[1], [2]]);
  const later = await checkList([1, 2], { ...as(A), changes });
  assert.deepEqual([later.overtaken, later.settled], [[], []], 'asked after both were settled: this one is the newer');
  assert.deepEqual(al.writes, []);
});

test('a score whose answer is lost rejects with NotConfirmed and is kept with the score it replaced; never resent', async () => {
  const al = aniList({ list: new Map([[5, { mediaId: 5, status: 'COMPLETED', progress: 12, score: 0 }]]) }), changes = store();
  al.next.push('lose');
  await assert.rejects(saveScore(5, 8, A, { ...as(A), changes, before: 0 }), err => err instanceof NotConfirmed && /empty response/.test(err.message));
  assert.deepEqual(changes.list(A).map(c => [c.media, c.sent, c.before]), [[5, { score: 8 }, { score: 0 }]]);
  al.next.push('no echo'); // AniList answered, but not with the score: not a confirmation
  await assert.rejects(saveScore(6, 7, A, { ...as(A), changes }), NotConfirmed);
  assert.deepEqual(changes.list(A).map(c => [c.media, c.before]).sort((a, b) => a[0] - b[0]), [[5, { score: 0 }], [6, {}]], 'not knowing what it replaced is kept as that');
  assert.equal(al.writes.length, 2);
});

test('a score AniList refuses (4xx) or turns away (429, then resent once there is room) leaves nothing kept', async () => {
  const al = aniList({ list: new Map([[5, { mediaId: 5, status: 'COMPLETED', progress: 12, score: 0 }]]) }), changes = store();
  al.next.push({ status: 404, message: 'Not Found.' });
  await assert.rejects(saveScore(5, 8, A, { ...as(A), changes }), /Not Found/);
  // turned away (as gql() does once a 429 set a pause; a real 429 here would pause every test after this one)
  let turnedAway = 0;
  const query = (q, v, o) => (turnedAway++ ? gql(q, v, o) : Promise.reject(new RateLimited()));
  await saveScore(5, 8, A, { ...as(A), changes, query });
  assert.equal(turnedAway, 2);
  assert.deepEqual(changes.list(A), []);
  assert.deepEqual(al.writes, [{ mediaId: 5, score: 8 }]);
});

test('Rapid rating\'s list settles the scores it shows, as you; one asked as someone else settles nothing', async () => {
  const al = aniList({ list: new Map([[5, { mediaId: 5, status: 'COMPLETED', progress: 12, score: 8 }], [6, { mediaId: 6, status: 'COMPLETED', progress: 1, score: 0 }]]) });
  const changes = store();
  changes.sending(A, [{ media: 5, sent: { score: 8 }, before: { score: 0 } }, { media: 6, sent: { score: 7 }, before: { score: 0 } }, { media: 4, sent: { score: 9 }, before: { score: 0 } }]);
  // a fresh page: the first page closed with all three on their way; the list is read after FLIGHT
  clock = 3 * 60_000;
  const page = store();
  al.viewer = 102; // the token is someone else's now
  await unscored(101, { changes: page, now: () => Date.now() + clock, identity: () => A });
  assert.equal(page.list(A).length, 3);
  al.viewer = 101;
  const heard = [];
  page.on({ settled: s => heard.push([s.change.media, s.outcome, s.auto]) });
  const { shows } = await unscored(101, { changes: page, now: () => Date.now() + clock, identity: () => A });
  assert.deepEqual(shows.map(e => e.media.id), [6]);
  assert.deepEqual(page.list(A).map(c => c.media), [4], '5 saved, 6 not saved; 4 is not on Completed, so the list says nothing about it');
  await Promise.resolve();
  assert.deepEqual(heard.sort((a, b) => a[0] - b[0]), [[5, 'saved', true], [6, 'not-saved', true]], 'nobody asked for it: told as such');
  assert.equal(al.reads, 2);
  clock = 0;
});

test('Rapid rating\'s list answering after another account signed in settles nothing', async () => {
  const al = aniList({ list: new Map([[5, { mediaId: 5, status: 'COMPLETED', progress: 12, score: 8 }]]) });
  const changes = store();
  changes.sending(A, [{ media: 5, sent: { score: 8 }, before: { score: 0 } }]);
  clock = 3 * 60_000;
  const page = store();
  let now = A;
  const answer = unscored(101, { changes: page, now: () => Date.now() + clock, identity: () => now });
  now = B; // signed in as someone else while A's list was on its way
  await answer;
  assert.equal(page.list(A).length, 1, 'still open for A');
  now = { ...A, account: 't:a-again' }; // A again, with a new login: an answer asked with the old one still settles nothing
  const late = unscored(101, { changes: page, now: () => Date.now() + clock, identity: () => A });
  await late;
  assert.equal(page.list(A).length, 0, 'asked and answered as A: settled');
  assert.equal(al.reads, 2);
  assert.deepEqual(al.writes, []);
  clock = 0;
});

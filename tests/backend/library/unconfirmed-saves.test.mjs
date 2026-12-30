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
const fresh = () => { localStorage.setItem('animetro.token', 'tok-a'); for (let i = localStorage.length; i--;) if (localStorage.key(i)?.startsWith('animetro.unconfirmed')) localStorage.removeItem(localStorage.key(i)); };
beforeEach(fresh);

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
  assert.deepEqual([r.meanwhile.changes.map(c => c.media), r.settled.map(s => s.change.media)], [[1], [2]]);
  const later = await checkList([1, 2], { ...as(A), changes });
  assert.deepEqual([later.meanwhile.changes, [...later.meanwhile.settled], later.settled], [[], [], []], 'asked after both were settled: this one is the newer');
  assert.deepEqual(al.writes, []);
});

// A save's own look, answered late: `meanwhile` is what other tabs (stores of their own, over the same storage) do before.
async function overlapped(al, changes, meanwhile, items = [{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }]) {
  const lookup = async (...args) => { const out = await listedStatus(...args); await new Promise(r => setTimeout(r, 5)); await meanwhile(); return out; };
  return saveChecked(items, { ...as(A), changes, lookup });
}
const lost = (tab, media, sent, before = { status: 'CURRENT', progress: 4 }) => tab.sending(A, [{ media, sent, before }]).settle(media, 'unconfirmed');
const found = (tab, media, entry) => tab.observe(A.riderId, Date.now(), new Map([[media, entry]]), []);

test('a save is held back when another tab changed or checked the show during its look, without hearing of it', async () => {
  const DROPPED = { status: 'DROPPED', progress: 2, score: 0 }, cases = {
    'made and settled meanwhile': tab => { lost(tab, 1, { status: 'DROPPED', progress: 2 }); found(tab, 1, DROPPED); },
    'made meanwhile, its answer lost': tab => lost(tab, 1, { status: 'DROPPED', progress: 2 }),
    'made meanwhile, still on its way': tab => { tab.sending(A, [{ media: 1, sent: { status: 'DROPPED' }, before: null }]); },
  };
  for (const [what, meanwhile] of Object.entries(cases)) {
    fresh();
    const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store(), tab = store();
    const r = await overlapped(al, changes, () => meanwhile(tab));
    assert.deepEqual([r.held, [...r.saved.keys()], r.unknown, al.writes], [[1], [], [], []], what);
    if (/on its way/.test(what)) continue;
    al.list.set(1, { mediaId: 1, ...DROPPED });
    const next = await checkList([1], { ...as(A), changes }); // asked after it: it can tell
    assert.deepEqual([next.list.get(1).status, next.meanwhile.changes, next.meanwhile.settled.size, changes.list(A)], ['DROPPED', [], 0, []], what);
    const go = await saveChecked([{ id: 1, seen: { status: 'DROPPED', progress: 2 }, change: { progress: 3 } }], { ...as(A), changes });
    assert.deepEqual([[...go.saved.keys()], go.held], [[1], []], `${what}: nothing stays held back`);
  }
});

test('a look that gets no answer while another tab checked the show: held back, not just "couldn\'t check"; without that, unknown', async () => {
  for (const [what, meanwhile, want] of [
    ['checked elsewhere', tab => found(tab, 1, { status: 'DROPPED', progress: 2, score: 0 }), [[1], []]],
    ['nothing elsewhere', () => {}, [[], [1]]],
  ]) {
    fresh();
    const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store(), tab = store();
    lost(tab, 1, { progress: 5 });
    await new Promise(r => setTimeout(r, 5));
    const lookup = async () => { meanwhile(tab); return null; };
    const r = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }], { ...as(A), changes, lookup });
    assert.deepEqual([r.held, r.unknown, al.writes], [...want, []], what);
  }
});

test('a save is held back when an older change of the show is settled or replaced by another tab during its look', async () => {
  for (const [what, meanwhile] of Object.entries({
    settled: tab => found(tab, 1, { status: 'DROPPED', progress: 2, score: 0 }),
    replaced: tab => { const f = tab.sending(A, [{ media: 1, sent: { status: 'DROPPED', progress: 2 }, before: null }]); f.settle(1, 'saved'); },
  })) {
    fresh();
    const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store(), tab = store();
    lost(tab, 1, { progress: 5 });
    await new Promise(r => setTimeout(r, 5));
    assert.deepEqual([(await overlapped(al, changes, () => meanwhile(tab))).held, al.writes], [[1], []], what);
  }
});

test('a save still on its way in another tab when the look was asked, and over before it answers, holds the save back', async () => {
  const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store(), tab = store(); // no Web Locks, nothing told
  const flight = tab.sending(A, [{ media: 1, sent: { status: 'DROPPED' }, before: { status: 'CURRENT', progress: 4 } }]);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual([(await overlapped(al, changes, () => flight.settle(1, 'unconfirmed'))).held, al.writes], [[1], []]);
});

test('what another tab does to another show, or to a score, holds nothing back; nor does a change that was only forgotten', async () => {
  for (const [what, meanwhile] of Object.entries({
    'another show': tab => lost(tab, 2, { progress: 9 }),
    'a score': tab => lost(tab, 1, { score: 9 }, { score: 0 }),
    'an older change of another show, settled': tab => found(tab, 3, { status: 'CURRENT', progress: 5, score: 0 }),
  })) {
    fresh();
    const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store(), tab = store();
    lost(tab, 3, { progress: 5 });
    await new Promise(r => setTimeout(r, 5));
    const r = await overlapped(al, changes, () => meanwhile(tab));
    assert.deepEqual([[...r.saved.keys()], r.held, al.writes], [[1], [], [{ mediaId: 1, progress: 5 }]], what);
  }
  fresh();
  const changes = store();
  aniList({ list: new Map([watching(1, 5)]) });
  lost(changes, 1, { progress: 5 });
  const lookup = async (...args) => { const out = await listedStatus(...args); clock = 8 * 24 * 60 * 60_000; return out; };
  try { assert.deepEqual((await checkList([1], { ...as(A), changes, lookup })).meanwhile.changes, [], 'its 7 days were over'); } finally { clock = 0; }
});

// What the browser does for other tabs: each write is told to the store listening, as storage events are.
function twoTabs() {
  const told = new Set(), tell = (key, newValue) => { for (const f of [...told]) f({ key, newValue }); };
  const theirs = { getItem: k => localStorage.getItem(k), key: i => localStorage.key(i), get length() { return localStorage.length; },
    setItem: (k, v) => { localStorage.setItem(k, v); if (k.startsWith('animetro.unconfirmed.')) tell(k, v); }, removeItem: k => { const had = localStorage.getItem(k) !== null; localStorage.removeItem(k); if (had && k.startsWith('animetro.unconfirmed.')) tell(k, null); } };
  return { told, changes: unconfirmedStore({ storage: () => localStorage, locks: null, listen: f => { told.add(f); return () => told.delete(f); } }), tab: unconfirmedStore({ storage: () => theirs, locks: null }) };
}

test('a save another tab made and AniList confirmed during the look holds back that show only, by what this tab was told', async () => {
  for (const [media, sent, held] of [[1, { status: 'DROPPED' }, [1]], [2, { status: 'DROPPED' }, []], [1, { score: 7 }, []]]) {
    fresh();
    const al = aniList({ list: new Map([watching(1, 4)]) }), { told, changes, tab } = twoTabs();
    const r = await overlapped(al, changes, () => { assert.equal(told.size, 1); tab.sending(A, [{ media, sent, before: null }]).settle(media, 'saved'); assert.deepEqual(changes.list(A), []); });
    assert.deepEqual([r.held, al.writes.length, told.size], [held, held.length ? 0 : 1, 0], JSON.stringify(sent));
  }
  // one made and settled by a read: told of it, this tab knows the show, so others aren't held back
  fresh();
  const al = aniList({ list: new Map([watching(1, 4)]) }), { changes, tab } = twoTabs();
  const r = await overlapped(al, changes, () => { lost(tab, 2, { progress: 9 }); found(tab, 2, { status: 'CURRENT', progress: 9, score: 0 }); });
  assert.deepEqual([r.held, al.writes.length], [[], 1]);
});

test('told only during the look of a save that was over before it: held back all the same, and one Check list clears it', async () => {
  const al = aniList({ list: new Map([watching(1, 4)]) }), { told, changes } = twoTabs(), tab = store(); // tells nobody yet
  tab.sending(A, [{ media: 1, sent: { progress: 4 }, before: null }]);
  const key = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).find(k => k.startsWith('animetro.unconfirmed.'));
  const newValue = localStorage.getItem(key);
  localStorage.removeItem(key); // confirmed: gone before the look
  const r = await overlapped(al, changes, () => { for (const f of told) f({ key, newValue }); });
  assert.deepEqual([r.held, al.writes], [[1], []]);
  const check = await checkList([1], { ...as(A), changes });
  assert.deepEqual([check.meanwhile.changes, check.meanwhile.settled.size, check.list.get(1).progress], [[], 0, 4]);
  assert.deepEqual((await overlapped(al, changes, () => {})).held, []);
});

test('other tabs are listened to only while a look is out, however it ends', async () => {
  for (const [what, end] of Object.entries({ 'no answer': async () => null, thrown: async () => { throw new Error('gone'); } })) {
    const { told, changes } = twoTabs();
    const lookup = async () => { assert.equal(told.size, 1); return end(); };
    await saveChecked([{ id: 1, seen: undefined, change: { status: 'PLANNING' } }], { ...as(A), changes, lookup }).catch(() => {});
    assert.equal(told.size, 0, `save, ${what}`);
    await checkList([1], { ...as(A), changes, lookup });
    assert.equal(told.size, 0, `check, ${what}`);
    let now = A;
    await checkList([1], { identity: () => now, room: async () => {}, changes, lookup: async () => { now = B; return new Map(); } });
    assert.equal(told.size, 0, 'another account signed in');
  }
});

test('a change whose page closed on its way doesn\'t hold the next save back', async () => {
  const al = aniList({ list: new Map([watching(1, 4)]) }), changes = store();
  store().sending(A, [{ media: 1, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } }]); // and the page is gone
  await new Promise(r => setTimeout(r, 5));
  const r = await saveChecked([{ id: 1, seen: { status: 'CURRENT', progress: 4 }, change: { progress: 5 } }], { ...as(A), changes });
  assert.deepEqual([[...r.saved.keys()], r.held, al.writes.length], [[1], [], 1]);
});

test('+ Planning for several: only the show another tab changed is held back, and says Check list', async () => {
  const al = aniList(), changes = store(), tab = store();
  const add = ids => ids.map(id => ({ id, seen: undefined, change: { status: 'PLANNING' } }));
  const r = await overlapped(al, changes, () => lost(tab, 2, { status: 'COMPLETED' }, null), add([1, 2]));
  assert.deepEqual([[...r.saved.keys()], r.held, al.writes.map(w => w.mediaId)], [[1], [2], [1]]);
  assert.equal(planReport(r, 2), 'Added 1 to Planning; 1 was not added, as another tab changed or checked your list just now. Check list to see.');
  const view = { list: new Map(), uncertain: new Set() };
  afterPlan(view, r);
  assert.deepEqual([[...view.list.keys()], [...view.uncertain]], [[1], [2]]);
  const all = await overlapped(al, changes, () => { lost(tab, 3, { status: 'COMPLETED' }, null); found(tab, 3, { status: 'COMPLETED', progress: 1, score: 0 }); }, add([4, 5]));
  assert.deepEqual(all.held, [4, 5], 'which show it was about isn\'t kept: it may be either');
  assert.equal(planReport(all, 2), 'Another tab changed or checked your list just now, so nothing was added. Check list to see what it has now.');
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
  await assert.rejects(unscored(101, { changes: page, now: () => Date.now() + clock, identity: () => A }), /wrong AniList account/); // nor is A's list there to score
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

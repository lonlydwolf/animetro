// Planning's checked save when AniList's answer doesn't settle it (Phase 1 P1): a save that may have gone through is
// "unconfirmed", never "try again", and the only way on is Check list, a fresh read as the same account that sends
// nothing. Each test runs the real gql() against a stand-in AniList that keeps a list, so the message, what the
// page then knows (Line's list and its uncertain shows) and what AniList was sent are checked together.
import '../../setup.mjs';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { logout, me } from '../../../web/js/backend/account/index.js';
import { addToPlanning, checkList } from '../../../web/js/backend/library/index.js';
import { planReport, planOutcomes, planSlot, afterPlan, afterCheck } from '../../../web/js/frontend/library/plan.js';

const PROFILE = { id: 42, name: 'Audit', avatar: null, bannerImage: null, siteUrl: null, options: null };
const json = body => new Response(JSON.stringify(body));
const deferred = () => { let resolve; const promise = new Promise(r => (resolve = r)); return { promise, resolve }; };
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
// AniList: account A's list (rider 42). writes: every save it was sent; reads: every list lookup.
let list, writes, reads, anilist;

beforeEach(async () => {
  logout(); // a fresh page: no identity, no cached answers
  localStorage.setItem('animetro.token', 'account-A');
  list = new Map(); writes = []; reads = [];
  anilist = { lose: false, refuse: new Set(), lookup: null, lookupFails: false };
  globalThis.fetch = async (_, opts) => {
    const body = JSON.parse(opts.body), auth = opts.headers.Authorization;
    if (/^\{Viewer\{/.test(body.query)) return json({ data: { Viewer: PROFILE } });
    if (body.query.startsWith('mutation')) {
      const sent = [...body.query.matchAll(/m(\d+): SaveMediaListEntry\(mediaId:(\d+),status:(\w+)/g)].map(([, i, id, status]) => ({ alias: `m${i}`, id: +id, status }));
      writes.push({ auth, ids: sent.map(s => s.id) });
      const data = {};
      for (const s of sent) {
        if (anilist.refuse.has(s.id)) { data[s.alias] = null; continue; }
        list.set(s.id, { mediaId: s.id, status: s.status, progress: 0, updatedAt: 1 });
        data[s.alias] = list.get(s.id);
      }
      if (anilist.lose) throw new TypeError('fetch failed'); // AniList stored it; its answer never arrives
      return json({ data, ...(anilist.refuse.size ? { errors: [{ message: 'Internal Server Error', status: 500 }] } : {}) });
    }
    reads.push({ auth, ids: body.variables.ids, viewer: /Viewer\{ id \}/.test(body.query) });
    if (anilist.lookup) await anilist.lookup();
    if (anilist.lookupFails) return new Response('{}', { status: 500 });
    const viewer = auth === 'Bearer account-A' ? 42 : 77;
    return json({ data: { Viewer: { id: viewer }, p0: { mediaList: body.variables.ids.filter(id => list.has(id)).map(id => list.get(id)) } } });
  };
  await me(); // a page has its rider before it offers saves
});
afterEach(() => logout());

// Line's page state for its Planning buttons: your list, and the shows a save may or may not have added
const page = () => ({ list: new Map(), uncertain: new Set() });

test('AniList stores show 87, then its reply is lost: unconfirmed, Check list offered, nothing resent', async () => {
  anilist.lose = true;
  const line = page();
  const r = await addToPlanning([87]);
  assert.deepEqual(writes, [{ auth: 'Bearer account-A', ids: [87] }], 'sent once, as A');
  assert.equal(list.get(87).status, 'PLANNING', 'AniList has it');
  assert.deepEqual([r.saved.size, r.unknown, r.unconfirmed], [0, [], [87]]);
  assert.deepEqual([...planOutcomes(r, [87])], [[87, 'unconfirmed']]);
  afterPlan(line, r);
  assert.deepEqual([[...line.list.keys()], [...line.uncertain]], [[], [87]]);
  const said = planReport(r, 1);
  assert.equal(said, "AniList didn't answer, so it may or may not have been added. Check list to see; nothing is sent again by itself.");
  assert.doesNotMatch(said, /try again/i);
  const slot = planSlot(87, undefined, true, !line.uncertain.has(87));
  assert.doesNotMatch(slot, /data-plan/, 'no + Planning while it may already be there');
  assert.match(slot, /data-recheck="87"/);
  await flush();
  assert.equal(writes.length, 1, 'no automatic resend');

  anilist.lose = false;
  const c = await checkList([87]);
  assert.deepEqual(reads.at(-1), { auth: 'Bearer account-A', ids: [87], viewer: true }, 'a fresh read, as the same account');
  assert.equal(reads.length, 2, 'the check before the save, then Check list: not answered from the cache');
  assert.equal(afterCheck(line, [87], c), 'Checked: it was added to Planning.');
  assert.deepEqual([line.list.get(87)?.status, [...line.uncertain]], ['PLANNING', []]);
  assert.equal(writes.length, 1, 'Check list writes nothing');
});

test('Check list finds it was not added: + Planning is back, and still nothing was sent again', async () => {
  anilist.lose = true; anilist.refuse.add(88); // lost before AniList stored anything
  const line = page();
  afterPlan(line, await addToPlanning([88]));
  assert.deepEqual([...line.uncertain], [88]);
  anilist.lose = false; anilist.refuse.clear();
  assert.equal(afterCheck(line, [88], await checkList([88])), "Checked: it wasn't added, so you can add it now.");
  assert.deepEqual([line.list.has(88), [...line.uncertain]], [false, []]);
  assert.match(planSlot(88, undefined, true, !line.uncertain.has(88)), /data-plan="88"/);
  assert.equal(writes.length, 1);
});

test('Check list whose read fails keeps the uncertainty', async () => {
  anilist.lose = true;
  const line = page();
  afterPlan(line, await addToPlanning([87]));
  anilist.lookupFails = true;
  const said = afterCheck(line, [87], await checkList([87]));
  assert.equal(said, "Still couldn't check your list, so it may or may not have been added. Check again in a moment.");
  assert.deepEqual([[...line.list.keys()], [...line.uncertain]], [[], [87]]);
  assert.equal(writes.length, 1);
});

test('the account changes while Check list waits for its answer: the uncertainty stays, nothing read is used', async () => {
  anilist.lose = true;
  const line = page();
  afterPlan(line, await addToPlanning([87]));
  const answer = deferred(), asked = deferred();
  anilist.lookup = () => (asked.resolve(), answer.promise);
  const checking = checkList([87]);
  await asked.promise;
  localStorage.setItem('animetro.token', 'account-B'); // another account signs in before the answer
  answer.resolve();
  const said = afterCheck(line, [87], await checking);
  assert.match(said, /different AniList account/);
  assert.deepEqual([[...line.list.keys()], [...line.uncertain]], [[], [87]]);
  assert.equal(writes.length, 1);
});

test("a failed lookup before the save: nothing is sent, and it says nothing was added", async () => {
  anilist.lookupFails = true;
  const line = page();
  const r = await addToPlanning([87, 88]);
  afterPlan(line, r);
  assert.deepEqual([...planOutcomes(r, [87, 88]).values()], ['unavailable', 'unavailable']);
  assert.equal(planReport(r, 2), "Couldn't check your list, so nothing was added. Try again in a moment.");
  assert.deepEqual([writes.length, line.list.size, line.uncertain.size], [0, 0, 0]);
});

test('the account changes while the check before the save is out: dropped, nothing sent', async () => {
  const line = page();
  const answer = deferred(), asked = deferred();
  anilist.lookup = () => (asked.resolve(), answer.promise);
  const adding = addToPlanning([87]);
  await asked.promise;
  localStorage.setItem('animetro.token', 'account-B');
  answer.resolve();
  const r = await adding;
  afterPlan(line, r);
  assert.equal(planOutcomes(r, [87]).get(87), 'unavailable');
  assert.equal(planReport(r, 1), 'You signed in as a different AniList account since that click, so nothing was saved.');
  assert.deepEqual([writes.length, line.list.size, line.uncertain.size], [0, 0, 0]);
});

test('edited elsewhere before the click lands: already in Planning is unchanged, another status is a conflict; nothing sent', async () => {
  list.set(87, { mediaId: 87, status: 'PLANNING', progress: 0, updatedAt: 1 });
  list.set(88, { mediaId: 88, status: 'COMPLETED', progress: 12, updatedAt: 1 });
  const line = page();
  const one = await addToPlanning([87]);
  assert.equal(planOutcomes(one, [87]).get(87), 'unchanged');
  assert.equal(planReport(one, 1), "It's already in Planning, so nothing was changed.");
  const other = await addToPlanning([88]);
  assert.equal(planOutcomes(other, [88]).get(88), 'conflict');
  assert.equal(planReport(other, 1), "It's already on your list, so nothing was changed.");
  const r = await addToPlanning([87, 88, 89]);
  afterPlan(line, r);
  assert.deepEqual([...planOutcomes(r, [87, 88, 89])], [[87, 'unchanged'], [88, 'conflict'], [89, 'saved']]);
  assert.equal(planReport(r, 3), 'Added 1 to Planning; 1 was already in Planning; 1 was already on your list.');
  assert.deepEqual([...line.list].map(([id, e]) => [id, e.status]), [[89, 'PLANNING'], [87, 'PLANNING'], [88, 'COMPLETED']]);
  assert.deepEqual(writes.map(w => w.ids), [[89]], 'only the confirmed-absent show is sent');
  assert.equal(list.get(88).status, 'COMPLETED', 'never overwritten');
});

test('a batch AniList only partly confirms: the rest is unconfirmed, and one Check list settles them together', async () => {
  anilist.refuse.add(88);
  const line = page();
  const r = await addToPlanning([87, 88, 89]);
  afterPlan(line, r);
  assert.deepEqual([...planOutcomes(r, [87, 88, 89])], [[87, 'saved'], [88, 'unconfirmed'], [89, 'saved']]);
  assert.equal(planReport(r, 3), "Added 2 to Planning; 1 may or may not have been added (AniList didn't confirm it). Check list to see; nothing is sent again by itself.");
  assert.deepEqual([[...line.list.keys()], [...line.uncertain]], [[87, 89], [88]]);
  assert.equal(writes.length, 1);
  anilist.refuse.clear();
  const before = reads.length;
  assert.equal(afterCheck(line, [88], await checkList([88])), "Checked: it wasn't added, so you can add it now.");
  assert.deepEqual([reads.length - before, writes.length, line.uncertain.size], [1, 1, 0]);
});

// What a save does to the answers this tab keeps about your list (gql.ts, cache.ts; audit A5 in
// docs/audits/2026-12-reliability-phase-2a.md). AniList is a stand-in fetch: it really saves, then answers as each test
// says (confirmed, lost on the way back, cut off, refused in part). The cache is the tab's sessionStorage, which a reload
// of the page keeps, so asking again here is what a page asks after a reload within 5 minutes.
import '../../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { gql } from '../../../../web/js/backend/integrations/anilist/gql.js';
import { saveEntries } from '../../../../web/js/backend/library/save-entries.js';
import { addToPlanning, checkList, listedStatus } from '../../../../web/js/backend/library/index.js';
import { logout } from '../../../../web/js/backend/account/index.js';

const ME = { id: 1, canWrite: true };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'X-RateLimit-Remaining': '80' } });
const isSave = q => /^\s*mutation/.test(q);

// AniList stand-in with one list (mediaId -> { status, progress }). Every request is written down in `asked` as 'save',
// 'list' (about your list, with or without Viewer), 'activity' (your public activity) or 'show' (a public lookup).
// `then(kind, body, answer)` may answer differently, or hold the answer (return a promise).
let list, asked, then;
const kindOf = q => (isSave(q) ? 'save' : /mediaList|MediaListCollection/.test(q) ? 'list' : /activities/.test(q) ? 'activity' : 'show');
function answerFor({ query, variables }) {
  if (isSave(query)) {
    const data = {};
    for (const [, alias, id, status, progress] of query.matchAll(/(m\d+): SaveMediaListEntry\(mediaId:(\d+)(?:,status:(\w+))?(?:,progress:(\d+))?\)/g)) {
      const e = list.get(+id) ?? { status: null, progress: 0 };
      list.set(+id, { status: status ?? e.status, progress: progress != null ? +progress : e.progress });
      data[alias] = { mediaId: +id, ...list.get(+id), updatedAt: 1 };
    }
    return { data };
  }
  const entries = (variables.ids ?? [...list.keys()]).filter(id => list.has(id)).map(id => ({ mediaId: id, ...list.get(id), updatedAt: 1 }));
  if (/MediaListCollection/.test(query)) return { data: { MediaListCollection: { lists: [{ entries }] } } };
  if (/mediaList/.test(query)) return { data: { ...(/Viewer/.test(query) ? { Viewer: { id: ME.id } } : {}), p0: { mediaList: entries } } };
  if (/activities/.test(query)) return { data: { Page: { activities: [...list].map(([id, e]) => ({ id, progress: String(e.progress) })) } } };
  return { data: { Media: { id: variables.id, title: { english: 'A show' } } } };
}
beforeEach(() => {
  logout(); // clears the cache
  localStorage.setItem('animetro.token', 'tok-a');
  list = new Map(); asked = []; then = null;
  globalThis.fetch = async (_, opts) => {
    const body = JSON.parse(opts.body);
    asked.push(kindOf(body.query));
    const answer = () => answerFor(body);
    return then ? then(kindOf(body.query), body, answer) : json(answer());
  };
});
// An answer the test lets go of later, as a slow AniList would. `asked` resolves once the request has gone out.
function held() {
  let out, release;
  const asked = new Promise(r => { out = r; });
  return { asked, wait: () => new Promise(r => { release = r; out(); }), release: res => release(res) };
}

// What pages ask: the status badges (listStatus-style lookup, no Viewer), a whole list, your public activity, a show
const BADGES = ids => listedStatus(ME, ids);
const COLLECTION = 'query($u:Int){ MediaListCollection(userId:$u,type:ANIME){ lists{ entries{ mediaId status progress } } } }';
const ACTIVITY = 'query($u:Int){ Page(page:1){ activities(userId:$u,type:ANIME_LIST){ ... on ListActivity{ id progress } } } }';
const SHOW = 'query($id:Int){ Media(id:$id,type:ANIME){ id title{english} } }';
const progressIn = d => d.MediaListCollection.lists[0].entries.find(e => e.mediaId === 7)?.progress;
const ask = (q, v = { u: ME.id, id: 9 }) => gql(q, v);
const asking = async fn => { const n = asked.length; const out = await fn(); return { out, sent: asked.slice(n) }; };
const identity = () => ({ riderId: ME.id, canWrite: true, account: 't:a' });
const deps = { identity, room: async () => {} };

// Answers to a save that leave it uncertain: AniList ran it, but the page can't tell
const LOST = () => { throw new TypeError('Failed to fetch'); }; // the connection dropped on the way back
const CUT = () => new Response('{"data":{"m0":{"mediaId":7,', { status: 200, headers: { 'X-RateLimit-Remaining': '80' } }); // cut off
const UNREADABLE = () => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'X-RateLimit-Remaining': '80' } });
const ERRORED = () => json({ errors: [{ message: 'Internal Server Error', status: 500 }], data: { m0: null } }, 500); // every result null
const uncertain = reply => (kind, _b, answer) => (kind === 'save' ? (answer(), reply()) : json(answer()));

// ---- the cases from the audit ----------------------------------------------------------------------------------------

test('a lost + Planning, then Check list: the badges asked for before it are read again, not served from before the save', async () => {
  assert.equal((await BADGES([7])).size, 0); // the page shows 7 as not on your list, and keeps that answer
  then = uncertain(LOST);
  const out = await addToPlanning([7], deps);
  assert.deepEqual(out.unconfirmed, [7]); // AniList saved it, but its answer never arrived
  then = null;
  assert.equal((await checkList([7], deps)).list.get(7).status, 'PLANNING'); // Check list asks with Viewer: its own key
  // the page's own lookup (another key), or the page reloaded within 5 minutes
  const { out: badges, sent } = await asking(() => BADGES([7]));
  assert.equal(badges.get(7)?.status, 'PLANNING');
  assert.deepEqual(sent, ['list']);
  assert.deepEqual(asked, ['list', 'list', 'save', 'list', 'list']); // nothing resent, nothing added to the save
});

test('a save with no usable answer (lost, cut off, unreadable, every result an error) still drops what was kept about your list', async () => {
  for (const reply of [LOST, CUT, UNREADABLE, ERRORED]) {
    logout(); localStorage.setItem('animetro.token', 'tok-a');
    list = new Map([[7, { status: 'CURRENT', progress: 4 }]]); asked = []; then = null;
    assert.equal(progressIn(await ask(COLLECTION)), 4);
    await ask(ACTIVITY); await ask(SHOW);
    then = uncertain(reply);
    await assert.rejects(saveEntries([{ mediaId: 7, progress: 5 }], { retry: false }));
    then = null;
    const { out, sent } = await asking(() => ask(COLLECTION));
    assert.equal(progressIn(out), 5);
    assert.deepEqual(sent, ['list']);
    assert.deepEqual((await asking(() => ask(ACTIVITY))).sent, ['activity']); // public, but about your list: asked again
    assert.deepEqual((await asking(() => ask(SHOW))).sent, []); // a public lookup has nothing to do with your list: kept
    assert.equal(asked.filter(k => k === 'save').length, 1); // sent once
  }
});

test('a save AniList made only in part drops what was kept about your list too', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  await ask(COLLECTION);
  then = (kind, _b, answer) => {
    if (kind !== 'save') return json(answer());
    const { data } = answer();
    return json({ errors: [{ message: 'Not found.', status: 404 }], data: { m0: data.m0, m1: null } });
  };
  await assert.rejects(saveEntries([{ mediaId: 7, progress: 5 }, { mediaId: 99999, progress: 1 }], { retry: false }), /Saved 1 of 2/);
  then = null;
  assert.equal(progressIn(await ask(COLLECTION)), 5);
});

// ---- answers that arrive late ------------------------------------------------------------------------------------

test('a read that left before a save and answers after it is handed to the page, but not kept', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  const slow = held();
  then = (kind, _b, answer) => (kind === 'list' && !slow.used ? ((slow.used = true), slow.wait()) : json(answer()));
  const before = ask(COLLECTION);
  await slow.asked;
  const old = answerFor({ query: COLLECTION, variables: { u: 1 } }); // what AniList had when the read got there
  await saveEntries([{ mediaId: 7, progress: 5 }], { retry: false }); // confirmed
  slow.release(json(old));
  assert.equal(progressIn(await before), 4); // the page that asked gets its answer
  const { out, sent } = await asking(() => ask(COLLECTION));
  assert.equal(progressIn(out), 5);
  assert.deepEqual(sent, ['list']);
});

test('a read that left before a lost save and answers after it is not kept either', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  const slow = held();
  const old = answerFor({ query: COLLECTION, variables: { u: 1 } });
  then = (kind, _b, answer) => (kind === 'list' ? slow.wait() : (answer(), LOST()));
  const before = ask(COLLECTION);
  await slow.asked;
  await assert.rejects(saveEntries([{ mediaId: 7, progress: 5 }], { retry: false }), /Couldn't reach/);
  slow.release(json(old));
  await before;
  then = null;
  assert.equal(progressIn(await ask(COLLECTION)), 5);
});

test('a read asked while a save is on its way is not kept, whether it answers before or after the save', async () => {
  for (const order of ['read first', 'save first']) {
    logout(); localStorage.setItem('animetro.token', 'tok-a');
    list = new Map([[7, { status: 'CURRENT', progress: 4 }]]); asked = [];
    const save = held(), read = held();
    then = (kind, _b, answer) => (kind === 'save' ? save.wait().then(r => (answer(), r)) : kind === 'list' && !read.used ? ((read.used = true), read.wait()) : json(answer()));
    const saving = saveEntries([{ mediaId: 7, progress: 5 }], { retry: false });
    await save.asked;
    const during = ask(COLLECTION); // AniList may answer it before or after it runs the save
    await read.asked;
    const old = answerFor({ query: COLLECTION, variables: { u: 1 } });
    if (order === 'read first') { read.release(json(old)); await during; save.release(json({ data: { m0: { mediaId: 7, progress: 5 } } })); await saving; }
    else { save.release(json({ data: { m0: { mediaId: 7, progress: 5 } } })); await saving; read.release(json(old)); await during; }
    const { out, sent } = await asking(() => ask(COLLECTION));
    assert.equal(progressIn(out), 5, order);
    assert.deepEqual(sent, ['list'], order);
  }
});

test('what was kept about your list is dropped as a save goes out: a page asking (or reloaded) before its answer asks AniList', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  await ask(COLLECTION); await ask(SHOW);
  const save = held();
  then = (kind, _b, answer) => (kind === 'save' ? save.wait().then(r => (answer(), r)) : json(answer()));
  const saving = saveEntries([{ mediaId: 7, progress: 5 }], { retry: false });
  await save.asked;
  assert.deepEqual((await asking(() => ask(COLLECTION))).sent, ['list']); // not the answer from before the save
  assert.deepEqual((await asking(() => ask(SHOW))).sent, []); // a public lookup is still served from the cache
  save.release(json({ data: { m0: { mediaId: 7, progress: 5 } } }));
  await saving;
});

// ---- what stays: fresh answers and public lookups --------------------------------------------------------------------

test('an answer asked after the save is over is kept as usual: the next page gets it without a request', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  then = uncertain(LOST);
  await assert.rejects(saveEntries([{ mediaId: 7, progress: 5 }], { retry: false }));
  then = null;
  assert.equal(progressIn(await ask(COLLECTION)), 5);
  const { out, sent } = await asking(() => ask(COLLECTION));
  assert.equal(progressIn(out), 5);
  assert.deepEqual(sent, []);
  // and Check list's fresh answer is kept under its own key, as before
  await checkList([7], deps);
  assert.deepEqual((await asking(() => listedStatus(ME, [7], undefined, { viewer: true }))).sent, []);
});

test('a public lookup in flight across a save is still kept; one about your list is not', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  const show = held(), activity = held();
  then = (kind, _b, answer) => (kind === 'show' ? show.wait() : kind === 'activity' ? activity.wait() : json(answer()));
  const s = ask(SHOW), a = ask(ACTIVITY);
  await show.asked; await activity.asked;
  const oldActivity = answerFor({ query: ACTIVITY, variables: { u: 1 } });
  await saveEntries([{ mediaId: 7, progress: 5 }], { retry: false });
  show.release(json(answerFor({ query: SHOW, variables: { id: 9 } })));
  activity.release(json(oldActivity));
  await s; await a;
  then = null;
  assert.deepEqual((await asking(() => ask(SHOW))).sent, []); // kept
  const { out, sent } = await asking(() => ask(ACTIVITY));
  assert.deepEqual(sent, ['activity']);
  assert.equal(out.Page.activities[0].progress, '5');
});

test('without a save, answers about your list are served from the cache as before', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  await ask(COLLECTION); await BADGES([7]); await ask(ACTIVITY);
  const { sent } = await asking(async () => { await ask(COLLECTION); await BADGES([7]); await ask(ACTIVITY); });
  assert.deepEqual(sent, []);
});

test('a save refused before it goes out (another account signed in elsewhere) changes nothing kept', async () => {
  const { session } = await import('../../../../web/js/backend/account/session.js');
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  await ask(COLLECTION);
  location.reload = () => {};
  session.madeFor = 't:someone-else';
  try {
    await assert.rejects(saveEntries([{ mediaId: 7, progress: 5 }], { retry: false }), /changed in another tab/);
  } finally { session.madeFor = undefined; }
  assert.deepEqual((await asking(() => ask(COLLECTION))).sent, []);
  assert.ok(!asked.includes('save'));
});

test('a list answer kept for one account is never served to another', async () => {
  list = new Map([[7, { status: 'CURRENT', progress: 4 }]]);
  await ask(COLLECTION);
  localStorage.setItem('animetro.token', 'tok-b');
  assert.deepEqual((await asking(() => ask(COLLECTION))).sent, ['list']);
});

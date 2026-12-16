// What an error answer does to your login, and what a late answer can still do once the login changed (gql.ts). AniList
// is a stand-in fetch, so every answer here is one the test makes up: these are the app's reactions to them, not
// evidence of what AniList sends. In particular nobody knows yet how AniList answers a private user's list when asked
// with a login (issue #11). See docs/audits/2026-12-reliability-phase-2a.md.
import '../../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { gql } from '../../../../web/js/backend/integrations/anilist/gql.js';
import { saveEntries } from '../../../../web/js/backend/library/save-entries.js';
import { logout, useUsername } from '../../../../web/js/backend/account/index.js';
import { mapList, findRider, showCards } from '../../../../web/js/backend/map/index.js';
import { knownBug } from '../../../support/known-bug.mjs';

let reloads = 0, sent = [];
location.reload = () => { reloads++; };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'X-RateLimit-Remaining': '80' } });
// AniList stand-in: `reply(body)` answers each request; every request's Authorization is written down
const answer = reply => { globalThis.fetch = async (_, opts) => { sent.push(opts.headers.Authorization ?? null); return reply(JSON.parse(opts.body)); }; };
// An answer the test lets go of later, as a slow AniList would. Resolves once the request has gone out.
function held() {
  let out, release;
  const asked = new Promise(r => { out = r; });
  return { asked, reply: () => new Promise(r => { release = r; out(); }), release: res => release(res) };
}
const signedIn = () => localStorage.getItem('animetro.token');
const savedName = () => localStorage.getItem('animetro.user');
const INVALID = { errors: [{ message: 'Invalid token', status: 400 }], data: null }; // the fixtures' answer for an expired login
const UNAUTHORIZED = { errors: [{ message: 'Unauthorized.', status: 401 }], data: null };
const REFUSALS = [[INVALID, 400], [UNAUTHORIZED, 401]];
// Shared carriage's question about a friend (backend/map/lists.ts): it carries your login, as `User` makes it personal
const FRIEND = 106;
const friendList = (errors, status) => json({ errors, data: { User: { mediaListOptions: { scoreFormat: 'POINT_10' } }, MediaListCollection: null } }, status);
// A username-only rider: no login stored, so nothing goes out with a token
const readOnly = () => { useUsername('test_reader'); reloads = 0; };
// A 429 asking for a one-second break: the resend waits it out in gate(), which announces the wait before it starts
const busy = () => new Response(JSON.stringify({ errors: [{ message: 'Too Many Requests.', status: 429 }], data: null }), { status: 429, headers: { 'Retry-After': '1' } });
const duringWait = fn => { const on = () => { removeEventListener('ratelimit', on); fn(); }; addEventListener('ratelimit', on); };

beforeEach(() => { logout(); localStorage.setItem('animetro.token', 'tok-a'); reloads = 0; sent = []; });

// ---- what counts as your login expiring ----------------------------------------------------------------------------

test('control: AniList refusing your own login (Invalid token, or a 401 error) signs you out and starts the page over', async () => {
  for (const [body, status] of [[INVALID, 400], [UNAUTHORIZED, 401]]) {
    localStorage.setItem('animetro.token', 'tok-a'); reloads = 0;
    answer(() => json(body, status));
    await assert.rejects(gql('{Viewer{id}}', {}, { fresh: true }));
    assert.equal(signedIn(), null);
    assert.equal(reloads, 1);
  }
});

test('control: your own list refused with your login, as My map asks for it, signs you out', async () => {
  for (const [body, status] of REFUSALS) {
    localStorage.setItem('animetro.token', 'tok-a'); reloads = 0; sent = [];
    answer(() => json(body, status));
    await assert.rejects(mapList(1));
    assert.deepEqual(sent, ['Bearer tok-a']);
    assert.equal(signedIn(), null);
    assert.equal(reloads, 1);
  }
});

test('an HTTP 401 with no GraphQL errors in it is not read as a login problem: it fails as an empty answer, signed in', async () => {
  for (const body of ['', 'Unauthorized']) {
    answer(() => new Response(body, { status: 401 }));
    await assert.rejects(gql('{Viewer{id}}', {}, { fresh: true }), /empty response/);
  }
  assert.equal(signedIn(), 'tok-a');
  assert.equal(reloads, 0);
});

// ---- Shared carriage: a friend's list (issue #11) --------------------------------------------------------------------

test("a friend's private list, answered as the fixtures do (404 Private User next to the user): no list, still signed in", async () => {
  answer(() => friendList([{ message: 'Private User', status: 404 }], 404));
  assert.deepEqual(await mapList(FRIEND, { friend: true }), { entries: null, format: 'POINT_10' }); // the page says "private"
  assert.deepEqual(sent, ['Bearer tok-a']); // the friend's list is asked for with your login
  assert.equal(signedIn(), 'tok-a');
  assert.equal(reloads, 0);
});

test("a 401 or Invalid token about a friend's list (simulated: AniList's real answer is unknown) fails that list, and you stay signed in", async () => {
  for (const [{ errors }, status] of REFUSALS) {
    sent = [];
    answer(() => friendList(errors, status));
    // thrown, not handed back as a list AniList left out: that would read as private, which AniList didn't say
    await assert.rejects(mapList(FRIEND, { friend: true }), e => e.status === status && e.message === errors[0].message);
    assert.deepEqual(sent, ['Bearer tok-a']); // one request: nothing asks AniList whether your own login still works
    assert.equal(signedIn(), 'tok-a');
    assert.equal(reloads, 0);
  }
});

test('a 401 looking up a friend by name (simulated) fails that lookup, and you stay signed in', async () => {
  answer(() => json(UNAUTHORIZED, 401));
  await assert.rejects(findRider('private_rider'), e => e.status === 401);
  assert.deepEqual(sent, ['Bearer tok-a']);
  assert.equal(signedIn(), 'tok-a');
  assert.equal(reloads, 0);
});

test('a 401 for a question sent without your login (the shows you would ride together) leaves you signed in', async () => {
  answer(() => json(UNAUTHORIZED, 401));
  await assert.rejects(showCards([7]), e => e.status === 401);
  assert.deepEqual(sent, [null]);
  assert.equal(signedIn(), 'tok-a');
  assert.equal(reloads, 0);
});

// ---- a username-only rider has no login to lose ----------------------------------------------------------------------

test('a username-only rider keeps the saved username whatever refusal comes back: none of their questions carried a login', async () => {
  for (const [body, status] of REFUSALS) {
    readOnly(); sent = [];
    answer(() => json(body, status));
    await assert.rejects(gql('query($n:String){User(name:$n){id}}', { n: 'test_reader' }, { fresh: true })); // who they are
    await assert.rejects(mapList(7)); // their own list
    await assert.rejects(mapList(FRIEND, { friend: true }));
    assert.deepEqual(sent, [null, null, null]);
    assert.equal(savedName(), 'test_reader');
    assert.equal(reloads, 0);
  }
});

// ---- late answers: sent as account A, answered after B signed in -------------------------------------------------

test("a late 'Invalid token' for A, answered after B signed in in another tab, leaves B signed in", async () => {
  const slow = held();
  answer(slow.reply);
  const late = gql('{Viewer{id}}', {}, { fresh: true }).catch(e => e);
  await slow.asked;
  localStorage.setItem('animetro.token', 'tok-b'); // another tab signs in as B, before this tab's storage event arrives
  slow.release(json(INVALID, 400));
  assert.ok((await late) instanceof Error); // A's question still fails
  assert.deepEqual(sent, ['Bearer tok-a']); // the refusal was about A's login
  assert.equal(signedIn(), 'tok-b');
  assert.equal(reloads, 0); // B's own next request finds out whether B's login works
});

test('a late refusal for A, answered after this tab switched to a username or signed out, clears nothing', async () => {
  for (const [body, status] of REFUSALS) {
    for (const then of [() => useUsername('test_reader'), logout]) {
      logout(); localStorage.setItem('animetro.token', 'tok-a'); reloads = 0; sent = [];
      const slow = held();
      answer(slow.reply);
      const late = gql('{Viewer{id}}', {}, { fresh: true }).catch(e => e);
      await slow.asked;
      then();
      const name = savedName();
      slow.release(json(body, status));
      await late;
      assert.deepEqual(sent, ['Bearer tok-a']);
      assert.equal(savedName(), name); // the username chosen meanwhile, if any, is kept
      assert.equal(signedIn(), null);
      assert.equal(reloads, 0);
    }
  }
});

test('a refusal is weighed once its answer is in, after any rate-limit wait: B, signed in during the wait, stays', async () => {
  let n = 0;
  answer(() => (n++ ? json(INVALID, 400) : busy()));
  duringWait(() => localStorage.setItem('animetro.token', 'tok-b')); // B signs in while A's resend waits for its turn
  await assert.rejects(gql('{Viewer{id}}', {}, { fresh: true }));
  assert.deepEqual(sent, ['Bearer tok-a', 'Bearer tok-a']); // the resend left as A: its header was written before the wait
  assert.equal(signedIn(), 'tok-b');
  assert.equal(reloads, 0);
});

test('control: your own login refused after a rate-limit wait, still signed in as you, signs you out', async () => {
  let n = 0;
  answer(() => (n++ ? json(INVALID, 400) : busy()));
  await assert.rejects(mapList(1));
  assert.deepEqual(sent, ['Bearer tok-a', 'Bearer tok-a']);
  assert.equal(signedIn(), null);
  assert.equal(reloads, 1);
});

test("a late answer for A, arriving after B signed in, is never served to B from the cache", async () => {
  const slow = held();
  answer(slow.reply);
  const late = gql('{Viewer{id name}}');
  await slow.asked;
  localStorage.setItem('animetro.token', 'tok-b');
  slow.release(json({ data: { Viewer: { id: 1, name: 'A' } } }));
  assert.equal((await late).Viewer.id, 1); // the page that asked as A gets A's answer (session.ts reloads that page)
  answer(() => json({ data: { Viewer: { id: 2, name: 'B' } } }));
  assert.equal((await gql('{Viewer{id name}}')).Viewer.id, 2);
  assert.deepEqual(sent, ['Bearer tok-a', 'Bearer tok-b']);
});

test('a read that left before a save and answers after it puts the old answer back in the cache', async t => {
  const LIST = 'query($u:Int){ MediaListCollection(userId:$u,type:ANIME){ lists{ entries{ mediaId progress } } } }';
  const list = progress => json({ data: { MediaListCollection: { lists: [{ entries: [{ mediaId: 7, progress }] }] } } });
  const slow = held();
  let progress = 4, reads = 0;
  answer(b => (/^\s*mutation/.test(b.query) ? ((progress = 5), json({ data: { m0: { mediaId: 7, progress: 5 } } })) : reads++ ? list(progress) : slow.reply()));
  const before = gql(LIST, { u: 1 });
  await slow.asked;
  await saveEntries([{ mediaId: 7, progress: 5 }], { retry: false }); // saved, and the cache cleared
  slow.release(list(4)); // what AniList had when the read got there
  await before;
  const shown = (await gql(LIST, { u: 1 })).MediaListCollection.lists[0].entries[0].progress;
  await knownBug(t, 'an answer from before a save, arriving after it, is cached as new: pages show the old progress for up to 5 minutes (saves still check first)',
    () => assert.equal(shown, 5));
});

// ---- a save is sent once by the app, whatever happens to its answer ------------------------------------------------

test('a save whose connection fails, whose answer is cut off, or that AniList fails is sent once: the app never resends it', async () => {
  const outcomes = [
    [() => { throw new TypeError('Failed to fetch'); }, /Couldn't reach AniList/], // no answer at all
    [() => new Response('{"data":{"m0":{"mediaId":7,', { status: 200 }), /empty response/], // cut off after the headers
    [() => json({ errors: [{ message: 'Internal Server Error', status: 500 }], data: null }, 500), /Internal Server Error/],
  ];
  for (const [reply, error] of outcomes) {
    sent = [];
    answer(reply);
    await assert.rejects(saveEntries([{ mediaId: 7, progress: 5 }]), error); // even with gql()'s default retry
    assert.equal(sent.length, 1);
  }
  assert.equal(signedIn(), 'tok-a');
});

// Home's side of the list (backend/library/watching.ts): what you're riding, planning and have paused. AniList is a
// stand-in fetch, so this goes through the real gql().
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unconfirmedStore, watchingLists } from '../../../web/js/backend/library/index.js';

const asked = [];
let viewer; // whose login AniList says it is
globalThis.fetch = async (_, opts) => {
  asked.push(JSON.parse(opts.body));
  const e = (id, extra = {}) => ({ progress: 1, media: { id, title: { romaji: `Show ${id}` } }, ...extra });
  const data = {
    riding: { lists: [{ entries: [e(1, { status: 'CURRENT' }), e(2, { status: 'REPEATING' })] }, { entries: [e(1, { status: 'CURRENT' })] }] },
    planning: { lists: [{ entries: [e(3)] }] },
    paused: { lists: [{ entries: [e(4, { updatedAt: 100 }), e(5, { updatedAt: 300 }), e(6)] }, { entries: [e(4, { updatedAt: 100 })] }] },
  };
  if (viewer) data.Viewer = { id: viewer };
  return new Response(JSON.stringify({ data }), { headers: { 'X-RateLimit-Remaining': '80' } });
};

test('riding, planning and paused: each show once, paused most recently first', async () => {
  const d = await watchingLists(42);
  assert.deepEqual(d.riding.map(x => x.media.id), [1, 2], 'a custom list repeats 1');
  assert.deepEqual(d.planning.map(x => x.media.id), [3]);
  assert.deepEqual(d.paused.map(x => x.media.id), [5, 4, 6], 'no pause date sorts last');
  assert.deepEqual(asked.at(-1).variables, { u: 42 });
  assert.match(asked.at(-1).query, /riding: MediaListCollection\(userId:\$u,type:ANIME,status_in:\[CURRENT,REPEATING\]\)/);
  // Next departure picks the show watched most recently: the same request asks when each riding entry last changed
  assert.match(asked.at(-1).query, /riding: MediaListCollection\([^)]*\)\{ lists\{ entries\{ status progress updatedAt media\{/);
});

test('asked fresh every time: another app may have logged an episode since', async () => {
  const before = asked.length;
  await watchingLists(42);
  await watchingLists(42);
  assert.equal(asked.length, before + 2);
});

test('as an account that can write, it settles the unconfirmed changes of the shows it lists, and only as that account', async () => {
  for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))) localStorage.removeItem(k);
  let t = 1_000_000;
  const A = { riderId: 42, canWrite: true, account: 't:a' }, changes = unconfirmedStore({ storage: () => localStorage, now: () => t, locks: null });
  const lost = (media, sent, before) => { t++; changes.sending(A, [{ media, sent, before }]).settle(media, 'unconfirmed'); };
  lost(1, { progress: 1 }, { status: 'CURRENT', progress: 0 });
  lost(3, { status: 'CURRENT', progress: 2 }, { status: 'PLANNING', progress: 1 });
  lost(4, { status: 'CURRENT' }, { status: 'DROPPED', progress: 1 });
  lost(9, { status: 'COMPLETED', progress: 12 }, { status: 'CURRENT', progress: 11 }); // not among Home's lists
  const ask = (who, after = who) => { let asks = 0; return watchingLists(42, { changes, now: () => t, identity: () => (asks++ ? after : who) }); };
  const open = () => changes.list(A).map(c => c.media);
  t += 10;
  viewer = undefined;
  await ask({ riderId: 42, canWrite: false, account: 'u:a' });
  assert.doesNotMatch(asked.at(-1).query, /Viewer/, 'a username alone has no login to ask about');
  viewer = 77;
  await ask(A);
  viewer = 42;
  await ask(A, { riderId: 77, canWrite: true, account: 't:b' });
  assert.deepEqual(open(), [1, 3, 4, 9], 'someone else\'s login, then or by now, settles nothing');
  const heard = [];
  changes.on({ settled: s => heard.push([s.change.media, s.outcome, s.now, s.auto]) });
  await ask(A);
  assert.deepEqual(open(), [9], 'a show it leaves out says nothing');
  await Promise.resolve();
  assert.deepEqual(heard, [[1, 'saved', { status: 'CURRENT', progress: 1 }, true], [3, 'not-saved', { status: 'PLANNING', progress: 1 }, true], [4, 'differs', { status: 'PAUSED', progress: 1 }, true]], 'nobody asked for it: told as such');
});

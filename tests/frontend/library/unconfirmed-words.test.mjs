// The sentences about a change AniList never confirmed: what it was, what a save or a check says about it, and never
// "saved" or "not saved" for one nobody can say. Each names what you set and, when it differs, what AniList has.
import '../../setup.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { logout, me } from '../../../web/js/backend/account/index.js';
import { changes } from '../../../web/js/backend/library/index.js';
import { checkEntry, foundOut, intended, mayBe, notSaved, planBoard } from '../../../web/js/frontend/library/plan.js';
import { checkedAll, since, whatYouDid } from '../../../web/js/frontend/profile/pending.js';

const result = o => ({ saved: new Map(), changed: new Map(), unknown: [], unconfirmed: [], refused: [], ...o });
const settled = (outcome, sent, now, before = null) => ({ change: { sent, before }, outcome, now });
const of10 = s => `${s} out of 10`;

test('what a change set, in words', () => {
  for (const [sent, words] of [
    [{ progress: 5 }, 'episode 5'], [{ status: 'PAUSED' }, 'Paused'], [{ status: 'COMPLETED', progress: 12 }, 'Completed, ep 12'],
    [{ score: 9 }, 'a score of 9'], [{ score: 0 }, 'no score'], [{ status: 'COMPLETED', score: 8 }, 'Completed and a score of 8'],
  ]) assert.equal(intended(sent), words);
  assert.equal(intended({ score: 9 }, of10), 'a score of 9 out of 10');
  assert.equal(mayBe({ progress: 5 }), 'Episode 5 may or may not be saved.');
});

test('why a save did not happen: unconfirmed is never "not saved", and refused is never "may be saved"', () => {
  assert.equal(notSaved(result({ unconfirmed: [1] }), { progress: 5 }), "AniList didn't confirm episode 5, so it may or may not be saved. Check list to see; nothing is sent again by itself.");
  assert.equal(notSaved(result({ unconfirmed: [1] }), { status: 'PAUSED' }), "AniList didn't confirm the change to Paused, so it may or may not be saved. Check list to see; nothing is sent again by itself.");
  assert.equal(notSaved(result({ refused: [1], error: new Error('Validation error.') }), { progress: 5 }), "AniList didn't save that: Validation error. Nothing was changed.");
  assert.match(notSaved(result({ rateLimited: true }), { progress: 5 }), /nothing was saved/);
  assert.match(notSaved(result({ accountChanged: true, unconfirmed: [1] }), { progress: 5 }), /different AniList account/);
  assert.match(notSaved(result({ unknown: [1] }), { progress: 5 }), /^Couldn't check your list/);
});

test('what a read found out: what AniList has, and what you set when that differs', () => {
  for (const [s, words] of [
    [settled('saved', { progress: 5 }, { status: 'CURRENT', progress: 5 }), 'Saved: AniList has Watching, ep 5.'],
    [settled('saved', { status: 'PLANNING' }, { status: 'PLANNING', progress: 0 }), 'Saved: AniList has Planning.'],
    [settled('not-saved', { progress: 5 }, { status: 'CURRENT', progress: 4 }), 'Not saved: AniList still has Watching, ep 4, not episode 5.'],
    [settled('not-saved', { status: 'PLANNING' }, null), "Not saved: it still isn't on your list."],
    [settled('differs', { progress: 5 }, { status: 'DROPPED', progress: 2 }), 'AniList has Dropped, ep 2 now, not your episode 5. It was left as it is.'],
    [settled('differs', { progress: 5 }, null), "It isn't on your list any more, so AniList doesn't have your episode 5. Nothing was changed."],
    [settled('saved', { score: 9 }, { score: 9 }), 'Saved: AniList has a score of 9.'],
    [{ change: { sent: { progress: 12 }, before: { status: 'CURRENT', progress: 11 } }, outcome: 'not-saved', now: { status: 'PAUSED', progress: 11 } }, 'Not saved: AniList has Paused, ep 11, not episode 12.'], // not "still": the status is new
    [settled('not-saved', { score: 9 }, { score: 0 }), 'Not saved: AniList still has no score for it.'],
    [settled('not-saved', { score: 9 }, { score: 7 }), 'Not saved: AniList still has a score of 7, not a score of 9.'],
    [settled('differs', { score: 9 }, { score: 6 }), 'AniList has a score of 6 now, not your score of 9. It was left as it is.'],
    [settled('saved', { score: 0 }, { score: 0 }), 'Saved: AniList has no score.'],
  ]) assert.equal(foundOut(s), words);
});

test('My pass: what you did and what it was before, when, and what a Check all did', () => {
  const now = Date.UTC(2026, 4, 12, 10), min = 60_000;
  for (const [c, words] of [
    [{ sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } }, 'You set episode 5 (was Watching, ep 4)'],
    [{ sent: { status: 'CURRENT' }, before: { status: 'PLANNING', progress: 0 } }, 'You set Watching (was Planning)'],
    [{ sent: { status: 'PLANNING' }, before: null }, 'You added it to Planning'],
    [{ sent: { status: 'COMPLETED', progress: 12 }, before: null }, 'You added it to Completed, ep 12'],
    [{ sent: { score: 9 }, before: { score: 0 } }, 'You gave it 9 out of 10'],
    [{ sent: { score: 9 }, before: {} }, 'You gave it 9 out of 10'], // what it had before isn't known
    [{ sent: { score: 0 }, before: { score: 9 } }, 'You took your score off (was 9 out of 10)'],
  ]) assert.equal(whatYouDid(c, of10), words);
  assert.deepEqual([10_000, 5 * min, 90 * min, 3 * 1440 * min].map(x => since(now - x, now)), ['just now', '5 min ago', '1 h ago', '3 days ago']);
  const s = ['saved', 'saved', 'not-saved', 'differs'].map(o => settled(o, { progress: 5 }, null));
  assert.equal(checkedAll(s, 0), "Checked: 2 were saved, 1 wasn't saved, 1 is something else on AniList now.");
  assert.equal(checkedAll(s.slice(0, 1), 2), "Checked: 1 was saved. 2 still couldn't be checked, so they may or may not be saved. Try again in a moment.");
  assert.equal(checkedAll([], 1), "Still couldn't be checked, so it may or may not be saved. Try again in a moment.");
});

// Check list for one show, against a stand-in AniList
let list, down, sent;
beforeEach(async () => {
  logout();
  localStorage.setItem('animetro.token', 'account-A');
  for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))) if (k.startsWith('animetro.unconfirmed')) localStorage.removeItem(k);
  list = new Map(); down = false; sent = [];
  globalThis.fetch = async (_, o) => {
    const { query, variables } = JSON.parse(o.body);
    if (/^\{Viewer\{/.test(query)) return new Response(JSON.stringify({ data: { Viewer: { id: 42, name: 'Audit', avatar: null, bannerImage: null, siteUrl: null, options: null } } }));
    if (query.startsWith('mutation')) { sent.push(query); return new Response(JSON.stringify({ data: null, errors: [{ message: 'Validation error.', status: 400 }] })); }
    if (down) return new Response('{}', { status: 500 });
    return new Response(JSON.stringify({ data: { Viewer: { id: 42 }, p0: { mediaList: variables.ids.filter(id => list.has(id)).map(id => ({ mediaId: id, score: 0, updatedAt: 1, ...list.get(id) })) } } }));
  };
  await me();
});
const open = (media, s, before) => changes.sending({ riderId: 42, canWrite: true, account: 't' }, [{ media, sent: s, before }]).settle(media, 'unconfirmed');

test('checkEntry: one read, what it settled and the entry there is; nothing is sent', async () => {
  open(7, { progress: 5 }, { status: 'CURRENT', progress: 4 });
  list.set(7, { status: 'CURRENT', progress: 5 });
  const r = await checkEntry(7);
  assert.equal(r.said, 'Saved: AniList has Watching, ep 5.');
  assert.deepEqual([r.entry.progress, r.settled.outcome], [5, 'saved']);
  const again = await checkEntry(7); // settled already: it says what there is
  assert.deepEqual([again.said, again.settled], ['Checked: AniList has Watching, ep 5.', undefined]);
  assert.deepEqual(await checkEntry(8), { said: "Checked: it isn't on your list.", entry: null });
  assert.deepEqual(sent, []);
});

test('checkEntry: a check that gets no answer, or can\'t read the entry, leaves it uncertain', async () => {
  open(7, { progress: 5 }, { status: 'CURRENT', progress: 4 });
  down = true;
  assert.deepEqual(await checkEntry(7), { said: "Still couldn't check your list, so it may or may not be saved. Check again in a moment." });
  down = false;
  list.set(7, { status: 'SOMETHING_NEW', progress: null });
  assert.deepEqual(await checkEntry(7), { said: "Checked, but AniList didn't say what it is on your list. Check again in a moment." });
  assert.equal(changes.list().length, 1);
});

test('gacha: a refused + Planning says why and can be pressed again; it was never uncertain', async () => {
  const board = planBoard();
  await assert.rejects(board.add(9), { message: "AniList didn't add it: Validation error." });
  assert.match(board.slot(9, true), /data-plan="9"/);
  assert.equal(changes.list().length, 0);
  assert.equal(sent.length, 1);
});

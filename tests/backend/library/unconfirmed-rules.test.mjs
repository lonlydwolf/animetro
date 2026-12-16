// What a list change AniList never confirmed turned out to do, judged from a read of the entry, and when a read may say.
// Pure rules: no storage, no requests, no browser stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judge, provable, checkableFrom, dueAt, expired, sentFields, KEEP, FLIGHT, SETTLE } from '../../../web/js/backend/library/unconfirmed-rules.js';

const plus = { sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 } }; // +1 from episode 4
const plan = { sent: { status: 'PLANNING' }, before: null }; // + Planning on a show that wasn't on the list
const done = { sent: { status: 'COMPLETED', progress: 12 }, before: { status: 'CURRENT', progress: 11 } };
const score = { sent: { score: 8 }, before: { score: 0 } };

test('runs without the browser stand-ins', () => assert.equal(typeof localStorage, 'undefined'));

test('the entry has what was sent: saved; still what it replaced: not saved; anything else: it differs', () => {
  assert.equal(judge(plus, { status: 'CURRENT', progress: 5 }), 'saved');
  assert.equal(judge(plus, { status: 'CURRENT', progress: 4 }), 'not-saved');
  assert.equal(judge(plus, { status: 'CURRENT', progress: 7 }), 'differs', 'logged further elsewhere: never written over');
  assert.equal(judge(done, { status: 'COMPLETED', progress: 12 }), 'saved');
  assert.equal(judge(done, { status: 'CURRENT', progress: 11 }), 'not-saved');
  assert.equal(judge(done, { status: 'COMPLETED', progress: 11 }), 'differs', 'every field sent must match, not just one');
  assert.equal(judge(score, { score: 8 }), 'saved');
  assert.equal(judge(score, { score: 0 }), 'not-saved');
  assert.equal(judge(score, { score: 6.5 }), 'differs');
  assert.equal(judge(score, { score: null }), null, 'AniList left the score out: unknown, not 0');
});

test('+ Planning: in Planning is saved, absent is not saved, any other status is a change made elsewhere', () => {
  assert.equal(judge(plan, { status: 'PLANNING', progress: 0 }), 'saved');
  assert.equal(judge(plan, null), 'not-saved');
  assert.equal(judge(plan, { status: 'COMPLETED', progress: 12 }), 'differs');
  assert.equal(judge(plus, null), 'differs', 'an entry that was there and is gone was removed elsewhere');
});

test('a read that leaves out or nulls a field the change sent says nothing', () => {
  assert.equal(judge(plus, { status: 'CURRENT' }), null);
  assert.equal(judge(plus, { status: 'CURRENT', progress: null }), null);
  assert.equal(judge(done, { status: 'WATCHING', progress: 12 }), null, 'a status AniList may add later is unknown, not a difference');
  assert.equal(judge(score, { status: 'COMPLETED', progress: 12 }, ['status', 'progress']), null, 'a read that asked no score');
  assert.equal(judge(plus, { score: 9 }, ['score']), null);
  assert.equal(judge({ sent: {}, before: null }, null), null, 'a change that set nothing');
});

test('not knowing what the entry was before: never "not saved", only saved or differs', () => {
  const blind = { sent: { score: 8 }, before: {} };
  assert.equal(judge(blind, { score: 8 }), 'saved');
  assert.equal(judge(blind, { score: 0 }), 'differs');
});

test('scores compare as numbers in the rider\'s format', () => {
  assert.equal(judge({ sent: { score: 7.5 }, before: { score: 0 } }, { score: 7.5000000001 }), 'saved');
  assert.equal(judge({ sent: { score: 0 }, before: { score: 9 } }, { score: 0 }), 'saved', 'an undo');
});

test('a read proves something only if it left after the save was over', () => {
  const at = 1_000_000;
  assert.equal(checkableFrom({ at, end: at + 300 }), at + 300);
  assert.equal(provable({ at, end: at + 300 }, at + 299), false, 'asked while the save was still on its way');
  assert.equal(provable({ at, end: at + 300 }, at + 300), true);
  // its page closed before the answer came: whatever happened to it is over FLIGHT after it went out
  assert.equal(checkableFrom({ at }), at + FLIGHT);
  assert.equal(provable({ at }, at + FLIGHT - 1), false);
  assert.equal(provable({ at }, at + FLIGHT), true);
});

test('the automatic check: due SETTLE after the change can be checked, never again once claimed', () => {
  const at = 1_000_000;
  assert.equal(dueAt({ at, end: at + 50 }), at + 50 + SETTLE);
  assert.equal(dueAt({ at }), at + FLIGHT + SETTLE);
  assert.equal(dueAt({ at, end: at + 50, auto: at + SETTLE }), Infinity);
});

test('kept 7 days from when it went out, to the millisecond', () => {
  assert.equal(KEEP, 7 * 24 * 3600_000);
  assert.equal(expired({ until: 5000 }, 4999), false);
  assert.equal(expired({ until: 5000 }, 5000), true);
});

test('the fields a change sets', () => {
  assert.deepEqual(sentFields(done), ['status', 'progress']);
  assert.deepEqual(sentFields({ sent: { status: null, progress: 0 } }), ['progress'], '0 is a value; null is not sent');
});

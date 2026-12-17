// The list changes AniList never confirmed, as this browser keeps them: per account, minimal, across tabs and restarts,
// for 7 days at most, and settled only by a fresh read as their own account. Tabs are stand-in stores sharing one storage.
import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unconfirmedStore, fateOf, PREFIX } from '../../../web/js/backend/library/unconfirmed.js';
import { KEEP, FLIGHT } from '../../../web/js/backend/library/unconfirmed-rules.js';
import { AniListError, NotSent, RateLimited } from '../../../web/js/backend/integrations/anilist/gql.js';

const T0 = Date.UTC(2026, 4, 12, 10); // the fixtures' moment
const A = { riderId: 101, canWrite: true, account: 't:aaa' };
const A2 = { riderId: 101, canWrite: true, account: 't:bbb' }; // the same account, logged in again (a new token)
const B = { riderId: 102, canWrite: true, account: 't:ccc' };
const reader = { riderId: 101, canWrite: false, account: 'u:test_rider' }; // A's username only: anyone could type it

// A browser's storage, which can be told to refuse (private window, full) and counts what it writes.
function disk() {
  const m = new Map();
  const s = {
    refuse: false, writes: 0,
    getItem: k => { if (s.refuse) throw new Error('SecurityError'); return m.get(k) ?? null; },
    full: false, // reads still work, writes don't
    setItem: (k, v) => { if (s.refuse || s.full) throw new Error('QuotaExceededError'); s.writes++; m.set(k, String(v)); },
    removeItem: k => { if (s.refuse) throw new Error('SecurityError'); m.delete(k); },
    key: i => [...m.keys()][i] ?? null,
    get length() { return s.refuse ? 0 : m.size; },
    map: m,
  };
  return s;
}
// One tab (or one page load) over a shared storage and clock.
let ids = 0;
// locks: the browser's Web Locks, shared by its tabs (null: a browser without them, where FLIGHT decides)
const tab = (storage, clock, locks = null) => unconfirmedStore({ storage: () => storage, now: () => clock.t, random: () => `r${++ids}`, locks });
const world = () => { const storage = disk(), clock = { t: T0 }; return { storage, clock, tab: locks => tab(storage, clock, locks) }; };
// Web Locks as a browser keeps them: held until the holder lets go, or its page closes (close()).
function webLocks() {
  const held = new Map(); // name -> how many hold it
  const drop = name => { const n = (held.get(name) ?? 0) - 1; if (n > 0) held.set(name, n); else held.delete(name); };
  return {
    held,
    request: (name, cb) => { held.set(name, (held.get(name) ?? 0) + 1); return Promise.resolve().then(cb).finally(() => { if (held.has(name)) drop(name); }); },
    query: async () => ({ held: [...held.keys()].map(name => ({ name })) }),
    close: () => held.clear(), // the page holding them closed (or crashed)
  };
}
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
const plus = (media, from = 4) => ({ media, sent: { progress: from + 1 }, before: { status: 'CURRENT', progress: from } });
const entries = obj => new Map(Object.entries(obj).map(([k, v]) => [+k, v]));

test('a save is written down before it goes out; confirmed, refused or never sent, it is crossed off at once', () => {
  const w = world(), page = w.tab();
  for (const fate of ['saved', 'refused', 'unsent']) {
    const f = page.sending(A, [plus(1)]);
    assert.equal(page.list(A).length, 1, 'kept while on its way, so a closed page still leaves it');
    f.settle(1, fate);
    assert.deepEqual(page.list(A), [], fate);
  }
  assert.equal(w.storage.map.size, 0);
});

test('only what is needed is kept: the account id, the show, the values and when. No token, name or answer', () => {
  const w = world(), page = w.tab();
  page.sending(A, [{ media: 7, sent: { status: 'PLANNING', progress: undefined, junk: 'x' }, before: null }]).settle(7, 'unconfirmed');
  const [[key, raw]] = [...w.storage.map];
  assert.equal(key, `${PREFIX}101.r${ids}`);
  assert.deepEqual(JSON.parse(raw), { id: `r${ids}`, rider: 101, media: 7, sent: { status: 'PLANNING' }, before: null, at: T0, until: T0 + KEEP, end: T0 });
  assert.doesNotMatch(raw, /aaa|token|test_rider/);
});

test('nothing is kept for a click no account with a login made', () => {
  const w = world(), page = w.tab();
  for (const who of [undefined, reader, { riderId: null, canWrite: true, account: 't:x' }]) page.sending(who, [plus(1)]).settle(1, 'unconfirmed');
  assert.equal(w.storage.map.size, 0);
});

test('each account sees only its own; the same account logged in again finds them; a username alone sees none', () => {
  const w = world(), page = w.tab();
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  page.sending(B, [plus(2)]).settle(2, 'unconfirmed');
  assert.deepEqual(page.list(A).map(c => c.media), [1]);
  assert.deepEqual(page.list(B).map(c => c.media), [2]);
  assert.deepEqual(page.list(A2).map(c => c.media), [1], 'a login that expired and came back as the same account');
  assert.deepEqual(page.list(reader), []);
  assert.deepEqual(page.list(undefined), []);
  assert.deepEqual(w.tab().list(A).map(c => c.media), [1], 'a restart (a new page) finds them in storage');
});

test('a read settles only its own account\'s changes, and only if it left after the save was over', () => {
  const w = world(), page = w.tab();
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed'); // over at T0
  page.sending(B, [plus(1)]).settle(1, 'unconfirmed');
  assert.deepEqual(page.observe(101, T0 - 1, entries({ 1: { status: 'CURRENT', progress: 5 } }), []), [], 'asked before it was over');
  assert.deepEqual(page.observe(103, T0, entries({ 1: { status: 'CURRENT', progress: 5 } }), []), [], 'someone else\'s list');
  const [s] = page.observe(101, T0 + 5, entries({ 1: { status: 'CURRENT', progress: 5 } }), []);
  assert.equal(s.outcome, 'saved');
  assert.deepEqual(s.now, { status: 'CURRENT', progress: 5 });
  assert.deepEqual(page.list(A), [], 'settled: forgotten at once');
  assert.equal(page.list(B).length, 1, 'B\'s change of the same show is untouched');
});

test('an incomplete or error read settles nothing; a confirmed absence does', () => {
  const w = world(), page = w.tab();
  page.sending(A, [plus(1), { media: 2, sent: { status: 'PLANNING' }, before: null }]).settle(1, 'unconfirmed');
  w.clock.t += 10;
  assert.deepEqual(page.observe(101, w.clock.t, entries({ 1: { status: 'CURRENT', progress: null } }), []), [], 'progress nulled by an error');
  assert.deepEqual(page.observe(101, w.clock.t, new Map(), []), [], 'not in the read, not said to be absent');
  // 2 is still on its way (never settled): this page's own save in flight is never judged
  assert.deepEqual(page.observe(101, w.clock.t + FLIGHT, new Map(), [2]), []);
});

test('a change whose page closed before its answer: another page may check it only once FLIGHT has passed', () => {
  const w = world();
  w.tab().sending(A, [{ media: 2, sent: { status: 'PLANNING' }, before: null }]); // the page closes now
  const next = w.tab();
  assert.deepEqual(next.observe(101, T0 + FLIGHT - 1, new Map(), [2]), []);
  assert.deepEqual(next.observe(101, T0 + FLIGHT, new Map(), [2]).map(s => s.outcome), ['not-saved']);
});

test('a save still on its way in another page is never taken for over, however long; once its page closes, it is', async () => {
  const w = world(), locks = webLocks(), sender = w.tab(locks), other = w.tab(locks);
  sender.sending(A, [{ media: 2, sent: { status: 'PLANNING' }, before: null }]); // its answer takes a long time
  await flush();
  assert.equal(locks.held.size, 1, 'held while on its way');
  w.clock.t = T0 + FLIGHT + 3600_000;
  await other.refresh();
  const [c] = other.list(A);
  assert.equal(other.flying(c), 'elsewhere');
  assert.deepEqual(other.observe(101, w.clock.t, new Map(), [2]), [], 'not "not saved" while it may still land');
  assert.deepEqual(other.claim(101, [c.id]), [], 'nor checked');
  locks.close(); // its page closes (or restarts) with the save unanswered
  await other.refresh();
  assert.equal(other.flying(c), null);
  assert.deepEqual(other.observe(101, w.clock.t, new Map(), [2]).map(s => s.outcome), ['not-saved']);
});

test('a save sent after a page last looked at the locks is taken as on its way, however long that page then waits', async () => {
  const w = world(), locks = webLocks(), sender = w.tab(locks), reader = w.tab(locks);
  await reader.refresh(); // looks, then waits for rate-limit room (or is suspended in the background)
  w.clock.t += 5000;
  sender.sending(A, [{ media: 2, sent: { status: 'PLANNING' }, before: null }]); // another tab saves meanwhile
  await flush();
  w.clock.t += FLIGHT + 3600_000; // the wait goes on past FLIGHT
  const [c] = reader.list(A);
  assert.equal(reader.flying(c), 'elsewhere', 'its look can\'t say: not over');
  assert.deepEqual(reader.observe(101, w.clock.t, new Map(), [2]), []);
  assert.deepEqual(reader.claim(101, [c.id]), []);
  await reader.refresh();
  assert.equal(reader.flying(c), 'elsewhere', 'still held');
  locks.close();
  await reader.refresh();
  assert.deepEqual(reader.observe(101, w.clock.t, new Map(), [2]).map(s => s.outcome), ['not-saved'], 'its page gone: over');
});

test('a save whose answer comes lets go of its lock, even before it was granted', async () => {
  const w = world(), locks = webLocks(), page = w.tab(locks);
  page.sending(A, [plus(1)]).settle(1, 'saved'); // answered at once
  page.sending(A, [plus(2)]).settle(2, 'unconfirmed');
  const f = page.sending(A, [plus(3)]);
  await flush();
  assert.deepEqual([...locks.held.keys()].length, 1, 'only the one still on its way');
  f.settle(3, 'refused');
  await flush();
  assert.equal(locks.held.size, 0);
});

test('a change a read settled, written back late by the page that sent it, doesn\'t come back, nor get checked again', () => {
  const w = world(), sender = w.tab(), other = w.tab();
  sender.sending(A, [plus(1)]); // on its way, its page not heard from (no Web Locks here: FLIGHT decides)
  const [[key, sent]] = [...w.storage.map];
  w.clock.t = T0 + FLIGHT;
  assert.equal(other.claim(101, [other.list(A)[0].id]).length, 1, 'its one automatic check');
  assert.deepEqual(other.observe(101, w.clock.t, entries({ 1: { status: 'CURRENT', progress: 5 } }), []).map(s => s.outcome), ['saved']);
  // the sender's answer comes; it hadn't seen that yet, so it writes the change back with its end
  w.storage.map.set(key, JSON.stringify({ ...JSON.parse(sent), end: w.clock.t + 1 }));
  for (const page of [sender, other, w.tab()]) assert.deepEqual(page.list(A), [], 'gone, in every page');
  assert.ok(!w.storage.map.has(key), 'and removed');
  assert.deepEqual(w.tab().observe(101, w.clock.t + 1, entries({ 1: { status: 'CURRENT', progress: 4 } }), []), [], 'never settled twice');
  const marks = [...w.storage.map.keys()].sort();
  assert.equal(marks.length, 2, 'only its marks: no show, no values');
  assert.ok(marks.every(k => /^animetro\.unconfirmed-(checked|done)\.101\.r\d+$/.test(k)), marks.join());
  w.clock.t = T0 + KEEP;
  w.tab().list(A);
  assert.equal(w.storage.map.size, 0, 'the marks go when the change\'s 7 days are up');
});

test('7 days after it went out it is forgotten, checked or not; neither a check nor a claim moves that', () => {
  const w = world(), page = w.tab();
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  const [c] = page.list(A);
  w.clock.t = T0 + KEEP - 1;
  page.claim(101, [c.id]);
  page.observe(101, w.clock.t, new Map(), []); // a read that says nothing about it
  assert.equal(page.list(A)[0].until, T0 + KEEP);
  w.clock.t = T0 + KEEP;
  assert.deepEqual(page.list(A), []);
  assert.equal(w.storage.map.size, 0, 'removed from storage, not just hidden');
});

test('the automatic check is claimed once per change, by any page, ever', () => {
  const w = world(), one = w.tab(), two = w.tab();
  const f = one.sending(A, [plus(1), plus(2)]);
  f.settle(1, 'unconfirmed');
  f.settle(2, 'unconfirmed');
  const ids2 = one.list(A).map(c => c.id);
  assert.equal(one.claim(101, ids2).length, 2);
  assert.deepEqual(two.claim(101, ids2), [], 'another tab finds them used');
  assert.deepEqual(w.tab().claim(101, ids2), [], 'and so does the next start');
  assert.deepEqual(one.claim(102, ids2), [], 'never as another account');
  const hung = one.sending(A, [plus(9)]); // still on its way in this page, however long
  const [h] = one.list(A).filter(c => c.media === 9);
  assert.deepEqual(one.claim(101, [h.id]), [], 'not spent on a save this page is still waiting for');
  hung.settle(9, 'unconfirmed');
  assert.equal(one.claim(101, [h.id]).length, 1);
});

test('Disconnect forgets the account\'s changes; one still on its way is not written back when its answer comes', () => {
  const w = world(), a = w.tab(), b = w.tab();
  a.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  const flight = a.sending(A, [plus(2)]);
  b.sending(B, [plus(3)]).settle(3, 'unconfirmed');
  assert.equal(b.forget(101), 2, 'another tab disconnects A');
  flight.settle(2, 'unconfirmed'); // A's late answer is lost too
  assert.deepEqual(a.list(A), []);
  assert.equal(a.list(B).length, 1, 'B is not touched');
});

test('two tabs writing at once keep each other\'s changes', () => {
  const w = world(), a = w.tab(), b = w.tab();
  const fa = a.sending(A, [plus(1)]), fb = b.sending(A, [plus(2)]);
  fb.settle(2, 'unconfirmed');
  fa.settle(1, 'saved');
  assert.deepEqual(a.list(A).map(c => c.media), [2]);
  assert.deepEqual(b.list(A).map(c => c.media), [2]);
});

test('a newer save of the same entry makes an older unconfirmed one moot, unless the older one was still on its way', () => {
  const w = world(), page = w.tab();
  page.sending(A, [plus(1, 4)]).settle(1, 'unconfirmed'); // +1 to 5, lost
  page.sending(A, [{ media: 1, sent: { score: 9 }, before: { score: 0 } }]).settle(1, 'saved'); // a score: other fields
  assert.equal(page.list(A).length, 1);
  w.clock.t += 1;
  page.sending(A, [plus(1, 5)]).settle(1, 'saved'); // +1 to 6, confirmed: AniList has 6, whatever the first did
  assert.deepEqual(page.list(A), []);
  const slow = page.sending(A, [plus(1, 6)]); // on its way...
  w.clock.t += 1;
  page.sending(A, [plus(1, 6)]).settle(1, 'saved'); // ...while a newer one is confirmed
  slow.settle(1, 'unconfirmed'); // the older one may have landed after it
  assert.equal(page.list(A).length, 1);
  page.sending(A, [plus(1, 4)]).settle(1, 'refused'); // a refused one changes nothing
  assert.equal(page.list(A).length, 1);
});

test('storage refused or full: the change is kept in this page only, and nothing throws', () => {
  const w = world(), page = w.tab();
  w.storage.refuse = true;
  const f = page.sending(A, [plus(1)]);
  f.settle(1, 'unconfirmed');
  assert.deepEqual(page.list(A).map(c => c.media), [1]);
  assert.equal(page.forget(101), 1);
  assert.doesNotThrow(() => page.observe(101, T0, new Map(), [1]));
  w.storage.refuse = false;
  assert.equal(w.storage.writes, 0);
});

test('storage full when a claim is written: this page doesn\'t check it, ever, and the check stays for another page', () => {
  const w = world(), page = w.tab();
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  const [c] = page.list(A);
  w.clock.t += FLIGHT;
  w.storage.full = true;
  assert.deepEqual(page.claim(101, [c.id]), [], 'storage still has it unclaimed: not this page\'s to check');
  assert.ok(page.list(A)[0].auto != null, 'this page takes it as claimed, so it doesn\'t try again');
  assert.deepEqual(page.claim(101, [c.id]), []);
  w.storage.full = false;
  assert.deepEqual(page.claim(101, [c.id]), [], 'still not, once storage has room again');
  assert.deepEqual(w.tab().claim(101, [c.id]).map(x => x.id), [c.id], 'another page (or a restart) checks it once');
});

test('storage filling up between a save going out and its answer: the claim still has to be written down', () => {
  const w = world(), page = w.tab();
  const f = page.sending(A, [plus(1)]); // written down
  w.storage.full = true;
  f.settle(1, 'unconfirmed'); // its end kept in this page's memory only
  const [c] = page.list(A);
  w.clock.t += FLIGHT;
  assert.deepEqual(page.claim(101, [c.id]), [], 'storage has it unclaimed: not this page\'s to check');
  w.storage.full = false;
  assert.deepEqual(page.claim(101, [c.id]), []);
  assert.deepEqual(w.tab().claim(101, [c.id]).map(x => x.id), [c.id], 'checked once, by another page');
});

test('a change storage refused from the start is claimed in this page\'s memory', () => {
  const w = world(), page = w.tab();
  w.storage.refuse = true;
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  const [c] = page.list(A);
  w.clock.t += FLIGHT;
  assert.deepEqual(page.claim(101, [c.id]).map(x => x.id), [c.id]);
  assert.deepEqual(page.claim(101, [c.id]), [], 'once');
});

test('a late answer in a tab that hadn\'t seen Disconnect yet writes its change back: it doesn\'t count, and is dropped', () => {
  const w = world(), page = w.tab(), other = w.tab();
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  const [[key, stale]] = [...w.storage.map];
  w.clock.t += 1000;
  assert.equal(other.forget(101), 1);
  w.storage.map.set(key, stale); // the late writer, from what it last saw
  assert.deepEqual(page.list(A), []);
  assert.deepEqual(other.list(A2), [], 'nor for the same account logged in again');
  assert.ok(!w.storage.map.has(key), 'dropped');
  w.clock.t += 1000;
  page.sending(A2, [plus(2)]).settle(2, 'unconfirmed');
  assert.deepEqual(page.list(A2).map(c => c.media), [2], 'a change made after Disconnect counts');
  w.clock.t += KEEP + 1000;
  page.list(A2);
  assert.equal(w.storage.map.size, 0, 'and the Disconnect mark goes after KEEP, with the rest');
});

test('a tab that hadn\'t seen a claim rewriting its change doesn\'t undo it: the check stays used', () => {
  const w = world(), page = w.tab(), other = w.tab();
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  const [[key, stale]] = [...w.storage.map];
  const [c] = page.list(A);
  w.clock.t += FLIGHT;
  assert.equal(other.claim(101, [c.id]).length, 1);
  w.storage.map.set(key, stale); // rewritten whole by a tab that read it before the claim
  assert.ok(page.list(A)[0].auto != null);
  assert.deepEqual(w.tab().claim(101, [c.id]), [], 'never claimed twice');
  assert.equal(other.observe(101, w.clock.t, entries({ 1: { status: 'CURRENT', progress: 5 } }), []).length, 1);
  w.storage.map.set(key, stale); // settled, then written back late
  assert.deepEqual(w.tab().claim(101, [c.id]), [], 'still used: the mark outlives the change');
});

test('what the storage holds that this version didn\'t write is dropped, not trusted', () => {
  const w = world();
  const good = { id: 'ok', rider: 101, media: 1, sent: { progress: 5 }, before: { status: 'CURRENT', progress: 4 }, at: T0, until: T0 + KEEP, end: T0 };
  w.storage.map.set(`${PREFIX}101.ok`, JSON.stringify(good));
  w.storage.map.set(`${PREFIX}101.moved`, JSON.stringify({ ...good, id: 'moved', rider: 102 })); // key and owner disagree
  w.storage.map.set(`${PREFIX}101.bad`, '{"id":"bad"'); // cut off
  w.storage.map.set(`${PREFIX}101.odd`, JSON.stringify({ ...good, id: 'odd', sent: { status: 'WATCHING' } }));
  w.storage.map.set(`${PREFIX}101.long`, JSON.stringify({ ...good, id: 'long', until: 'never' }));
  w.storage.map.set('animetro.token', 'secret'); // not ours
  assert.deepEqual(w.tab().list(A).map(c => c.id), ['ok']);
  assert.deepEqual([...w.storage.map.keys()], [`${PREFIX}101.ok`, 'animetro.token']);
});

test('listeners hear what a read settled, after the caller is done', async () => {
  const w = world(), page = w.tab(), heard = [];
  page.on({ settled: s => heard.push(s.outcome), changed: () => heard.push('changed') });
  page.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  assert.deepEqual(heard, [], 'nothing runs between the record and the save going out');
  await Promise.resolve();
  page.observe(101, T0, entries({ 1: { status: 'CURRENT', progress: 7 } }), []);
  await Promise.resolve();
  assert.deepEqual(heard, ['changed', 'changed', 'differs', 'changed']);
});

test('a read that left while a save was on its way says nothing about it, even if its page closes before the answer', async () => {
  const w = world(), locks = webLocks(), sender = w.tab(locks), reader = w.tab(locks);
  sender.sending(A, [{ media: 2, sent: { status: 'PLANNING' }, before: null }]);
  await flush();
  w.clock.t += FLIGHT + 1000; // a slow save, long past FLIGHT
  await reader.refresh();
  const asked = w.clock.t;
  locks.close(); // its page closes while the read is out, and something else on the page looks again
  w.clock.t += 500;
  await reader.refresh();
  assert.deepEqual(reader.observe(101, asked, new Map(), [2]), [], 'the save may have landed after the read looked');
  assert.deepEqual(reader.observe(101, w.clock.t, new Map(), [2]).map(s => s.outcome), ['not-saved'], 'a read asked after that can say');
});

test('what one tab settles, the other open tabs hear too, if they are signed in as the same account; nothing more is stored', async () => {
  const w = world(), hears = new Set();
  const open = who => { // a tab with a channel: what one posts, every other one hears
    let mine;
    const tabs = { post: d => { for (const f of hears) if (f !== mine) f(structuredClone(d)); }, hear: f => { mine = f; hears.add(f); } };
    const t = unconfirmedStore({ storage: () => w.storage, now: () => w.clock.t, random: () => `r${++ids}`, locks: null, tabs, identity: () => who }), heard = [];
    t.on({ settled: s => heard.push([s.change.media, s.outcome, s.now]) });
    return { ...t, heard };
  };
  const one = open(A), same = open(A2), other = open(B), name = open(reader);
  one.sending(A, [plus(1)]).settle(1, 'unconfirmed');
  one.observe(101, T0, entries({ 1: { status: 'CURRENT', progress: 7 } }), []);
  await Promise.resolve();
  const found = [[1, 'differs', { status: 'CURRENT', progress: 7 }]];
  assert.deepEqual([one.heard, same.heard, other.heard, name.heard], [found, found, [], []]);
  assert.deepEqual(same.list(), []);
  assert.ok([...w.storage.map.keys()].every(k => k.startsWith('animetro.unconfirmed-done.')), 'only the mark that it is settled');
  for (const junk of [null, 'x', [null], [{ change: { id: 1 } }], [{ change: { rider: 101, id: 'a' }, outcome: 'saved', now: null }]]) for (const f of hears) f(junk);
  await Promise.resolve();
  assert.equal(same.heard.length, 1, 'anything else is dropped');
});

test('every tab can tell what the one automatic check found out from what someone asked for', async () => {
  const w = world(), hears = [], heard = [];
  for (const i of [0, 1]) {
    const tabs = { post: d => hears.forEach((f, j) => { if (j !== i) f(structuredClone(d)); }), hear: f => { hears[i] = f; } };
    const t = unconfirmedStore({ storage: () => w.storage, now: () => w.clock.t, random: () => `r${++ids}`, locks: null, tabs, identity: () => A });
    t.on({ settled: s => heard.push([i, s.change.media, s.auto]) });
    if (i) { t.sending(A, [plus(1)]).settle(1, 'unconfirmed'); t.sending(A, [plus(2)]).settle(2, 'unconfirmed'); hears.tab = t; }
  }
  const there = { status: 'CURRENT', progress: 7 };
  hears.tab.observe(101, T0, entries({ 1: there }), [], undefined, true);
  hears.tab.observe(101, T0, entries({ 2: there }), []);
  await Promise.resolve();
  assert.deepEqual(heard.sort(), [[0, 1, true], [0, 2, undefined], [1, 1, true], [1, 2, undefined]]);
});

test('what a save\'s error says about AniList having done it', () => {
  assert.equal(fateOf(new RateLimited()), 'refused');
  assert.equal(fateOf(new NotSent('reloading')), 'unsent');
  assert.equal(fateOf(new AniListError('Invalid token', 400)), 'refused');
  assert.equal(fateOf(new AniListError('validation', 422, [422, 400])), 'refused');
  assert.equal(fateOf(new AniListError('Internal Server Error', 500)), 'unconfirmed', 'a 5xx may come after the save ran');
  assert.equal(fateOf(new AniListError('mixed', 400, [400, 500])), 'unconfirmed');
  assert.equal(fateOf(new AniListError('no status')), 'unconfirmed');
  assert.equal(fateOf(new Error('AniList returned an empty response.')), 'unconfirmed');
  assert.equal(fateOf(new Error("Couldn't reach AniList. Check your connection and try again.")), 'unconfirmed');
});

// What one page learns about AniList's rate limit, the next page and other tabs know too. Each "page" is a fresh copy of
// the module, sharing localStorage as pages of one browser do.
import '../../../setup.mjs';
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const KEY = 'animetro.rate', NOW = 1_800_000_000_000;
let n = 0;
const page = () => import(`../../../../web/js/backend/integrations/anilist/rate-limit.js?page=${++n}`);
const unix = ms => String(Math.floor((Date.now() + ms) / 1000));
const says = (status, headers) => new Response('{}', { status, headers });
const wait = (p, soft) => Math.max(0, p.waitUntil(soft) - Date.now());

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW }); localStorage.removeItem(KEY); });
afterEach(() => mock.timers.reset());

test('a refusal holds on the next page and in a tab that is already open, until it ends', async () => {
  const [open, first] = [await page(), await page()];
  first.track(says(429, { 'X-RateLimit-Reset': unix(20_000) }));
  const next = await page();
  assert.deepEqual([wait(open), wait(next), wait(next, false)], [20_000, 20_000, 20_000], 'a booked request waits for a refusal too');
  mock.timers.tick(20_000);
  assert.deepEqual([wait(open), wait(next), wait(await page())], [0, 0, 0]);
});

test('running low holds on the next page until the reset, and enough left holds nobody', async () => {
  (await page()).track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '20' }));
  assert.equal(wait(await page()), 0);
  (await page()).track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '2', 'X-RateLimit-Reset': unix(12_000) }));
  const next = await page();
  assert.deepEqual([wait(next), wait(next, false)], [12_000, 0]);
  mock.timers.tick(12_000);
  assert.equal(wait(next), 0);
  await next.gate();
  assert.equal(wait(next), 0, 'the window that is over is not picked up again');
});

test('booking room counts what another page has left', async () => {
  (await page()).track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '4' }));
  let booked = false;
  const p = (await page()).reserve(2).then(() => { booked = true; }); // 4 - 2 is inside the margin of 3
  await new Promise(r => setImmediate(r));
  assert.equal(booked, false);
  mock.timers.tick(60_000);
  await p;
});

test('it only ever makes a page wait longer', async () => {
  const low = await page(), other = await page();
  low.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '1', 'X-RateLimit-Reset': unix(30_000) }));
  other.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '25' }));
  assert.equal(wait(low), 30_000);
  other.track(says(429, { 'X-RateLimit-Reset': unix(40_000) }));
  low.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '25' })); // an answer already on its way
  assert.equal(wait(await page()), 40_000, 'the refusal another page was given is not written over');
});

// `p` books room for two (a check and its save); how long that takes, up to a minute and a half
async function booking(p) {
  const from = Date.now(); let took;
  p.reserve(2).then(() => { took = Date.now() - from; });
  for (let t = 0; t <= 90; t++) { await new Promise(r => setImmediate(r)); if (took !== undefined) return took; mock.timers.tick(1000); }
}
test('what a page heard itself still holds when another page hears of a lower limit', async () => {
  const low = await page(), other = await page();
  low.track(says(200, { 'X-RateLimit-Limit': '90', 'X-RateLimit-Remaining': '8', 'X-RateLimit-Reset': unix(30_000) }));
  other.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '7' })); // a margin of 3, not 9
  assert.equal(wait(low), 30_000);
  assert.equal(await booking(low), 30_000);
});
test('a page that heard of few left long ago still hears that there are few left now', async () => {
  const idle = await page(), other = await page();
  idle.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '1', 'X-RateLimit-Reset': unix(10_000) }));
  mock.timers.tick(61_000);
  other.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '2', 'X-RateLimit-Reset': unix(24_000) }));
  assert.equal(wait(idle), 24_000);
  assert.equal(await booking(idle), 24_000);
});
test('room one page books is taken for the others, and a refusal does not hide how many are left', async () => {
  const [one, two] = [await page(), await page()];
  one.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '6' }));
  assert.equal(await booking(two), 0); // 4 left
  assert.equal(await booking(await page()), 60_000);
  one.track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '4' }));
  (await page()).track(says(429, { 'X-RateLimit-Reset': unix(5_000) }));
  assert.equal(await booking(await page()), 60_000);
});
test('a request sent with retry: false never waits, even if another tab is refused as it goes out', async () => {
  const { gql, RateLimited } = await import('../../../../web/js/backend/integrations/anilist/gql.js');
  const refused = JSON.stringify({ left: 0, limit: 30, resetAt: NOW + 20_000, pausedUntil: NOW + 20_000, heardAt: NOW });
  const get = localStorage.getItem, fetch = globalThis.fetch;
  try {
    for (const looks of [0, 1, 2, 3]) { // the other tab's refusal arrives after this many looks
      let seen = 0, sent = 0;
      globalThis.fetch = async () => { sent++; return new Response('{"data":{"Media":{"id":1}}}'); };
      localStorage.removeItem(KEY);
      localStorage.getItem = k => (k === KEY && seen++ >= looks ? refused : get.call(localStorage, k));
      const end = await Promise.race([gql('mutation{SaveMediaListEntry(mediaId:1){id}}', {}, { retry: false, reserved: true }).then(() => 'sent', e => e), new Promise(r => { setImmediate(() => setImmediate(() => r('waiting'))); })]);
      assert.ok(looks ? end === 'sent' && sent === 1 : end instanceof RateLimited && sent === 0, `after ${looks} looks: ${end}`);
    }
  } finally { localStorage.getItem = get; globalThis.fetch = fetch; }
});

test('what can\'t be right is ignored: damaged, from the future, or a wait longer than there is', async () => {
  const far = { left: 0, limit: 30, heardAt: NOW - 1000, resetAt: NOW + 3_600_000, pausedUntil: NOW + 3_600_000 };
  for (const kept of ['{', 'null', '5', '[]', '{"left":"0"}', JSON.stringify(far), JSON.stringify({ ...far, heardAt: NOW + 5000, resetAt: NOW + 9000 })]) {
    localStorage.setItem(KEY, kept);
    const p = await page();
    assert.equal(wait(p), 0, kept);
    await p.reserve(2);
  }
});

test('what is kept is numbers and times, nothing about who asked', async () => {
  (await page()).track(says(200, { 'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '9' }));
  assert.deepEqual(JSON.parse(localStorage.getItem(KEY)), { left: 9, limit: 30, resetAt: 0, pausedUntil: 0, heardAt: NOW });
});

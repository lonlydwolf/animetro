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

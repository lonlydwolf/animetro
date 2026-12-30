// Your profile, kept in this browser between visits (backend/account/identity.ts): when a page starts with it, when it is
// asked again, and that nothing damaged, edited, late or someone else's is ever used.
import '../../setup.mjs';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { me, identity, logout, useUsername } from '../../../web/js/backend/account/index.js';
import { account, session } from '../../../web/js/backend/account/session.js';
import { digest } from '../../../web/js/backend/integrations/anilist/cache.js';
import { changes } from '../../../web/js/backend/library/unconfirmed.js';

const ME = 'animetro.me', MINUTE = 60_000, DAY = 86_400_000;
const RIDERS = { 'tok-a': 1, 'tok-b': 2 }, realNow = Date.now;
let asked, now, name, hold, answer;
location.reload = () => {};
globalThis.fetch = async (_, { headers, body }) => {
  asked++;
  const token = headers.Authorization?.slice(7), user = { id: token ? RIDERS[token] : 9, name, avatar: { large: '' }, options: {} };
  await hold;
  return answer?.(JSON.parse(body)) ?? new Response(JSON.stringify({ data: token ? { Viewer: user } : { User: user } }));
};
const stored = () => JSON.parse(localStorage.getItem(ME));
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
/** A page of this tab, or of a new one: only what the browser keeps is left. */
const page = async ({ tab = false } = {}) => {
  session.me = session.identity = session.madeFor = undefined;
  if (tab) sessionStorage.removeItem(ME);
  asked = 0;
  const user = await me();
  await settle();
  return { user, asked };
};
/** Nothing but a page starting: the module's own clearing up. */
const start = () => import(`../../../web/js/backend/account/identity.js?start=${Math.random()}`);

beforeEach(() => {
  logout(); now = realNow(); Date.now = () => now; name = 'Rin'; hold = answer = undefined;
  for (let i = localStorage.length; i--;) localStorage.removeItem(localStorage.key(i));
  localStorage.setItem('animetro.token', 'tok-a');
});
afterEach(() => { Date.now = realNow; });

test('a new tab starts with the kept profile without waiting, and asks for it once behind that', async () => {
  assert.equal((await page()).asked, 1);
  assert.equal((await page({ tab: true })).asked, 0, 'just asked, by another tab');
  now += 5 * MINUTE; name = 'Rin the second';
  let go; hold = new Promise(done => { go = done; });
  const { user } = await page({ tab: true });
  assert.equal(user.name, 'Rin', 'shown while AniList is still asked');
  assert.equal(asked, 1);
  go(); await settle();
  now += DAY;
  const next = await page();
  assert.deepEqual([next.user.name, next.asked], ['Rin the second', 0], 'as before, a tab asks once');
  assert.equal((await page({ tab: true })).asked, 1);
});

test('AniList unreachable: the kept profile stays, and the next page tries again', async () => {
  await page();
  now += DAY;
  answer = () => { throw new TypeError('Failed to fetch'); };
  for (let i = 0; i < 2; i++) assert.deepEqual(await page({ tab: !i }).then(p => [p.user.name, p.asked]), ['Rin', 1]);
});

test('30 days after it was fetched it is deleted as a page starts, and not used', async () => {
  await page();
  now += 30 * DAY - 1;
  await start();
  assert.ok(stored());
  now += 1;
  await start();
  assert.equal(stored(), null);
  await page();
  now += 31 * DAY; name = 'New';
  assert.equal((await page()).user.name, 'New');
});

test('damaged or edited, it counts as not kept: for a token and for a username', async () => {
  const change = rider => localStorage.setItem(`animetro.unconfirmed.${rider}.x`, JSON.stringify({ id: 'x', rider, media: 5, sent: { progress: 2 }, before: { progress: 1 }, at: now, until: now + DAY }));
  for (const [as, id, open] of [['token', 1, 1], ['username', 9, 0]]) {
    if (as === 'username') useUsername('Rin');
    for (const rider of [1, 2, 9]) change(rider); // left in this browser by the riders before
    await page();
    const good = stored();
    assert.equal(good.user.canWrite, undefined, 'whether you can save is not kept');
    const bad = [{ ...good, user: { ...good.user, id: 2 } }, { ...good, user: { ...good.user, canWrite: true } }, { ...good, canWrite: true, user: null }, { ...good, user: { ...good.user, name: {} } },
      { ...good, at: { toString: 0 } }, { ...good, at: good.at + 1 }, { ...good, at: null }, { ...good, seal: undefined }, [], null, 5];
    for (const x of [...bad.map(b => JSON.stringify(b)), '{', '', good.user.name]) {
      localStorage.setItem(ME, x);
      sessionStorage.setItem(ME, x);
      const { user, asked } = await page();
      assert.deepEqual([user.id, user.canWrite, asked], [id, as === 'token', 1], `${as}: ${x}`);
      assert.deepEqual([identity().riderId, identity().canWrite, changes.list().length], [id, as === 'token', open]);
      localStorage.setItem(ME, x);
      await start();
      assert.equal(localStorage.getItem(ME), null, x);
    }
    for (const area of [localStorage, sessionStorage]) area.setItem(ME, JSON.stringify({ ...good, canWrite: true })); // beside what is sealed: read by nobody
    assert.equal((await page()).user.canWrite, as === 'token');
  }
});

test('it belongs to one login: another one, and nobody, never get it, and it holds no token', async () => {
  await page();
  const a = localStorage.getItem(ME);
  assert.ok(!a.includes('tok-a'));
  localStorage.setItem('animetro.token', 'tok-b');
  assert.equal((await page()).user.id, 2);
  localStorage.setItem(ME, a);
  localStorage.removeItem('animetro.token');
  assert.equal((await page()).user, null);
  await start();
  assert.equal(stored(), null);
});

test('it is deleted with the login, and an answer from before that does not bring it back', async () => {
  for (const leave of [logout, () => useUsername('Mio'), () => localStorage.setItem('animetro.token', 'tok-b')]) {
    localStorage.setItem('animetro.token', 'tok-a');
    await page();
    now += DAY;
    let go; hold = new Promise(done => { go = done; });
    await page({ tab: true });
    assert.equal(asked, 1);
    leave();
    localStorage.removeItem(ME); // the third is another tab's login, which deletes it there
    go(); await settle(); hold = undefined;
    assert.equal(stored(), null);
  }
});

test('an expired login takes it along, also when only the question behind the page finds out', async () => {
  await page();
  now += DAY;
  answer = () => new Response(JSON.stringify({ data: null, errors: [{ message: 'Invalid token', status: 401 }] }));
  await page({ tab: true });
  assert.deepEqual([localStorage.getItem('animetro.token'), stored()], [null, null]);
});

test('a username AniList no longer knows is said on the next page', async () => {
  useUsername('Rin');
  await page();
  now += DAY;
  answer = () => new Response(JSON.stringify({ data: { User: null }, errors: [{ message: 'Not Found.', status: 404 }] }));
  assert.equal((await page({ tab: true })).user.name, 'Rin');
  await assert.rejects(page(), /No AniList user called "Rin"/);
});

test('the same username again after a logout: an answer from before it neither replaces nor deletes the new copy', async () => {
  const gone = () => new Response(JSON.stringify({ data: { User: null }, errors: [{ message: 'Not Found.', status: 404 }] }));
  for (const late of [undefined, gone]) {
    useUsername('Rin');
    await page();
    now += DAY;
    let go; hold = new Promise(done => { go = done; });
    answer = late;
    await page({ tab: true });
    logout(); useUsername('Rin');
    const before = hold; hold = undefined; answer = undefined; name = 'New';
    await page();
    name = 'Rin'; answer = late;
    go(); await before; await settle(); answer = undefined;
    assert.equal(stored()?.user.name, 'New');
  }
});

const RIN = { id: 1, name: 'Rin', avatar: { large: '' }, bannerImage: null, siteUrl: '', options: { profileColor: 'blue' } };
const SHAPELESS = [{ id: '1' }, { id: 0 }, { name: { bad: 1 } }, { name: null }, { bannerImage: 5 }, { siteUrl: {} }, { avatar: 5 }, { avatar: 'oops' }, { avatar: [] }, { avatar: { large: {} } },
  { options: [] }, { options: true }, { options: { profileColor: 5 } }].map(wrong => ({ ...RIN, ...wrong }));

test('an answer without the shape of a profile is not stored', async () => {
  for (const user of [...SHAPELESS, 5, [], 'Rin']) {
    answer = () => new Response(JSON.stringify({ data: { Viewer: user } }));
    await page();
    assert.deepEqual([localStorage.getItem(ME), sessionStorage.getItem(ME)], [null, null], JSON.stringify(user));
  }
});

test('a copy without the shape of a profile is not used, though its seal is right', async () => {
  // sealed as identity.ts does it
  const fields = 'id name avatar{large} bannerImage siteUrl options{profileColor}';
  const sealed = (user, at = now) => JSON.stringify({ user, at, seal: digest(JSON.stringify([fields, account(), user, at])) });
  for (const area of [localStorage, sessionStorage]) {
    const read = async copy => {
      logout(); localStorage.setItem('animetro.token', 'tok-a');
      area.setItem(ME, copy);
      return (await page()).asked;
    };
    for (const user of [...SHAPELESS, 5, [], null]) assert.equal(await read(sealed(user)), 1, JSON.stringify(user));
    assert.equal(await read(sealed(RIN, String(now))), 1, 'a time that is not a number');
    // and what AniList may really leave out is fine
    for (const none of [{}, { avatar: null }, { avatar: { large: null } }, { siteUrl: null }, { options: null }, { options: { profileColor: null } }]) assert.equal(await read(sealed({ ...RIN, ...none })), 0, JSON.stringify(none));
  }
});

test('localStorage full: a tab asks once, as without the copy for the next visit, and an older copy is asked again', async () => {
  await page();
  now += DAY; name = 'New';
  const set = localStorage.setItem;
  localStorage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  try {
    assert.equal((await page({ tab: true })).user.name, 'Rin');
    assert.deepEqual(await page().then(p => [p.user.name, p.asked]), ['New', 0]);
  } finally { localStorage.setItem = set; }
  await page({ tab: true });
  assert.equal(stored().user.name, 'New');
  localStorage.removeItem(ME);
  localStorage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  try {
    assert.equal((await page({ tab: true })).asked, 1);
    assert.equal((await page()).asked, 0);
  } finally { localStorage.setItem = set; }
});

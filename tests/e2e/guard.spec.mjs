// The guard itself, in both browsers: every way a page has of reaching something is tried against places the fixtures
// don't know and against a trap on this machine, which must stay empty. Real protection, so it isn't taken on trust.
import { spawnSync } from 'node:child_process';
import { test, expect } from './fixtures.mjs';
import { startTrap } from '../support/trap.mjs';

let trap;
test.beforeEach(async () => { trap = await startTrap(); });
test.afterEach(async () => { await trap.close(); });
// a page of the app's own origin without its Content-Security-Policy, which would stop most of these by itself: the
// guard's "Not found"
const open = async (signIn, guard) => {
  const page = await signIn('guest');
  await page.goto(`${guard.origin}/not-a-page`);
  return page;
};

const WAYS = {
  fetch: u => fetch(u, { mode: 'no-cors' }).catch(() => {}),
  'a POST that keeps going': u => fetch(u, { method: 'POST', body: 'x', mode: 'no-cors', keepalive: true }).catch(() => {}),
  XMLHttpRequest: u => new Promise(r => { const x = new XMLHttpRequest(); x.open('GET', u); x.onloadend = r; x.send(); }),
  beacon: u => { navigator.sendBeacon(u, 'x'); },
  picture: u => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = u; }),
  stylesheet: u => new Promise(r => { const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: u }); l.onload = l.onerror = r; document.head.append(l); }),
  script: u => new Promise(r => { const s = Object.assign(document.createElement('script'), { src: u }); s.onload = s.onerror = r; document.head.append(s); }),
  font: u => new FontFace('x', `url(${u})`).load().catch(() => {}),
  sound: u => new Promise(r => { const a = new Audio(u); a.onerror = r; a.onloadeddata = r; a.load(); setTimeout(r, 1500); }),
  embed: u => new Promise(r => { const f = Object.assign(document.createElement('iframe'), { src: u }); f.onload = r; document.body.append(f); setTimeout(r, 1500); }),
  preconnect: u => { document.head.append(Object.assign(document.createElement('link'), { rel: 'preconnect', href: u })); },
};
for (const [way, go] of Object.entries(WAYS)) {
  test(`${way}: an unknown place is refused`, async ({ signIn, guard, expected }) => {
    expected.blocked.push(/not-a-service\.example/);
    const page = await open(signIn, guard);
    await page.evaluate(go, 'https://not-a-service.example/x');
    if (way === 'preconnect') { await page.waitForTimeout(300); return; } // browsers may skip a hint; it must only never arrive anywhere else
    await expect.poll(() => guard.blocked.length).toBeGreaterThan(0);
    expect(guard.blocked[0]).toMatchObject({ kind: 'blocked', service: 'unknown', reason: 'unrecognized destination' });
  });
  test(`${way}: another server on this machine isn't reached`, async ({ signIn, guard, expected, browserName }) => {
    expected.blocked.push(/127\.0\.0\.1|localhost|\[::/);
    const page = await open(signIn, guard);
    const hosts = ['127.0.0.1', 'localhost', 'sub.localhost', ...(way === 'preconnect' && browserName === 'webkit' ? [] : ['localhost.', '[::ffff:127.0.0.1]'])]; // see THIS_MACHINE in fixtures.mjs
    for (const host of hosts) await page.evaluate(go, `http://${host}:${trap.port}/x`);
    await page.waitForTimeout(200);
    expect(trap.hits).toEqual([]);
  });
}

test('a known service without a fixture is refused, not passed on', async ({ signIn, guard, expected }) => {
  expected.blocked.push(/missing fixture/);
  const page = await open(signIn, guard);
  const status = await page.evaluate(() => fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ Staff(id: 1) { id } }' }) }).then(r => r.status));
  expect(status).toBe(501);
  expect(guard.blocked[0].reason).toMatch(/missing fixture: AniList query outside .*Cannot query field "Staff"/);
});

test('a redirect away from the fixtures is refused before the browser can follow it', async ({ signIn, guard, world, expected }) => {
  expected.blocked.push(/redirect to an unrecognized destination/);
  const page = await open(signIn, guard);
  for (const to of [`http://127.0.0.1:${trap.port}/x`, 'https://not-a-service.example/x', 'http://graphql.anilist.co/x']) {
    const stop = world.fail('kitsu', { status: 302, headers: { Location: to } });
    await page.evaluate(() => fetch('https://kitsu.io/api/edge/x').catch(() => {}));
    stop();
  }
  expect(guard.blocked).toHaveLength(3);
  expect(trap.hits).toEqual([]);
});

test('leaving for another site, and opening one in a new tab, are refused', async ({ signIn, guard, expected }) => {
  expected.blocked.push(/not-a-service\.example|127\.0\.0\.1/);
  const page = await open(signIn, guard);
  await page.evaluate(port => { open('https://not-a-service.example/tab'); open(`http://127.0.0.1:${port}/tab`); }, trap.port);
  await page.waitForTimeout(400);
  await page.goto('https://not-a-service.example/').catch(() => {});
  await page.goto(`http://127.0.0.1:${trap.port}/`).catch(() => {});
  expect(guard.blocked.length).toBeGreaterThan(0);
  expect(trap.hits).toEqual([]);
});

test('WebSockets are refused, and peer connections and WebTransport are off', async ({ signIn, guard, expected }) => {
  expected.blocked.push(/WebSocket|unrecognized destination|a server on this machine|^(RTCPeerConnection|WebTransport) off/);
  const page = await open(signIn, guard);
  const ends = await page.evaluate(async port => {
    const socket = u => new Promise(r => { const w = new WebSocket(u); w.onopen = () => r('open'); w.onerror = w.onclose = () => r('refused'); });
    const make = f => { try { f(); return 'made'; } catch { return 'off'; } };
    return [await socket('wss://graphql.anilist.co/x'), await socket(`ws://127.0.0.1:${port}/x`), await socket(`ws://localhost.:${port}/x`),
      make(() => new RTCPeerConnection({ iceServers: [{ urls: `turn:127.0.0.1:${port}?transport=tcp`, username: 'a', credential: 'b' }] })), make(() => new WebTransport(`https://127.0.0.1:${port}/`))];
  }, trap.port);
  expect(ends).toEqual(['refused', 'refused', 'refused', 'off', 'off']);
  expect(trap.hits).toEqual([]);
});

test('no service worker can be put in between', async ({ signIn, guard }) => {
  const page = await open(signIn, guard);
  const state = await page.evaluate(() => navigator.serviceWorker?.register('/js/sw.js').then(r => (r?.installing || r?.active ? 'running' : 'not installed'), () => 'refused') ?? 'none');
  expect(state).not.toBe('running');
});

test('the trap does notice a visitor', async () => {
  await fetch(`http://127.0.0.1:${trap.port}/x`);
  expect(trap.hits).toEqual([{ over: 'tcp', said: 'GET /x HTTP/1.1' }]);
});

// fixtures.mjs fails a test for what its pages were refused: these have to fail, though nothing in them does.
test.describe('a refusal fails its test', () => {
  test.fail();
  test('when the page swallowed the error', async ({ signIn }) => {
    const page = await signIn('guest');
    await page.evaluate(() => fetch('https://not-a-service.example/').catch(() => {}));
  });
  test('when it is something the tests turn off', async ({ signIn }) => {
    const page = await signIn('guest');
    await page.evaluate(() => { try { new RTCPeerConnection(); } catch { /* as a careless page would */ } });
  });
  test('when it was still held back as the test ended', async ({ signIn, world }) => {
    const page = await signIn('guest'), held = world.hold('kitsu', { before: true });
    await page.evaluate(() => { fetch('https://kitsu.io/api/edge/missing').catch(() => {}); });
    await held.arrived();
  });
});

test("the tests' own code has no network either", async () => {
  // in a process of its own, which gets what this one was started with: trying it here would fail the run, as it should
  const r = spawnSync(process.execPath, ['-e', "fetch('https://not-a-service.example/').catch(() => {})"], { env: { ...process.env, ANIMETRO_TEST_REFUSED: '' }, encoding: 'utf8' });
  expect([r.status, r.stderr]).toEqual([1, expect.stringContaining('Refused by the test guard')]);
});

test('tokens stay out of what is written down about a refusal', async ({ guard, world }) => {
  expect(world.writes).toEqual([]);
  const http = await import('node:http');
  await new Promise(resolve => {
    const r = http.request({ host: '127.0.0.1', port: guard.port, path: 'http://not-a-service.example/?access_token=secret', headers: { Host: 'not-a-service.example' } }, res => { res.resume(); res.on('end', resolve); });
    r.end();
  });
  const [entry] = guard.reset();
  expect(entry).toMatchObject({ kind: 'blocked', url: 'http://not-a-service.example/?access_token=%5Bredacted%5D' });
});

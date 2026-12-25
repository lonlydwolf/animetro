// What every browser test starts from: `test` with the app served by a guard of its own, a fresh world of fixtures, a
// fresh browser context and a fixed clock. A test fails if its pages asked for anything the fixtures don't cover, threw
// an error or broke their Content-Security-Policy, whatever else it checked.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect } from '@playwright/test';
import { startGuard } from '../support/guard.mjs';
import { World } from '../support/world.mjs';
import { pageShims, REFUSED } from '../support/page-shims.mjs';
import { NOW } from '../support/catalog.mjs';
import { redactJson, redactText, redactUrl } from '../support/redact.mjs';
import { SWITCH, on } from '../support/backup-sync.mjs';

const web = process.env.ANIMETRO_TEST_WEB;
if (!web) throw new Error('Run the browser tests through npm (npm run test:e2e): they need a build of their own.');

// Chromium's own ways around a proxy, closed: UDP, QUIC, and looking up names itself. loopback goes through the guard too.
const CHROMIUM = ['--force-webrtc-ip-handling-policy', '--webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
  '--font-render-hinting=none', '--force-color-profile=srgb',
  // takes the guard's certificate at once: Playwright's own setting lets each connection fail first and tries again, and
  // now and then a request ran out of tries
  '--ignore-certificate-errors'];
// WebKit doesn't use a proxy for some names of this machine ("localhost.", IPv6 addresses), so there they are stopped in
// the browser. All that gets by is a preconnect: a connection to this machine with nothing said on it.
const THIS_MACHINE = url => /(^|\.)localhost\.?$|^\[/i.test(url.hostname);

export const test = base.extend({
  // one guard per worker: the browser is told its proxy once, at launch
  guard: [async ({}, use) => { // eslint-disable-line no-empty-pattern
    let current;
    const guard = await startGuard({ web, world: () => current });
    await use(Object.assign(guard, { use(world) { current = world; } }));
    await guard.close();
  }, { scope: 'worker' }],
  launchOptions: [async ({ guard, browserName }, use) => {
    await use({ proxy: { server: guard.origin, bypass: browserName === 'chromium' ? '<-loopback>' : undefined }, args: browserName === 'chromium' ? CHROMIUM : [] });
  }, { scope: 'worker' }],

  baseURL: async ({ guard }, use) => { await use(guard.origin); },
  world: async ({ guard }, use) => {
    const world = new World();
    world.origin = guard.origin;
    guard.reset();
    guard.use(world);
    await use(world);
    world.end();
  },
  /** Patterns of refused requests and page errors a test provokes on purpose. */
  expected: async ({}, use) => { await use({ blocked: [], errors: [] }); }, // eslint-disable-line no-empty-pattern
  /** Backup sync is paused in the app. `test.use({ backupSync: true })` runs it switched on (support/backup-sync.mjs). */
  backupSync: [false, { option: true }],

  context: async ({ context, guard, world, expected, browserName, backupSync }, use, info) => {
    const problems = [], console_ = [], off = [];
    await context.clock.install({ time: NOW });
    await context.addInitScript(pageShims());
    if (backupSync) {
      const source = on(readFileSync(join(web, 'js/backend/sync/switch.js'), 'utf8')); // this run's own build
      await context.route(url => SWITCH.test(url.pathname), route => route.fulfill({ contentType: 'text/javascript', body: source }));
    }
    if (browserName === 'webkit') {
      const stopped = url => off.push({ kind: 'blocked', service: 'unknown', url: redactUrl(url), reason: 'a server on this machine' });
      await context.route(THIS_MACHINE, route => { stopped(route.request().url()); return route.abort(); });
      await context.routeWebSocket(THIS_MACHINE, ws => { stopped(ws.url()); return ws.close(); });
    }
    context.on('weberror', e => problems.push(redactText(`page error: ${e.error().stack ?? e.error()}`)));
    context.on('console', m => {
      console_.push({ type: m.type(), text: redactText(m.text()), page: redactText(m.page()?.url() ?? '') });
      const what = m.text().match(REFUSED)?.[1];
      if (what) off.push({ kind: 'blocked', service: 'unknown', url: what, reason: 'off in the tests' });
      if (/Content[- ]Security[- ]Policy/i.test(m.text()) && m.type() === 'error') problems.push(redactText(`CSP: ${m.text()}`));
    });
    await use(context);
    world.end();
    await context.close(); // now, so nothing is still asking while the log is read
    await guard.idle(); // what was held back may only now turn out to have no fixture
    const log = [...guard.reset(), ...off], ok = (list, text) => list.some(p => p.test(text));
    const blocked = log.filter(e => e.kind === 'blocked'), surprises = blocked.filter(e => !ok(expected.blocked, `${e.url} ${e.reason}`));
    const count = {};
    for (const e of log) { (count[e.service] ??= { mocked: 0, blocked: 0, live: 0 }); if (e.kind !== 'app') count[e.service][e.kind]++; else delete count.app; }
    info.annotations.push({ type: 'network', description: JSON.stringify(count) });
    const asked = backupSync ? [] : log.filter(e => e.kind === 'mocked' && e.service === 'simkl'); // paused: not one request, whatever the test is about
    const wrong = [...surprises.map(e => `blocked ${e.method ?? ''} ${e.url}: ${e.reason}`), ...asked.map(e => `asked Simkl while backup sync is paused: ${e.method} ${e.url}`), ...problems.filter(p => !ok(expected.errors, p))];
    if (wrong.length || info.status !== info.expectedStatus) {
      for (const [name, what] of [['network.json', log], ['console.json', console_]]) {
        const path = info.outputPath(name);
        writeFileSync(path, JSON.stringify(redactJson(what), null, 1));
        info.attachments.push({ name, path, contentType: 'application/json' });
      }
    }
    expect(wrong, 'requests the fixtures refused, page errors and CSP violations').toEqual([]);
  },

  /** Opens a page as an account (or 'guest'), with any other stored settings, the way an earlier visit would have left it. */
  signIn: async ({ context, world, guard }, use) => {
    await use(async (account, settings = {}) => {
      const u = world.accounts[account], items = { 'animetro.sound': '0', ...(u?.token ? { 'animetro.token': u.token } : u ? { 'animetro.user': u.name } : {}), ...settings };
      const page = await context.newPage();
      await page.goto(`${guard.origin}/packs/shadow-play/favicon.svg`);
      await page.evaluate(x => { for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, items);
      return page;
    });
  },
});
export { expect, NOW };

/**
 * A bug the tests found that isn't fixed yet. `check` must still fail, so the suite stays green without hiding it: the
 * summary lists it, and the day it's fixed this fails and asks for the ordinary check back.
 */
export async function knownBug(why, check) {
  test.info().annotations.push({ type: 'known bug', description: why });
  const fixed = await Promise.resolve().then(check).then(() => true, () => false);
  expect(fixed, `Fixed, it seems: replace knownBug() with the plain check. (${why})`).toBe(false);
}

/** Waits until a page has what it came for: no loading notice left, fonts in, pictures on screen decoded. */
export async function settled(page) {
  await page.waitForLoadState('load');
  await expect(page.locator('.loading:visible, .skeleton:visible')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => null));
}

// The clock of the tests stands in for the browser's timers and frames too: a frame of its own is a short wait, whether or
// not anything was drawn. A test about what is drawn needs the browser's, and keeps the tests' date.
export const ownFrames = page => page.addInitScript(() => {
  const own = globalThis.__pwClock?.builtins;
  if (!own) throw new Error('Playwright no longer keeps the timers its clock replaced in __pwClock.builtins');
  for (const name of ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame']) globalThis[name] = own[name].bind(globalThis);
});

// What other tabs tell this one waits until deliver(), as if this tab were slow to hear it.
export const deaf = page => page.addInitScript(() => {
  const set = Object.getOwnPropertyDescriptor(BroadcastChannel.prototype, 'onmessage').set, kept = [];
  let open = false;
  Object.defineProperty(BroadcastChannel.prototype, 'onmessage', { set(f) { set.call(this, ev => (open ? f.call(this, ev) : kept.push(() => f.call(this, ev)))); } });
  globalThis.heard = () => kept.length;
  globalThis.deliver = () => { open = true; kept.splice(0).forEach(f => f()); };
});

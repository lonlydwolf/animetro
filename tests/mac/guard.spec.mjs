// The driver's own walls: nothing the page or the app's Swift code asks for gets past the guard, and what can't be done
// without a real window fails instead of reaching for the desktop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { session } from './session.mjs';
import { buildDriver, Driver } from './driver.mjs';
import { startTrap } from '../support/trap.mjs';

const REFUSED = /^blocked /;
test("the page can't reach this machine's other servers or an unknown host", async t => {
  const trap = await startTrap(), d = await session(t, { expected: [REFUSED, /^csp: /, /^page error: /] });
  t.after(() => trap.close());
  // the guard's plain "Not found": a page without the app's Content-Security-Policy, which would stop most of this itself
  d.world.approves = null;
  await d.open('pass.html', { as: 'guest' });
  await d.js('setTimeout(() => { location.href = "https://anilist.co/api/v2/oauth/authorize?client_id=1&state=1" }); return 1');
  for (let i = 0; i < 60 && await d.js('return location.host').catch(() => '') !== 'anilist.co'; i++) await new Promise(r => { setTimeout(r, 50); });
  for (const host of [`127.0.0.1:${trap.port}`, `localhost:${trap.port}`, `localhost.:${trap.port}`, `sub.localhost:${trap.port}`, `[::1]:${trap.port}`, `[::ffff:127.0.0.1]:${trap.port}`, 'not-a-service.example']) {
    for (const scheme of ['http', 'https']) {
      await d.js(`const u = scheme + '://' + host + '/x', add = (tag, o) => document.body.append(Object.assign(document.createElement(tag), o));
        navigator.sendBeacon(u, 'x');
        add('img', { src: u }); add('script', { src: u }); add('link', { rel: 'stylesheet', href: u }); add('iframe', { src: u }); if (scheme === 'http') add('link', { rel: 'preconnect', href: u });
        try { new WebSocket(u.replace('http', 'ws')); } catch {}
        await Promise.race([fetch(u, { mode: 'no-cors' }).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
        return 1;`, { host, scheme });
    }
  }
  await new Promise(r => { setTimeout(r, 400); });
  assert.deepEqual(trap.hits, []);
  assert.ok(d.refused.length > 0, 'content rules saw the loopback requests');
  assert.ok(d.guard.blocked.some(e => e.url.includes('not-a-service.example')));
  assert.equal(await d.js(`try { new RTCPeerConnection(); return 'made'; } catch { return 'off'; }`), 'off');
});

test("the app's picture route only gets what the guard answers", async t => {
  const trap = await startTrap(), d = await session(t, { expected: [REFUSED] });
  t.after(() => trap.close());
  await d.open('pass.html', { as: 'guest' });
  const status = u => d.js("return fetch('__image?u=' + encodeURIComponent(u)).then(r => r.status)", { u });
  assert.equal(await status('https://s4.anilist.co/cover/test.png'), 200);
  assert.equal(await status('https://s4.anilist.co/a/real/cover.jpg'), 404); // no fixture: refused, not fetched
  assert.equal(await status('https://unknown.anilist.co/test.png'), 404); // the app allows it, the guard doesn't know it
  assert.equal(d.guard.blocked.length, 2);
  for (const u of [`http://127.0.0.1:${trap.port}/x`, `https://127.0.0.1:${trap.port}/x`, 'https://not-a-service.example/x']) assert.equal(await status(u), 404); // the app's own rule
  for (const to of [`http://127.0.0.1:${trap.port}/x`, 'https://not-a-service.example/x']) {
    const stop = d.world.fail('images', { status: 302, headers: { Location: to } });
    assert.equal(await status('https://s4.anilist.co/cover/test.png'), 404, to);
    stop();
  }
  const stop = d.world.fail('images', { status: 302, headers: { Location: 'https://media.kitsu.app/test.png' } });
  assert.equal(await status('https://s4.anilist.co/cover/test.png'), 404); // a known service, but the app only follows AniList
  stop();
  assert.deepEqual(trap.hits, []);
});

test("without its guard the driver doesn't start, and losing it means no network", async t => {
  const alone = spawnSync(buildDriver(), [], { encoding: 'utf8', env: { PATH: process.env.PATH }, timeout: 10_000 });
  assert.equal(alone.status, 2);
  assert.match(alone.stderr, /npm run mac:driver/);
  const d = await session(t);
  await d.open('index.html', { as: 'rider' });
  await d.guard.close();
  await d.js('location.reload(); return 1').catch(() => {});
  await d.wait({ text: "Couldn't reach AniList" });
});

test('what the page was refused is there at the end, even swallowed or still held back', async () => {
  const d = await Driver.start({ web: process.env.ANIMETRO_TEST_WEB, out: process.env.ANIMETRO_TEST_RESULTS });
  try {
    await d.open('pass.html', { as: 'guest' });
    await d.js('try { new RTCPeerConnection(); } catch {} return 1');
    const held = d.world.hold('kitsu', { before: true });
    await d.js("fetch('https://kitsu.io/api/edge/missing').catch(() => {}); return 1");
    await held.arrived();
  } finally { await d.close(); }
  assert.deepEqual(d.problems, ['blocked https://kitsu.io/api/edge/missing: missing fixture: Kitsu GET /missing', 'blocked RTCPeerConnection: off in the tests']);
  assert.equal(d.network.kitsu.blocked, 1);
  assert.equal(d.network.unknown.blocked, 1);
});

test("mac:driver's verdict and exit code are false when a step failed or the page was refused something", () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_OPTIONS|NODE_TEST_CONTEXT|ANIMETRO_)/.test(k)));
  const run = (...steps) => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve('./cli.mjs'))], { input: steps.map(s => JSON.stringify(s)).join('\n'), encoding: 'utf8', env, timeout: 60_000 });
    const { ended, ok, failedSteps, problems } = JSON.parse(r.stdout.trim().split('\n').at(-1));
    return { status: r.status, ended, ok, failedSteps, problems: problems.length };
  };
  const open = { do: 'open', page: 'pass.html', as: 'guest' };
  assert.deepEqual(run(open, { do: 'assert', text: 'Log in with AniList' }, { do: 'quit' }), { status: 0, ended: true, ok: true, failedSteps: 0, problems: 0 });
  assert.deepEqual(run(open, { do: 'assert', text: 'not on the page' }), { status: 1, ended: true, ok: false, failedSteps: 1, problems: 0 });
  assert.deepEqual(run(open, { do: 'js', code: "await fetch('https://kitsu.io/api/edge/missing'); return 1" }), { status: 1, ended: true, ok: false, failedSteps: 0, problems: 1 });
});

test("what needs the real app is refused, and a click lands only where a person's could", async t => {
  const d = await session(t);
  await d.open('explore.html', { as: 'guest' });
  await assert.rejects(d.click('a.not-there'), /nothing matches a\.not-there/);
  await assert.rejects(d.click('header a'), /\d+ visible elements match header a: .*Add text or nth/);
  await assert.rejects(d.click('#filters select', { nth: 0 }), /use "select" instead/);
  await assert.rejects(d.type('header a', 'x', { nth: 0 }), /isn't a text field/);
  await assert.rejects(d.press('q', { meta: true }), /needs the real app/);
  await assert.rejects(d.press('Tab'), /needs the real app/);
  await assert.rejects(d.send('moveMouse', { x: 1, y: 1 }), /unsupported command/);
  await assert.rejects(d.send('load', { url: 'https://anilist.co/' }), /takes an animetro:\/\/ address/);
  await d.js(`document.body.insertAdjacentHTML('beforeend', '<input type=file id=f><button id=under>Under</button><div id=over style="position:fixed;inset:0;z-index:99999"></div>'); return 1`);
  await assert.rejects(d.click('#under'), /is covered by div#over/);
  await d.js("document.querySelector('#over').remove(); return 1");
  await assert.rejects(d.click('#f'), /choosing a file needs the real app/);
});

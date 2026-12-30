// The Mac app looks for a newer version of itself: its own request to GitHub (played by the guard), the badge, the button
// and the dialog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { session } from './session.mjs';
import { ID } from '../support/catalog.mjs';
import { release, VERSION } from '../support/services/github.mjs';

const NEXT = '9.8.7', asks = d => d.guard.requests('github').length;
const BADGE = '.update-badge', CHECK = '#check-updates', DIALOG = '.update-dialog[open]';
const count = (d, s) => d.js('return document.querySelectorAll(s).length', { s });
async function asked(d, n) { for (let i = 0; i < 100 && asks(d) < n; i++) await new Promise(r => { setTimeout(r, 30); }); assert.equal(asks(d), n); }
const settle = () => new Promise(r => { setTimeout(r, 300); });

test('a newer version shows a badge on every page after one quiet question', async t => {
  const d = await session(t);
  d.world.release = release(NEXT);
  await d.open('index.html', { as: 'guest' });
  await d.wait({ selector: BADGE });
  assert.equal((await d.inspect(BADGE)).elements[0].attributes['aria-label'], `Update available: Animetro ${NEXT}`);
  assert.equal(await count(d, DIALOG), 0, 'nothing opens by itself');
  await d.open('about.html');
  await d.wait({ selector: BADGE });
  await settle();
  assert.equal(asks(d), 1);
  await d.click(BADGE);
  await d.wait({ selector: DIALOG, text: `Animetro ${NEXT} is out. You have ${VERSION}.` });
  await d.wait({ selector: '.update-notes li', text: 'Night trains: a new night line on My map.' });
  assert.equal(await count(d, '.update-notes a, .update-notes b'), 0);
  assert.doesNotMatch(await d.js("return document.querySelector('.update-notes').innerText"), /Install|Download the image/);
  await d.click('.update-dialog button', { text: 'Copy' });
  await d.wait({ selector: '.update-dialog [data-brew]', text: 'Copied' });
  assert.deepEqual(await d.js('return window.__test.clipboard'), [{ type: 'text/plain', text: 'brew upgrade --cask animetro' }]);
  await d.click('.update-dialog button', { text: 'Not now' });
  await d.wait({ selector: DIALOG, gone: true });
  assert.equal(d.events.filter(e => e.event === 'open').length, 0);
});

test('its links go to the browser, and only to this release on GitHub', async t => {
  // as with any link elsewhere, WebKit opens a connection as soon as it's clicked, and the guard refuses it
  const d = await session(t, { expected: [/^blocked https:\/\/github\.com\/: unrecognized destination$/] });
  d.world.release = release(NEXT, { html_url: 'https://evil.example/' });
  await d.open('about.html', { as: 'guest' });
  await d.click(CHECK);
  await d.wait({ selector: DIALOG });
  await d.click('.update-dialog a', { text: 'Download .dmg' });
  await d.click('.update-dialog a', { text: 'how to install' });
  await d.event('open', e => e.url.includes('/tag/'));
  const RELEASES = 'https://github.com/lonlydwolf/animetro/releases';
  assert.deepEqual(d.events.filter(e => e.event === 'open').map(e => e.url), [`${RELEASES}/download/v${NEXT}/Animetro-${NEXT}-macOS.dmg`, `${RELEASES}/tag/v${NEXT}`]);
  assert.match((await d.where()).url, /about\.html$/);
});

test('hostile notes are only text', async t => {
  const d = await session(t), body = '<img src=x onerror="window.hit=1"><script>window.hit=1</script>\n- [click](javascript:window.hit=1) <a href="https://evil.example">here</a>\n# </div></form><b>out</b>\n- &lt;i&gt;';
  d.world.release = release(NEXT, { body });
  await d.open('about.html', { as: 'guest' });
  await d.click(CHECK);
  await d.wait({ selector: DIALOG });
  await settle();
  const got = await d.js("const n = document.querySelector('.update-notes'); return { tags: [...new Set([...n.querySelectorAll('*')].map(e => e.tagName))].sort(), text: n.innerText, hit: window.hit ?? null }");
  assert.deepEqual(got.tags, ['H3', 'LI', 'P', 'UL']);
  assert.equal(got.hit, null);
  for (const s of ['<img src=x', '<a href="https://evil.example">here</a>', '</div></form><b>out</b>', '&lt;i&gt;']) assert.ok(got.text.includes(s), s);
});

test('asked on About and My pass: up to date, or that it failed; the quiet check says nothing of either', async t => {
  const d = await session(t);
  // an earlier check found one that GitHub doesn't offer any more: its badge goes too
  await d.open('about.html', { as: 'guest', settings: { 'animetro.update': JSON.stringify({ next: 0, release: { version: NEXT, notes: '' } }) } });
  await asked(d, 1);
  await d.wait({ selector: BADGE, gone: true });
  await settle();
  assert.equal(await count(d, `${BADGE}, .toast`), 0);
  await d.click(CHECK);
  await d.wait({ selector: '.toast', text: `You're up to date: ${VERSION} is the latest version.` });
  assert.equal(asks(d), 2, 'however recent the last one was');
  await d.open('pass.html');
  await d.wait({ selector: '#updates', text: `You have version ${VERSION}.` });
  const bad = [
    () => d.world.offline('github'),
    () => d.world.rateLimit('github', { times: Infinity }),
    () => d.world.fail('github', { status: 403, body: '{"message":"API rate limit exceeded"}' }),
    () => d.world.fail('github', { status: 200, body: '{"tag_name":' }),
    () => d.world.fail('github', { status: 200, headers: { 'Content-Type': 'text/html' }, body: '<p>Log in to this Wi-Fi</p>' }),
    () => d.world.fail('github', { status: 200, body: JSON.stringify(release(NEXT, { prerelease: true })) }),
    () => d.world.fail('github', { status: 302, headers: { Location: 'https://s4.anilist.co/cover/test.png' } }), // away from GitHub
  ];
  for (const [i, make] of bad.entries()) {
    const stop = make();
    await d.js("document.querySelector('.toast')?.remove()");
    await d.click(CHECK);
    await d.wait({ selector: '.toast', text: "Couldn't check for updates. Try again later." }).catch(e => { throw new Error(`case ${i}`, { cause: e }); });
    await d.wait({ selector: CHECK, text: 'Check for updates' });
    stop();
  }
  assert.equal(d.guard.requests('images', e => e.url.includes('test.png')).length, 0, 'the redirect was not followed');
  assert.equal(await count(d, `${BADGE}, ${DIALOG}`), 0);
});

test('a quiet check that fails says nothing, and the next page does not ask again', async t => {
  const d = await session(t);
  d.world.offline('github');
  await d.open('about.html', { as: 'guest' });
  await settle();
  const before = asks(d); // macOS itself may repeat a request whose connection dropped
  assert.ok(before > 0);
  assert.equal(await count(d, `${BADGE}, .toast, dialog`), 0);
  assert.deepEqual(d.events.filter(e => e.event === 'console' && e.type === 'page error'), []);
  await d.open('pass.html');
  await settle();
  assert.equal(asks(d), before);
});

test('no page waits for the quiet check, and leaving before it answers is fine', async t => {
  const d = await session(t), held = d.world.hold('github');
  await d.open('about.html', { as: 'guest' }); // ready although GitHub hasn't answered
  await held.arrived();
  await d.open('pass.html');
  await d.wait({ selector: CHECK });
  held.release();
  await settle();
  assert.equal(held.count, 1);
  assert.equal(await count(d, `${BADGE}, .toast`), 0);
});

test('Copy gives the command on an anime page too, which has copy links of its own', async t => {
  const d = await session(t);
  d.world.release = release(NEXT);
  await d.open(`anime.html?id=${ID.lantern}`, { as: 'rider' });
  await d.click(BADGE);
  await d.click('.update-dialog button', { text: 'Copy' });
  await d.wait({ selector: '.update-dialog [data-brew]', text: 'Copied' });
  await settle();
  assert.deepEqual((await d.js('return window.__test.clipboard')).map(c => c.text), ['brew upgrade --cask animetro']);
});

test('the badge is up to date after Back, and shows the notes as they are now', async t => {
  const d = await session(t);
  d.world.release = release(NEXT);
  await d.open('pass.html', { as: 'guest' });
  await d.wait({ selector: BADGE });
  await d.open('about.html');
  d.world.release = release(NEXT, { body: 'Corrected notes' });
  await d.click(CHECK);
  await d.wait({ selector: '.update-notes', text: 'Corrected notes' });
  await d.send('back');
  await d.wait({ selector: '#updates' });
  await d.click(BADGE);
  await d.wait({ selector: '.update-notes', text: 'Corrected notes' });
  await d.click('.update-dialog button', { text: 'Not now' });
  await d.open('about.html');
  d.world.release = release(VERSION);
  await d.click(CHECK);
  await d.wait({ selector: '.toast', text: "You're up to date" });
  await d.send('back');
  await d.wait({ selector: '#updates' });
  await d.wait({ selector: BADGE, gone: true });
});

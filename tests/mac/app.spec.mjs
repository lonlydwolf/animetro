// The Mac app's own code (its animetro:// pages, its window rules, its line to the page), run by the driver.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { session } from './session.mjs';
import { ID } from '../support/catalog.mjs';

const AUTHORIZE = /^https:\/\/anilist\.co\/api\/v2\/oauth\/authorize\?client_id=56211&response_type=token&state=[0-9a-f]{32}$/;
const token = d => d.js("return localStorage.getItem('animetro.token')");

test('My pass tells the window its colors, and again when the mode changes', async t => {
  const d = await session(t);
  await d.open('pass.html', { as: 'rider' });
  assert.deepEqual(await d.event('look').then(({ mode, bg }) => ({ mode, bg })), { mode: 'dark', bg: '#131833' });
  const since = d.events.length;
  await d.click('.mode-btn');
  const light = await d.event('look', e => e.mode === 'light', 5000, since);
  assert.match(light.bg, /^#[0-9a-f]{6}$/i);
  assert.notEqual(light.bg, '#131833');
  assert.equal((await d.event('remember', e => e.mode === 'light', 5000, since)).bg, light.bg); // for the next launch
});

test("logging in: AniList's page opens in the window and its answer logs in My pass", async t => {
  const d = await session(t);
  await d.open('pass.html', { as: 'guest' });
  await d.click('a', { text: 'Log in with AniList' });
  const { url, allowed } = await d.event('navigate', e => e.url.startsWith('https://anilist.co/'));
  assert.match(url, AUTHORIZE);
  assert.equal(allowed, true);
  await d.wait({ selector: '.ic-who', text: 'test_rider' });
  assert.equal(await token(d), d.world.accounts.rider.token);
  assert.equal(await d.js('return location.hash'), '');
  assert.equal(d.events.filter(e => e.event === 'open').length, 0); // not in the browser
});

// Still signed in at AniList, it answers at once, before its page replaces My pass: only the address's hash changes.
async function answerWhileOpen(d) {
  d.world.approves = null;
  await d.open('pass.html', { as: 'guest' });
  await d.js("localStorage.setItem('animetro.loginState', 'started-here'); window.samePage = true");
  await d.callback({ state: 'match' });
  const { allowed } = await d.event('navigate', e => e.url.startsWith('animetro://auth'));
  assert.equal(allowed, false); // the app takes it, the address itself is never opened
}
test('an answer that arrives while My pass is still open logs in', async t => {
  const d = await session(t);
  await answerWhileOpen(d);
  await d.wait({ selector: '.ic-who', text: 'test_rider' });
  assert.equal(await token(d), d.world.accounts.rider.token);
  assert.equal(await d.js('return window.samePage ?? null'), null); // it started the page again to do so
});
// The check above has to be able to fail: the same steps on a throwaway copy of the app without the hashchange listener.
test('...and does not without the listener that notices it', async t => {
  const web = join(process.env.ANIMETRO_TEST_STAGE, '..', 'web-without-hashchange'), login = join(web, 'js/backend/account/login.js');
  cpSync(process.env.ANIMETRO_TEST_WEB, web, { recursive: true });
  const was = readFileSync(login, 'utf8'), now = was.replace("addEventListener('hashchange'", "addEventListener('not-hashchange'");
  assert.notEqual(now, was, 'login.ts has no hashchange listener to take out any more: change this test with it');
  writeFileSync(login, now);
  const d = await session(t, { web });
  await answerWhileOpen(d);
  await assert.rejects(d.wait({ selector: '.ic-who', timeout: 2000 }), /nothing matches|not within/);
  assert.equal(await token(d), null);
  assert.equal(await d.js('return window.samePage'), true);
});

test('an answer with another state is ignored', async t => {
  const d = await session(t);
  await d.open('pass.html', { as: 'guest' });
  await d.js("localStorage.setItem('animetro.loginState', 'started-here')");
  await d.callback({ state: 'somebody-elses' });
  await d.wait({ text: "Ignored a login link this app didn't start" });
  await d.wait({ selector: '#uname' });
  assert.equal(await token(d), null);
  assert.equal(d.guard.requests('anilist', r => r.personal).length, 0);
});

test('a share card is handed over as a whole PNG, with pictures the app fetched', async t => {
  const d = await session(t);
  await d.open('pass.html', { as: 'rider' });
  await d.click('#card');
  await d.wait({ selector: '.share-dialog [data-save]' });
  await d.click('.share-dialog [data-save]');
  const save = await d.event('save');
  assert.equal(save.name, 'test_rider-animetro-pass.png');
  const png = readFileSync(save.file);
  assert.deepEqual([png.length, png.readUInt32BE(16), png.readUInt32BE(20)], [save.bytes, 2400, 1350]);
  const avatar = await d.js(`const r = await fetch('__image?u=' + encodeURIComponent('https://s4.anilist.co/file/anilistcdn/user/avatar/large/b101-test.png')); return [r.status, r.headers.get('Content-Type'), (await r.blob()).size > 100];`);
  assert.deepEqual(avatar, [200, 'image/png', true]);
});

test('with no network the fonts, her pictures and a share card still come from the app itself', async t => {
  const d = await session(t);
  d.world.offline('anilist');
  await d.open('about.html', { as: 'guest' });
  const got = await d.js(`
    const size = name => new Promise(r => { const i = new Image(); i.onload = () => r(i.naturalWidth); i.onerror = () => r(0); i.src = 'packs/shadow-play/' + name; });
    const pictures = await Promise.all(['icon-macos.svg', 'header-dark.svg', 'pose-loading.webp', 'pose-empty.webp', 'pose-complete.webp', 'cat-line.webp', 'cat-year.webp'].map(size));
    const { line } = await import('./js/frontend/brand/cards/shadow-play.js');
    const card = await line({ name: 'Paper Lantern Express 夜行列車', color: '#4db6ac', banner: null, facts: ['2 stops'], progress: 50, rider: 'test_rider', stops: [{ name: '提灯', state: 'done' }, { name: 'Night Shift', state: 'here' }] });
    const png = card.toDataURL('image/png').length; // refused if a picture had come from elsewhere
    const fonts = [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, '')))].sort();
    return { pictures: pictures.every(w => w > 0), png: png > 50000, size: [card.width, card.height], fonts };`);
  assert.deepEqual(got, { pictures: true, png: true, size: [2400, 1350], fonts: ['Dela Gothic One', 'DotGothic16', 'Zen Antique', 'Zen Kaku Gothic New'] });
});

test('copying a card uses the clipboard stand-in, never the real one', async t => {
  const d = await session(t);
  await d.open('pass.html', { as: 'rider' });
  await d.click('#card');
  await d.wait({ selector: '.share-dialog [data-copy]' });
  await d.click('.share-dialog [data-copy]');
  await d.wait({ text: 'Image copied.' });
  assert.equal(await d.js('return window.__test.clipboard[0].type'), 'image/png');
});

test("odd messages, and messages from AniList's page, are ignored", async t => {
  const d = await session(t);
  await d.open('pass.html', { as: 'guest' });
  const since = d.events.length, send = `for (const m of messages) webkit.messageHandlers.animetro.postMessage(m); return new Promise(r => setTimeout(r, 200, 1));`;
  const png = Buffer.from('\x89PNG\r\n\x1a\nrest', 'latin1').toString('base64');
  await d.js(send, { messages: ['look', { type: 'look', mode: 'pink', bg: '#000000' }, { type: 'look', mode: 'dark', bg: 'red' }, { type: 'busy', n: -1 }, { type: 'busy', n: 'many' }, { type: 'save', name: '', data: png }, { type: 'save', name: 'x.png', data: 'bm90IGEgcG5n' }, { type: 'other' }] });
  assert.deepEqual(d.events.slice(since).filter(e => ['look', 'remember', 'save'].includes(e.event)), []);
  assert.equal((await d.status()).scores, 0);
  d.world.approves = null; // AniList's page stays up
  await d.click('a', { text: 'Log in with AniList' });
  for (let i = 0; i < 50 && await d.js('return location.host').catch(() => '') !== 'anilist.co'; i++) await new Promise(r => { setTimeout(r, 50); });
  assert.equal(await d.js('return location.host'), 'anilist.co');
  await d.js(send, { messages: [{ type: 'look', mode: 'light', bg: '#ffffff' }, { type: 'busy', n: 3 }, { type: 'save', name: 'x.png', data: png }] });
  assert.deepEqual(d.events.slice(since).filter(e => ['save'].includes(e.event) || e.bg === '#ffffff'), []);
  assert.equal((await d.status()).scores, 0);
});

test('leaving while scores are saving asks first', async t => {
  const d = await session(t);
  await d.open('rate.html', { as: 'rider' });
  const held = d.world.hold('anilist', { match: r => r.mutation });
  await d.press('9');
  await held.arrived();
  assert.equal((await d.status()).scores, 1);
  await d.click('header a', { text: 'Discover' });
  assert.deepEqual(await d.event('ask').then(({ scores, answer }) => ({ scores, answer })), { scores: 1, answer: 'stay' });
  assert.match((await d.where()).url, /rate\.html$/);
  held.release();
  for (let i = 0; i < 50 && (await d.status()).scores; i++) await new Promise(r => { setTimeout(r, 50); });
  assert.equal((await d.status()).scores, 0);
  assert.equal(d.world.writes.length, 1);
});

test('links elsewhere go to the browser, which here only means they are written down', async t => {
  // WebKit opens a connection to a link's host as soon as it's clicked, before the app turns the click away: the guard
  // refuses that too
  const d = await session(t, { expected: [/^blocked https:\/\/www\.crunchyroll\.com\/: unrecognized destination$/] });
  await d.open(`anime.html?id=${ID.lantern}`, { as: 'rider' });
  await d.click('a[href^="https://www.crunchyroll.com"]', { nth: 0 });
  assert.match((await d.event('open')).url, /^https:\/\/www\.crunchyroll\.com\//);
  assert.match((await d.where()).url, /anime\.html/);
  const since = d.events.length;
  for (const bad of ['file:///etc/hosts', 'x-apple.systempreferences:', 'javascript:1']) await d.js('const a = document.createElement("a"); a.href = url; a.target = "_blank"; document.body.append(a); a.click(); a.remove();', { url: bad });
  await new Promise(r => { setTimeout(r, 200); });
  assert.deepEqual(d.events.slice(since).filter(e => e.event === 'open'), []);
});

test('every page opens in the app', async t => {
  const d = await session(t);
  let as = 'rider';
  for (const page of ['index.html', 'search.html?q=lantern', 'explore.html', 'foryou.html', 'map.html', 'history.html', 'rate.html', 'departures.html', 'gacha.html', 'quiz.html', 'tickets.html', 'pass.html', 'sync.html', 'about.html', `line.html?id=${ID.lantern}`, `anime.html?id=${ID.lantern}`]) {
    const { text } = await d.open(page, as ? { as } : {});
    as = undefined; // stays logged in from page to page
    assert.ok(text.length > 40, `${page}: ${text}`);
    assert.doesNotMatch(text, /\b(undefined|NaN)\b/, page);
  }
});

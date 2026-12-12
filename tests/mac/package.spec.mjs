// Animetro.app as build.sh packages it, checked without opening it: both chips, its signature and plist, the files it
// carries, and those same files running in the driver (what macos/selftest.sh checks, with fixtures instead of AniList).
// Not covered, because it can't be without a window: the packaged program itself starting. macos/selftest.sh does that
// for a release.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { session } from './session.mjs';

const stage = process.env.ANIMETRO_TEST_STAGE, app = join(stage, 'build/Animetro.app'), program = join(app, 'Contents/MacOS/Animetro');
const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: stage, maxBuffer: 64 << 20 });
const files = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => relative(dir, join(e.parentPath, e.name))).sort();

test('the packaged app', { timeout: 5 * 60_000 }, async t => {
  sh('./macos/build.sh');

  await t.test('is one program for Apple Silicon and Intel, from macOS 13 on', () => {
    assert.deepEqual(sh('lipo', '-archs', program).trim().split(' ').sort(), ['arm64', 'x86_64']);
    for (const arch of ['arm64', 'x86_64']) assert.match(sh('otool', '-arch', arch, '-l', program), /minos 13\.0/);
    assert.ok(statSync(program).mode & 0o111);
  });
  await t.test('is signed as it is', () => { sh('codesign', '--verify', '--deep', '--strict', app); });
  await t.test('says what it is', () => {
    const info = JSON.parse(sh('plutil', '-convert', 'json', '-o', '-', join(app, 'Contents/Info.plist')));
    const { version } = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8'));
    assert.deepEqual([info.CFBundleExecutable, info.CFBundleIdentifier, info.CFBundleShortVersionString, info.LSMinimumSystemVersion], ['Animetro', 'local.animetro', version, '13.0']);
    assert.ok(statSync(join(app, 'Contents/Resources', `${info.CFBundleIconFile}.icns`)).size > 1000);
  });
  await t.test('carries exactly the built web app', () => {
    const packed = join(app, 'Contents/Resources/web'), built = join(stage, 'web');
    assert.deepEqual(files(packed), files(built));
    for (const f of files(packed)) assert.ok(readFileSync(join(packed, f)).equals(readFileSync(join(built, f))), f);
  });
  await t.test('has none of the test driver in it, and only links to what macOS has', () => {
    const inside = readFileSync(program, 'latin1');
    for (const word of ['ANIMETRO_DRIVER', 'ViaGuard', 'noLoopback']) assert.ok(!inside.includes(word), word);
    for (const l of sh('otool', '-L', program).split('\n').filter(x => /^\t/.test(x))) assert.match(l, /^\t(\/System\/Library|\/usr\/lib)\//);
  });
});

test('the packaged files run in the app', async t => {
  const d = await session(t, { web: join(app, 'Contents/Resources/web') });
  await d.open('index.html', { as: 'guest' });
  const report = await d.js(`
    localStorage.setItem('animetro.selftest', '1');
    const stored = localStorage.getItem('animetro.selftest') === '1';
    const api = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ Media(id: 9101) { id } }' }) }).then(r => r.json()).then(j => j.data.Media.id === 9101);
    const card = await new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.getContext('2d').drawImage(i, 0, 0); r(c.toDataURL().length > 100); }; i.onerror = () => r(false);
      i.src = '__image?u=' + encodeURIComponent('https://s4.anilist.co/file/anilistcdn/media/anime/cover/small/bx1-test.png'); });
    return { ready: document.documentElement.dataset.ready, header: !!document.querySelector('header.top'), stored, api, card, secure: isSecureContext, clipboard: !!navigator.clipboard, native: !!window.webkit?.messageHandlers?.animetro };`);
  assert.deepEqual(report, { ready: 'ok', header: true, stored: true, api: true, card: true, secure: true, clipboard: true, native: true });
  await d.open('pass.html');
  d.world.approves = null;
  await d.click('a', { text: 'Log in with AniList' });
  assert.match((await d.event('navigate', e => e.url.startsWith('https://anilist.co/'))).url, /^https:\/\/anilist\.co\/api\/v2\/oauth\/authorize\?client_id=56211&response_type=token&state=[0-9a-f]{32}$/);
});

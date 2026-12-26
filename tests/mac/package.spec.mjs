// Animetro.app as build.sh packages it, checked without opening it: both chips, its signature and plist, the files it
// carries, and those same files running in the driver (what macos/selftest.sh checks, with fixtures instead of AniList).
// Then the files a release publishes, made from it by package.sh.
// Not covered, because it can't be without a window: the packaged program itself starting. startup.mjs does that, on
// GitHub's Mac.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
    assert.deepEqual([info.CFBundleExecutable, info.CFBundleIdentifier, info.CFBundleShortVersionString, info.CFBundleVersion, info.LSMinimumSystemVersion], ['Animetro', 'local.animetro', version, version, '13.0']);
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

// The real build.sh on a small project whose package.json has moved on, with stand-ins for the compilers: only the version
// matters here.
test("a build takes package.json's version, and no other", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-bump-'))), bin = join(dir, 'bin'), plist = join(dir, 'build/Animetro.app/Contents/Info.plist');
  const tool = (path, body) => { writeFileSync(path, `#!/bin/sh\n${body}\n`); chmodSync(path, 0o755); };
  for (const d of ['bin', 'web', 'macos', 'node_modules/.bin']) mkdirSync(join(dir, d), { recursive: true });
  for (const f of ['build.sh', 'release.mjs', 'Info.plist', 'Animetro.icns']) cpSync(join(stage, 'macos', f), join(dir, 'macos', f));
  for (const [name, body] of [['swiftc', 'while [ "$1" != -o ]; do shift; done; echo program > "$2"'], ['lipo', 'while [ "$1" != -output ]; do shift; done; echo program > "$2"'], ['codesign', ':']]) tool(join(bin, name), body);
  tool(join(dir, 'node_modules/.bin/tsc'), ':');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  delete env.VERSION;
  const build = (pkg, asked) => {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: pkg }));
    const r = spawnSync(join(dir, 'macos/build.sh'), [], { encoding: 'utf8', env: { ...env, ...(asked !== undefined && { VERSION: asked }) } });
    const info = existsSync(plist) ? JSON.parse(sh('plutil', '-convert', 'json', '-o', '-', plist)) : {};
    return { ok: r.status === 0, said: r.stderr, stamped: [info.CFBundleShortVersionString, info.CFBundleVersion] };
  };
  assert.deepEqual(build('9.8.7'), { ok: true, said: '', stamped: ['9.8.7', '9.8.7'] });
  assert.deepEqual(build('9.9.0', '9.9.0'), { ok: true, said: '', stamped: ['9.9.0', '9.9.0'] });
  for (const [pkg, asked] of [['9.9.1', '9.9.0'], ['9.9.1', ''], ['9.9', undefined]]) {
    const r = build(pkg, asked);
    assert.equal(r.ok, false);
    assert.match(r.said, /package\.json/);
    assert.deepEqual(r.stamped, ['9.9.0', '9.9.0'], 'the last build is left as it was');
  }
});

// Images are mounted beside the runs' folders, not in this run's: were it killed outright with one mounted, the next run
// couldn't clear its folder away. A folder here is named after the process that made it and holds a file that says so. The
// next run clears away what a dead one left, and nothing without that file: anyone may have a folder of such a name.
const temp = join(stage, '../../..'), VOLUMES = 'animetro-volumes-', MARK = 'made-by-animetro-tests';
function volumes(t) {
  const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  const inside = dir => [...sh('mount').matchAll(/ on (.*) \([^()]*\)$/gm)].map(m => m[1]).filter(at => at.startsWith(`${dir}/`));
  for (const name of readdirSync(temp)) {
    const pid = name.match(/^animetro-volumes-([1-9]\d*)$/)?.[1], old = join(temp, name);
    if (!pid || alive(+pid) || !existsSync(join(old, MARK)) || readFileSync(join(old, MARK), 'utf8') !== pid) continue;
    for (const at of inside(old)) sh('hdiutil', 'detach', '-quiet', '-force', at);
    if (!inside(old).length) rmSync(old, { recursive: true, force: true });
  }
  const dir = join(temp, VOLUMES + process.pid);
  mkdirSync(dir);
  writeFileSync(join(dir, MARK), `${process.pid}`);
  t.after(() => { if (readdirSync(dir).join() === MARK) rmSync(dir, { recursive: true }); }); // with anything else in it, it's the next run's to clear
  return dir;
}

// package.sh on a project with the app just built and only what the script reads. Each has its own files, so the checks of
// spoiled ones can go on side by side.
const shipped = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8')).version, NAME = `Animetro-${shipped}-macOS`;
function release(TMPDIR, { stubs = {}, pkg = shipped, log = `# Changelog\n\n## [${pkg}] - 2026-12-20\n\n- A new line.\n`, from } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-pack-'))), out = join(dir, 'build/release');
  mkdirSync(join(dir, 'macos'));
  mkdirSync(join(dir, 'build'));
  for (const f of ['package.sh', 'release.mjs']) cpSync(join(stage, 'macos', f), join(dir, 'macos', f));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: pkg }));
  writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ version: pkg, packages: { '': { version: pkg } } }));
  writeFileSync(join(dir, 'CHANGELOG.md'), log);
  if (from) sh('cp', '-Rc', from, out); else sh('ditto', app, join(dir, 'build/Animetro.app'));
  mkdirSync(join(dir, 'bin'));
  for (const [name, body] of Object.entries(stubs)) { writeFileSync(join(dir, 'bin', name), `#!/bin/sh\n${body}\n`); chmodSync(join(dir, 'bin', name), 0o755); }
  const env = { ...process.env, TMPDIR, PATH: `${join(dir, 'bin')}:${process.env.PATH}` };
  delete env.VERSION;
  const run = (...args) => new Promise(done => { execFile(join(dir, 'macos/package.sh'), args, { env, encoding: 'utf8' }, (e, said, why) => done({ ok: !e, said, why })); });
  const sum = f => writeFileSync(join(out, `${f}.sha256`), execFileSync('shasum', ['-a', '256', f], { cwd: out }));
  return { dir, out, run, sum };
}

test('the files of a release', { timeout: 3 * 60_000 }, async t => {
  const mounts = volumes(t), made = release(mounts), zip = `${NAME}.zip`, dmg = `${NAME}.dmg`;
  mkdirSync(made.out);
  writeFileSync(join(made.out, 'Animetro-0.0.1-macOS.zip'), 'left over');
  const r = await made.run();
  assert.ok(r.ok, r.why);

  await t.test('are the image, the archive, a checksum for each and the text', () => {
    assert.deepEqual(files(made.out), [dmg, `${dmg}.sha256`, zip, `${zip}.sha256`, 'notes.md']);
    for (const f of [zip, dmg]) assert.match(readFileSync(join(made.out, `${f}.sha256`), 'utf8'), new RegExp(`^[0-9a-f]{64} {2}${f}\n$`));
    execFileSync('shasum', ['-a', '256', '-c', `${zip}.sha256`, `${dmg}.sha256`], { cwd: made.out, stdio: 'pipe' }); // as the publishing job does
    assert.match(readFileSync(join(made.out, 'notes.md'), 'utf8'), /^- A new line\.\n\n## Install\n/);
  });
  await t.test('hold the app as it was built, in the image beside a link to Applications', async s => {
    const volume = join(mounts, 'volume');
    mkdirSync(volume);
    sh('hdiutil', 'attach', '-quiet', '-nobrowse', '-noautoopen', '-readonly', '-mountpoint', volume, join(made.out, dmg));
    s.after(() => { sh('hdiutil', 'detach', '-quiet', '-force', volume); rmdirSync(volume); });
    assert.deepEqual(readdirSync(volume).filter(f => !f.startsWith('.')).sort(), ['Animetro.app', 'Applications']);
    assert.equal(readlinkSync(join(volume, 'Applications')), '/Applications');
    const inside = join(volume, 'Animetro.app');
    assert.deepEqual(files(inside), files(app));
    for (const f of files(app)) assert.ok(readFileSync(join(inside, f)).equals(readFileSync(join(app, f))), f);
    sh('codesign', '--verify', '--deep', '--strict', inside);
  });
  await t.test('are refused when something is wrong with them', async () => {
    const spoiled = async (why, spoil) => {
      const p = release(mounts, { from: made.out });
      spoil(p);
      const c = await p.run('check');
      assert.equal(c.ok, false, String(why));
      assert.match(c.why, why);
    };
    const scribble = f => { const b = readFileSync(f); b.fill(0x58, b.length >> 1, (b.length >> 1) + 64); writeFileSync(f, b); };
    // an archive or image made again from an app or folder that isn't right, with a checksum that is
    const rezip = (p, change) => { const own = join(p.dir, 'Animetro.app'); sh('ditto', app, own); change(own); sh('ditto', '-c', '-k', '--keepParent', own, join(p.out, zip)); p.sum(zip); };
    await Promise.all([
      spoiled(/\.dmg doesn't match its checksum/, p => scribble(join(p.out, dmg))),
      spoiled(/\.zip doesn't match its checksum/, p => scribble(join(p.out, zip))),
      spoiled(/\.dmg is damaged/, p => { scribble(join(p.out, dmg)); p.sum(dmg); }),
      spoiled(/\.dmg doesn't match its checksum/, p => cpSync(join(p.out, `${zip}.sha256`), join(p.out, `${dmg}.sha256`))),
      spoiled(/\.dmg\.sha256 is missing/, p => rmSync(join(p.out, `${dmg}.sha256`))),
      spoiled(/\.zip is missing/, p => rmSync(join(p.out, zip))),
      spoiled(/signature doesn't hold/, p => rezip(p, own => appendFileSync(join(own, 'Contents/Resources/web/index.html'), ' '))),
      spoiled(/version 0\.0\.1, but package\.json says/, p => rezip(p, own => sh('plutil', '-replace', 'CFBundleVersion', '-string', '0.0.1', join(own, 'Contents/Info.plist')))),
      spoiled(/isn't for both/, p => rezip(p, own => { const one = join(own, 'Contents/MacOS/Animetro'); sh('lipo', one, '-thin', 'arm64', '-output', `${one}-thin`); renameSync(`${one}-thin`, one); })),
      spoiled(/has to hold Animetro\.app and Applications/, p => { const own = join(p.dir, 'image'); sh('ditto', app, join(own, 'Animetro.app')); sh('hdiutil', 'create', '-quiet', '-volname', 'Animetro', '-srcfolder', own, '-fs', 'HFS+', '-format', 'UDZO', '-ov', join(p.out, dmg)); p.sum(dmg); }),
      spoiled(/isn't a link to \/Applications/, p => { const own = join(p.dir, 'image'); sh('ditto', app, join(own, 'Animetro.app')); symlinkSync('/tmp', join(own, 'Applications')); sh('hdiutil', 'create', '-quiet', '-volname', 'Animetro', '-srcfolder', own, '-fs', 'HFS+', '-format', 'UDZO', '-ov', join(p.out, dmg)); p.sum(dmg); }),
    ]);
  });
  await t.test('stay as they were when making new ones fails, wherever it does', async () => {
    const before = f => readFileSync(join(made.out, f));
    await Promise.all([
      [{ ditto: 'exit 42' }, /^$/],
      [{ hdiutil: '[ "$1" = create ] && exit 1; exec /usr/bin/hdiutil "$@"', sleep: ':' }, /couldn't make/],
      [{ hdiutil: '[ "$1" = verify ] && exit 1; exec /usr/bin/hdiutil "$@"' }, /is damaged/],
      // It says it failed, but the volume is there: it still has to go.
      [{ hdiutil: '/usr/bin/hdiutil "$@" || exit; [ "$1" != attach ]' }, /can't be opened/],
      // Only the second move fails, the one that puts the new files in place.
      [{ mv: '[ "$2" = build/release ] && [ ! -e moved ] && { : > moved; exit 1; }; exec /bin/mv "$@"' }, /^$/],
    ].map(async ([stubs, why]) => {
      const p = release(mounts, { from: made.out, stubs });
      sh('ditto', app, join(p.dir, 'build/Animetro.app'));
      const c = await p.run();
      assert.equal(c.ok, false, Object.keys(stubs)[0]);
      assert.match(c.why, why);
      assert.deepEqual(readdirSync(join(p.dir, 'build')).sort(), ['Animetro.app', 'release'], 'no half-made files');
      assert.deepEqual(files(p.out), files(made.out));
      for (const f of files(p.out)) assert.ok(readFileSync(join(p.out, f)).equals(before(f)), f);
    }));
  });
  await t.test("don't replace a folder with anything else in it", async () => {
    const p = release(mounts, { from: made.out });
    sh('ditto', app, join(p.dir, 'build/Animetro.app'));
    // Only three plain numbers are a version, so a copy somebody kept isn't taken for one of the script's own.
    for (const mine of ['mine.txt', 'Animetro-1.3.0-backup-macOS.zip', 'Animetro-local-macOS.dmg', 'Animetro-1.3-macOS.zip', 'Animetro-1.3.0.1-macOS.zip', 'Animetro-01.3.0-macOS.dmg.sha256', 'Animetro-1.3.0-macOS-macOS.zip', 'Animetro--macOS.zip']) {
      writeFileSync(join(p.out, mine), 'mine');
      const c = await p.run();
      assert.equal(c.ok, false, mine);
      assert.ok(c.why.includes(`isn't a release's: ${mine}.`), c.why);
      assert.deepEqual(files(p.out), [...files(made.out), mine].sort());
      rmSync(join(p.out, mine));
    }
  });
  await t.test("aren't made from another version, or without notes, and the last ones stay", async () => {
    for (const [project, why] of [[{ pkg: '99.0.0' }, /Animetro\.app is version .*, but package\.json says 99\.0\.0/], [{ log: '# Changelog\n' }, /no section/], [{ log: `## [${shipped}]\n\n### Added\n` }, /says nothing/]]) {
      const p = release(mounts, project);
      mkdirSync(p.out);
      writeFileSync(join(p.out, 'Animetro-0.0.1-macOS.zip'), 'the last ones');
      const c = await p.run();
      assert.equal(c.ok, false);
      assert.match(c.why, why);
      assert.deepEqual(files(p.out), ['Animetro-0.0.1-macOS.zip']);
      assert.deepEqual(readdirSync(join(p.dir, 'build')).sort(), ['Animetro.app', 'release']);
    }
  });
  await t.test('leave no volume and no folder behind', () => { assert.deepEqual(readdirSync(mounts), [MARK]); });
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

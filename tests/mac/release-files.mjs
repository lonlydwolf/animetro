// What the tests of a release's files share (release.spec.mjs, release-failures.spec.mjs): the app, a project to pack it in,
// the files made from it once for both, and a safe place to mount images. Two test files, because each has 90 seconds and
// making an image alone takes GitHub's Mac half a minute.
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const stage = process.env.ANIMETRO_TEST_STAGE;
export const app = join(stage, 'build/Animetro.app');
export const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: stage, maxBuffer: 64 << 20 });
export const files = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => relative(dir, join(e.parentPath, e.name))).sort();

// Images are mounted beside the runs' folders, not in this run's: were it killed outright with one mounted, the next run
// couldn't clear its folder away. A folder here is named after the process that made it and holds a file that says so. The
// next run clears away what a dead one left, and nothing without that file: anyone may have a folder of such a name.
const temp = join(stage, '../../..'), VOLUMES = 'animetro-volumes-';
export const MARK = 'made-by-animetro-tests';
export function volumes(t) {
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

// package.sh on a project with the app as build.sh made it and only what the script reads. Each has its own files, so the
// checks of spoiled ones can go on side by side.
export const shipped = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8')).version;
export const NAME = `Animetro-${shipped}-macOS`;
export function release(TMPDIR, { stubs = {}, dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-pack-'))), pkg = shipped, log = `# Changelog\n\n## [${pkg}] - 2026-12-20\n\n- A new line.\n`, from } = {}) {
  const out = join(dir, 'build/release');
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

/** The files package.sh makes, in a project of their own: made by whichever test file asks first, for the rest of the run. */
export async function packed(mounts) {
  const dir = join(stage, 'build/packed'), done = join(dir, 'done');
  if (existsSync(done)) return { dir, out: join(dir, 'build/release') };
  if (!existsSync(app)) sh('./macos/build.sh'); // package.spec.mjs did, unless this file runs alone
  mkdirSync(dir, { recursive: true });
  const made = release(mounts, { dir });
  mkdirSync(made.out);
  writeFileSync(join(made.out, 'Animetro-0.0.1-macOS.zip'), 'left over');
  const r = await made.run();
  if (!r.ok) throw new Error(`package.sh failed: ${r.why}`);
  writeFileSync(done, '');
  return made;
}

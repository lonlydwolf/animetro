// The judge of the start-up check (tests/mac/startup.mjs), tried on programs that only play the app: CI's Mac opens the
// real one, and nothing here does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkStartup, judge, whyNotHere } from '../mac/startup.mjs';

const GOOD = { ready: 'ok', header: true, stored: true, secure: true, clipboard: true, native: true, window: true, refused: true, crashes: 0, escapes: [] };
const HOME = ['fonts.googleapis.com:443', 'fonts.gstatic.com:443', 'offline-check.anilist.co:443'];

// An Animetro.app whose program asks the proxy it was given for `asks`, prints a good report and does `then`.
function app(t, { asks = HOME, then = '' } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-startup-'))), program = join(dir, 'Contents/MacOS/Animetro'), web = join(dir, 'Contents/Resources/web');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const d of [join(dir, 'Contents/MacOS'), web]) mkdirSync(d, { recursive: true });
  writeFileSync(program, `#!${process.execPath}
    const net = require('node:net'), [mode, port] = process.env.ANIMETRO_SELFTEST.split(':');
    if (mode !== 'offline' || process.env.ANIMETRO_WEB) process.exit(9);
    const ask = a => new Promise(r => { const s = net.connect(+port, '127.0.0.1', () => s.write(a.includes(' ') ? a + ' HTTP/1.1\\r\\nHost: x\\r\\n\\r\\n' : 'CONNECT ' + a + ' HTTP/1.1\\r\\nHost: ' + a + '\\r\\n\\r\\n')); s.on('data', d => { if (!/ 403 /.test(d)) process.exit(8); }); s.on('close', r); });
    (async () => { for (const a of ${JSON.stringify(asks)}) await ask(a); process.stdout.write(${JSON.stringify(`${JSON.stringify({ ...GOOD, web })}\n`)}); ${then} })();`);
  chmodSync(program, 0o755);
  return dir;
}

test('an app that starts as it should passes, and everyone it asks for is refused and written down', async t => {
  const { problems, asked } = await checkStartup(app(t, { asks: [...HOME, 'GET http://example.com/x'] }));
  assert.deepEqual(problems, ["it asked for GET http://example.com/x, which starting up doesn't need"]);
  assert.deepEqual(asked, [...HOME, 'GET http://example.com/x']);
  assert.deepEqual((await checkStartup(app(t))).problems, []);
});
test('one that crashes, hangs or is not there fails, even after a good report', async t => {
  assert.deepEqual((await checkStartup(app(t, { then: 'process.exit(3);' }))).problems, ['it ended with exit code 3']);
  assert.deepEqual((await checkStartup(app(t, { then: "process.kill(process.pid, 'SIGSEGV'); setInterval(() => {}, 1000);" }))).problems, ['it ended with SIGSEGV']);
  assert.equal((await checkStartup(app(t, { then: 'setInterval(() => {}, 1000);' }), { timeout: 2000 })).problems[0], 'it hung: still running after 2 s');
  const gone = app(t);
  rmSync(join(gone, 'Contents/MacOS/Animetro'));
  assert.match((await checkStartup(gone)).problems[0], /can't be started.*ENOENT/);
});

const here = realpathSync(tmpdir()), web = join(here, 'Contents/Resources/web');
const problems = ({ report = {}, says, asked = HOME } = {}) => judge({ app: here, code: 0, signal: null, asked, out: says ?? `${JSON.stringify({ ...GOOD, web, ...report })}\n` }).problems;
test('a report that is missing, broken, doubled or says no fails', () => {
  assert.deepEqual(problems(), []);
  assert.deepEqual(problems({ says: '' }), ['it gave no report']);
  for (const says of ['hello\n', '{"ready":"ok"\n', 'null\n', '[]\n', '"ok"\n', `${JSON.stringify(GOOD)}\n${JSON.stringify(GOOD)}\n`]) assert.match(problems({ says }).join(), /isn't one line of JSON/, says);
  for (const k of ['header', 'stored', 'secure', 'clipboard', 'native', 'window', 'refused']) for (const v of [false, 'true', 1, undefined]) assert.equal(problems({ report: { [k]: v } }).length, 1, `${k} ${v}`);
  for (const ready of ['error', 'timeout', undefined]) assert.match(problems({ report: { ready } }).join(), /home isn't ready/);
  for (const crashes of [1, undefined]) assert.match(problems({ report: { crashes } }).join(), /process died/);
  assert.match(problems({ report: { error: 'no' } }).join(), /reported an error: no/);
  for (const escapes of [['RTCPeerConnection'], ['opening https://example.com/'], undefined, 'none']) assert.match(problems({ report: { escapes } }).join(), /tried to get around the closed network/);
  for (const other of [here, undefined]) assert.match(problems({ report: { web: other } }).join(), /not from the app's own/);
});
test('asking for anything else fails, and so does asking nobody', () => {
  assert.deepEqual(problems({ asked: HOME.filter(a => !a.includes('gstatic')) }), [], 'WebKit may skip a preconnect');
  for (const other of ['graphql.anilist.co:443', 's4.anilist.co:443', 'a.animethemes.moe:443', 'example.com:443', 'fonts.googleapis.com:80']) assert.deepEqual(problems({ asked: [...HOME, other] }), [`it asked for ${other}, which starting up doesn't need`]);
  const silent = problems({ asked: [] });
  assert.equal(silent.length, 2);
  for (const p of silent) assert.match(p, /may not have been closed/);
});
test("it refuses to run anywhere but on GitHub's own Macs", () => {
  const ci = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' };
  assert.equal(whyNotHere(ci, 'darwin'), null);
  for (const [env, platform] of [[{}, 'darwin'], [{ CI: 'true' }, 'darwin'], [{ ...ci, RUNNER_ENVIRONMENT: 'self-hosted' }, 'darwin'], [{ ...ci, GITHUB_ACTIONS: '' }, 'darwin'], [ci, 'linux']]) assert.match(whyNotHere(env, platform), /only runs on GitHub's own Macs/);
  const env = { ...process.env };
  for (const k of ['GITHUB_ACTIONS', 'RUNNER_ENVIRONMENT']) delete env[k];
  for (const [file, ...args] of [['../mac/startup.mjs', '/nowhere.app'], ['../cli.mjs', 'startup']]) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve(file)), ...args], { encoding: 'utf8', env });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /only runs on GitHub's own Macs/);
    assert.equal(r.stdout, '', 'before it builds or starts anything');
  }
});

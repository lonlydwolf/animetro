// Plain Node tests have no network, and a run cleans up after itself however it ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = name => fileURLToPath(import.meta.resolve(name));
const env = extra => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_OPTIONS|NODE_TEST_CONTEXT|ANIMETRO_)/.test(k))), ...extra });

test('fetch, sockets, name lookups and datagrams are refused; loopback works', () => {
  const r = spawnSync(process.execPath, ['--import', here('../support/no-network.mjs'), here('./sealed-probe.mjs')], { encoding: 'utf8', env: env() });
  assert.equal(r.status, 1, 'a process that tried fails, though its code caught every error');
  assert.match(r.stderr, /Refused by the test guard.*connection to 192\.0\.2\.1/);
  const got = JSON.parse(r.stdout);
  assert.equal(got.loopback, 'ok');
  assert.equal(got['looking up an address'], 'ok');
  for (const [way, said] of Object.entries(got)) if (said !== 'ok') assert.match(said, /ENETBLOCKED|Blocked by the test guard/, way);
});

// A run in a folder of its own for the test, whose only step is a process that starts another and never ends.
const start = (t, ...how) => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-runs-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const child = spawn(process.execPath, [here('./run-probe.mjs'), ...how], { env: env({ ANIMETRO_TEST_TMP: tmp }), stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  return { tmp, child, stages: () => (existsSync(join(tmp, 'animetro-tests')) ? readdirSync(join(tmp, 'animetro-tests')) : []),
    said: re => new Promise((resolve, reject) => { const look = () => { const m = out.match(re); if (m) resolve(m); }; child.stdout.on('data', d => { out += d; look(); }); child.on('exit', () => reject(new Error(`ended first: ${out}`))); look(); }),
    ended: new Promise(r => { child.on('exit', r); }) };
};
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = async pid => { for (let i = 0; i < 100 && alive(pid); i++) await new Promise(r => { setTimeout(r, 50); }); return !alive(pid); };

test("a request a step's code tried to make fails the run and is in its summary, even if the code caught the error", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-runs-')));
  try {
    const r = spawnSync(process.execPath, [here('./run-probe.mjs'), 'refused'], { env: env({ ANIMETRO_TEST_TMP: tmp }), encoding: 'utf8' });
    const { ok, network, log, steps: [step] } = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.equal(ok, false);
    assert.match(log, /token="\[redacted\]"/);
    assert.doesNotMatch(r.stdout, /cret/, 'on the screen, in the log or in the summary');
    assert.deepEqual(network, { unknown: { mocked: 0, blocked: 1, live: 0 }, anilist: { mocked: 0, blocked: 1, live: 0 } });
    assert.deepEqual(step.failures.map(f => f.error), ['refused: connection not-a-service.example', 'refused: connection graphql.anilist.co']);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test('an interrupted run stops its processes and removes its folder', { timeout: 30_000 }, async t => {
  const run = start(t), [, inner] = await run.said(/inner (\d+)/);
  assert.equal(run.stages().length, 1);
  run.child.kill('SIGINT');
  await run.ended;
  assert.ok(await gone(+inner));
  assert.deepEqual(run.stages(), []);
});
for (const when of ['a moment after it started', 'later', 'after its step had gone, leaving an orphan,']) test(`what a run killed ${when} left is cleared away by the next one, and nothing else is`, { timeout: 30_000 }, async t => {
  const orphan = when.includes('orphan'), run = start(t, ...(orphan ? ['orphan'] : [])), [, inner] = await run.said(/inner (\d+)/);
  if (when !== 'a moment after it started') await run.said(orphan ? /left/ : /noted/);
  // somebody looking at the run: its folder and ID are in their command and in a note in their environment, but they
  // aren't the run's
  const bystander = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', join(run.tmp, 'animetro-tests', run.stages()[0]), `ANIMETRO_TEST_RUN=${run.stages()[0]}`], { stdio: 'ignore', env: env({ NOTE: `looking at ANIMETRO_TEST_RUN=${run.stages()[0]} for a review`, LINES: `a\nANIMETRO_TEST_RUN=${run.stages()[0]}\nb` }) });
  t.after(() => bystander.kill('SIGKILL'));
  run.child.kill('SIGKILL');
  await run.ended;
  assert.ok(alive(+inner));
  const next = spawnSync(process.execPath, ['-e', `import(${JSON.stringify(here('../support/runs.mjs'))}).then(m => m.prune())`], { env: env({ ANIMETRO_TEST_TMP: run.tmp }), encoding: 'utf8' });
  assert.equal(next.status, 0, next.stderr);
  assert.ok(await gone(+inner));
  assert.deepEqual(run.stages(), []);
  await new Promise(r => { setTimeout(r, 200); }); // for the news of its end to arrive, had it been stopped
  assert.equal(bystander.signalCode, null);
});

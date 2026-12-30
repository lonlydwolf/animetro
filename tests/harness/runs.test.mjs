// Where test runs are listed: one place for each user of the computer, so that every run sees every other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const runs = import.meta.resolve('../support/runs.mjs');
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_OPTIONS|NODE_TEST_CONTEXT|ANIMETRO_)/.test(k)));
// asked in a process of its own; only reads, since these are the real runs
const ask = (what, env) => spawnSync(process.execPath, ['-e', `import(${JSON.stringify(runs)}).then(m => console.log(JSON.stringify(${what})))`], { env: { ...clean, ...env }, encoding: 'utf8' });
const folder = t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-place-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('two terminals with different temporary folders list their runs in the same place', t => {
  const dir = folder(t), places = ['a', 'b'].map(d => { mkdirSync(join(dir, d)); return JSON.parse(ask('m.stages()', { TMPDIR: join(dir, d) }).stdout); });
  assert.equal(places[0], places[1]);
  assert.ok(places[0].endsWith(`-${process.getuid()}`), 'and another user in another');
});

test("ANIMETRO_TEST_TMP keeps the harness's own runs apart", t => {
  const dir = folder(t);
  assert.equal(JSON.parse(ask('m.stages()', { ANIMETRO_TEST_TMP: dir }).stdout), join(dir, 'animetro-tests'));
  assert.deepEqual(JSON.parse(ask('m.listRuns()', { ANIMETRO_TEST_TMP: dir }).stdout), []);
});

for (const [what, make] of [['a link to somewhere else', (place, dir) => symlinkSync(dir, place)], ['a file', place => writeFileSync(place, '')], ['a folder others can write to', place => { mkdirSync(place); chmodSync(place, 0o777); }]])
  test(`${what} in its place is refused, not followed or cleared away`, t => {
    const dir = folder(t);
    make(join(dir, 'animetro-tests'), dir);
    for (const f of ['m.listRuns()', 'm.prune()', "new m.Run('probe')"]) {
      const r = ask(f, { ANIMETRO_TEST_TMP: dir });
      assert.equal(r.status, 1, f);
      assert.match(r.stderr, /isn't a folder that only you can write to/, f);
    }
  });

test('clearing up removes the folder a run was found in, whatever its record says', t => {
  const dir = folder(t), run = join(dir, 'animetro-tests', 'killed'), other = join(dir, 'other');
  mkdirSync(run, { recursive: true, mode: 0o700 });
  mkdirSync(other);
  writeFileSync(join(run, 'owner.json'), JSON.stringify({ pid: 2 ** 30, id: 'other', dir: other })); // no such process
  assert.equal(ask('m.prune()', { ANIMETRO_TEST_TMP: dir }).status, 0);
  assert.ok(existsSync(other));
  assert.ok(!existsSync(run));
});

test('pruning keeps failed and incomplete runs separately so passing runs never evict failure evidence', t => {
  const dir = folder(t), results = join(dir, 'results');
  const add = (id, summary) => {
    mkdirSync(join(results, id), { recursive: true });
    if (summary !== undefined) writeFileSync(join(results, id, 'summary.json'), JSON.stringify(summary));
  };
  add('20261230-000001-fail01', { ok: false });
  add('20261230-000002-crash1'); // missing summary.json
  for (let i = 1; i <= 15; i++) add(`20261230-0001${String(i).padStart(2, '0')}-pass${String(i).padStart(2, '0')}`, { ok: true });

  assert.equal(ask(`m.prune(${JSON.stringify(results)})`, { ANIMETRO_TEST_TMP: dir }).status, 0);
  const kept = readdirSync(results).sort();
  assert.ok(kept.includes('20261230-000001-fail01'), 'failed run survived 15 later passing runs');
  assert.ok(kept.includes('20261230-000002-crash1'), 'incomplete run survived 15 later passing runs');
  assert.equal(kept.filter(d => d.includes('-pass')).length, 12);
  assert.ok(!kept.includes('20261230-000101-pass01'), 'oldest passing runs were pruned');
});

test('pruning caps failed runs at 12 so failure artifacts stay bounded', t => {
  const dir = folder(t), results = join(dir, 'results');
  for (let i = 1; i <= 15; i++) {
    const id = `20261230-0002${String(i).padStart(2, '0')}-fail${String(i).padStart(2, '0')}`;
    mkdirSync(join(results, id), { recursive: true });
    writeFileSync(join(results, id, 'summary.json'), JSON.stringify({ ok: false }));
  }

  assert.equal(ask(`m.prune(${JSON.stringify(results)})`, { ANIMETRO_TEST_TMP: dir }).status, 0);
  const kept = readdirSync(results).sort();
  assert.equal(kept.length, 12);
  assert.ok(!kept.includes('20261230-000201-fail01'));
  assert.ok(kept.includes('20261230-000215-fail15'));
});

test('pruning protects runs still initializing in stages so they never evict an older failure', t => {
  const dir = folder(t), results = join(dir, 'results');
  for (let i = 1; i <= 12; i++) {
    const id = `20261230-0003${String(i).padStart(2, '0')}-fail${String(i).padStart(2, '0')}`;
    mkdirSync(join(results, id), { recursive: true });
    writeFileSync(join(results, id, 'summary.json'), JSON.stringify({ ok: false }));
  }
  const starting = '20261230-000399-init01';
  mkdirSync(join(dir, 'animetro-tests', starting), { recursive: true, mode: 0o700 }); // no owner.json yet
  mkdirSync(join(results, starting), { recursive: true }); // no summary.json yet

  assert.equal(ask(`m.prune(${JSON.stringify(results)})`, { ANIMETRO_TEST_TMP: dir }).status, 0);
  const kept = readdirSync(results).sort();
  assert.equal(kept.length, 13);
  assert.ok(kept.includes('20261230-000301-fail01'), 'oldest failure survived');
  assert.ok(kept.includes(starting), 'initializing run survived');
});

test('concurrent pruners never count a disappearing pass as a failure', async t => {
  const dir = folder(t), results = join(dir, 'results');
  for (let i = 1; i <= 12; i++) {
    const id = `20261230-0004${String(i).padStart(2, '0')}-fail${String(i).padStart(2, '0')}`;
    mkdirSync(join(results, id), { recursive: true });
    writeFileSync(join(results, id, 'summary.json'), JSON.stringify({ ok: false }));
  }
  for (let i = 1; i <= 20; i++) {
    const id = `20261230-0005${String(i).padStart(2, '0')}-pass${String(i).padStart(2, '0')}`;
    mkdirSync(join(results, id), { recursive: true });
    writeFileSync(join(results, id, 'summary.json'), JSON.stringify({ ok: true }));
    writeFileSync(join(results, id, 'extra.log'), 'x'.repeat(1024));
  }
  const runPrune = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', `import(${JSON.stringify(runs)}).then(m => m.prune(${JSON.stringify(results)}))`], { env: { ...clean, ANIMETRO_TEST_TMP: dir } });
    child.on('error', reject);
    child.on('close', code => resolve(code));
  });
  assert.deepEqual(await Promise.all([runPrune(), runPrune(), runPrune()]), [0, 0, 0]);
  const kept = readdirSync(results).sort();
  assert.equal(kept.filter(d => d.includes('-fail')).length, 12, 'all 12 failures survived concurrent prunes');
  assert.equal(kept.filter(d => d.includes('-pass')).length, 12);
});

test('abandoned stage dirs with stale truncated owner.json or stale init are cleared, while fresh or unreadable owner files are preserved', t => {
  const dir = folder(t), results = join(dir, 'results');
  const old = new Date(Date.now() - 60_000);
  for (let i = 1; i <= 13; i++) {
    const id = `20261230-0006${String(i).padStart(2, '0')}-abnd${String(i).padStart(2, '0')}`;
    const stage = join(dir, 'animetro-tests', id);
    mkdirSync(stage, { recursive: true, mode: 0o700 });
    if (i === 1) {
      utimesSync(stage, old, old); // stale ownerless stage dir
    } else {
      const owner = join(stage, 'owner.json');
      writeFileSync(owner, '{truncated');
      utimesSync(owner, old, old); // stale truncated owner.json
    }
    mkdirSync(join(results, id), { recursive: true });
  }
  const rewriting = '20261230-000698-live01';
  mkdirSync(join(dir, 'animetro-tests', rewriting), { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, 'animetro-tests', rewriting, 'owner.json'), '{mid-write'); // fresh mtime
  mkdirSync(join(results, rewriting), { recursive: true });

  const unreadable = '20261230-000699-err01';
  mkdirSync(join(dir, 'animetro-tests', unreadable, 'owner.json'), { recursive: true, mode: 0o700 }); // EISDIR read error
  utimesSync(join(dir, 'animetro-tests', unreadable, 'owner.json'), old, old);
  mkdirSync(join(results, unreadable), { recursive: true });

  assert.equal(ask(`m.prune(${JSON.stringify(results)})`, { ANIMETRO_TEST_TMP: dir }).status, 0);
  assert.deepEqual(readdirSync(join(dir, 'animetro-tests')).sort(), [rewriting, unreadable]);
  const kept = readdirSync(results).sort();
  assert.ok(kept.includes(rewriting), 'fresh in-place rewrite stage preserved');
  assert.ok(kept.includes(unreadable), 'filesystem read error stage preserved');
  assert.equal(kept.filter(d => d.includes('-abnd')).length, 12);
});

test('pruning recovers orphaned .pruning-* directories left by a dead pruner while leaving live ones alone', t => {
  const dir = folder(t), results = join(dir, 'results');
  const deadTrash = `.pruning-${2 ** 30}-20261230-000701-fail01-deadbeef`;
  const liveTrash = `.pruning-${process.pid}-20261230-000702-fail02-cafebabe`;
  mkdirSync(join(results, deadTrash), { recursive: true });
  mkdirSync(join(results, liveTrash), { recursive: true });

  assert.equal(ask(`m.prune(${JSON.stringify(results)})`, { ANIMETRO_TEST_TMP: dir }).status, 0);
  assert.deepEqual(readdirSync(results), [liveTrash]);
});

test('Run.close cleans up its stage folder even when writing summary.json fails, without touching repo results', t => {
  const dir = folder(t), results = join(dir, 'results'), blocked = join(dir, 'not-a-dir');
  writeFileSync(blocked, '');
  const script = `
    import { existsSync } from 'node:fs';
    import { Run } from ${JSON.stringify(runs)};
    const r = new Run('probe', [], { results: ${JSON.stringify(results)} });
    r.results = ${JSON.stringify(blocked)};
    try {
      r.close({ print: false });
      process.exit(2);
    } catch (e) {
      console.log(JSON.stringify({ code: e.code, stageGone: !existsSync(r.dir) }));
    }
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...clean, ANIMETRO_TEST_TMP: dir }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout.trim());
  assert.equal(got.code, 'ENOTDIR');
  assert.equal(got.stageGone, true);
});

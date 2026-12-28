// Where test runs are listed: one place for each user of the computer, so that every run sees every other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

for (const [what, make] of [['a link to somewhere else', (place, dir) => symlinkSync(dir, place)], ['a file', place => writeFileSync(place, '')]])
  test(`${what} in its place is refused, not followed or cleared away`, t => {
    const dir = folder(t);
    make(join(dir, 'animetro-tests'), dir);
    for (const f of ['m.listRuns()', 'm.prune()', "new m.Run('probe')"]) {
      const r = ask(f, { ANIMETRO_TEST_TMP: dir });
      assert.equal(r.status, 1, f);
      assert.match(r.stderr, /isn't a folder of yours/, f);
    }
  });

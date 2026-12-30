// tools/measure.mjs says what is wrong with a command before it builds anything. (The measuring itself needs a browser and
// a Git checkout: run it.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const run = (...args) => { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve('../../tools/measure.mjs')), ...args], { encoding: 'utf8' }); return [r.status, r.stdout, r.stderr]; };

test('--help says how to use it, and a command that makes no sense is refused', () => {
  const [status, out] = run('--help');
  assert.equal(status, 0);
  assert.match(out, /--base <commit>/);
  for (const [args, why] of [[['--dealy', '3'], /--dealy/], [['--delay', 'slow'], /number of milliseconds/], [['--delay', '1000'], /up to 999/]]) {
    const [code, , said] = run(...args);
    assert.equal(code, 2);
    assert.match(said, why);
  }
});

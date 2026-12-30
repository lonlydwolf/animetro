// ANIMETRO_TEST_WRAPPER lets a host route local test commands (for example into a container or under a lock) without
// changing how callers invoke npm run test:*.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(import.meta.resolve('../cli.mjs'));
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_OPTIONS|NODE_TEST_CONTEXT|ANIMETRO_|GITHUB_ACTIONS$|RUNNER_ENVIRONMENT$)/.test(k)));

function makeWrapper(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-wrapper-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = join(dir, 'wrap.mjs');
  writeFileSync(script, [
    `#!${process.execPath}`,
    'console.log(JSON.stringify({',
    '  inWrapper: process.env.ANIMETRO_IN_WRAPPER,',
    '  command: process.env.ANIMETRO_TEST_COMMAND,',
    '  argv: process.argv.slice(2),',
    '}));',
    'process.exit(Number(process.env.TEST_WRAP_EXIT || 0));',
  ].join('\n'));
  chmodSync(script, 0o755);
  return script;
}

function makeStubCli(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-cli-stub-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'tests/mac'), { recursive: true });
  mkdirSync(join(dir, 'tests/support'), { recursive: true });
  copyFileSync(cli, join(dir, 'tests/cli.mjs'));
  writeFileSync(join(dir, 'tests/doctor.mjs'), 'export async function doctor() { console.log("STUB_DOCTOR_RAN"); return true; }\n');
  writeFileSync(join(dir, 'tests/mac/startup.mjs'), 'export function whyNotHere() { return "refused"; }\n');
  writeFileSync(join(dir, 'tests/support/runs.mjs'), `export const repo = ${JSON.stringify(dir)}; export class Run {}\n`);
  writeFileSync(join(dir, 'tests/support/unit-args.mjs'), 'export function unitArgs() { return []; }\n');
  return join(dir, 'tests/cli.mjs');
}

test('ANIMETRO_TEST_WRAPPER intercepts wrappable commands, forwards args and exit status, and sets ANIMETRO_IN_WRAPPER', t => {
  const wrapper = makeWrapper(t);
  for (const command of ['doctor', 'fast', 'e2e', 'visual', 'review']) {
    const r = spawnSync(process.execPath, [cli, command, '--extra', 'flag'], {
      env: { ...clean, ANIMETRO_TEST_WRAPPER: wrapper, TEST_WRAP_EXIT: '7' },
      encoding: 'utf8',
    });
    assert.equal(r.status, 7, command);
    const got = JSON.parse(r.stdout);
    assert.equal(got.inWrapper, '1', command);
    assert.equal(got.command, command);
    assert.deepEqual(got.argv, ['node', cli, command, '--extra', 'flag']);
  }
});

test('ANIMETRO_IN_WRAPPER prevents wrapping again without running real checks', t => {
  const wrapper = makeWrapper(t);
  const stubCli = makeStubCli(t);
  const r = spawnSync(process.execPath, [stubCli, 'doctor'], {
    env: { ...clean, ANIMETRO_TEST_WRAPPER: wrapper, ANIMETRO_IN_WRAPPER: '1' },
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), 'STUB_DOCTOR_RAN');
});

test('startup and unknown commands bypass ANIMETRO_TEST_WRAPPER', t => {
  const wrapper = makeWrapper(t);
  for (const command of ['startup', 'not-a-command']) {
    const r = spawnSync(process.execPath, [cli, command], {
      env: { ...clean, ANIMETRO_TEST_WRAPPER: wrapper },
      encoding: 'utf8',
    });
    assert.equal(r.status, 2, command);
    assert.doesNotMatch(r.stdout, /"inWrapper":"1"/, command);
  }
});

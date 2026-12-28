// The Node versions package.json names in engines, which the doctor checks against.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inRange } from '../doctor.mjs';
import { repo } from '../support/runs.mjs';

const read = path => JSON.parse(readFileSync(join(repo, path), 'utf8'));
const { engines, devDependencies } = read('package.json');

test('a version is held against a range as npm does', () => {
  const range = '^20.19.0 || ^22.13.0 || >=24';
  for (const v of ['20.19.0', '20.20.2', '22.13.0', '22.23.4', '24.0.0', '26.15.1']) assert.ok(inRange(v, range), v);
  for (const v of ['18.20.8', '20.0.0', '20.18.3', '21.7.3', '22.0.0', '22.12.0', '23.11.1']) assert.ok(!inRange(v, range), v);
  assert.ok(!inRange('20.19.0', '>=20.19.1'));
  assert.ok(inRange('20.20.0', '>=20.19.1'));
  assert.throws(() => inRange('20.19.0', '20.x'), /can't read "20.x"/); // rather than a wrong answer
});

test('every Node version engines allows is one that all our tools support', () => {
  const versions = Array.from({ length: 40 }, (_, major) => Array.from({ length: 40 }, (_, minor) => `${major}.${minor}.0`)).flat().filter(v => inRange(v, engines.node));
  assert.ok(versions.length);
  for (const tool of Object.keys(devDependencies)) {
    const needs = read(`node_modules/${tool}/package.json`).engines?.node;
    if (needs) assert.deepEqual(versions.filter(v => !inRange(v, needs)), [], `${tool} needs Node ${needs}`);
  }
});

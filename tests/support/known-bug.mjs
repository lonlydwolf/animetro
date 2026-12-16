// knownBug() for the plain Node tests, as tests/e2e/fixtures.mjs has it for the browser ones: a bug the tests found that
// isn't fixed yet. `check` must still fail, so the suite stays green without hiding it: the run's summary lists it (see
// node-reporter.mjs), and the day it's fixed this fails and asks for the ordinary check back.
import assert from 'node:assert/strict';

/** `t`: the test's context, the first argument node:test hands the test function. */
export async function knownBug(t, why, check) {
  t.diagnostic(`known bug: ${why}`);
  const fixed = await Promise.resolve().then(check).then(() => true, () => false);
  assert.equal(fixed, false, `Fixed, it seems: replace knownBug() with the plain check. (${why})`);
}

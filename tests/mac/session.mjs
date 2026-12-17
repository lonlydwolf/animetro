// What each Mac test starts from: a driver of its own on this run's build, which fails the test if the page asked for
// something the fixtures don't cover, threw an error, or if the program touched the desktop.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Driver } from './driver.mjs';
import { redactJson } from '../support/redact.mjs';

const out = process.env.ANIMETRO_TEST_RESULTS, web = process.env.ANIMETRO_TEST_WEB;
if (!out || !web) throw new Error('Run the Mac tests through npm (npm run test:mac): they need a build of their own.');

/** expected: patterns of problems the test provokes on purpose. */
export async function session(t, { expected = [], ...options } = {}) {
  const dir = join(out, 'mac', t.name.replace(/[^\w]+/g, '-').slice(0, 70));
  mkdirSync(dir, { recursive: true });
  const d = await Driver.start({ web, out: dir, ...options });
  t.after(async () => {
    const unexpected = () => d.problems.filter(p => !expected.some(e => e.test(p)));
    await d.drain();
    const bad = !t.passed || unexpected().length;
    if (bad) await d.snapshot('at-the-end').catch(() => {});
    const left = await d.close(); // the problems are read last: nothing can be added to them now
    const asked = d.guard.log.filter(e => e.kind === 'mocked' && e.service === 'simkl').map(e => `asked Simkl while backup sync is paused: ${e.method} ${e.url}`);
    const wrong = [...unexpected(), ...asked];
    if (bad || wrong.length) {
      writeFileSync(join(dir, 'events.json'), JSON.stringify(redactJson(d.events), null, 1));
      writeFileSync(join(dir, 'network.json'), JSON.stringify(redactJson(d.guard.log), null, 1));
      t.diagnostic(`files: ${dir}`);
    }
    appendFileSync(join(out, 'mac-network.jsonl'), `${JSON.stringify(d.network)}\n`);
    assert.deepEqual(wrong, [], 'requests the fixtures refused, page errors and dialogs');
    assert.deepEqual({ windows: left?.windows, active: left?.active, dock: left?.dock }, { windows: 0, active: false, dock: false }, 'no window, not in front, no Dock icon');
  });
  return d;
}

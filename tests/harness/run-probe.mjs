// A run whose step starts a process of its own and never ends, for isolation.test.mjs to interrupt or kill. With
// "refused": a run whose step says a token in two halves, swallows two refused requests and ends well. With "orphan": the step ends at once, and what
// it started goes on without it.
import { rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Run } from '../support/runs.mjs';

const run = new Run('probe');
if (process.argv[2] === 'refused') {
  // exits without the 'exit' handlers, as a worker of a test runner can: what's written down has to be enough
  await run.step('swallow', process.execPath, ['-e', `(async () => { process.stdout.write('token="a s3'); await new Promise(r => setTimeout(r, 50)); process.stdout.write('cret"\\n'); for (const h of ['not-a-service.example', 'graphql.anilist.co']) await fetch('http://' + h + '/').catch(() => {}); process.reallyExit(0); })()`], { env: run.sealed });
  run.close({ print: false });
  console.log(JSON.stringify({ ...JSON.parse(readFileSync(join(run.results, 'summary.json'), 'utf8')), log: readFileSync(join(run.results, 'swallow.log'), 'utf8') }));
  rmSync(run.results, { recursive: true, force: true });
  process.exit(0);
}
if (process.argv[2] === 'orphan') {
  await run.step('leave', process.execPath, ['-e', `const c = require('child_process').spawn(process.execPath, ['-e', 'process.title = "renamed"; setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' }); console.log('inner ' + c.pid); c.unref();`]);
  console.log('left');
  await new Promise(() => { setInterval(() => {}, 1000); });
}
process.on('SIGINT', () => run.interrupt());
const note = setInterval(() => { try { if (JSON.parse(readFileSync(join(run.dir, 'owner.json'), 'utf8')).children.length >= 2) { console.log('noted'); clearInterval(note); } } catch { /* being written */ } }, 100);
const inner = 'setInterval(() => {}, 1000)';
await run.step('wait', process.execPath, ['-e', `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(inner)}], { detached: true, stdio: 'ignore' }); console.log('inner ' + c.pid); ${inner}`]);
clearInterval(note);
run.close();
rmSync(run.results, { recursive: true, force: true });

// node tools/measure.mjs: what the pages ask AniList for, and how long until they show something, before and after a
// change. Offline, with the tests' made-up accounts and data and the same wait for every answer, so the times compare two
// versions of Animetro and say nothing about AniList's own speed. (measure.visits.mjs is the browser's part.)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Run, repo } from '../tests/support/runs.mjs';
import { branchBase } from './branch-base.mjs';

const HELP = `node tools/measure.mjs [options]
Opens the pages as two accounts: with nothing kept, again in the same tab, and an hour after a restart.

  --base <commit>  before (default: where your branch left main)
  --delay <ms>     how long every AniList answer takes (default: 300)`;
let o;
try { o = parseArgs({ options: { base: { type: 'string' }, delay: { type: 'string', default: '300' }, help: { type: 'boolean', short: 'h' } } }).values; } catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(2); }
if (o.help) { console.log(HELP); process.exit(0); }
if (!/^\d{1,4}$/.test(o.delay)) { console.error(`--delay is a number of milliseconds, up to 9999\n\n${HELP}`); process.exit(2); }
const commit = branchBase(repo, o.base), head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();

const run = new Run('measure', process.argv.slice(2));
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(signal, () => { if (run.interrupted) return; process.exitCode = code; run.interrupt(); });
let rows;
try {
  const [before, after] = await Promise.all([run.build(commit, 'before'), run.build()]);
  if (before.ok && after.ok) {
    const ask = { delay: +o.delay, webs: { before: join(before.app, 'web'), after: join(after.app, 'web') } };
    const { ok } = await run.step('visits', process.execPath, [join(repo, 'tools/measure.visits.mjs')], { quiet: true, timeout: 5 * 60_000, reproduce: 'node tools/measure.mjs', env: { ...run.sealed, ANIMETRO_MEASURE: JSON.stringify(ask) } });
    if (ok) rows = JSON.parse(readFileSync(join(run.results, 'visits.json'), 'utf8')).rows;
  }
} catch (e) { run.steps.push({ name: 'measure', ok: false, reason: e.message }); console.error(e); }
const ok = run.close({ print: !rows });
if (rows) {
  console.log(`Before is ${commit.slice(0, 8)}, after is ${head} as it is here. ${o.delay} ms for every answer. Requests, kB answered, ms until the page shows its data.\n`);
  const cell = r => `${r.requests} · ${r.kB} kB · ${r.ms} ms`, sum = (all, half) => cell(['requests', 'kB', 'ms'].reduce((t, k) => ({ ...t, [k]: all.reduce((n, r) => n + r[half][k], 0) }), {}));
  for (const title of new Set(rows.map(r => r.title))) {
    const all = rows.filter(r => r.title === title);
    console.log(`### ${title}\n\n| Page | Before | After |\n|---|---|---|\n${all.map(r => `| ${r.page} | ${cell(r.before)} | ${cell(r.after)} |`).join('\n')}\n| **All** | ${sum(all, 'before')} | ${sum(all, 'after')} |\n`);
  }
  const twice = [...new Set(rows.flatMap(r => r.after.twice.map(q => `${r.page}: ${q}`)))];
  console.log(twice.length ? `Asked more than once by one page:\n${twice.join('\n')}` : 'No page asks the same question more than once.');
}
process.exit(ok && rows ? 0 : process.exitCode || 1);

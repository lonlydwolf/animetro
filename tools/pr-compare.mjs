// npm run pr:compare: the before and after picture that "Pictures in a pull request" in CONTRIBUTING.md asks for, taken
// from two builds of the app with the tests' made-up accounts and data. Nothing leaves this computer, and neither the
// checkout nor its web/js/ is touched. (pr-compare.shots.mjs is the browser's part.)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ID, makeAccounts, makeShows } from '../tests/support/catalog.mjs';
import { Run, repo } from '../tests/support/runs.mjs';
import { branchBase } from './branch-base.mjs';

const HELP = `npm run pr:compare -- --page <page> --mark "<name>=<selector>" [options]
Makes one picture of a part of a page, before and after your change, with what changed outlined.

  --page <page>      index.html, 'line.html?id=lantern'. A show by its name in tests/support/catalog.mjs, or by number
  --mark "Name=css"  what changed: outlined in both halves, in a color of its own. Up to six
  --crop <css>       show these parts (default: around the marks)
  --width <px>       window width, default 1280. Again for one more picture: --width 1280 --width 390
  --as <account>     rider (default), guest, other, reader, empty, large, private
  --light            in light mode (default: dark)
  --do <code>        what to do first: 'await page.click("#card")'. Has page, world and expect, as a test does
  --title <text>     what the strip on top says (default: the page)
  --base <commit>    before (default: where your branch left main)
  --head <commit>    after (default: the checkout as it is now, committed or not)
  --out <file.png>   default: build/pr-compare/<page>.png, with the width in its name`;

const fail = (why, code = 2) => { console.error(why); process.exit(code); };
let o;
try {
  o = parseArgs({ options: { page: { type: 'string' }, mark: { type: 'string', multiple: true, default: [] }, crop: { type: 'string' }, width: { type: 'string', multiple: true, default: ['1280'] }, as: { type: 'string', default: 'rider' }, light: { type: 'boolean', default: false }, do: { type: 'string' }, title: { type: 'string' }, base: { type: 'string' }, head: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' } } }).values;
} catch (e) { fail(`${e.message}\n\n${HELP}`); }
if (o.help) { console.log(HELP); process.exit(0); }
if (!o.page) fail(HELP);
const marks = o.mark.map(m => { const [, name, selector] = m.match(/^([^=]+)=(.+)$/s) ?? fail(`--mark takes "Name=css selector", not ${m}`); return { name: name.trim(), selector: selector.trim() }; });
if (marks.length > 6) fail('Six marks at most: more than that is more than one picture.');
const widths = [...new Set(o.width.map(Number))];
if (!widths.every(w => Number.isInteger(w) && w >= 200 && w <= 3000)) fail('--width is a number of pixels from 200 to 3000');
const accounts = ['guest', ...Object.keys(makeAccounts(makeShows()))];
if (!accounts.includes(o.as)) fail(`No account "${o.as}": there are ${accounts.join(', ')}`);
if (!existsSync(join(repo, '.playwright'))) fail('The test browsers are not installed here. Run: npm run test:setup');
const page = o.page.replace(/([?&]id=)([a-z]\w*)/i, (all, before, name) => (ID[name] ? before + ID[name] : fail(`No show "${name}": there are ${Object.keys(ID).join(', ')}`)));

const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
let before, head, dirty;
try {
  before = branchBase(repo, o.base);
  head = git('rev-parse', '--verify', `${o.head ?? 'HEAD'}^{commit}`);
  dirty = !o.head && git('status', '--porcelain', '--', 'src', 'web');
} catch (e) { fail(`Can't tell the two commits: ${String(e.stderr || e.message).trim()}`); }
const ask = { page, marks, crop: o.crop, widths, as: o.as, mode: o.light ? 'light' : 'dark', do: o.do, title: o.title ?? o.page, before: before.slice(0, 8), after: `${head.slice(0, 8)}${dirty ? ' and uncommitted changes' : ''}` };

const run = new Run('pr-compare', process.argv.slice(2));
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(signal, () => { if (run.interrupted) return; process.exitCode = code; run.interrupt(); });
const made = [], notes = new Set();
try {
  const builds = await Promise.all([run.build(before, 'before'), run.build(o.head && head, 'after')]);
  for (const [i, half] of ['before', 'after'].entries()) {
    if (!run.steps.every(s => s.ok)) break;
    const step = await run.step(half, process.execPath, [join(repo, 'node_modules/@playwright/test/cli.js'), 'test', '--config', join(repo, 'tools/pr-compare.config.mjs')],
      { quiet: true, timeout: 5 * 60_000, reproduce: 'npm run pr:compare', env: { ...run.sealed, ANIMETRO_TEST_WEB: join(builds[i].app, 'web'), ANIMETRO_PR_HALF: half, ANIMETRO_PR_COMPARE: JSON.stringify(ask) } });
    for (const f of step.failures ?? []) f.reproduce = 'the same command';
  }
  if (run.steps.every(s => s.ok)) for (const width of widths) {
    const name = o.out ? resolve(o.out) : join(repo, 'build/pr-compare', `${o.page.replace(/\W+/g, '-')}.png`);
    const to = o.out && widths.length === 1 ? name : name.replace(/(\.png)?$/i, `-${width}.png`);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(run.results, `pair-${width}.png`), to);
    made.push(to);
    const said = name => JSON.parse(readFileSync(join(run.results, `${name}-${width}.json`), 'utf8')), { same, outside } = said('pair');
    if (same) notes.add(`At ${width} px the picture shows no difference: before and after look the same in it.`);
    for (const m of outside) notes.add(`At ${width} px ${m}`);
    for (const r of said('before').refused) notes.add(`Before asked for something the fixtures don't have, so it may lack it: ${r}`);
  }
} catch (e) { run.steps.push({ name: 'pr-compare', ok: false, reason: e.message }); console.error(e); }
const ok = run.close({ print: !made.length });
for (const f of made) console.log(`${relative(repo, f)}: look at it at full size before you attach it`);
for (const n of notes) console.log(n);
process.exit(ok ? 0 : process.exitCode || 1);

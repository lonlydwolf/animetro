// One test run: a folder of its own with its own copy and build of the app, its own results folder, and the processes
// it started. Two runs at once (two agents, say) share nothing they write to, and ending a run, however it ends, takes
// its processes and its folder with it.
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync, createWriteStream } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serviceFor } from './hosts.mjs';
import { redactJson, redactText } from './redact.mjs';

export const repo = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
/**
 * The folder that holds every run of this user on this computer. Not in TMPDIR, which differs between terminals and tools:
 * runs that don't see each other can't make room for each other, nor clear away what one of them left. ANIMETRO_TEST_TMP
 * keeps the runs of the harness's own tests apart from real ones.
 */
export function stages() {
  const own = process.env.ANIMETRO_TEST_TMP, dir = own ? join(realpathSync(own), 'animetro-tests') : join(realpathSync('/tmp'), `animetro-tests-${process.getuid()}`);
  const is = lstatSync(dir, { throwIfNoEntry: false }); // /tmp is everyone's, and what the runs in here say gets processes stopped
  if (is && !(is.isDirectory() && is.uid === process.getuid() && !(is.mode & 0o022))) throw new Error(`${dir} is where your test runs go, but it isn't a folder that only you can write to. Look at what is in it, then remove it, or have whoever made it do so.`);
  return dir;
}
const resultsRoot = join(repo, 'build', 'test-results');
const KEEP = 12; // results of older runs are cleared away

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Every process on the machine: pid, parent, when it started (a pid alone can be reused) and its command. */
function processes() {
  const out = execFileSync('ps', ['-axo', 'pid=,ppid=,lstart=,command='], { encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, LC_ALL: 'C' } });
  return out.split('\n').map(l => l.match(/^\s*(\d+)\s+(\d+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/)).filter(Boolean).map(([, pid, parent, started, command]) => ({ pid: +pid, parent: +parent, started, command }));
}
const same = (a, b) => a.pid === b.pid && a.started === b.started;

/** Runs that are going now, and folders left by runs that were killed outright. */
export function listRuns() {
  if (!existsSync(stages())) return [];
  return readdirSync(stages()).map(id => {
    const dir = join(stages(), id);
    try { const owner = JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8')); return { ...owner, id, dir, live: alive(owner.pid) }; } catch { return null; } // being made right now
  }).filter(Boolean);
}
const STALE_INIT_MS = 10_000;
function classify(dir) {
  try { return JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')).ok === true ? 'pass' : 'fail'; }
  catch { return existsSync(dir) ? 'fail' : 'gone'; }
}
function discard(results, id) {
  const trash = join(results, `.pruning-${process.pid}-${id}-${randomBytes(4).toString('hex')}`);
  try { renameSync(join(results, id), trash); } catch { return; }
  rmSync(trash, { recursive: true, force: true });
}
function sweepAbandonedTrash(results) {
  if (!existsSync(results)) return;
  for (const name of readdirSync(results)) {
    const match = name.match(/^\.pruning-(\d+)-/);
    if (!match || alive(Number(match[1]))) continue;
    rmSync(join(results, name), { recursive: true, force: true });
  }
}
function sweepAbandonedStages() {
  if (!existsSync(stages())) return;
  const cutoff = Date.now() - STALE_INIT_MS;
  for (const id of readdirSync(stages())) {
    const dir = join(stages(), id), owner = join(dir, 'owner.json');
    let raw;
    try {
      raw = readFileSync(owner, 'utf8');
    } catch (e) {
      if (e.code !== 'ENOENT') continue;
      try { if (lstatSync(dir).mtimeMs >= cutoff) continue; } catch { continue; }
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      continue;
    }
    try {
      JSON.parse(raw);
      continue;
    } catch {
      try { if (lstatSync(owner).mtimeMs >= cutoff) continue; } catch { continue; }
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
/** Clears away what a killed run left: its processes (see stop) and its folder. */
export function prune(results = resultsRoot) {
  const gone = listRuns().filter(r => !r.live);
  for (const r of gone) { stop(r.id, r.children ?? []); rmSync(r.dir, { recursive: true, force: true, maxRetries: 3 }); }
  sweepAbandonedStages();
  sweepAbandonedTrash(results);
  const candidates = existsSync(results) ? readdirSync(results).filter(d => /^\d{8}-/.test(d)).sort() : [];
  const active = new Set(existsSync(stages()) ? readdirSync(stages()) : []);
  const pass = [], fail = [];
  for (const id of candidates) {
    if (active.has(id)) continue;
    const kind = classify(join(results, id));
    if (kind === 'pass') pass.push(id);
    else if (kind === 'fail') fail.push(id);
  }
  for (const bucket of [pass, fail])
    for (const id of bucket.slice(0, -KEEP)) discard(results, id);
  return gone;
}
// Prints which of the processes given have exactly this entry in their environment. `ps -E` runs the entries together with
// spaces, so that one quoting the run in a note of its own looks the same. The kernel keeps them apart: the number of
// arguments, the program, the arguments, the environment, each ended by a zero (sysctl kern.procargs2).
const MARKED = String.raw`
  for my $pid (split ' ', <STDIN>) {
    my ($mib, $size, $buf) = (pack('i3', 1, 49, $pid), pack('Q', 1 << 20), "\0" x (1 << 20));
    next if syscall(202, $mib, 3, $buf, $size, 0, 0) != 0;
    my ($argc, $rest) = unpack('i a*', substr($buf, 0, unpack('Q', $size)));
    $rest =~ s/^[^\0]*\0+//;
    my @entries = split /\0/, $rest, -1;
    splice @entries, 0, $argc;
    for (@entries) { if ($_ eq $ARGV[0]) { print "$pid\n"; last } }
  }`;
/**
 * The processes started with a run's ID in their environment, which whatever they start inherits, so that an orphan is
 * still known for the run's. Only their pids: the rest of anyone's environment is none of our business.
 */
function marked(id, all) {
  const mark = `ANIMETRO_TEST_RUN=${id}`;
  if (process.platform === 'linux') return all.filter(p => { try { return readFileSync(`/proc/${p.pid}/environ`, 'utf8').split('\0').includes(mark); } catch { return false; } });
  let found = '';
  try { found = execFileSync('/usr/bin/perl', ['-e', MARKED, mark], { input: all.map(p => p.pid).join(' '), encoding: 'utf8', env: {} }); } catch { /* those written down are still stopped */ }
  const pids = new Set(found.split('\n').filter(Boolean).map(Number));
  return all.filter(p => pids.has(p.pid));
}
// Stops a run's processes: those that carry its ID, those it wrote down, and what either started. Merely naming the run
// or its folder doesn't make a process the run's: someone may be looking at it. One that was neither written down nor kept
// its environment, and whose parent has ended, can't be told from anyone else's and is left alone.
function stop(id, known) {
  const left = [];
  for (let news = true; news;) { // again, for what one of them started meanwhile
    const all = processes(), mine = new Set([...marked(id, all), ...all.filter(p => known.some(k => same(k, p)))].map(p => p.pid));
    for (let n = -1; n !== mine.size;) { n = mine.size; for (const p of all) if (mine.has(p.parent)) mine.add(p.pid); }
    const found = all.filter(p => mine.has(p.pid) && p.pid !== process.pid && !left.some(l => same(l, p)));
    for (const p of found) { try { process.kill(p.pid, 'SIGKILL'); } catch { /* it just ended */ } }
    left.push(...found);
    news = found.length > 0;
  }
  return left;
}

export class Run {
  steps = [];
  #children = new Set();
  #seen = new Map(); // every process this run started, its browsers included, for cleaning up
  #ended = false;

  constructor(command, args = [], { results = resultsRoot } = {}) {
    prune(results);
    const t = new Date();
    this.id = `${t.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${randomBytes(3).toString('hex')}`;
    this.command = command;
    this.args = args;
    this.started = t.getTime();
    this.busy = listRuns().length > 0; // someone else is testing: use less of the machine
    mkdirSync(stages(), { recursive: true, mode: 0o700 });
    this.dir = join(stages(), this.id);
    this.app = join(this.dir, 'app');
    this.results = join(results, this.id);
    mkdirSync(join(this.dir, 'tmp'), { recursive: true });
    this.#own();
    mkdirSync(this.results, { recursive: true });
  }
  #own() {
    const file = join(this.dir, 'owner.json'), tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ pid: process.pid, repo, command: this.command, at: this.started, children: [...this.#seen.values()] }));
    renameSync(tmp, file);
  }

  /**
   * Copies the sources as they are now and compiles them, so editing on (or another run) doesn't change this run. With a
   * commit and a name it is the app as it was there, in a folder of its own beside the other (`app` of what it returns).
   */
  async build(commit, half) {
    const tsc = (name, app) => this.step(name, process.execPath, [join(repo, 'node_modules/typescript/bin/tsc'), '-p', app], { cwd: app, quiet: true });
    if (commit) {
      const app = join(this.dir, `app-${half}`), tar = `${app}.tar`;
      mkdirSync(app);
      execFileSync('git', ['archive', '-o', tar, commit, 'src', 'web', 'package.json', 'tsconfig.json'], { cwd: repo });
      execFileSync('tar', ['-xf', tar, '-C', app]);
      symlinkSync(join(repo, 'node_modules'), join(app, 'node_modules'));
      return { ...await tsc(`build-${half}`, app), app };
    }
    const skip = new Set(['node_modules', 'build', '.playwright', '.git', '.jj', 'audit', '.DS_Store'].map(d => join(repo, d)).concat(join(repo, 'web', 'js')));
    for (const entry of readdirSync(repo)) if (!skip.has(join(repo, entry))) cpSync(join(repo, entry), join(this.app, entry), { recursive: true, filter: from => !skip.has(from) && !from.endsWith(`${sep}.DS_Store`) });
    symlinkSync(join(repo, 'node_modules'), join(this.app, 'node_modules'));
    return { ...await tsc('build', this.app), app: this.app };
  }

  get env() {
    return {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANIMETRO_|PW|PLAYWRIGHT_|NODE_OPTIONS$|https?_proxy$|all_proxy$)/i.test(k) && !/(TOKEN|SECRET|PASSWORD|API_KEY)$/i.test(k))), // nobody's keys reach a test
      TMPDIR: join(this.dir, 'tmp'), PLAYWRIGHT_BROWSERS_PATH: join(repo, '.playwright'),
      ANIMETRO_TEST_RUN: this.id, ANIMETRO_TEST_STAGE: this.app, ANIMETRO_TEST_WEB: join(this.app, 'web'), ANIMETRO_TEST_RESULTS: this.results, ANIMETRO_TEST_WORKERS: this.busy ? '1' : '2',
    };
  }
  /** The environment for tests: the network is closed to their Node processes, loopback aside (see no-network.mjs). */
  get sealed() { return { ...this.env, NODE_OPTIONS: `--import=${pathToFileURL(join(repo, 'tests/support/no-network.mjs'))}` }; }

  /**
   * Runs a command to its end, keeping its output in the results folder. Adds what it wrote to <name>.json there (see
   * the two reporters) to the summary. The usual time is a minute more than the browser tests give themselves
   * (e2e/playwright.config.mjs), for one that doesn't end by itself.
   */
  async step(name, command, args, { cwd = repo, env = this.env, timeout = 21 * 60_000, quiet = false, reproduce } = {}) {
    if (this.#ended) return { ok: false };
    const at = Date.now(), log = createWriteStream(join(this.results, `${name}.log`));
    if (!quiet) console.log(`\n── ${name} ──`);
    const refusals = join(this.results, `${name}-refused.log`);
    const child = spawn(command, args, { cwd, env: { ...env, ANIMETRO_TEST_REFUSED: refusals }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.#children.add(child);
    this.#look(); // at once: if this run is killed a moment from now, the next one has to know the child
    const output = [];
    const keep = text => { const clean = text.split('\n').map(redactText).join('\n'); log.write(clean); if (quiet) output.push(clean); else process.stdout.write(clean); };
    for (const s of [child.stdout, child.stderr]) { // a line at a time, so that no secret is cut in two and gets by
      let rest = '';
      s.setEncoding('utf8').on('data', d => { rest += d; const end = rest.lastIndexOf('\n'); if (end >= 0) { keep(rest.slice(0, end + 1)); rest = rest.slice(end + 1); } }).on('end', () => { if (rest) keep(rest); });
    }
    const watch = setInterval(() => this.#look(), 1500);
    let late = false;
    const timer = setTimeout(() => { late = true; this.#end(child); }, timeout);
    const [code, signal] = await new Promise(resolve => { child.on('error', e => { log.write(String(e)); output.push(String(e)); resolve([1, null]); }); child.on('close', (c, s) => resolve([c, s])); });
    clearTimeout(timer); clearInterval(watch);
    this.#children.delete(child);
    log.end();
    let ok = code === 0 && !late;
    if (!ok && quiet) process.stdout.write(output.join(''));
    let report = {};
    try { report = JSON.parse(readFileSync(join(this.results, `${name}.json`), 'utf8')); } catch { /* it has none, or ended before writing it */ }
    // a request a test's own code tried to make fails the step, whatever that code did with the error
    const refused = existsSync(refusals) ? readFileSync(refusals, 'utf8').trim().split('\n') : [];
    if (refused.length) {
      ok = false;
      report = { ...report, network: { ...report.network }, failures: [...report.failures ?? [], ...[...new Set(refused)].map(r => ({ title: 'a request outside the fixtures', error: `refused: ${r}`, reproduce: `npm run test:${this.command}` }))] };
      for (const r of refused) { const s = serviceFor(r.split(' ').at(-1)) ?? 'unknown', n = report.network[s] ?? { mocked: 0, blocked: 0, live: 0 }; report.network[s] = { ...n, blocked: n.blocked + 1 }; }
    }
    const step = { name, ok, ...(late && { timedOut: true }), ...(signal && { signal }), ms: Date.now() - at, command: reproduce ?? `npm run test:${this.command}${this.args.length ? ` -- ${this.args.join(' ')}` : ''}`, log: relative(repo, join(this.results, `${name}.log`)), ...report };
    this.steps.push(step);
    return step;
  }
  /** Writes down a check that didn't run, and why: a summary never leaves one out silently. */
  skip(name, reason) { console.log(`\n── ${name}: skipped (${reason}) ──`); this.steps.push({ name, ok: true, skipped: true, reason }); }

  #look() {
    const all = processes(), mine = new Set([process.pid]);
    const before = this.#seen.size;
    for (let grew = true; grew;) { grew = false; for (const p of all) if (!mine.has(p.pid) && mine.has(p.parent) && p.command !== '(ps)' && !/^ps -axo/.test(p.command)) { mine.add(p.pid); this.#seen.set(p.pid, p); grew = true; } }
    if (this.#seen.size !== before) this.#own();
  }
  #end(child) {
    this.#look();
    try { process.kill(-child.pid, 'SIGINT'); } catch { return; } // Playwright closes its browsers and writes its report on this
    setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone already */ } }, 8_000).unref();
  }
  /** Asks everything running to stop, as Ctrl+C would. */
  interrupt() { this.interrupted = true; this.#ended = true; for (const c of this.#children) this.#end(c); }

  /** Writes the summary, stops whatever is left and removes the run's folder. Returns whether everything passed. */
  close({ print: show = true } = {}) {
    const leaked = stop(this.id, [...this.#seen.values()]).map(p => p.command.slice(0, 160));
    const network = {};
    for (const s of this.steps) for (const [service, n] of Object.entries(s.network ?? {})) for (const k of ['mocked', 'blocked', 'live']) (network[service] ??= { mocked: 0, blocked: 0, live: 0 })[k] += n[k] ?? 0;
    const ok = !this.interrupted && this.steps.length > 0 && this.steps.every(s => s.ok);
    const summary = redactJson({ run: this.id, command: `test:${this.command}`, args: this.args, ok, ...(this.interrupted && { interrupted: true }), platform: `${process.platform}-${process.arch}`, node: process.version, at: new Date(this.started).toISOString(), ms: Date.now() - this.started, network, leaked, steps: this.steps });
    const tmp = join(this.results, 'summary.json.tmp');
    try {
      writeFileSync(tmp, `${JSON.stringify(summary, null, 2)}\n`);
      renameSync(tmp, join(this.results, 'summary.json'));
    } catch (e) {
      rmSync(tmp, { force: true });
      throw e;
    } finally {
      rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
    if (show) print(summary, relative(repo, this.results));
    return ok;
  }
}

function print(s, folder) {
  console.log(`\n${s.ok ? 'PASS' : s.interrupted ? 'INTERRUPTED' : 'FAIL'}  ${s.command}  (${(s.ms / 1000).toFixed(1)} s)`);
  for (const x of s.steps) {
    const n = x.tests;
    console.log(`  ${x.skipped ? 'skip' : x.ok ? 'ok  ' : 'FAIL'}  ${x.name}${n ? `  ${n.passed} passed${n.failed ? `, ${n.failed} failed` : ''}${n.skipped ? `, ${n.skipped} skipped` : ''}` : ''}${x.timedOut ? '  timed out' : ''}${x.reason ? `  (${x.reason})` : ''}`);
    for (const f of x.failures ?? []) console.log(`        ${f.title}\n          ${String(f.error).split('\n')[0]}\n          again: ${f.reproduce}${f.artifacts?.length ? `\n          files: ${f.artifacts.join(', ')}` : ''}`);
    for (const t of x.knownBugs ?? []) console.log(`        known bug: ${t}`);
    for (const t of x.skips ?? []) console.log(`        skipped: ${t}`);
  }
  const services = Object.entries(s.network);
  if (services.length) console.log(`  requests  ${services.map(([k, n]) => `${k} ${n.mocked} mocked${n.blocked ? ` ${n.blocked} blocked` : ''}${n.live ? ` ${n.live} LIVE` : ''}`).join(' · ')}`);
  if (s.leaked.length) console.log(`  stopped ${s.leaked.length} process(es) that were left running: ${s.leaked.join(' | ')}`);
  console.log(`  ${folder}/summary.json`);
}

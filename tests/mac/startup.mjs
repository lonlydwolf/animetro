// Whether the packaged Animetro.app really starts: the program people get, opened as they open it, with its window and the
// files inside it. It needs a screen, so it only runs on GitHub's own Macs (npm run test:startup, in the Mac job of every
// CI run) and refuses anywhere else. Nothing here drives the app: it starts it, waits for the one line its self-test
// prints (ANIMETRO_SELFTEST=offline:<port>, see Animetro.swift) and judges that.
//
// Offline: before it has a page, the app points all its traffic at a port of this computer. What listens there is below.
// It answers nobody and writes down who was asked for, so a request that home doesn't normally make fails the check, and
// so does not hearing from the app at all, which would mean its requests went somewhere else. What wouldn't come by a proxy
// (peer connections, a link handed to the browser) the app stops itself and reports.
import { spawn } from 'node:child_process';
import { realpathSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serviceFor } from '../support/hosts.mjs';
import { redactJson } from '../support/redact.mjs';

/** Why the app may not be opened here, or null on one of GitHub's own Macs, where nobody is at the screen. */
export function whyNotHere(env = process.env, platform = process.platform) {
  if (platform === 'darwin' && env.GITHUB_ACTIONS === 'true' && env.RUNNER_ENVIRONMENT === 'github-hosted') return null;
  return "test:startup opens Animetro's window, so it only runs on GitHub's own Macs, in CI. Here, npm run test:mac checks the same code and files without one.";
}

// What the self-test asks for, with home open and nobody logged in: a picture from the page, and one through the app's own route.
// Null: it may be asked for, but the check doesn't depend on it.
const ASKED = {
  's4.anilist.co:443': 'the page', // the self-test's own picture: home's fonts and files are the app's, so it asks nobody else
  'offline-check.anilist.co:443': "the app's picture route",
  'api.github.com:443': null, // the app's quiet look for a newer version: allowed, not required
};
const YES = ['header', 'stored', 'secure', 'clipboard', 'native', 'window', 'refused'];

/** A proxy that refuses everyone. asked: each address it was asked for, as host:port, or the whole thing if it's plain http. */
async function refuser() {
  const asked = [], sockets = new Set();
  const no = socket => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  const server = http.createServer((req, res) => { asked.push(`${req.method} ${req.url}`); res.writeHead(403, { Connection: 'close' }).end(); });
  server.on('connect', (req, socket) => { asked.push(req.url.toLowerCase()); no(socket); });
  server.on('upgrade', (req, socket) => { asked.push(`WebSocket ${req.url}`); no(socket); });
  server.on('clientError', (_, socket) => { asked.push("something that isn't HTTP"); socket.destroy(); });
  server.on('connection', s => { sockets.add(s); s.on('error', () => {}); s.on('close', () => sockets.delete(s)); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { asked, port: server.address().port, close: () => new Promise(r => { for (const s of sockets) s.destroy(); server.close(() => r()); }) };
}

/** Starts Contents/MacOS/Animetro of `app` once. Resolves to everything wrong with how that went (none: it started). */
export async function checkStartup(app, { timeout = 90_000 } = {}) {
  const proxy = await refuser();
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANIMETRO_(?!TEST_RUN$)|NODE_)/.test(k)));
  const child = spawn(join(app, 'Contents/MacOS/Animetro'), [], { env: { ...env, ANIMETRO_SELFTEST: `offline:${proxy.port}` }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', errors = '', late = false;
  child.stdout.setEncoding('utf8').on('data', d => { out += d; });
  child.stderr.setEncoding('utf8').on('data', d => { errors = (errors + d).slice(-4000); });
  const timer = setTimeout(() => { late = true; child.kill('SIGKILL'); }, timeout);
  const [code, signal, failed] = await new Promise(resolve => { child.on('error', e => resolve([null, null, e])); child.on('close', (c, s) => resolve([c, s])); });
  clearTimeout(timer);
  await proxy.close();
  return { ...judge({ app, out, asked: proxy.asked, failed, late: late && timeout, signal, code }), errors };
}

/** What's wrong with how the program ended, what it printed and whom it asked for. */
export function judge({ app, out, asked, failed, late, signal, code }) {
  const problems = [];
  if (failed) problems.push(`it can't be started: ${failed.message}`);
  else if (late) problems.push(`it hung: still running after ${late / 1000} s`);
  else if (signal || code !== 0) problems.push(`it ended with ${signal ?? `exit code ${code}`}`);
  const lines = out.split('\n').filter(l => l.trim());
  let report = null;
  try { report = lines.length === 1 ? JSON.parse(lines[0]) : null; } catch { /* said below */ }
  if (typeof report !== 'object' || report === null || Array.isArray(report)) {
    report = null;
    problems.push(lines.length ? `its report isn't one line of JSON: ${out.trim().slice(0, 300)}` : 'it gave no report');
  } else {
    if (report.error !== undefined) problems.push(`it reported an error: ${report.error}`);
    if (report.ready !== 'ok') problems.push(`home isn't ready: ${report.ready}`);
    for (const k of YES) if (report[k] !== true) problems.push(`${k} is ${JSON.stringify(report[k])}, not true`);
    if (report.crashes !== 0) problems.push(`the page's process died: ${JSON.stringify(report.crashes)} time(s)`);
    if (!Array.isArray(report.escapes) || report.escapes.length) problems.push(`it tried to get around the closed network: ${JSON.stringify(report.escapes)}`);
    const inside = join(realpathSync(app), 'Contents/Resources/web');
    let web; try { web = realpathSync(report.web); } catch { web = report.web; }
    if (web !== inside) problems.push(`its pages came from ${web}, not from the app's own ${inside}`);
  }
  for (const a of new Set(asked)) if (!Object.hasOwn(ASKED, a)) problems.push(`it asked for ${a}, which starting up doesn't need`);
  for (const [a, who] of Object.entries(ASKED)) if (who && !asked.includes(a)) problems.push(`${who} never asked the proxy for ${a}: its network may not have been closed`);
  return { problems, report, asked };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const not = whyNotHere();
  if (not) { console.error(not); process.exit(2); }
  const { problems, report, asked, errors } = await checkStartup(process.argv[2]);
  console.log(`report: ${JSON.stringify(report)}\nrefused: ${asked.join(', ') || 'nothing'}`);
  if (problems.length && errors) console.log(`stderr: ${errors}`);
  for (const p of problems) console.log(`✖ ${p}`);
  if (!problems.length) console.log('✔ the packaged app starts, with its window and its own files, and no network');
  const network = {};
  for (const a of asked) (network[serviceFor(a.replace(/:443$/, '')) ?? 'unknown'] ??= { mocked: 0, blocked: 0, live: 0 }).blocked++;
  writeFileSync(join(process.env.ANIMETRO_TEST_RESULTS, 'startup.json'), JSON.stringify(redactJson({ tests: { passed: problems.length ? 0 : 1, failed: problems.length ? 1 : 0, skipped: 0 }, failures: problems.map(error => ({ title: 'the packaged app starts', error, reproduce: "the Mac job in CI (it doesn't run anywhere else)" })), network })));
  process.exit(problems.length ? 1 : 0);
}

// npm run test:live -- --service anilist --budget 5 [--only <question>] [--record <folder>]
// Opt-in: the one test command that uses the network. Nothing else runs it, and it refuses to run in CI.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { LiveClient, Refused, MAX_BUDGET, SERVICES } from './client.mjs';
import { PROBES } from './probes.mjs';
import { importAnswer, save } from '../support/recordings.mjs';
import { redactText } from '../support/redact.mjs';
import { repo } from '../support/runs.mjs';

const USAGE = `Usage: npm run test:live -- --service <${Object.keys(SERVICES).join('|')}> --budget <1-${MAX_BUDGET}> [--only <question>] [--record <folder>]
Asks the real service a few fixed, public, read-only questions. --service and --budget are required; every
request counts, redirects and retries included. --only asks just the question of that name.`;

export async function live(argv, { env = process.env, client: extra = {}, print = console.log } = {}) {
  let o;
  try { ({ values: o } = parseArgs({ args: argv, options: { service: { type: 'string' }, budget: { type: 'string' }, record: { type: 'string' }, only: { type: 'string' } } })); } catch (e) { print(`${e.message}\n${USAGE}`); return 2; }
  if (env.CI) { print('test:live does not run in CI: its checks must not depend on (or spend) a real service.'); return 2; }
  if (!o.service || !o.budget) { print(USAGE); return 2; }
  let client;
  try { client = new LiveClient({ service: o.service, budget: /^\d+$/.test(o.budget) ? +o.budget : NaN, ...extra }); } catch (e) { print(`${e.message}\n${USAGE}`); return 2; }
  const results = [], probes = PROBES[o.service].filter(p => o.only === undefined || p.name === o.only);
  if (!probes.length) { print(`No question "${o.only}" for ${o.service}. One of: ${PROBES[o.service].map(p => p.name).join(', ')}.`); return 2; }
  for (const probe of probes) {
    if (client.sent >= client.budget) { results.push({ name: probe.name, skipped: 'the budget is spent' }); continue; }
    try {
      const { status, headers, text } = await client.ask(probe);
      let body; try { body = JSON.parse(text); } catch (e) { if (status === 200) throw e; /* an error page: its status says enough */ }
      const said = body?.errors?.map(e => e.message).join(' ');
      if (status !== 200) throw new Error(`answered ${status}${said ? `: ${said}` : ''}`);
      if (said) throw new Error(said);
      if (o.record) save(o.record, importAnswer({ service: o.service, method: probe.query ? 'POST' : 'GET', url: probe.url, query: probe.query, variables: probe.variables, headers, body }));
      probe.check(body);
      results.push({ name: probe.name, ok: true });
    } catch (e) {
      results.push({ name: probe.name, ok: false, error: redactText(e.message) });
      if (e instanceof Refused) break;
    }
  }
  const ok = results.every(r => r.ok !== false) && results.some(r => r.ok);
  for (const r of results) print(`  ${r.skipped ? 'skip' : r.ok ? 'ok  ' : 'FAIL'}  ${o.service} ${r.name}${r.error ?? r.skipped ? `  (${r.error ?? r.skipped})` : ''}`);
  print(`${ok ? 'PASS' : 'FAIL'}  test:live  ${client.sent} of ${client.budget} live requests sent to ${o.service}`);
  if (!extra.state) {
    const dir = join(repo, 'build/test-results', `live-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'summary.json'), `${JSON.stringify({ command: 'test:live', ok, network: { [o.service]: { mocked: 0, blocked: 0, live: client.sent } }, requests: client.log, results }, null, 2)}\n`);
    print(`  ${relative(repo, dir)}/summary.json`);
  }
  return ok ? 0 : 1;
}

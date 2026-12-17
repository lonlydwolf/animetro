// Playwright's results as the JSON the run's summary takes in (see ../support/runs.mjs): what failed, how to run just
// that again, where its files are, and how many requests each service answered.
import { writeFileSync } from 'node:fs';
import { basename, relative } from 'node:path';
import { redactJson } from '../support/redact.mjs';
import { repo } from '../support/runs.mjs';

export default class Reporter {
  #tests = { passed: 0, failed: 0, skipped: 0 }; #failures = []; #skips = []; #network = {}; #errors = []; #known = [];
  /** name: the step's, for its results file. command: the one that runs a test of it again. */
  constructor({ name = 'e2e', command = name } = {}) { this.name = name; this.command = command; }
  printsToStdio() { return false; }
  onTestEnd(test, result) {
    const title = `[${test.parent.project().name}] ${test.titlePath().slice(3).join(' › ')}`;
    for (const a of result.annotations.filter(x => x.type === 'network')) for (const [service, n] of Object.entries(JSON.parse(a.description))) for (const [k, v] of Object.entries(n)) (this.#network[service] ??= { mocked: 0, blocked: 0, live: 0 })[k] += v;
    if (result.status === 'skipped') { this.#tests.skipped++; this.#skips.push(`${title}${test.annotations.find(a => a.type === 'skip')?.description ? ` (${test.annotations.find(a => a.type === 'skip').description})` : ''}`); return; }
    for (const a of result.annotations.filter(x => x.type === 'known bug')) this.#known.push(`${title}: ${a.description}`);
    if (test.ok()) { this.#tests.passed++; return; }
    this.#tests.failed++;
    const plain = s => s?.replace(/\u001b\[[\d;]*m/g, ''); // eslint-disable-line no-control-regex
    this.#failures.push({
      title, file: `${relative(repo, test.location.file)}:${test.location.line}`, error: plain(result.errors.map(e => e.message ?? e.value).join('\n')) || result.status,
      reproduce: `npm run test:${this.command} -- ${basename(test.location.file)}:${test.location.line} --project=${test.parent.project().name}`,
      artifacts: result.attachments.filter(a => a.path).map(a => relative(repo, a.path)),
    });
  }
  onError(error) { this.#errors.push(error.message ?? String(error.value)); }
  onEnd() {
    const failures = [...this.#failures, ...this.#errors.map(e => ({ title: 'outside any test', error: e, reproduce: `npm run test:${this.command}` }))];
    writeFileSync(`${process.env.ANIMETRO_TEST_RESULTS}/${this.name}.json`, JSON.stringify(redactJson({ tests: this.#tests, failures, skips: this.#skips, knownBugs: this.#known, network: this.#network }), null, 1));
  }
}

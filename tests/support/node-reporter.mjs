// node --test's results as the JSON the run's summary takes in (see runs.mjs).
import { redactJson } from './redact.mjs';

export default async function* report(source) {
  const tests = { passed: 0, failed: 0, skipped: 0 }, failures = [], skips = [];
  const key = { pass: 'passed', fail: 'failed', skipped: 'skipped' };
  for await (const { type, data } of source) {
    if (type === 'test:diagnostic' && data.nesting === 0) { const m = data.message.match(/^(pass|fail|skipped) (\d+)$/); if (m) tests[key[m[1]]] = +m[2]; }
    if (type === 'test:pass' && data.skip !== undefined) skips.push(`${data.name}${typeof data.skip === 'string' && data.skip ? ` (${data.skip})` : ''}`);
    if (type === 'test:fail' && data.details?.error?.failureType !== 'subtestsFailed') {
      const file = data.file?.replace(/^.*\/(?=tests\/)/, '') ?? '';
      failures.push({ title: data.name, file, error: String(data.details?.error?.cause?.message ?? data.details?.error?.message ?? ''), reproduce: `npm run test:${process.env.ANIMETRO_TEST_COMMAND ?? 'fast'} -- ${file}` });
    }
  }
  yield `${JSON.stringify(redactJson({ tests, failures, skips }), null, 1)}\n`;
}

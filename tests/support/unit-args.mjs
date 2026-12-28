// What `node --test` is given for a command's arguments (test:fast and npm test).
import { readdirSync } from 'node:fs';
import { join, sep } from 'node:path';

/** Every plain Node test file below root/tests, as paths from root. */
export const unitTests = root => readdirSync(join(root, 'tests'), { recursive: true }).map(f => `tests/${f.split(sep).join('/')}`).filter(f => f.endsWith('.test.mjs')).sort();

// The options of node --test whose value may be the next argument, which then isn't a file. Written as --option=value
// they are one argument and need no entry.
const VALUED = /^(-[rC]|--(require|import|conditions|env-file|env-file-if-exists|(experimental-)?test-isolation|experimental-test-tag-filter|test-(name-pattern|skip-pattern|timeout|concurrency|reporter|reporter-destination|shard|global-setup|random-seed|rerun-failures|coverage-(branches|functions|lines|include|exclude))))$/;

/** The options, each followed by its value, then the files named beside them, or else every unit test: node reads no option after a file. */
export function unitArgs(args, root) {
  const options = [], files = [];
  let value = false; // whether this argument may still be the last option's
  for (const a of args) {
    if (a.startsWith('-')) { options.push(a); value = VALUED.test(a); } else if (value) { options.push(a); value = false; } else files.push(a);
  }
  return [...options, ...(files.length ? files : unitTests(root))];
}

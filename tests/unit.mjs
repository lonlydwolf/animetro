// npm test: the same unit tests as npm run test:fast (support/unit-args.mjs), but on web/js/ in place, without lint or a
// summary. Takes what node --test takes: options, and files to run instead.
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unitArgs } from './support/unit-args.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const { status } = spawnSync(process.execPath, ['--import', './tests/support/no-network.mjs', '--test', ...unitArgs(process.argv.slice(2), root)], { cwd: root, stdio: 'inherit' });
process.exit(status ?? 1);

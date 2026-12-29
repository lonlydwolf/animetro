// npm run test:setup: puts the browsers this Playwright version is pinned to into .playwright/ here (ignored, about
// 550 MB), not into the cache other projects use. Safe to run again; it only downloads what is missing. CI names the one
// browser a job needs: npm run test:setup -- --with-deps webkit
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repo } from './support/runs.mjs';

const args = process.argv.slice(2);
if (!args.some(a => !a.startsWith('-'))) args.push('chromium', 'webkit');
const { status } = spawnSync(process.execPath, [join(repo, 'node_modules/@playwright/test/cli.js'), 'install', '--only-shell', ...args], { stdio: 'inherit', cwd: repo, env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: join(repo, '.playwright') } });
process.exit(status ?? 1);

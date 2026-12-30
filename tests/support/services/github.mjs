// GitHub's answer about Animetro's latest release: this version, unless the test says otherwise (world.release).
import { readFileSync } from 'node:fs';
import { MissingFixture } from '../guard.mjs';

export const VERSION = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version;
const HOME = 'https://github.com/lonlydwolf/animetro/releases';

/** A release as the API describes it, with the fields Animetro reads and some it has to leave alone. */
export const release = (version, more = {}) => ({
  html_url: `${HOME}/tag/v${version}`, tag_name: `v${version}`, name: `Animetro ${version}`, draft: false, prerelease: false,
  published_at: '2026-05-10T09:00:00Z', author: { login: 'test_publisher' },
  assets: ['macOS.dmg', 'macOS.dmg.sha256', 'macOS.zip', 'macOS.zip.sha256'].map(end => ({ name: `Animetro-${version}-${end}`, state: 'uploaded', browser_download_url: `${HOME}/download/v${version}/Animetro-${version}-${end}` })),
  body: '### Added\n- **Night trains**: a new `night` line on [My map](https://example.com/map).\n- A bell at the last stop.\n\n### Fixed\n- The clock runs on time.\n\n## Install\nDownload the image and drag Animetro onto Applications.',
  ...more,
});

export function answer(world, { method, url, headers }) {
  if (method !== 'GET' || url.href !== 'https://api.github.com/repos/lonlydwolf/animetro/releases/latest') throw new MissingFixture(`GitHub ${method} ${url.pathname}`);
  // it may not say who is asking: no login, no cookie, no system version or language
  if (headers.authorization || headers.cookie || headers['user-agent'] !== 'Animetro' || headers['accept-language'] !== 'en') throw new MissingFixture('GitHub was told more than the name of the app');
  return { headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(world.release ?? release(VERSION)) };
}

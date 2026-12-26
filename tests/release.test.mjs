// What stands between a tag and a release (macos/release.mjs): one version, taken from package.json, and notes to go
// with it.
// The build that stamps the version, and the files of a release, are in tests/mac/package.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const LOG = `# Changelog

## [Unreleased]

## [1.4.0] - 2026-12-20

### Added
- A new line.

### Fixed
- An old one, see [1.3.0].

## [1.3.0] - 2026-11-17

### Added
- Ticket stubs.

[Unreleased]: https://example.com/compare/v1.4.0...HEAD
[1.4.0]: https://example.com/compare/v1.3.0...v1.4.0
`;

// A project with only what the script reads, bumped to 1.4.0 unless told otherwise.
function project(t, { pkg = '1.4.0', lock = pkg, inner = lock, log = LOG } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'animetro-release-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'macos'));
  cpSync(join(root, 'macos/release.mjs'), join(dir, 'macos/release.mjs'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', version: pkg }));
  writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ name: 'x', version: lock, packages: { '': { version: inner } } }));
  writeFileSync(join(dir, 'CHANGELOG.md'), log);
  return (what, VERSION) => {
    const env = { ...process.env };
    delete env.VERSION;
    if (VERSION !== undefined) env.VERSION = VERSION;
    const r = spawnSync(process.execPath, [join(dir, 'macos/release.mjs'), ...[what].flat()], { encoding: 'utf8', env });
    return { code: r.status, out: r.stdout, why: r.stderr };
  };
}
const refused = (r, why) => { assert.equal(r.code, 1); assert.equal(r.out, '', 'nothing that could be published'); assert.match(r.why, why); };

test('a tag that matches gets exactly its own notes', t => {
  assert.deepEqual(project(t)('v1.4.0'), { code: 0, out: '### Added\n- A new line.\n\n### Fixed\n- An old one, see [1.3.0].\n', why: '' });
  assert.equal(project(t, { pkg: '1.3.0' })('v1.3.0').out, '### Added\n- Ticket stubs.\n', 'without the links that end the file');
});
test('a tag for another version is refused', t => {
  refused(project(t)('v1.3.0'), /tag is v1\.3\.0, but package\.json says 1\.4\.0/);
  refused(project(t, { pkg: '1.3.0' })('v1.4.0'), /tag is v1\.4\.0, but package\.json says 1\.3\.0/);
});
test("what isn't a release tag is refused", t => {
  const run = project(t);
  for (const tag of ['1.4.0', 'v1.4', 'v1.4.0.0', 'v1.4.0-beta.1', 'v01.4.0', 'vv1.4.0', 'V1.4.0', 'v1.4.0 ', 'v1.4.0\n', 'v', 'v1.4.0;x', 'refs/tags/v1.4.0']) refused(run(tag), /isn't a release tag/);
  for (const args of [[], ['v1.4.0', 'v1.4.0']]) refused(run(args), /Usage/);
});
test('missing, empty and doubled notes are refused', t => {
  const section = body => `# Changelog\n\n## [1.4.0] - 2026-12-20\n${body}\n## [1.3.0] - 2026-11-17\n\n- Ticket stubs.\n`;
  refused(project(t, { log: LOG.replace('## [1.4.0] - 2026-12-20', '') })('v1.4.0'), /no section/);
  refused(project(t, { log: LOG.replace('## [1.4.0]', '## [1x4.0]') })('v1.4.0'), /no section/);
  for (const body of ['', '\n### Added\n\n### Fixed\n', '\n<!-- what changed\n- soon -->\n', '\n### Added\n- \n', '\n[1.4.0]: https://example.com/x\n']) refused(project(t, { log: section(body) })('v1.4.0'), /says nothing/);
  refused(project(t, { log: `${section('\n- One.\n')}\n## [1.4.0]\n\n- Two.\n` })('v1.4.0'), /2 sections/);
});
test('a lockfile left behind is refused', t => {
  refused(project(t, { lock: '1.3.0' })('v1.4.0'), /package-lock\.json says 1\.3\.0/);
  refused(project(t, { inner: '1.3.0' })('v1.4.0'), /package-lock\.json says 1\.3\.0/);
});
test("a build's version is package.json's, and VERSION can only confirm it", t => {
  const run = project(t);
  assert.deepEqual(run('version'), { code: 0, out: '1.4.0\n', why: '' });
  assert.equal(run('version', '1.4.0').out, '1.4.0\n');
  for (const other of ['1.3.0', 'v1.4.0', '']) refused(run('version', other), /package\.json says 1\.4\.0/);
  for (const pkg of ['1.4', '1.4.0-beta.1', '', null]) refused(project(t, { pkg })('version'), /three numbers/);
});
test("this project's lockfile has package.json's version", () => {
  const read = f => JSON.parse(readFileSync(join(root, f), 'utf8')), { version } = read('package.json'), lock = read('package-lock.json');
  assert.deepEqual([lock.version, lock.packages[''].version], [version, version], `npm version ${version} --no-git-tag-version --allow-same-version`);
});

test('the text of a release is its notes, then how to install that version', t => {
  const run = project(t), { code, out } = run(['page', 'v1.4.0']);
  assert.equal(code, 0);
  assert.ok(out.startsWith(`${run('v1.4.0').out}\n## Install\n`), 'the same notes');
  for (const say of [/Animetro-1\.4\.0-macOS\.dmg\*\*, open it and drag \*\*Animetro\*\* onto \*\*Applications/, /isn't notarized/, /macOS 15 or later.*Open Anyway/, /macOS 13 or 14.*right-click/, /shasum -a 256 -c Animetro-1\.4\.0-macOS\.dmg\.sha256/]) assert.match(out, say);
  refused(run(['page', 'v1.3.0']), /tag is v1\.3\.0/);
  refused(project(t, { log: '# Changelog\n' })(['page', 'v1.4.0']), /no section/);
  for (const args of [['page'], ['page', ''], ['page', 'version'], ['page', 'v1.4.0', 'v1.4.0']]) refused(run(args), /Usage/);
});

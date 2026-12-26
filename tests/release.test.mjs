// What stands between a tag and a release (macos/release.mjs): one version, taken from package.json, and notes to go
// with it. Also what the release workflow does with a tag and with a dry run, as far as that can be told without GitHub.
// The build that stamps the version, and the files of a release, are in tests/mac/package.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
  const run = (what, VERSION) => {
    const env = { ...process.env };
    delete env.VERSION;
    if (VERSION !== undefined) env.VERSION = VERSION;
    const r = spawnSync(process.execPath, [join(dir, 'macos/release.mjs'), ...[what].flat()], { encoding: 'utf8', env });
    return { code: r.status, out: r.stdout, why: r.stderr };
  };
  return Object.assign(run, { dir });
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

// .github/workflows/release.yml by its indentation, since no YAML parser is installed: each job's lines, without comments.
const workflow = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8').split('\n').map(l => l.replace(/(^|\s)#( .*)?$/, '').trimEnd()).filter(Boolean);
const top = workflow.indexOf('jobs:'), jobs = {};
for (const l of workflow.slice(top + 1)) { const name = l.match(/^ {2}([\w-]+):$/)?.[1]; if (name) jobs[name] = []; else jobs[Object.keys(jobs).at(-1)].push(l); }
/** What a step runs, from the lines indented below its `run: |`. */
function scriptOf(job, step) {
  const lines = jobs[job], run = lines.indexOf('        run: |', lines.indexOf(`      - name: ${step}`)), rest = lines.slice(run + 1), end = rest.findIndex(l => !l.startsWith(' '.repeat(10)));
  return rest.slice(0, end < 0 ? undefined : end).join('\n');
}
const conditions = lines => lines.flatMap(l => l.match(/^\s+(?:- )?if: (.*)$/)?.[1] ?? []);

test('only a pushed tag can publish: a dry run gets no right to write', () => {
  assert.deepEqual(Object.keys(jobs), ['ci', 'package', 'publish']);
  const before = workflow.slice(0, top).join('\n');
  assert.match(before, /^on:\n {2}push:\n {4}tags: \['v\*'\]\n {2}workflow_dispatch:$/m);
  assert.match(before, /^permissions:\n {2}contents: read$/m);
  for (const [name, lines] of [['the top', workflow.slice(0, top)], ...Object.entries(jobs)]) if (name !== 'publish') assert.doesNotMatch(lines.join('\n'), /\bwrite\b|write-all|gh release|GH_TOKEN|github\.token|secrets/, name);
  assert.deepEqual(conditions(jobs.publish), ["github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')"]);
  assert.ok(jobs.publish.includes('    needs: package') && jobs.package.includes('    needs: ci'));
  for (const l of workflow.filter(x => /uses:/.test(x))) assert.match(l, /uses: (\.\/\.github\/workflows\/ci\.yml|actions\/[\w-]+@[0-9a-f]{40})$/);
});
test('a dry run does what a release does, and may only leave out the self-test', () => {
  assert.deepEqual(conditions(jobs.ci), []);
  assert.deepEqual(conditions(jobs.package), ["github.event_name != 'workflow_dispatch' || inputs.selftest", "github.event_name == 'workflow_dispatch'"]);
  const at = jobs.package.findIndex(l => l.includes('inputs.selftest'));
  assert.equal(jobs.package[at + 1].trim(), 'run: ./macos/selftest.sh');
  for (const script of ['./macos/build.sh', './macos/package.sh']) assert.ok(jobs.package.includes(`        run: ${script}`), script);
});
test("the workflow's check takes a tag, or in a dry run package.json's version, and passes that version on", t => {
  const script = scriptOf('package', 'Check the tag, the version and the notes');
  const check = (run, event, ref) => {
    const file = join(run.dir, 'env');
    writeFileSync(file, '');
    const r = spawnSync('bash', ['-e', '-c', script], { cwd: run.dir, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_NAME: event, GITHUB_REF_NAME: ref, GITHUB_ENV: file } });
    return { ok: r.status === 0, version: readFileSync(file, 'utf8'), why: r.stderr };
  };
  const good = { ok: true, version: 'VERSION=1.4.0\n', why: '' };
  assert.deepEqual(check(project(t), 'push', 'v1.4.0'), good);
  assert.deepEqual(check(project(t), 'workflow_dispatch', 'main'), good, 'after the version is bumped');
  assert.deepEqual(check(project(t, { pkg: '1.3.0' }), 'workflow_dispatch', 'main'), { ...good, version: 'VERSION=1.3.0\n' }, 'and before');
  const stops = (r, why) => { assert.equal(r.ok, false); assert.equal(r.version, ''); assert.match(r.why, why); };
  stops(check(project(t), 'push', 'v1.3.0'), /tag is v1\.3\.0/);
  stops(check(project(t), 'push', 'v1.4'), /isn't a release tag/);
  const silent = { log: LOG.replace('- A new line.', '').replace('- An old one, see [1.3.0].', '') };
  for (const [event, ref] of [['push', 'v1.4.0'], ['workflow_dispatch', 'main']]) stops(check(project(t, silent), event, ref), /says nothing/);
  stops(check(project(t, { lock: '1.3.0' }), 'workflow_dispatch', 'main'), /package-lock\.json/);
  stops(check(project(t, { pkg: '1.4' }), 'workflow_dispatch', 'main'), /three numbers/);
});
test('publishing takes only whole files, and only while the tag is still on the commit they were made from', t => {
  const script = scriptOf('publish', 'Publish the release'), files = ['Animetro-1.4.0-macOS.dmg', 'Animetro-1.4.0-macOS.dmg.sha256', 'Animetro-1.4.0-macOS.zip', 'Animetro-1.4.0-macOS.zip.sha256'];
  const publish = ({ tagged = 'abc', spoil = () => {} } = {}) => {
    const { dir } = project(t), bin = join(dir, 'bin'), said = join(dir, 'said');
    mkdirSync(bin);
    // gh, playing GitHub: the tag's commit, or a release written down. sha256sum isn't on every Mac.
    for (const [name, body] of [['gh', `case "$1 $2" in\n"api repos/o/r/commits/tags/v1.4.0") ${tagged ? `echo ${tagged}` : 'echo "Not Found" >&2; exit 1'} ;;\n"release create") for a in "$@"; do echo "$a"; done > "${said}" ;;\n*) exit 9 ;;\nesac`], ['sha256sum', 'exec shasum -a 256 "$@"']]) { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); }
    for (const f of [files[0], files[2]]) { writeFileSync(join(dir, f), f); writeFileSync(join(dir, `${f}.sha256`), spawnSync('shasum', ['-a', '256', f], { cwd: dir }).stdout); }
    spoil(dir);
    const r = spawnSync('bash', ['-e', '-c', script], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GH_REPO: 'o/r', GITHUB_REF_NAME: 'v1.4.0', GITHUB_SHA: 'abc' } });
    return { ok: r.status === 0, why: r.stderr, asked: existsSync(said) ? readFileSync(said, 'utf8').trim().split('\n') : null };
  };
  assert.deepEqual(publish(), { ok: true, why: '', asked: ['release', 'create', 'v1.4.0', ...files, '--verify-tag', '--title', 'Animetro 1.4.0', '--notes-file', 'notes.md'] });
  const stops = (r, why) => { assert.equal(r.ok, false); assert.equal(r.asked, null, 'nothing was published'); assert.match(r.why, why); };
  stops(publish({ tagged: 'def' }), /v1\.4\.0 is def now, but these files were made from abc/);
  stops(publish({ tagged: null }), /Not Found/);
  for (const f of files) stops(publish({ spoil: dir => writeFileSync(join(dir, f), 'x') }), /./);
  stops(publish({ spoil: dir => rmSync(join(dir, files[0])) }), /./);
});

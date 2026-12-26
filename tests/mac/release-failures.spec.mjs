// macos/package.sh when it can't make new files: the last ones stay as they were, nothing half-made is left, and nothing
// stays mounted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MARK, NAME, app, files, packed, release, sh, shipped, volumes } from './release-files.mjs';

test('the last files of a release', { timeout: 3 * 60_000 }, async t => {
  const mounts = volumes(t), made = await packed(mounts);

  await t.test('stay as they were when making new ones fails, wherever it does', async () => {
    const before = f => readFileSync(join(made.out, f));
    // hdiutil, but an image is only copied: making one takes long, and release.spec.mjs has seen it work
    const hdiutil = then => `if [ "$1" = create ]; then for to; do :; done; exec cp "${join(made.out, `${NAME}.dmg`)}" "$to"; fi\n${then}`;
    await Promise.all([
      [{ ditto: 'exit 42' }, /^$/],
      [{ hdiutil: '[ "$1" = create ] && exit 1; exec /usr/bin/hdiutil "$@"', sleep: ':' }, /couldn't make/],
      [{ hdiutil: hdiutil('[ "$1" = verify ] && exit 1; exec /usr/bin/hdiutil "$@"') }, /is damaged/],
      // It says it failed, but the volume is there: it still has to go.
      [{ hdiutil: hdiutil('/usr/bin/hdiutil "$@" || exit; [ "$1" != attach ]') }, /can't be opened/],
      // Only the second move fails, the one that puts the new files in place.
      [{ hdiutil: hdiutil('exec /usr/bin/hdiutil "$@"'), mv: '[ "$2" = build/release ] && [ ! -e moved ] && { : > moved; exit 1; }; exec /bin/mv "$@"' }, /^$/],
    ].map(async ([stubs, why]) => {
      const p = release(mounts, { from: made.out, stubs });
      sh('ditto', app, join(p.dir, 'build/Animetro.app'));
      const c = await p.run();
      assert.equal(c.ok, false, Object.keys(stubs)[0]);
      assert.match(c.why, why);
      assert.deepEqual(readdirSync(join(p.dir, 'build')).sort(), ['Animetro.app', 'release'], 'no half-made files');
      assert.deepEqual(files(p.out), files(made.out));
      for (const f of files(p.out)) assert.ok(readFileSync(join(p.out, f)).equals(before(f)), f);
    }));
  });
  await t.test("don't replace a folder with anything else in it", async () => {
    const p = release(mounts, { from: made.out });
    sh('ditto', app, join(p.dir, 'build/Animetro.app'));
    // Only three plain numbers are a version, so a copy somebody kept isn't taken for one of the script's own.
    for (const mine of ['mine.txt', 'Animetro-1.3.0-backup-macOS.zip', 'Animetro-local-macOS.dmg', 'Animetro-1.3-macOS.zip', 'Animetro-1.3.0.1-macOS.zip', 'Animetro-01.3.0-macOS.dmg.sha256', 'Animetro-1.3.0-macOS-macOS.zip', 'Animetro--macOS.zip']) {
      writeFileSync(join(p.out, mine), 'mine');
      const c = await p.run();
      assert.equal(c.ok, false, mine);
      assert.ok(c.why.includes(`isn't a release's: ${mine}.`), c.why);
      assert.deepEqual(files(p.out), [...files(made.out), mine].sort());
      rmSync(join(p.out, mine));
    }
  });
  await t.test("aren't made from another version, or without notes, and the last ones stay", async () => {
    for (const [project, why] of [[{ pkg: '99.0.0' }, /Animetro\.app is version .*, but package\.json says 99\.0\.0/], [{ log: '# Changelog\n' }, /no section/], [{ log: `## [${shipped}]\n\n### Added\n` }, /says nothing/]]) {
      const p = release(mounts, project);
      mkdirSync(p.out);
      writeFileSync(join(p.out, 'Animetro-0.0.1-macOS.zip'), 'the last ones');
      const c = await p.run();
      assert.equal(c.ok, false);
      assert.match(c.why, why);
      assert.deepEqual(files(p.out), ['Animetro-0.0.1-macOS.zip']);
      assert.deepEqual(readdirSync(join(p.dir, 'build')).sort(), ['Animetro.app', 'release']);
    }
  });
  await t.test('leave no volume and no folder behind', () => { assert.deepEqual(readdirSync(mounts), [MARK]); });
});

// The files a release publishes, as macos/package.sh makes them from the built app: what is in them, and that spoiled ones
// are refused. Nothing is opened, and the images are mounted where neither Finder nor the desktop shows them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MARK, NAME, app, files, packed, release, sh, volumes } from './release-files.mjs';

test('the files of a release', { timeout: 3 * 60_000 }, async t => {
  const mounts = volumes(t), made = await packed(mounts), zip = `${NAME}.zip`, dmg = `${NAME}.dmg`;

  await t.test('are the image, the archive, a checksum for each and the text', () => {
    assert.deepEqual(files(made.out), [dmg, `${dmg}.sha256`, zip, `${zip}.sha256`, 'notes.md']);
    for (const f of [zip, dmg]) assert.match(readFileSync(join(made.out, `${f}.sha256`), 'utf8'), new RegExp(`^[0-9a-f]{64} {2}${f}\n$`));
    execFileSync('shasum', ['-a', '256', '-c', `${zip}.sha256`, `${dmg}.sha256`], { cwd: made.out, stdio: 'pipe' }); // as the publishing job does
    assert.match(readFileSync(join(made.out, 'notes.md'), 'utf8'), /^- A new line\.\n\n## Install\n/);
  });
  await t.test('hold the app as it was built, in the image beside a link to Applications', async s => {
    const volume = join(mounts, 'volume');
    mkdirSync(volume);
    sh('hdiutil', 'attach', '-quiet', '-nobrowse', '-noautoopen', '-readonly', '-mountpoint', volume, join(made.out, dmg));
    s.after(() => { sh('hdiutil', 'detach', '-quiet', '-force', volume); rmdirSync(volume); });
    assert.deepEqual(readdirSync(volume).filter(f => !f.startsWith('.')).sort(), ['Animetro.app', 'Applications']);
    assert.equal(readlinkSync(join(volume, 'Applications')), '/Applications');
    const inside = join(volume, 'Animetro.app');
    assert.deepEqual(files(inside), files(app));
    for (const f of files(app)) assert.ok(readFileSync(join(inside, f)).equals(readFileSync(join(app, f))), f);
    sh('codesign', '--verify', '--deep', '--strict', inside);
  });
  await t.test('are refused when something is wrong with them', async () => {
    const spoiled = async (why, spoil) => {
      const p = release(mounts, { from: made.out });
      spoil(p);
      const c = await p.run('check');
      assert.equal(c.ok, false, String(why));
      assert.match(c.why, why);
    };
    // All over the file: an image has stretches nothing reads, up to a tenth of it, and damage that is only there does no
    // harm. Where they are depends on the macOS that made it.
    const scribble = f => { const b = readFileSync(f); for (let at = 1 << 15; at < b.length - 512; at += 1 << 16) b.fill(0x58, at, at + 64); writeFileSync(f, b); };
    // an archive or image made again from an app or folder that isn't right, with a checksum that is
    const rezip = (p, change) => { const own = join(p.dir, 'Animetro.app'); sh('ditto', app, own); change(own); sh('ditto', '-c', '-k', '--keepParent', own, join(p.out, zip)); p.sum(zip); };
    // with a folder for the app: what else is there is looked at first. makehybrid is quick, as it mounts nothing
    const reimage = (p, change) => { const own = join(p.dir, 'image'), raw = join(p.dir, 'raw.dmg'); mkdirSync(join(own, 'Animetro.app'), { recursive: true }); change(own); sh('hdiutil', 'makehybrid', '-quiet', '-hfs', '-o', raw, own); sh('hdiutil', 'convert', '-quiet', raw, '-format', 'UDZO', '-ov', '-o', join(p.out, dmg)); p.sum(dmg); };
    await Promise.all([
      spoiled(/\.dmg doesn't match its checksum/, p => scribble(join(p.out, dmg))),
      spoiled(/\.zip doesn't match its checksum/, p => scribble(join(p.out, zip))),
      spoiled(/\.dmg is damaged/, p => { scribble(join(p.out, dmg)); p.sum(dmg); }),
      spoiled(/\.dmg doesn't match its checksum/, p => cpSync(join(p.out, `${zip}.sha256`), join(p.out, `${dmg}.sha256`))),
      spoiled(/\.dmg\.sha256 is missing/, p => rmSync(join(p.out, `${dmg}.sha256`))),
      spoiled(/\.zip is missing/, p => rmSync(join(p.out, zip))),
      spoiled(/signature doesn't hold/, p => rezip(p, own => appendFileSync(join(own, 'Contents/Resources/web/index.html'), ' '))),
      spoiled(/version 0\.0\.1, but package\.json says/, p => rezip(p, own => sh('plutil', '-replace', 'CFBundleVersion', '-string', '0.0.1', join(own, 'Contents/Info.plist')))),
      spoiled(/isn't for both/, p => rezip(p, own => { const one = join(own, 'Contents/MacOS/Animetro'); sh('lipo', one, '-thin', 'arm64', '-output', `${one}-thin`); renameSync(`${one}-thin`, one); })),
      spoiled(/has to hold Animetro\.app and Applications/, p => reimage(p, () => {})),
      spoiled(/isn't a link to \/Applications/, p => reimage(p, own => symlinkSync('/tmp', join(own, 'Applications')))),
    ]);
  });
  await t.test('leave no volume and no folder behind', () => { assert.deepEqual(readdirSync(mounts), [MARK]); });
});

// The one place that says which version this is: package.json's. macos/build.sh stamps it into every build, and the
// release workflow checks the tag and the changelog against it before anything is published. No packages, no network.
//   node macos/release.mjs version   -> the version, unless VERSION asks for another
//   node macos/release.mjs v1.4.0    -> that tag's notes from CHANGELOG.md, if the tag can be released as it stands
//   node macos/release.mjs page v1.4.0 -> the whole text of its release: those notes, then how to install it
// Anything wrong: the reason on stderr, nothing on stdout, exit code 1.
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NUMBER = '(?:0|[1-9]\\d*)', PLAIN = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}$`); // what macOS takes for a version

/** package.json's version. asked: VERSION, if it's set at all; it may only repeat what package.json says. */
export function version(root, asked) {
  const { version: v } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  if (typeof v !== 'string' || !PLAIN.test(v)) throw new Error(`package.json's version is ${JSON.stringify(v)}: it has to be three numbers, like 1.4.0.`);
  if (asked !== undefined && asked !== v) throw new Error(`VERSION is "${asked}", but package.json says ${v}. Change package.json (npm version ${PLAIN.test(asked) ? asked : 'x.y.z'} --no-git-tag-version), or leave VERSION out.`);
  return v;
}

/** A version's section of CHANGELOG.md, without its heading. */
export function notes(changelog, v) {
  const lines = changelog.split(/\r?\n/), starts = lines.flatMap((l, i) => (l === `## [${v}]` || l.startsWith(`## [${v}] `) ? [i] : []));
  if (starts.length !== 1) throw new Error(starts.length ? `CHANGELOG.md has ${starts.length} sections called [${v}].` : `CHANGELOG.md has no section "## [${v}] - date".`);
  const rest = lines.slice(starts[0] + 1), end = rest.findIndex(l => /^## /.test(l));
  const text = (end < 0 ? rest : rest.slice(0, end)).filter(l => !/^\[[^\]]+\]: \S+$/.test(l)).join('\n').trim(); // the list of links ends the file
  // a heading, a comment or an empty bullet tells nobody what changed
  if (!/[\p{L}\p{N}]/u.test(text.replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/^#+ .*$/gm, ''))) throw new Error(`CHANGELOG.md's section [${v}] says nothing.`);
  return text;
}

/** The notes to publish a tag with. Throws unless the tag, package.json, the lockfile and CHANGELOG.md agree. */
export function release(root, tag) {
  if (!tag.startsWith('v') || !PLAIN.test(tag.slice(1))) throw new Error(`"${tag}" isn't a release tag: it has to look like v1.4.0.`);
  const v = version(root);
  if (tag !== `v${v}`) throw new Error(`The tag is ${tag}, but package.json says ${v}.`);
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  for (const was of [lock.version, lock.packages?.['']?.version]) if (was !== v) throw new Error(`package-lock.json says ${was}, package.json ${v}. Set both at once: npm version ${v} --no-git-tag-version --allow-same-version`);
  return notes(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), v);
}

/** What a release says below its notes. A person reads it before they have the app, so it has to get them to its window. */
export const install = v => `## Install
Download **Animetro-${v}-macOS.dmg**, open it and drag **Animetro** onto **Applications**. Then eject the image and open Animetro from Applications. Runs on Apple Silicon and Intel, macOS 13 or later.

The app isn't notarized by Apple, so macOS stops each new version the first time you open it. To allow it:

- **macOS 15 or later**: open Animetro, click **Done**, then go to System Settings › Privacy & Security, scroll down and click **Open Anyway**.
- **macOS 13 or 14**: right-click Animetro in Applications › **Open** › **Open**.

The .zip holds the same app. To check a download, run \`shasum -a 256 -c Animetro-${v}-macOS.dmg.sha256\` in the folder with both files.

This project was created entirely by AI (Claude Opus 5.5). See the README.`;

/** The whole text of a tag's release. Throws where release() does. */
export const page = (root, tag) => `${release(root, tag)}\n\n${install(tag.slice(1))}`;

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = dirname(dirname(fileURLToPath(import.meta.url))), args = process.argv.slice(2), whole = args[0] === 'page', [what, ...more] = whole ? args.slice(1) : args;
  try {
    if (!what || more.length || (whole && what === 'version')) throw new Error('Usage: node macos/release.mjs version | v1.4.0 | page v1.4.0');
    console.log(what === 'version' ? version(root, process.env.VERSION) : (whole ? page : release)(root, what));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

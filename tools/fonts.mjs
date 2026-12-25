// Copies Animetro's three type families into web/fonts/ and writes web/css/fonts.css, so pages load them from the app
// itself and no page asks Google Fonts for anything. `npm run fonts` runs it; `npm run fonts -- --check` only says
// whether what is there is what it would write (tests/structure.test.mjs runs the check).
//
// The files come from the pinned @fontsource packages (the same families and cuts Google Fonts serves), already split
// into woff2 subsets by unicode-range. Every Latin subset is kept, and all the Japanese of the weights that write shows'
// titles (`whole` below). Of the other weights' Japanese, only what holds a character that Animetro's own pages, styles or
// scripts write (各停, 乗車券, ★…): anything else in them falls back to the system's Japanese font (see --display and --body
// in style.css). The browser fetches a subset only when a page shows one of its characters. Each family's licence (SIL
// OFL 1.1) is copied beside it.
import { readFileSync, readdirSync, statSync, mkdirSync, rmSync, copyFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

/** The families and the weights the styles and share cards use. whole: the weights that write shows' titles, so all of
 *  their Japanese is kept: headings in Dela Gothic One, tickets and share cards in Zen Kaku Gothic New 900. */
export const FAMILIES = [
  { family: 'Dela Gothic One', pkg: 'dela-gothic-one', weights: [400], whole: [400] },
  { family: 'DotGothic16', pkg: 'dotgothic16', weights: [400], whole: [] },
  { family: 'Zen Kaku Gothic New', pkg: 'zen-kaku-gothic-new', weights: [400, 500, 700, 900], whole: [900] },
];
const KEEP = /^(latin|latin-ext)$/; // always kept; the numbered subsets are Japanese

/** Every character above Latin-1 that Animetro's sources write (its compiled scripts and these fonts aside). */
export function characters(root = ROOT) {
  const walk = dir => readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return ['js', 'fonts'].includes(f) && dir.endsWith('web') ? [] : walk(p);
    return /\.(ts|html|css)$/.test(f) && f !== 'fonts.css' ? [p] : [];
  });
  const found = new Set();
  for (const file of [...walk(join(root, 'src')), ...walk(join(root, 'web'))]) for (const ch of readFileSync(file, 'utf8')) if (ch.codePointAt(0) > 0xff) found.add(ch);
  return found;
}

const ranges = text => text.split(',').map(s => s.trim().replace(/^U\+/i, '').split('-').map(h => parseInt(h, 16))).map(([a, b = a]) => [a, b]);
const covers = (rs, ch) => { const c = ch.codePointAt(0); return rs.some(([a, b]) => c >= a && c <= b); };

/** What web/fonts/ and web/css/fonts.css should hold: { files: [{ from, to }], css }. */
export function plan(root = ROOT) {
  const chars = characters(root), files = [], faces = [];
  for (const { family, pkg, weights, whole } of FAMILIES) {
    const folder = dirname(require.resolve(`@fontsource/${pkg}/package.json`));
    files.push({ from: join(folder, 'LICENSE'), to: `fonts/${pkg}/OFL.txt` });
    for (const weight of weights) {
      const css = readFileSync(join(folder, `${weight}.css`), 'utf8');
      const all = [...css.matchAll(/\/\* [a-z0-9-]+-(\[\d+\]|[a-z-]+)-\d+-normal \*\/\s*@font-face \{([^}]*)\}/g)].map(([, subset, body]) => ({
        subset: subset.replace(/[[\]]/g, ''), file: body.match(/url\(\.\/files\/([^)]+\.woff2)\)/)[1], range: body.match(/unicode-range: ([^;]+);/)[1],
      }));
      if (!all.length) throw new Error(`no faces in @fontsource/${pkg}/${weight}.css`);
      const latin = all.filter(f => KEEP.test(f.subset)).flatMap(f => ranges(f.range));
      const wanted = [...chars].filter(ch => !covers(latin, ch));
      for (const face of all) {
        if (!whole.includes(weight) && !KEEP.test(face.subset) && !wanted.some(ch => covers(ranges(face.range), ch))) continue;
        files.push({ from: join(folder, 'files', face.file), to: `fonts/${pkg}/${face.file}` });
        faces.push(`@font-face {\n  font-family: '${family}';\n  font-style: normal;\n  font-display: swap;\n  font-weight: ${weight};\n  src: url(../fonts/${pkg}/${face.file}) format('woff2');\n  unicode-range: ${face.range};\n}`);
      }
    }
  }
  const versions = FAMILIES.map(f => `@fontsource/${f.pkg} ${require(`@fontsource/${f.pkg}/package.json`).version}`).join(', ');
  const css = `/* Written by \`npm run fonts\` (tools/fonts.mjs) from ${versions}. Don't edit: run it again.\n   SIL Open Font License 1.1: see OFL.txt beside each family in web/fonts/. */\n${faces.join('\n')}\n`;
  return { files, css };
}

/** The differences between what is in web/ and the plan, as sentences; none when they agree. */
export function check(root = ROOT) {
  const { files, css } = plan(root), web = join(root, 'web'), problems = [];
  const want = new Set(files.map(f => f.to));
  for (const { from, to } of files) {
    const at = join(web, to);
    if (!existsSync(at)) problems.push(`web/${to} is missing`);
    else if (!readFileSync(at).equals(readFileSync(from))) problems.push(`web/${to} differs from its package`);
  }
  const fonts = join(web, 'fonts');
  const walk = dir => (existsSync(dir) ? readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)])) : []);
  for (const f of walk(fonts)) { const to = relative(web, f).split('\\').join('/'); if (!want.has(to)) problems.push(`web/${to} isn't needed`); }
  const cssAt = join(web, 'css', 'fonts.css');
  if (!existsSync(cssAt) || readFileSync(cssAt, 'utf8') !== css) problems.push('web/css/fonts.css is out of date');
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const problems = check();
    for (const p of problems) console.error(p);
    if (problems.length) { console.error('Run `npm run fonts`.'); process.exit(1); }
    console.log('web/fonts/ is up to date.');
  } else {
    const { files, css } = plan(), web = join(ROOT, 'web');
    rmSync(join(web, 'fonts'), { recursive: true, force: true });
    for (const { from, to } of files) { mkdirSync(dirname(join(web, to)), { recursive: true }); copyFileSync(from, join(web, to)); }
    writeFileSync(join(web, 'css', 'fonts.css'), css);
    const bytes = files.reduce((n, f) => n + statSync(f.from).size, 0);
    console.log(`Wrote ${files.length} files (${(bytes / 1024).toFixed(0)} KB) to web/fonts/ and web/css/fonts.css.`);
  }
}

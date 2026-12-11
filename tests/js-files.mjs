// What the cross-feature checks (structure, list writes) read: every compiled module under a web/js/ folder, at
// any depth, named by its path from that folder with forward slashes (e.g. 'plan.js', 'frontend/profile/pass.js').
// Each check takes the folder, so the tests can also point it at a small fixture and prove it still catches a
// broken or misplaced module once features live in nested folders.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative, sep, posix } from 'node:path';
import ts from 'typescript';

// every .js file below dir, as sorted relative paths
export function jsFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile() && e.name.endsWith('.js'))
    .map(e => relative(dir, join(e.parentPath ?? e.path, e.name)).split(sep).join('/')) // e.path before Node 20.12
    .sort();
}

// the relative module specifiers a compiled file loads: import/export … from './x.js', import './x.js' and import('./x.js').
// The file is parsed by TypeScript, so comments, strings and regex literals that look like imports are what they are,
// and a comment inside an import doesn't hide it. lazy: false leaves out import(), which runs later or never.
export function relativeImports(source, { lazy = true } = {}) {
  const specs = [];
  const visit = node => {
    const spec = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier
      : lazy && ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0] : undefined;
    if (spec && ts.isStringLiteralLike(spec) && /^\.{1,2}\//.test(spec.text)) specs.push(spec.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('module.js', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS));
  return specs;
}

// [file, specifier] for every relative import that names no file, resolved from the importing file's own folder
export function brokenImports(dir) {
  const broken = [];
  for (const file of jsFiles(dir)) {
    for (const spec of relativeImports(readFileSync(join(dir, file), 'utf8'))) {
      const target = resolve(dir, dirname(file), spec.replace(/[?#].*$/, ''));
      if (!existsSync(target)) broken.push([file, spec]);
    }
  }
  return broken;
}

// file -> the files it imports, all as paths from dir
const importGraph = (dir, opts) => new Map(jsFiles(dir).map(f => [f, relativeImports(readFileSync(join(dir, f), 'utf8'), opts).map(spec => posix.join(posix.dirname(f), spec))]));
// every file that runs as a page loads `entry`, itself included; not what an import() may fetch later
export function loadedBy(dir, entry) {
  const graph = importGraph(dir, { lazy: false }), seen = new Set();
  const load = f => { if (!seen.has(f)) { seen.add(f); (graph.get(f) ?? []).forEach(load); } };
  load(entry);
  return seen;
}
// import cycles, each as the list of files that leads back to its first one
export function importCycles(dir) {
  const graph = importGraph(dir), done = new Set(), cycles = [];
  const visit = (f, path) => {
    if (path.includes(f)) { cycles.push([...path.slice(path.indexOf(f)), f]); return; }
    if (done.has(f)) return;
    for (const next of graph.get(f) ?? []) visit(next, [...path, f]);
    done.add(f);
  };
  for (const f of graph.keys()) visit(f, []);
  return cycles;
}

// List writes (see list-writes.test.mjs). save-entries.js defines saveEntries() and its mutation, so it is left out.
const LIST_API = 'backend/library/save-entries.js';
// the files that call saveEntries() (only backend/library/checked-save.js should, behind saveChecked)
export const saveEntriesUsers = dir => jsFiles(dir).filter(f => f !== LIST_API && /\bsaveEntries\b/.test(readFileSync(join(dir, f), 'utf8')));
// The two places that may write to your list, each with the one mutation it may hold: saveEntries()'s aliased one, the
// transport behind saveChecked, and Rapid rating's score.
const ALLOWED = {
  [LIST_API]: 'm${i}: SaveMediaListEntry(mediaId:${+e.mediaId}',
  'backend/library/rating.js': 'SaveMediaListEntry(mediaId:$id,score:$s)',
};
// the files that send any other SaveMediaListEntry: a second one counts, even if the same text appears again
export const listWriters = dir => jsFiles(dir).filter(f => {
  const src = readFileSync(join(dir, f), 'utf8');
  return (src.match(/\bSaveMediaListEntry\b/g) || []).length > (f in ALLOWED && src.includes(ALLOWED[f]) ? 1 : 0);
});
// [file, call] for every SaveMediaListEntry(…) outside save-entries.js that sets a status or progress itself
export function rawListWrites(dir) {
  const found = [];
  for (const f of jsFiles(dir).filter(f => f !== LIST_API)) {
    for (const [m] of readFileSync(join(dir, f), 'utf8').matchAll(/SaveMediaListEntry\s*\([^)]*\)/g)) {
      if (/\b(status|progress)\s*:/.test(m)) found.push([f, m]);
    }
  }
  return found;
}

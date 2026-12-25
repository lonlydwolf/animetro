// Writes package.json's version into src/frontend/shell/version.ts, for the About page. package.json stays the one place
// that says which version this is (see macos/release.mjs): `npm version` runs this after it changes it, and
// tests/structure.test.mjs fails if the two differ.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
export const text = v => `// Written by \`npm version\` (tools/version.mjs) from package.json. Don't edit: package.json says which version this is.\nexport const VERSION = '${v}';\n`;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(root, 'src/frontend/shell/version.ts'), text(version));
  console.log(`src/frontend/shell/version.ts says ${version}.`);
}

// Lint config (ESLint flat config). The app has no runtime dependencies; ESLint is only for development.
// The app's TypeScript is linted with type information (typescript-eslint), so it catches what types make visible:
// promises nobody waits for or handles, `any` leaking through, conditions that can't be anything but true.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  { ignores: ['build/', 'node_modules/', 'web/js/'] },
  js.configs.recommended,
  // Empty catches are deliberate: storage and audio can be refused (private windows, blocked cookies) and the app carries on.
  { rules: { 'no-empty': ['error', { allowEmptyCatch: true }] } },
  {
    files: ['src/**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      '@typescript-eslint/no-empty-function': 'off', // () => {} is how a page says "ignore this failure"
      // a switch over a union must handle every member, or say what the rest do with a default
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
    },
  },
  {
    files: ['eslint.config.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node },
  },
  {
    // tests run in Node but stand in for the browser (tests/setup.mjs), so both sets of globals apply
    files: ['tests/**/*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
]);

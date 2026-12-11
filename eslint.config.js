// Lint config (ESLint flat config). The app has no runtime dependencies; ESLint is only for development.
// The app's TypeScript is linted with type information (typescript-eslint), so it catches what types make visible:
// promises nobody waits for or handles, `any` leaking through, conditions that can't be anything but true.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { defineConfig } from 'eslint/config';

// Outside a backend feature, import it through its index.js: the operations it offers screens. What sits beside
// the index (queries, calculations) can then change without touching a screen.
const THROUGH_INDEX = {
  regex: '(^|/)backend/(?!integrations/)[^/]+/(?!index\\.js$)',
  message: 'Import a backend feature through its index.js (e.g. backend/profile/index.js), not the modules beside it.',
};

// Only backend features ask AniList. Screens may use its types and what describes a show (media.js: its name, its
// relations), which load without a request or a login.
const NOT_ANILIST = {
  regex: '(^|/)backend/integrations/(?!anilist/(types|media)\\.js$)',
  message: 'A screen asks a backend feature (backend/<feature>/index.js), not AniList itself.',
};

// Outside src/platform/, use a platform action (platform/save-image.js, platform/window.js), not a host's own
// implementation: the action picks the host, so a screen works the same in a browser and in the Mac app.
const PLATFORM_ACTION = {
  regex: '(^|/)platform/(macos|browser)/',
  message: 'Use a platform action (e.g. platform/save-image.js), not one host\'s implementation of it.',
};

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
  // Feature boundaries. Features move into src/frontend/<feature>/ (screens) and src/backend/<feature>/ (data and
  // rules) one at a time; these hold for what has moved, so the rest of src/ keeps working while it waits its turn.
  {
    files: ['src/**/*.ts'],
    ignores: ['src/backend/**', 'src/frontend/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [THROUGH_INDEX, PLATFORM_ACTION] }] },
  },
  {
    files: ['src/frontend/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [THROUGH_INDEX, NOT_ANILIST, PLATFORM_ACTION, {
        regex: '(^|/)api\\.js$', importNames: ['gql', 'saveEntries'],
        message: 'A screen asks a backend feature (backend/<feature>/index.js), not AniList itself.',
      }] }],
    },
  },
  {
    files: ['src/backend/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [PLATFORM_ACTION, {
        regex: '(^|/)frontend/',
        message: 'Backend features run without the UI: no screen code and no DOM helpers (frontend/shell/), so they can be tested in plain Node.',
      }] }],
    },
  },
  {
    // One TypeScript owner for the Mac app's messages: src/platform/macos/bridge.ts. The Swift side checks them.
    // no-restricted-imports doesn't see import(), so a dynamic import of a host folder is caught here too.
    files: ['src/**/*.ts'],
    ignores: ['src/platform/macos/bridge.ts'],
    rules: {
      'no-restricted-syntax': ['error', {
        // window.webkit, window['webkit'], window[`webkit`], and the same for messageHandlers
        selector: 'MemberExpression[property.name=/^(webkit|messageHandlers)$/], MemberExpression[property.value=/^(webkit|messageHandlers)$/],'
          + ' MemberExpression[property.quasis.length=1][property.quasis.0.value.cooked=/^(webkit|messageHandlers)$/]',
        message: 'Only src/platform/macos/bridge.ts talks to the Mac app; use a platform action (platform/window.js, platform/save-image.js).',
      }, {
        // import('…') and import(`…`) without ${}: a fixed path to a host folder
        selector: 'ImportExpression[source.value=/(^|\\/)platform\\/(macos|browser)\\//],'
          + ' ImportExpression[source.quasis.length=1][source.quasis.0.value.cooked=/(^|\\/)platform\\/(macos|browser)\\//]',
        message: PLATFORM_ACTION.message,
      }],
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

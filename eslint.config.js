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

// Backend features run without the UI, so they can be tested in plain Node.
const NO_SCREENS = {
  regex: '(^|/)frontend/',
  message: 'Backend features run without the UI: no screen code and no DOM helpers (frontend/shell/), so they can be tested in plain Node.',
};
const NO_FEATURES = { regex: '(^|/)(frontend|backend)/', message: 'Platform actions know nothing about screens or features.' };

// One TypeScript owner for the Mac app's messages: src/platform/macos/bridge.ts. The Swift side checks them.
const BRIDGE_ONLY = {
  // window.webkit, window['webkit'], window[`webkit`], const { webkit } = window, and the same for messageHandlers
  selector: ['MemberExpression[property.name=NAMES]', 'MemberExpression[property.value=NAMES]', 'MemberExpression[property.quasis.length=1][property.quasis.0.value.cooked=NAMES]',
    'ObjectPattern > Property[key.name=NAMES]', 'ObjectPattern > Property[key.value=NAMES]', 'ObjectPattern > Property[key.quasis.length=1][key.quasis.0.value.cooked=NAMES]'].join(', ').replaceAll('NAMES', '/^(webkit|messageHandlers)$/'),
  message: 'Only src/platform/macos/bridge.ts talks to the Mac app; use a platform action (platform/window.js, platform/save-image.js).',
};

// What the files of one layer may not import. no-restricted-imports doesn't see import(), so the same patterns also
// become selectors for import('…') and import(`…`) without ${}.
const layer = (files, patterns, syntax = [BRIDGE_ONLY]) => ({
  files,
  rules: {
    'no-restricted-imports': ['error', { patterns }],
    'no-restricted-syntax': ['error', ...syntax, ...patterns.map(({ regex, message }) => {
      const path = `/${regex.replaceAll('/', '\\/')}/`;
      return { selector: `ImportExpression[source.value=${path}], ImportExpression[source.quasis.length=1][source.quasis.0.value.cooked=${path}]`, message };
    })],
  },
});

export default defineConfig([
  { ignores: ['build/', 'node_modules/', 'web/js/', '.playwright/', 'docs/brand/source/'] }, // the last: the drawing kit the packs came from, kept as it was made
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
  // Feature boundaries: src/frontend/<feature>/ has the screens, src/backend/<feature>/ their data and rules, and
  // src/platform/ what differs between hosts. tests/lint-boundaries.test.mjs shows each one still catches a mistake.
  layer(['src/**/*.ts'], [PLATFORM_ACTION]), // everywhere, also outside the three layers; each layer below repeats it
  layer(['src/frontend/**/*.ts'], [THROUGH_INDEX, NOT_ANILIST, PLATFORM_ACTION]),
  layer(['src/backend/**/*.ts'], [NO_SCREENS, PLATFORM_ACTION]),
  // platform code serves screens and backend features; it uses neither
  layer(['src/platform/**/*.ts'], [NO_FEATURES, PLATFORM_ACTION]),
  layer(['src/platform/macos/bridge.ts'], [NO_FEATURES], []),
  {
    files: ['eslint.config.js', 'macos/*.mjs', 'tools/*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node },
  },
  {
    // tests run in Node but stand in for the browser (tests/setup.mjs), so both sets of globals apply
    files: ['tests/**/*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
]);

// Lint for errors that hide (docs/audit/2026-11-28-lint-and-error-handling-spec.md): a promise
// nobody awaits, a swallowed catch, a thrown non-Error. `npm run lint`; CI fails on any finding.
import js from '@eslint/js'
import globals from 'globals'
import n from 'eslint-plugin-n'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['node_modules/**', 'db/data/**'] },
  js.configs.recommended,
  n.configs['flat/recommended-module'],
  {
    languageOptions: {
      globals: globals.node,
      // Typed rules read plain JS through TypeScript's checker (jsconfig.json); nothing is type-checked.
      parser: tseslint.parser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    // process.loadEnvFile is stable from 24.10; the image runs 24.21.
    settings: { node: { version: '>=24.10.0' } },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      // node:test's test/describe/hooks return promises the runner itself awaits.
      '@typescript-eslint/no-floating-promises': ['error', { allowForKnownSafeCalls: [
        { from: 'package', package: 'node:test', name: ['test', 'it', 'describe', 'suite', 'before', 'after', 'beforeEach', 'afterEach'] },
      ] }],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/prefer-promise-reject-errors': 'error',
      'preserve-caught-error': 'error',
      // `({ exact, ...r }) => r` is how a column is dropped.
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
      // Neither package is published; @fastify/swagger-ui is a devDependency on purpose.
      'n/no-unpublished-import': 'off',
    },
  },
  {
    // Command-line scripts: the exit code is how a db:* script reports failure.
    files: ['db/**', 'scripts/**', 'bin/**', 'server.js'],
    rules: { 'n/no-process-exit': 'off', 'n/hashbang': 'off' },
  },
)

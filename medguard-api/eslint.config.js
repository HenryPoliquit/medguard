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
      parser: tseslint.parser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    // process.loadEnvFile is stable from 24.10; the image runs 24.21.
    settings: { node: { version: '>=24.10.0' } },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      // node:test's test/describe/hooks return promises the runner awaits.
      '@typescript-eslint/no-floating-promises': ['error', { allowForKnownSafeCalls: [
        { from: 'package', package: 'node:test', name: ['test', 'it', 'describe', 'suite', 'before', 'after', 'beforeEach', 'afterEach'] },
      ] }],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/prefer-promise-reject-errors': 'error',
      'preserve-caught-error': 'error',
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'n/no-unpublished-import': 'off',
    },
  },
  {
    files: ['db/**', 'scripts/**', 'bin/**', 'server.js'],
    rules: { 'n/no-process-exit': 'off', 'n/hashbang': 'off' },
  },
)

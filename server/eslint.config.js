import js from '@eslint/js';
import globals from 'globals';
import eslintConfigPrettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['node_modules', 'coverage']),
  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
    rules: {
      // next в error handler Express обов'язковий, навіть якщо не використовується
      'no-unused-vars': ['error', { argsIgnorePattern: '^_|^next$' }],
    },
  },
  {
    // В автотестах Jest сам додає test, expect, describe, beforeEach...
    files: ['tests/**/*.js'],
    languageOptions: { globals: globals.jest },
  },
  eslintConfigPrettier,
]);

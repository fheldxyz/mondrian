import js from '@eslint/js';
import globals from 'globals';
import { stripTypeScriptTypes } from 'node:module';

export default [
  { ignores: ['.wrangler/**', '.checks/bundle/**', '.checks/*.d.ts'] },
  js.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    files: ['.checks/app.js'],
    languageOptions: { sourceType: 'script', globals: globals.browser },
  },
  {
    files: ['worker.ts'],
    languageOptions: { globals: { ...globals.worker, WebSocketPair: 'readonly' } },
    // Node preserves source positions. TypeScript checks the erased annotations.
    processor: {
      preprocess: source => [stripTypeScriptTypes(source)],
      postprocess: results => results.flat(),
    },
  },
];

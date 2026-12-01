import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Headless layers must run in Node without a browser (SPEC: Project Structure).
const HEADLESS = ['src/core/**', 'src/systems/**', 'src/ai/**', 'src/content/**']
const BROWSER_GLOBALS = ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB', 'requestAnimationFrame', 'HTMLElement', 'fetch']

export default defineConfig([
  { ignores: ['dist/**', 'node_modules/**', '.cache/**', 'coverage/**', 'mods/**', '.claude/**', '.claude-plugin/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // Determinism: every random draw must come from the seeded RNG in GameState.
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use the seeded RNG (src/core/rng.ts).' }],
      // Leading underscore marks an intentionally unused binding.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}', 'src/battle-view/**/*.{ts,tsx}', 'src/main.tsx'],
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: HEADLESS,
    languageOptions: { globals: { ...globals.es2023 } },
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['react', 'react/*', 'react-dom', 'react-dom/*'], message: 'Headless layer: no React.' },
          { group: ['pixi.js', 'pixi.js/*', '@pixi/*'], message: 'Headless layer: no Pixi.' },
          { group: ['**/ui/**', '**/battle-view/**', '**/persistence/**'], message: 'Headless layer must not depend on UI/IO layers.' },
        ],
      }],
      'no-restricted-globals': ['error', ...BROWSER_GLOBALS.map(name => ({ name, message: 'Headless layer: no DOM/browser API.' }))],
    },
  },
])

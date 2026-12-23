import eslint from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// The app replaced MUI, and with it Emotion, by Base UI and CSS Modules (docs/ui-design.md, "Where a component lives").
const noMui = {
  group: ['@mui/*', '@emotion/*'],
  message: 'The app has no MUI or Emotion. Use or add a component in src/ui (docs/ui-design.md, "Where a component lives").',
}

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'src-tauri/**',
      'output/**',
      '.playwright-cli/**',
      '.claude/**',
      'src/**/*.d.ts',
    ],
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: globals.node,
    },
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.vitest,
      },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // A construct React Compiler cannot compile yet (try/finally, ??=, …) leaves its whole component uncompiled,
      // rendering every child each time it renders (see the build's React Compiler plugin in vite.config.ts).
      'react-hooks/todo': 'error',
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noMui] }] },
  },
  {
    // Only src/ui wraps Base UI; screens and shared patterns use src/ui. This replaces the options above, so it repeats them.
    files: ['**/*.{ts,tsx}'],
    ignores: ['src/ui/**'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [noMui, {
          group: ['@base-ui/react', '@base-ui/react/*'],
          message: 'Only src/ui imports Base UI. Use or add a component in src/ui (docs/ui-design.md, "Where a component lives").',
        }],
      }],
    },
  },
)

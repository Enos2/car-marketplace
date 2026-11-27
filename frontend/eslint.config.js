// =============================================================
// FILE: frontend/eslint.config.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   ESLint rules for the Rotavo Motors web app (React 19 + Vite).
//
//   The "no-unused-vars" rule is told to ignore names that start
//   with a capital letter or underscore. ESLint's core rule cannot
//   see that <AuthShell /> or <Link /> in JSX uses those imports,
//   so without this it reports every component as unused. Real
//   unused lowercase variables and functions are still reported.
// =============================================================

import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'no-unused-vars': [
        'error',
        { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^[A-Z_]' },
      ],
    },
  },
])

// =============================================================
// END OF FILE: frontend/eslint.config.js
// =============================================================

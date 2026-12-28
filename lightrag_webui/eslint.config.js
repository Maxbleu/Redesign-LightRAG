import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config({
  files: ['**/*.{ts,tsx,js}'],
  extends: [
    js.configs.recommended,
    ...tseslint.configs.recommended,
    reactHooks.configs.flat.recommended,
    reactRefresh.configs.vite,
    prettier
  ],
  languageOptions: { globals: globals.browser },
  rules: {
    // Las respuestas del motor no tienen un tipo fijo.
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
    // `const { sobra, ...resto } = datos` es la forma de quitar un campo.
    '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    'react-refresh/only-export-components': [
      'error',
      { allowConstantExport: true, extraHOCs: ['whileOpen'] }
    ]
  }
})

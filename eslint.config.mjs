import path from 'node:path'
import { defineConfig, globalIgnores } from 'eslint/config'
import next from 'eslint-config-next/core-web-vitals'
import typescript from 'eslint-config-next/typescript'

const src = path.join(import.meta.dirname, 'src')

/**
 * What a folder may import. `own`: folders of src, always including itself. `only`: the packages it may use, all others are refused. `never`: packages it may not use.
 * A new line here is all it takes to guard another folder.
 * @type {Record<string, { own: string[], only?: string[], never?: string[], why: string }>}
 */
const BORDERS = {
  core: { own: ['core'], only: ['zod'], why: 'src/core runs in the browser and on the server, so it imports only itself and zod.' },
  stage: { own: ['stage', 'core'], never: ['react', 'react-dom', 'next'], why: 'src/stage is a plain class that any page can use, so it imports no React and nothing of ours but src/core.' },
  ui: { own: ['ui', 'core'], never: ['next', 'three', 'zustand', 'mongodb'], why: 'src/ui has the parts that every page is made of. They know the words and numbers of a hotel (src/core), but no page, no server and no 3D.' },
}

/** @type {import('eslint').Rule.RuleModule} */
const borders = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const from = path.relative(src, context.filename).split(path.sep)[0] ?? ''
    const border = BORDERS[from]
    if (!border) return {}
    const check = (/** @type {any} */ node) => {
      const name = node?.value ?? node?.literal?.value
      if (typeof name !== 'string') return
      const file = name.startsWith('.') ? path.resolve(path.dirname(context.filename), name) : name.startsWith('@/') ? path.join(src, name.slice(2)) : null
      const pack = name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/')
      const fine = file ? border.own.includes(path.relative(src, file).split(path.sep)[0] ?? '') : border.only ? border.only.includes(pack) : !border.never?.includes(pack)
      if (!fine) context.report({ node, message: `"${name}" does not belong here. ${border.why}` })
    }
    return {
      ImportDeclaration: n => check(n.source),
      ExportNamedDeclaration: n => check(n.source),
      ExportAllDeclaration: n => check(n.source),
      ImportExpression: n => check(n.source),
      TSImportType: (/** @type {any} */ n) => check(n.source ?? n.argument),
    }
  },
}

export default defineConfig([
  globalIgnores(['.next*/**', '.data/**', 'next-env.d.ts']),
  next,
  typescript,
  {
    files: ['**/*.{ts,tsx,mjs}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // The rules of React, and of the React Compiler, which can then be switched on without changing any code.
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/incompatible-library': 'error',
      'react-hooks/unsupported-syntax': 'error',
      'react-hooks/void-use-memo': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // A forgotten await is a mistake that no test sees: the work goes on after the answer was sent, and its error is lost.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      '@typescript-eslint/await-thenable': 'error',
      // A new kind of something must be handled everywhere.
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
    },
  },
  { files: ['src/**'], plugins: { guest: { rules: { borders } } }, rules: { 'guest/borders': 'error' } },
])

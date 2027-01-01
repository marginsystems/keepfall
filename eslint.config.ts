import { dirname, relative, resolve, sep } from 'node:path'
import js from '@eslint/js'
import type { Rule } from 'eslint'
import tseslint from 'typescript-eslint'

const LICENCE =
  /^(?:\s*(?:@license \S[^\n]*|SPDX-License-Identifier: [\w.+-]+(?: (?:AND|OR|WITH) [\w.+-]+)*|Copyright (?:\(c\) |© )?\d{4}(?:-\d{4})? [^\n]+)\s*|\/\s*<reference (?:types|path|lib)="[^"]+"\s*\/>)$/

const noComments: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      disabled: 'A lint rule may not be switched off. Fix the code.',
      comment: 'No comments in the code. Put the reason in docs and let names, types and tests say the rest.',
    },
  },
  create: (context) => ({
    Program() {
      for (const comment of context.sourceCode.getAllComments()) {
        if (!comment.loc || String(comment.type) === 'Shebang' || LICENCE.test(comment.value)) continue
        const messageId = comment.value.includes('eslint-disable') ? 'disabled' : 'comment'
        context.report({ loc: comment.loc, messageId })
      }
    },
  }),
}

const SIM = resolve(import.meta.dirname, 'src/sim')

function insideSim(from: string, source: unknown): boolean {
  if (typeof source !== 'string' || !source.startsWith('.')) return false
  const path = relative(SIM, resolve(dirname(from), source))
  return path !== '..' && !path.startsWith(`..${sep}`)
}

const simOnly: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { outside: 'The simulation knows only src/sim.' },
  },
  create: (context) => {
    const check = (node: Rule.Node, source: unknown): void => {
      if (!insideSim(context.filename, source)) context.report({ node, messageId: 'outside' })
    }
    return {
      ImportDeclaration: (node) => check(node, node.source.value),
      ExportAllDeclaration: (node) => check(node, node.source.value),
      ExportNamedDeclaration: (node) => {
        if (node.source) check(node, node.source.value)
      },
      ImportExpression: (node) => check(node, node.source.type === 'Literal' ? node.source.value : undefined),
    }
  },
}

const EFFECT = '/^use(?:Layout|Insertion)?Effect$/'
const everywhere = [
  {
    selector: `ImportSpecifier[imported.name=${EFFECT}], MemberExpression[property.name=${EFFECT}]`,
    message: 'No effects. Work the value out while rendering, or react to the event that changed it.',
  },
  {
    selector: 'TSTypeAnnotation > TSTypeLiteral[members.length>3]',
    message: 'Give this shape a name in the file that owns it and import the type.',
  },
  {
    selector:
      'CallExpression > MemberExpression[object.name=/^(?:test|it|describe)$/][property.name=/^(?:only|skip|todo)$/]',
    message: 'Every test runs every time.',
  },
]
const simulation = [
  {
    selector:
      "MemberExpression[object.name='Math'][property.name='random'], MemberExpression[object.name='Date'], NewExpression[callee.name='Date']",
    message: 'The simulation takes its seed and its time from outside, so that a replay gives the same result.',
  },
]
const BROWSER = [
  'window',
  'document',
  'navigator',
  'performance',
  'localStorage',
  'fetch',
  'requestAnimationFrame',
  'setTimeout',
]

export default tseslint.config(
  { ignores: ['dist', 'public', 'node_modules', 'coverage', 'private', 'work', 'shots'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    plugins: { game: { rules: { 'no-comments': noComments, 'sim-only': simOnly } } },
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    linterOptions: { noInlineConfig: true },
    rules: {
      'no-undef': 'off',
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-restricted-syntax': ['error', ...everywhere],
      'game/no-comments': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': true },
      ],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          allowForKnownSafeCalls: [
            { from: 'package', package: 'node:test', name: ['test', 'it', 'describe', 'suite'] },
          ],
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          caughtErrors: 'none',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...everywhere, ...simulation],
      'no-restricted-globals': ['error', ...BROWSER],
      'game/sim-only': 'error',
    },
  },
)

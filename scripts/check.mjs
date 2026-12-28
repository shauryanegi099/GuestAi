// pnpm check: types, lint and tests, all at the same time. Everything must pass.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { root } from './db.mjs'
import { ended, next } from './site.mjs'

const color = process.stdout.isTTY ? { FORCE_COLOR: '1' } : {}

/** Runs one tool and shows what it said when it is done, so that the three do not mix. */
async function tool(/** @type {string} */ name, /** @type {string} */ file, /** @type {string[]} */ ...args) {
  const from = Date.now()
  const p = spawn(process.execPath, [path.join(root, 'node_modules', file), ...args], { cwd: root, env: { ...process.env, ...color }, stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  p.stdout.on('data', d => (said += d))
  p.stderr.on('data', d => (said += d))
  const code = await ended(p)
  console.log(`${code ? '✗' : '✓'} ${name}  ${((Date.now() - from) / 1000).toFixed(1)} s`)
  if (code) console.log(said.trimEnd() + '\n')
  return code
}

// The types of the routes come from Next.
if (await ended(next(['typegen']))) process.exit(1)
const codes = await Promise.all([
  tool('types', 'typescript/bin/tsc', '--noEmit', '--pretty'),
  tool('lint', 'eslint/bin/eslint.js', '--max-warnings', '0', '--cache', '--cache-location', 'node_modules/.cache/eslint/', '.'),
  tool('tests', 'vitest/vitest.mjs', 'run'),
])
process.exitCode = codes.some(Boolean) ? 1 : 0

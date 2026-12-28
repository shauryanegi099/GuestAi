// pnpm build: makes the finished site. "pnpm start" does it by itself when something has changed.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Plain, root } from './db.mjs'
import { ended, folder, next, script } from './site.mjs'

const mark = path.join(folder, 'made-from')

export async function build({ ifNeeded = false } = {}) {
  const now = sources()
  if (ifNeeded && fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === now) return
  // Next empties the folder first, so a build that fails leaves no mark behind.
  if (await ended(next(['build']))) throw new Plain('The site could not be built. The reason is above.')
  fs.writeFileSync(mark, now)
}

/** One number for everything the finished site is made from. */
function sources() {
  const hash = createHash('sha256').update(process.version)
  for (const [k, v] of Object.entries(process.env).sort()) if (k.startsWith('NEXT_PUBLIC_')) hash.update(`${k}=${v}\n`)
  const add = (/** @type {string} */ file) => {
    if (!fs.existsSync(file)) return
    if (fs.statSync(file).isDirectory()) return void fs.readdirSync(file).sort().forEach(f => add(path.join(file, f)))
    hash.update(path.relative(root, file)).update('\0').update(fs.readFileSync(file)).update('\0')
  }
  for (const f of ['src', 'public', 'next.config.ts', 'tsconfig.json', 'package.json', 'pnpm-lock.yaml']) add(path.join(root, f))
  return hash.digest('hex')
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await script(() => build())

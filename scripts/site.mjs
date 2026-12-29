// What "pnpm dev" and "pnpm start" share: first the database, then the site, and a clean end for both.
import { spawn } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import { leave, Plain, root, start, url } from './db.mjs'
import { carry } from './from-postgres.mjs'

export const port = Number(process.env.PORT || 3700)
/** Where Next puts what it builds. The same rule is in next.config.ts. */
export const folder = path.join(root, process.env.COPY ? `.next-${process.env.COPY}` : '.next')

/**
 * Runs a command of Next. Its output goes to the same terminal.
 * @param {string[]} args
 * @param {Record<string, string>} [env]
 */
export function next(args, env) {
  // "localhost" has two addresses. We want 127.0.0.1, which every program tries.
  const options = `${process.env.NODE_OPTIONS ?? ''} --dns-result-order=ipv4first`.trim()
  return spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), ...args], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env, NEXT_TELEMETRY_DISABLED: '1', NODE_OPTIONS: options },
  })
}

/** @returns {Promise<number>} its exit code */
export const ended = (/** @type {import('node:child_process').ChildProcess} */ child) =>
  new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)))
  })

/** Starts the database and then the site, waits until it ends or Ctrl+C, and stops what it started. */
export async function site(/** @type {'dev' | 'start'} */ command) {
  await portIsFree()
  let asked = 0
  /** @type {import('node:child_process').ChildProcess | undefined} */
  let child
  const quit = () => {
    const again = asked > 0
    // One Ctrl+C can arrive twice: from the terminal, and through pnpm.
    if (again && Date.now() - asked < 500) return
    asked = Date.now()
    if (!child) return again ? process.exit(1) : undefined
    // The second time, or if it takes too long, do not wait any more.
    child.kill(again ? 'SIGKILL' : 'SIGTERM')
    if (!again) setTimeout(() => child?.kill('SIGKILL'), 10_000).unref()
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, quit)

  try {
    await start()
    if (asked) return
    const brought = await carry()
    if (brought) console.log(brought)
    if (asked) return
    child = next([command, '-p', String(port), '-H', process.env.NETWORK ? '0.0.0.0' : 'localhost'], { MONGODB_URI: url() })
    const code = await ended(child)
    if (!asked) process.exitCode = code
  } catch (e) {
    // Ctrl+C can come in the very moment in which the database is started, and then that fails.
    if (!asked) throw e
  } finally {
    await leave()
  }
}

export async function portIsFree() {
  if (!(port > 0 && port < 65536)) throw new Plain(`PORT must be a number between 1 and 65535, not ${process.env.PORT}.`)
  const taken = await new Promise(resolve => {
    const s = net.connect({ port, host: 'localhost' })
    s.on('connect', () => (s.destroy(), resolve(true)))
    s.on('error', () => resolve(false))
  })
  if (taken) throw new Plain(`Port ${port} is already in use. If Guest AI runs in another window, use that one. To run a second one next to it: COPY=two PORT=${port + 1} pnpm dev`)
}

/** Runs the script and shows an error that is meant for a person without the lines of code around it. */
export async function script(/** @type {() => Promise<void>} */ fn) {
  try {
    await fn()
  } catch (e) {
    console.error(e instanceof Plain ? e.message : e)
    process.exitCode = 1
  }
}

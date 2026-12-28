// The private PostgreSQL of this project: its own data in .data/, its own port, only reachable from this computer.
// No other PostgreSQL on the computer is read, started or stopped.
//
//   pnpm db start | stop [--yes] | status | url [name] | create <name> | drop <name> | reset --yes | migrate
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

export const root = path.resolve(import.meta.dirname, '..')
for (const f of ['.env.local', '.env']) {
  if (fs.existsSync(path.join(root, f))) process.loadEnvFile(path.join(root, f))
}

const data = path.join(root, '.data')
const cluster = path.join(data, 'pg')
const log = path.join(data, 'pg.log')
const secret = path.join(data, 'password')
const lock = path.join(data, 'lock')
const using = path.join(data, 'using')
const passing = path.join(data, 'stop-when-unused')
const PORT = Number(process.env.DB_PORT || 5544)
const USER = 'guest_ai'

/** The database of this site. A second site (COPY=name) has its own. */
export const main = process.env.COPY ? `guest_ai_${process.env.COPY}` : 'guest_ai'

/** An error whose message is meant for the person at the keyboard. */
export class Plain extends Error {}

// ---- The programs of PostgreSQL

/**
 * Runs one of them to its end. Ctrl+C in a terminal goes to every program there, but these must finish what they have begun, so they run detached from it.
 * @param {string} dir
 * @param {string} name
 * @param {string[]} args
 * @param {{ input?: string, deaf?: boolean }} [options] deaf: what it says is not wanted
 * @returns {Promise<{ code: number | null, said: string }>} the code is 0 if all went well, and null if something killed it
 */
function tool(dir, name, args, { input = '', deaf = false } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(path.join(dir, name), args, { env: env(), detached: true, stdio: deaf ? 'ignore' : 'pipe' })
    let said = ''
    p.stdout?.on('data', d => (said += d))
    p.stderr?.on('data', d => (said += d))
    p.on('error', reject)
    p.on('close', code => resolve({ code, said }))
    p.stdin?.on('error', () => {})
    p.stdin?.end(input)
  })
}

/** @type {{ dir: string, major: number }[] | undefined} */
let found
/** Every complete PostgreSQL on this computer, in the order in which we would like to use them. */
async function programs() {
  if (found) return found
  const versions = (/** @type {string} */ dir, /** @type {(name: string) => boolean} */ ok = () => true) =>
    fs.existsSync(dir) ? fs.readdirSync(dir).filter(ok).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map(v => path.join(dir, v, 'bin')) : []
  const asked = process.env.PG_BIN
  const dirs = asked
    ? [asked]
    : [
        ...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean),
        '/Applications/Postgres.app/Contents/Versions/latest/bin',
        ...versions('/Applications/Postgres.app/Contents/Versions', v => v !== 'latest'),
        ...versions('/opt/homebrew/opt', v => v.startsWith('postgresql')),
        ...versions('/usr/local/opt', v => v.startsWith('postgresql')),
        ...versions('/usr/lib/postgresql'),
      ]
  /** @type {{ dir: string, major: number }[]} */
  const list = []
  for (const dir of new Set(dirs)) {
    if (!['postgres', 'initdb', 'pg_ctl'].every(p => fs.existsSync(path.join(dir, p)))) continue
    const { said } = await tool(dir, 'postgres', ['--version']).catch(() => ({ said: '' }))
    const major = Number(/ (\d+)/.exec(said)?.[1])
    if (major >= 15) list.push({ dir, major })
  }
  if (!list.length) {
    throw new Plain(
      asked
        ? `PG_BIN is ${asked}, but PostgreSQL 15 or newer is not there. It must be the folder that holds postgres, initdb and pg_ctl.`
        : 'PostgreSQL is not installed on this computer. Install Postgres.app from postgresapp.com, open it once, then try again. If it is installed in an unusual place, set PG_BIN to the folder that holds postgres, initdb and pg_ctl.',
    )
  }
  return (found = list)
}

/** The programs that fit our data. The data of one major version cannot be opened by another. */
async function bin() {
  const list = await programs()
  const file = path.join(cluster, 'PG_VERSION')
  const major = fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf8')) : list[0]?.major
  const fit = list.find(p => p.major === major)
  if (!fit) throw new Plain(`The data in ${cluster} was made by PostgreSQL ${major}, and only ${list.map(p => p.major).join(', ')} is installed. Install PostgreSQL ${major}, or set PG_BIN to its folder.`)
  return fit
}

/** Our settings only. PGDATA, PGHOST and the like could point the programs at another server. */
function env() {
  // Without a locale, PostgreSQL on a Mac refuses to start ("postmaster became multithreaded").
  /** @type {NodeJS.ProcessEnv} */
  const e = { ...process.env, LC_ALL: 'C' }
  for (const k of Object.keys(e)) if (k.startsWith('PG')) delete e[k]
  return e
}

// ---- The server

/** One script at a time may create, start or stop it. */
async function alone(/** @type {() => Promise<any>} */ fn) {
  fs.mkdirSync(data, { recursive: true, mode: 0o700 })
  for (let tries = 0; ; tries++) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx' })
      break
    } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'EEXIST') throw e
      if (alive(lock) === false) fs.rmSync(lock, { force: true })
      else if (tries > 600) throw new Plain(`Another script has been starting or stopping the database for a minute. If none is running, delete ${lock}.`)
      else await wait(100)
    }
  }
  try {
    return await fn()
  } finally {
    fs.rmSync(lock, { force: true })
  }
}

/** Whether the process whose number is in the file still runs. A file that is just being written counts as alive. Without an answer if the file is gone. */
function alive(/** @type {string} */ file) {
  try {
    const pid = Number(fs.readFileSync(file, 'utf8'))
    const age = Date.now() - fs.statSync(file).mtimeMs
    // From before the computer was started: the number may belong to any other program by now.
    if (age > os.uptime() * 1000) return false
    if (!pid) return age < 5000
    process.kill(pid, 0)
    return true
  } catch (e) {
    const { code } = /** @type {NodeJS.ErrnoException} */ (e)
    return code === 'ENOENT' ? undefined : code === 'EPERM'
  }
}

/** Makes the data folder beside its final place and moves it there when it is complete, so it is never half made. */
async function make() {
  const { dir, major } = await bin()
  const half = path.join(data, `new-${process.pid}`)
  const once = path.join(data, `once-${process.pid}`)
  const password = randomBytes(24).toString('base64url')
  try {
    // The site is not the owner of the server: it signs in as guest_ai, which can only make and use its own databases. The owner's password is forgotten at once, because nothing here needs it.
    fs.writeFileSync(once, randomBytes(24).toString('base64url'), { mode: 0o600 })
    // This locale is part of PostgreSQL itself, so a macOS update cannot change how text is sorted under an existing index.
    const locale = major >= 17 ? ['--locale-provider=builtin', '--builtin-locale=C.UTF-8'] : []
    const { code, said } = await tool(dir, 'initdb', ['-D', half, '-U', 'postgres', `--pwfile=${once}`, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C', ...locale, '--no-instructions'])
    if (code !== 0) throw new Error(`The data folder of PostgreSQL could not be made.\n${said}`)
    fs.appendFileSync(path.join(half, 'postgresql.conf'), "\n# Written again at every start by scripts/db.mjs\ninclude 'guest-ai.conf'\n")
    settings(half)
    await single(dir, half, [`create role ${USER} login createdb password '${password}'`, `create database guest_ai owner ${USER}`])
    fs.writeFileSync(secret, password, { mode: 0o600 })
    fs.renameSync(half, cluster)
  } finally {
    fs.rmSync(half, { recursive: true, force: true })
    fs.rmSync(once, { force: true })
  }
}

function settings(/** @type {string} */ dir) {
  fs.writeFileSync(path.join(dir, 'guest-ai.conf'), `port = ${PORT}\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = ''\ntimezone = 'UTC'\n`)
}

/** Runs statements without a server: PostgreSQL opens the folder itself. */
async function single(/** @type {string} */ dir, /** @type {string} */ folder, /** @type {string[]} */ statements) {
  const { code, said } = await tool(dir, 'postgres', ['--single', '-j', '-D', folder, 'postgres'], { input: statements.map(s => `${s};\n\n`).join('') })
  if (code !== 0 || /\b(ERROR|FATAL|PANIC):/.test(said)) throw new Error(`PostgreSQL could not be prepared.\n${said}`)
}

async function running() {
  if (!fs.existsSync(path.join(cluster, 'postmaster.pid'))) return false
  const { dir } = await bin()
  return (await tool(dir, 'pg_ctl', ['status', '-D', cluster])).code === 0
}

// A program that needs the database leaves its number in this folder until it ends, so that nobody else stops the database under it.
const mine = path.join(using, String(process.pid))
const others = () => (fs.existsSync(using) ? fs.readdirSync(using) : []).map(f => path.join(using, f)).filter(f => f !== mine && (alive(f) || fs.rmSync(f, { force: true })))

/** It is only passing through if a program started it. Then it ends with the last program that needs it. One that was started by hand stays. */
const stays = (/** @type {boolean} */ yes) => (yes ? fs.rmSync(passing, { force: true }) : fs.writeFileSync(passing, ''))

/**
 * Starts the database if it is not running yet, and notes that this program needs it until leave() or its end. The answer tells whether this call started it.
 * byHand: somebody asked for it on the command line, so it runs until somebody asks to stop it.
 * If DATABASE_URL is set, that database is used and nothing is started.
 */
export async function start({ byHand = false } = {}) {
  if (process.env.DATABASE_URL) return false
  const started = await alone(async () => {
    if (!fs.existsSync(cluster)) await make()
    fs.mkdirSync(using, { recursive: true })
    fs.writeFileSync(mine, String(process.pid))
    process.once('exit', () => fs.rmSync(mine, { force: true }))
    if (await running()) {
      if (byHand) stays(true)
      return false
    }
    settings(cluster)
    if (fs.existsSync(log) && fs.statSync(log).size > 5_000_000) fs.renameSync(log, `${log}.old`)
    const from = fs.existsSync(log) ? fs.statSync(log).size : 0
    const { dir } = await bin()
    // deaf: the server would hold on to our output, and this script could never end.
    const { code } = await tool(dir, 'pg_ctl', ['start', '-w', '-t', '45', '-D', cluster, '-l', log], { deaf: true })
    if (code !== 0) {
      const said = fs.existsSync(log) ? fs.readFileSync(log).subarray(from).toString() : ''
      throw new Plain(/Address already in use|could not bind/.test(said) ? `Port ${PORT} is used by another program, so the database cannot start. Close it, or choose another port with DB_PORT.` : `The database did not start.${quote(said)}`)
    }
    stays(byHand)
    return true
  })
  await ready()
  return started
}

/** It can still be opening its files, for example after a power cut. */
async function ready() {
  for (let tries = 0; ; tries++) {
    try {
      return await admin(() => undefined)
    } catch (e) {
      const code = /** @type {{ code?: string }} */ (e).code
      if (tries > 150 || !['ECONNREFUSED', 'ECONNRESET', '57P03'].includes(code ?? '')) throw e
      await wait(200)
    }
  }
}

/** This program does not need it any more. The last one that says so also stops it, unless it was started by hand. */
export async function leave() {
  if (process.env.DATABASE_URL) return
  await alone(async () => {
    fs.rmSync(mine, { force: true })
    if (fs.existsSync(passing) && !(await used())) await halt()
  })
}

/** Stops it if no other program needs it, or anyway. The answer tells whether it did. */
export async function stop({ anyway = false } = {}) {
  if (process.env.DATABASE_URL) return false
  return alone(async () => {
    fs.rmSync(mine, { force: true })
    return (anyway || !(await used())) && halt()
  })
}

const quote = (/** @type {string} */ said) => said.trim() && ` This is what it said:\n${said.trim().split('\n').slice(-12).join('\n')}`

async function halt() {
  if (!(await running())) return false
  const { dir } = await bin()
  const { code, said } = await tool(dir, 'pg_ctl', ['stop', '-w', '-t', '45', '-m', 'fast', '-D', cluster])
  if (code !== 0) throw new Plain(`The database did not stop.${quote(said)}`)
  fs.rmSync(passing, { force: true })
  return true
}

/** The connections of a program that has just ended can take a moment to go. */
async function used() {
  for (let tries = 0; ; tries++) {
    if (others().length) return true
    if (!(await connections())) return false
    if (tries === 10) return true
    await wait(100)
  }
}

/** None if it cannot be asked, unless that is because so many use it. */
const connections = () => admin(async c => (await c.query("select count(*)::int as n from pg_stat_activity where backend_type = 'client backend' and pid <> pg_backend_pid()")).rows[0].n).catch(e => (e.code === '53300' ? 100 : 0))

// ---- Databases

/**
 * The address of a database. Without a name, the one of this site.
 * @param {string} [name]
 */
export function url(name) {
  const given = process.env.DATABASE_URL
  if (given) {
    if (!name) return given
    const u = new URL(given)
    u.pathname = `/${name}`
    return u.href
  }
  if (!fs.existsSync(secret)) throw new Plain('There is no database yet. Start it first: pnpm db start')
  return `postgres://${USER}:${fs.readFileSync(secret, 'utf8').trim()}@127.0.0.1:${PORT}/${name ?? main}`
}

const nameOf = (/** @type {string} */ given) => decodeURIComponent(new URL(given).pathname.slice(1))

/**
 * Work on the server itself, not on one of our databases.
 * @template T
 * @param {(c: pg.Client) => T | Promise<T>} fn
 */
async function admin(fn) {
  const c = new pg.Client({ connectionString: url('postgres'), connectionTimeoutMillis: 5000 })
  c.on('error', () => {})
  try {
    await c.connect()
    return await fn(c)
  } finally {
    await c.end().catch(() => {})
  }
}

function safe(/** @type {string} */ name) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(name)) throw new Plain('A database name has small letters, digits and _ only, and starts with a letter.')
  return `"${name}"`
}

/** Returns the address of the new, empty database. */
export async function create(/** @type {string} */ name) {
  const q = safe(name)
  await admin(c => c.query(`create database ${q}`))
  return url(name)
}

export async function drop(/** @type {string} */ name) {
  const q = safe(name)
  if (process.env.DATABASE_URL && name === nameOf(process.env.DATABASE_URL)) throw new Plain('That is the database in DATABASE_URL. It is not deleted from here.')
  await admin(c => c.query(`drop database if exists ${q} with (force)`))
}

/** Makes the database of this site if there is none. The first one is made together with the server. */
export async function ensure() {
  if (process.env.DATABASE_URL) return
  const q = safe(main)
  await admin(async c => {
    const there = await c.query('select 1 from pg_database where datname = $1', [main])
    if (there.rowCount) return
    // Two sites can start at the same moment. Then one of them finds that the other was first.
    await c.query(`create database ${q}`).catch(e => {
      if (!['42P04', '23505'].includes(e.code)) throw e
    })
  })
}

// ---- From the command line

async function command() {
  const [what, name] = process.argv.slice(2)
  const elsewhere = process.env.DATABASE_URL ? 'DATABASE_URL is set, so that database is used and none is started here.' : ''
  switch (what) {
    case 'start':
      if (elsewhere) return elsewhere
      return (await start({ byHand: true })) ? `The database runs on port ${PORT}. Stop it with: pnpm db stop` : `The database was already running on port ${PORT}. Now it stays until: pnpm db stop`
    case 'stop':
      if (elsewhere) return elsewhere
      if (!(await running())) return 'The database was not running.'
      if (await stop({ anyway: name === '--yes' })) return 'The database is stopped.'
      throw new Plain('Another program still uses the database, so it keeps running. To stop it anyway: pnpm db stop --yes')
    case 'status':
      return elsewhere || ((await running()) ? `Running on port ${PORT}. Programs that use it: ${others().length}. Open connections: ${await connections()}.` : 'Stopped.')
    case 'url':
      return url(name)
    case 'create':
      return create(name ?? '')
    case 'drop':
      await drop(name ?? '')
      return `${name} is gone.`
    case 'reset':
      if (elsewhere) throw new Plain('DATABASE_URL is set. A database that is not ours is not emptied from here.')
      if (name !== '--yes') throw new Plain(`This deletes every hotel in the database ${main}. To do it: pnpm db reset --yes`)
      await drop(main)
      await ensure()
      return `${main} is empty.`
    case 'migrate': {
      const { migrate } = await import('../src/server/migrate.ts')
      const done = await migrate(url(), path.join(root, 'db'))
      return done.length ? `Applied ${done.join(', ')}.` : 'Nothing to do. The database is up to date.'
    }
    default:
      throw new Plain('pnpm db start | stop [--yes] | status | url [name] | create <name> | drop <name> | reset --yes | migrate')
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(await command())
  } catch (e) {
    const { code, message, severity } = /** @type {{ code?: string, message: string, severity?: string }} */ (e)
    if (e instanceof Plain || severity) console.error(message)
    else if (code === 'ECONNREFUSED') console.error('The database is not running. Start it with: pnpm db start')
    else console.error(e)
    process.exitCode = 1
  }
}

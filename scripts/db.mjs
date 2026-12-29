// The private MongoDB of this project: its own data in .data/, its own port, only reachable from this computer.
// No other MongoDB on the computer is read, started or stopped.
//
//   pnpm db start | stop [--yes] | status | url [name] | drop <name> | reset --yes | migrate
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { MongoClient } from 'mongodb'

export const root = path.resolve(import.meta.dirname, '..')
for (const f of ['.env.local', '.env']) {
  if (fs.existsSync(path.join(root, f))) process.loadEnvFile(path.join(root, f))
}

const data = path.join(root, '.data')
const folder = path.join(data, 'mongo')
const log = path.join(data, 'mongo.log')
const secret = path.join(data, 'mongo.password')
/** With this the server knows the others of its kind. There is only one, but MongoDB asks for it as soon as there is a password. */
const keyFile = path.join(data, 'mongo.key')
const lock = path.join(data, 'lock')
const using = path.join(data, 'mongo-used-by')
const passing = path.join(data, 'mongo-stop-when-unused')
const PORT = Number(process.env.DB_PORT || 5545)
const USER = 'guest_ai'
/** Only a set of servers can save several things at once and tell what is new. A set can also be one server. */
const SET = 'guest-ai'

/** The database of this site. A second site (COPY=name) has its own. */
export const main = process.env.COPY ? `guest_ai_${process.env.COPY}` : 'guest_ai'

/** An error whose message is meant for the person at the keyboard. */
export class Plain extends Error {}

// ---- The program

/** @type {string | undefined} */
let found
/** The newest MongoDB on this computer that is new enough. */
async function mongod() {
  if (found) return found
  const asked = process.env.MONGOD
  const versions = (/** @type {string} */ dir) =>
    fs.existsSync(dir) ? fs.readdirSync(dir).filter(v => v.startsWith('mongodb-')).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map(v => path.join(dir, v, 'bin/mongod')) : []
  const files = asked ? [asked] : [...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map(d => path.join(d, 'mongod')), ...versions('/opt/homebrew/opt'), ...versions('/usr/local/opt')]
  for (const file of new Set(files)) {
    if (!fs.existsSync(file)) continue
    const major = await new Promise(resolve => execFile(file, ['--version'], (e, said) => resolve(e ? 0 : Number(/v(\d+)\./.exec(said)?.[1]))))
    if (major >= 7) return (found = file)
  }
  throw new Plain(
    asked
      ? `MONGOD is ${asked}, but MongoDB 7 or newer is not there. It must be the program mongod itself.`
      : 'MongoDB is not installed on this computer. Install it with: brew tap mongodb/brew && brew install mongodb-community. If it is installed in an unusual place, set MONGOD to the program mongod. Or put the address of a database that runs elsewhere into MONGODB_URI.',
  )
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

/** Starts the server and leaves it running when this script ends. Ctrl+C in a terminal goes to every program there, but this one must not hear it, so it runs detached. */
function launch(/** @type {string} */ program, /** @type {string} */ dir) {
  const args = [
    ...['--dbpath', dir, '--port', String(PORT), '--bind_ip', '127.0.0.1', '--logpath', log, '--logappend', '--replSet', SET, '--keyFile', keyFile, '--nounixsocket', '--quiet'],
    // This is a small database on a computer that has other work too.
    ...['--wiredTigerCacheSizeGB', '1', '--oplogSize', '512', '--setParameter', 'diagnosticDataCollectionEnabled=false', '--setParameter', 'transactionLifetimeLimitSeconds=30'],
  ]
  const p = spawn(program, args, { detached: true, stdio: 'ignore' })
  p.on('error', () => {})
  p.unref()
  return p
}
const direct = (/** @type {string} */ signIn = '') => `mongodb://${signIn}127.0.0.1:${PORT}/admin?directConnection=true`
const mineUrl = () => direct(`${USER}:${fs.readFileSync(secret, 'utf8').trim()}@`)
/** @template T @param {string} uri @param {(c: MongoClient) => Promise<T>} fn @returns {Promise<T>} */
async function ask(uri, fn) {
  const c = new MongoClient(uri, { appName: 'guest-ai script', serverSelectionTimeoutMS: 2000, connectTimeoutMS: 2000, maxPoolSize: 1 })
  try {
    return await fn(c)
  } finally {
    await c.close().catch(() => {})
  }
}
const codeOf = (/** @type {unknown} */ e) => /** @type {{ code?: number }} */ (e).code

/** The first start. The server lets somebody in without a password until there is one, and only from this computer. */
async function make(/** @type {string} */ program) {
  const half = path.join(data, `new-mongo-${process.pid}`)
  fs.rmSync(half, { recursive: true, force: true })
  fs.mkdirSync(half, { recursive: true, mode: 0o700 })
  // The password is written down first, so that it is never lost after the server has taken it.
  const password = randomBytes(24).toString('base64url')
  fs.writeFileSync(secret, password, { mode: 0o600 })
  if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, randomBytes(96).toString('base64'), { mode: 0o400 })
  const p = launch(program, half)
  try {
    await until(p, async () => {
      await ask(direct(), c => c.db('admin').command({ replSetInitiate: { _id: SET, members: [{ _id: 0, host: `127.0.0.1:${PORT}` }] } })).catch(e => {
        // It has begun already.
        if (codeOf(e) !== 23) throw e
      })
      return true
    })
    await until(p, () => ask(direct(), async c => (await c.db('admin').command({ hello: 1 }))['isWritablePrimary'] === true))
    await ask(direct(), c => c.db('admin').command({ createUser: USER, pwd: password, roles: ['readWriteAnyDatabase', 'dbAdminAnyDatabase', 'clusterAdmin'] }))
    await ask(mineUrl(), c => c.db('admin').command({ shutdown: 1 })).catch(() => {})
    await ended(p.pid)
    // The folder comes to its place when it is complete, so it is never half made.
    fs.renameSync(half, folder)
  } catch (e) {
    p.kill()
    await ended(p.pid)
    fs.rmSync(half, { recursive: true, force: true })
    throw e
  }
}

/** Asks again and again until it says yes. It ends at once when the server has given up. */
async function until(/** @type {import('node:child_process').ChildProcess} */ p, /** @type {() => Promise<boolean>} */ yes) {
  const from = fs.existsSync(log) ? fs.statSync(log).size : 0
  for (let tries = 0; ; tries++) {
    /** @type {unknown} */
    let why
    if (await yes().catch(e => void (why = e))) return
    if (p.exitCode !== null || p.signalCode || tries > 300) {
      const said = fs.existsSync(log) ? fs.readFileSync(log).subarray(Math.max(0, from - 4000)).toString() : ''
      if (/Address already in use|SocketException/.test(said)) throw new Plain(`Port ${PORT} is used by another program, so the database cannot start. Close it, or choose another port with DB_PORT.`)
      throw new Plain(`The database did not start.${why ? ` ${/** @type {Error} */ (why).message}` : ''} The end of ${log} says why.`)
    }
    await wait(100)
  }
}
async function ended(/** @type {number | undefined} */ pid) {
  for (let tries = 0; pid && tries < 450; tries++) {
    try {
      process.kill(pid, 0)
    } catch {
      return
    }
    await wait(100)
  }
}

/** Ours, and not another program at the same port: only ours knows the password. */
async function running() {
  if (!fs.existsSync(folder) || !fs.existsSync(secret)) return false
  return ask(mineUrl(), async c => !!(await c.db('admin').command({ hello: 1 }))['isWritablePrimary']).catch(() => false)
}

// A program that needs the database leaves its number in this folder until it ends, so that nobody else stops the database under it.
const mine = path.join(using, String(process.pid))
const others = () => (fs.existsSync(using) ? fs.readdirSync(using) : []).map(f => path.join(using, f)).filter(f => f !== mine && (alive(f) || fs.rmSync(f, { force: true })))

/** It is only passing through if a program started it. Then it ends with the last program that needs it. One that was started by hand stays. */
const stays = (/** @type {boolean} */ yes) => (yes ? fs.rmSync(passing, { force: true }) : fs.writeFileSync(passing, ''))

/**
 * Starts the database if it is not running yet, and notes that this program needs it until leave() or its end. The answer tells whether this call started it.
 * byHand: somebody asked for it on the command line, so it runs until somebody asks to stop it.
 * If MONGODB_URI is set, that database is used and nothing is started.
 */
export async function start({ byHand = false } = {}) {
  if (process.env.MONGODB_URI) return false
  return alone(async () => {
    const program = await mongod()
    if (!fs.existsSync(folder)) await make(program)
    fs.mkdirSync(using, { recursive: true })
    fs.writeFileSync(mine, String(process.pid))
    process.once('exit', () => fs.rmSync(mine, { force: true }))
    if (await running()) {
      if (byHand) stays(true)
      return false
    }
    if (fs.existsSync(log) && fs.statSync(log).size > 5_000_000) fs.renameSync(log, `${log}.old`)
    const p = launch(program, folder)
    let moved = false
    await until(p, () => ask(mineUrl(), async c => {
      const admin = c.db('admin')
      if ((await admin.command({ hello: 1 }))['isWritablePrimary']) return true
      // The set remembers its port. After another DB_PORT it does not know itself any more.
      const { config } = await admin.command({ replSetGetConfig: 1 }).catch(() => ({ config: null }))
      if (!moved && config && config.members[0].host !== `127.0.0.1:${PORT}`) {
        moved = true
        await admin.command({ replSetReconfig: { ...config, version: config.version + 1, members: [{ ...config.members[0], host: `127.0.0.1:${PORT}` }] }, force: true })
      }
      return false
    }))
    stays(byHand)
    return true
  })
}

/** This program does not need it any more. The last one that says so also stops it, unless it was started by hand. */
export async function leave() {
  if (process.env.MONGODB_URI) return
  await alone(async () => {
    fs.rmSync(mine, { force: true })
    if (fs.existsSync(passing) && !(await used())) await halt()
  })
}

/** Stops it if no other program needs it, or anyway. The answer tells whether it did. */
export async function stop({ anyway = false } = {}) {
  if (process.env.MONGODB_URI) return false
  return alone(async () => {
    fs.rmSync(mine, { force: true })
    return (anyway || !(await used())) && halt()
  })
}

async function halt() {
  if (!(await running())) return false
  // Its number stands in its folder.
  const pid = Number(fs.readFileSync(path.join(folder, 'mongod.lock'), 'utf8'))
  // It hangs up before it can say yes.
  await ask(mineUrl(), c => c.db('admin').command({ shutdown: 1, timeoutSecs: 10 })).catch(() => {})
  await ended(pid)
  if (await running()) throw new Plain('The database did not stop.')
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

/** None if it cannot be asked. The programs of MongoDB itself, and this script, do not count. */
const connections = () =>
  ask(mineUrl(), async c =>
    (await c.db('admin').aggregate([{ $currentOp: { allUsers: true, idleConnections: true } }, { $match: { client: { $exists: true }, appName: { $exists: true, $ne: 'guest-ai script' } } }, { $count: 'n' }]).toArray())[0]?.['n'] ?? 0,
  ).catch(() => 0)

// ---- Databases

/**
 * The address of a database. Without a name, the one of this site.
 * @param {string} [name]
 */
export function url(name) {
  const given = process.env.MONGODB_URI
  if (given) return name ? given.replace(/^([^/]+\/\/[^/?]+)(?:\/[^?]*)?/, `$1/${name}`) : given
  if (!fs.existsSync(secret)) throw new Plain('There is no database yet. Start it first: pnpm db start')
  return `mongodb://${USER}:${fs.readFileSync(secret, 'utf8').trim()}@127.0.0.1:${PORT}/${name ?? main}?authSource=admin&directConnection=true`
}
/** The name of the database in an address, as in src/server/db.ts. */
const nameOf = (/** @type {string} */ given) => decodeURIComponent(/^[^/]+\/\/[^/]+\/([^?]+)/.exec(given)?.[1] ?? 'guest_ai')

function safe(/** @type {string} */ name) {
  if (!/^[a-z][a-z0-9_]{0,37}$/.test(name)) throw new Plain('A database name has small letters, digits and _ only, starts with a letter, and has at most 38 of them.')
  return name
}

/** The names of all databases of this project. */
export const names = () => ask(url('admin'), async c => (await c.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(d => d.name))

export async function drop(/** @type {string} */ name) {
  safe(name)
  if (process.env.MONGODB_URI && name === nameOf(process.env.MONGODB_URI)) throw new Plain('That is the database in MONGODB_URI. It is not deleted from here.')
  await ask(url(name), c => c.db(name).dropDatabase())
}

// ---- From the command line

async function command() {
  const [what, name] = process.argv.slice(2)
  const elsewhere = process.env.MONGODB_URI ? 'MONGODB_URI is set, so that database is used and none is started here.' : ''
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
    case 'drop':
      await drop(name ?? '')
      return `${name} is gone.`
    case 'reset':
      if (elsewhere) throw new Plain('MONGODB_URI is set. A database that is not ours is not emptied from here.')
      if (name !== '--yes') throw new Plain(`This deletes every hotel in the database ${main}. To do it: pnpm db reset --yes`)
      await drop(main)
      return `${main} is empty.`
    case 'migrate': {
      const { migrate } = await import('../src/server/migrate.ts')
      const done = await migrate(url())
      return done.length ? `Set up ${done.join(', ')}.` : 'Nothing to do. The database is up to date.'
    }
    default:
      throw new Plain('pnpm db start | stop [--yes] | status | url [name] | drop <name> | reset --yes | migrate')
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(await command())
  } catch (e) {
    if (e instanceof Plain) console.error(e.message)
    else if (/** @type {Error} */ (e).name === 'MongoServerSelectionError') console.error('The database is not running. Start it with: pnpm db start')
    else console.error(e)
    process.exitCode = 1
  }
}

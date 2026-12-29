// Until the end of 2026 this site kept its data in PostgreSQL, in .data/pg. The first start with MongoDB brings everything over, once.
// The old folder is only read. It stays where it is, as a copy from that day.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { deflateSync } from 'node:zlib'
import { Binary, MongoClient } from 'mongodb'
import { main, Plain, root, url } from './db.mjs'

const old = path.join(root, '.data/pg')
const PORT = Number(process.env.PG_PORT || 5544)
const HOUR = 3_600_000

/** @typedef {Record<string, any>} Row */
/** Names that are not only written in another way. */
/** @type {Record<string, Record<string, string>>} */
const NAMES = {
  bookings: { from_day: 'from', to_day: 'to' },
  stays: { from_day: 'from', to_day: 'to' },
  lines: { refund: 'of' },
  messages: { sender: 'from' },
  log: { staff_id: 'byId' },
}
const camel = (/** @type {string} */ name) => name.replace(/_(\w)/g, (_, c) => c.toUpperCase())
/** One row with its new names. */
function named(/** @type {string} */ table, /** @type {Row} */ row) {
  /** @type {Row} */
  const doc = {}
  for (const [k, v] of Object.entries(row)) if (k !== 'nights') doc[k === 'hotel_id' ? 'hotel' : (NAMES[table]?.[k] ?? camel(k))] = v
  return doc
}
const key = (/** @type {string} */ hotel, /** @type {string} */ id) => `${hotel}/${id}`
/** What belongs to one person is found by them. */
const theirs = (/** @type {Row} */ d) => ({ ...d, staff: key(d.hotel, d.staffId) })

/** How each table becomes a collection. */
/** @type {Record<string, (doc: Row) => Row>} */
const TABLES = {
  hotels: ({ page: _, auto: __, ...d }) => ({ _id: d.id, ...d, turn: 0 }),
  ...Object.fromEntries(['types', 'staff', 'rooms', 'stays', 'lines', 'notes', 'notices', 'threads', 'messages', 'rates'].map(t => [t, (/** @type {Row} */ d) => ({ _id: key(d.hotel, d.id), ...d })])),
  guests: d => ({ _id: key(d.hotel, d.id), ...d, mail: d.email.toLowerCase() }),
  bookings: d => ({ _id: key(d.hotel, d.id), ...d, refText: String(d.ref), outsideNumber: d.outside?.split(' ').at(-1) ?? '' }),
  log(d) {
    const text = JSON.stringify(d.changes)
    return { _id: key(d.hotel, d.id), ...d, ...(text.length > 4_000_000 ? { changes: [], packed: new Binary(deflateSync(text)) } : { packed: null }) }
  },
  accounts: d => ({ _id: key(d.hotel, d.staffId), ...theirs(d), turn: 0 }),
  sessions: ({ id, ...d }) => ({ _id: id, ...theirs(d) }),
  browsers: ({ id, ...d }) => ({ _id: `${id}/${key(d.hotel, d.staffId)}`, ...theirs(d), browser: id }),
  invites: ({ id, ...d }) => ({ _id: id, ...theirs(d) }),
  removals: ({ id, ...d }) => ({ _id: key(d.hotel, `old-${id}`), ...d, at: id }),
}

/** Brings the data of this site over, if there is some and it has not been done. Says what it did, or nothing. */
export async function carry({ from = main, to = main } = {}) {
  if (process.env.MONGODB_URI || process.env.FROM_POSTGRES === 'no' || !fs.existsSync(path.join(old, 'PG_VERSION'))) return
  const mongo = new MongoClient(url(to), { appName: 'guest-ai script', serverSelectionTimeoutMS: 10_000, ignoreUndefined: true, writeConcern: { w: 'majority' } })
  try {
    const db = mongo.db(to)
    /** @type {import('mongodb').Collection<any>} */
    const meta = db.collection('meta')
    const mark = await meta.findOne({ _id: 'postgres' })
    if (mark?.['done']) return
    // Half of it is there from a start that was cut off, or somebody has worked here already.
    if (!mark && (await db.collection('hotels').findOne({}))) return
    const { migrate } = await import('../src/server/migrate.ts')
    await migrate(url(to))
    const found = await readAll(from)
    if (found) {
      await meta.updateOne({ _id: 'postgres' }, { $set: { done: false } }, { upsert: true })
      for (const [name, docs] of Object.entries(found)) {
        const c = db.collection(/** @type {any} */ (name))
        await c.deleteMany({})
        for (let i = 0; i < docs.length; i += 1000) await c.insertMany(docs.slice(i, i + 1000))
        const n = await c.countDocuments()
        if (n !== docs.length) throw new Error(`${n} of ${docs.length} came over in ${name}.`)
      }
    }
    await meta.updateOne({ _id: 'postgres' }, { $set: { done: true, at: Date.now() } }, { upsert: true })
    if (found?.['hotels']?.length) return `Everything from the old database is here now: ${found['hotels'].length} ${found['hotels'].length > 1 ? 'hotels' : 'hotel'}, ${found['bookings']?.length ?? 0} bookings. The old folder .data/pg stays as it was.`
  } finally {
    await mongo.close().catch(() => {})
  }
}

/** Everything as it was at one moment, or null if this site had no database there. */
async function readAll(/** @type {string} */ name) {
  const { default: pg } = await import('pg').catch(() => {
    throw new Plain('The old data in .data/pg cannot be read, because a package is missing. Run: pnpm install')
  })
  const number = (/** @type {string} */ t) => Number(t)
  const types = { getTypeParser: (/** @type {number} */ oid, /** @type {any} */ format) => (oid === 20 ? number : pg.types.getTypeParser(oid, format)) }
  const password = fs.readFileSync(path.join(root, '.data/password'), 'utf8').trim()
  const stop = await wake(pg, password)
  const c = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'guest_ai', password, database: name, types: /** @type {any} */ (types) })
  c.on('error', () => {})
  try {
    try {
      await c.connect()
    } catch (e) {
      // There is no such database.
      if (/** @type {{ code?: string }} */ (e).code === '3D000') return null
      throw e
    }
    await c.query('begin isolation level repeatable read read only')
    const rows = async (/** @type {string} */ text, /** @type {unknown[]} */ values = []) => /** @type {Row[]} */ ((await c.query(text, values)).rows)
    if (!(await rows(`select 1 from information_schema.tables where table_schema = 'public' and table_name = 'migrations'`)).length) return null
    if ((await rows('select 1 from migrations')).length < 4) throw new Plain('The data in .data/pg is older than the last version for PostgreSQL. Start that version once, and then this one.')
    // Nobody looks at an old demo hotel any more.
    const hotels = (await rows('select id from hotels where not demo or used_at > $1', [Date.now() - 30 * HOUR])).map(h => h['id'])
    /** @type {Record<string, Row[]>} */
    const all = {}
    for (const [name, make] of Object.entries(TABLES)) all[name] = (await rows(`select * from ${name} where ${name === 'hotels' ? 'id' : 'hotel_id'} = any($1)`, [hotels])).map(r => make(named(name, r)))
    all['tries'] = (await rows('select key, array_agg(id order by id) as ids, array_agg(at order by id) as ats from tries group by key')).map(t => ({ _id: t['key'], last: Math.max(...t['ats'].map(Number)), all: t['ids'].map((/** @type {unknown} */ id, /** @type {number} */ i) => ({ id: `old-${id}`, at: Number(t['ats'][i]) })) }))
    all['questions'] = (await rows('select * from questions')).map(q => ({ _id: `${q['who']} ${q['day']}`, ...q }))
    return all
  } finally {
    await c.end().catch(() => {})
    await stop()
  }
}

/** Starts the old PostgreSQL if it does not run. Returns what stops it again, and that does nothing if it was running before. @returns {Promise<() => unknown>} */
async function wake(/** @type {any} */ pg, /** @type {string} */ password) {
  const answers = async () => {
    const c = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'guest_ai', password, database: 'postgres', connectionTimeoutMillis: 3000 })
    c.on('error', () => {})
    return c.connect().then(() => c.end().then(() => true), () => false)
  }
  if (await answers()) return () => {}
  const major = fs.readFileSync(path.join(old, 'PG_VERSION'), 'utf8').trim()
  const dirs = [process.env.PG_BIN, `/Applications/Postgres.app/Contents/Versions/${major}/bin`, `/opt/homebrew/opt/postgresql@${major}/bin`, `/usr/local/opt/postgresql@${major}/bin`, `/usr/lib/postgresql/${major}/bin`, ...(process.env.PATH ?? '').split(path.delimiter)]
  const program = dirs.filter(d => d).map(d => path.join(/** @type {string} */ (d), 'pg_ctl')).find(f => fs.existsSync(f) && spawnSync(f, ['--version'], { encoding: 'utf8' }).stdout?.includes(` ${major}`))
  const missing = `The old data of this site is in .data/pg, and only PostgreSQL ${major} can read it. Install Postgres.app from postgresapp.com and start the site again. To begin with an empty site instead: FROM_POSTGRES=no pnpm start`
  if (!program) throw new Plain(missing)
  const env = { ...process.env, LC_ALL: 'C' }
  // Ctrl+C in a terminal goes to every program there, but these must not hear it.
  const run = (/** @type {string[]} */ ...args) => new Promise(r => spawn(program, [...args, '-D', old], { env, stdio: 'ignore', detached: true }).on('error', () => r(1)).on('exit', r))
  // It can be stopping right now, together with the site that used it.
  for (let tries = 0; tries < 20; tries++) {
    if ((await run('start', '-w', '-t', '45', '-l', path.join(root, '.data/pg.log'))) === 0 && (await answers())) return () => run('stop', '-w', '-t', '45', '-m', 'fast')
    if (await answers()) return () => {}
    await wait(500)
  }
  throw new Plain(`The old database in .data/pg did not start. The end of .data/pg.log says why. To begin with an empty site instead: FROM_POSTGRES=no pnpm start`)
}

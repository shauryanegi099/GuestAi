// Brings the database up to date: runs every file in db/ once, in the order of their names.
// Both the server and the command line use it, and Node runs it as it is, so it imports nothing of ours. ('server-only' would refuse the command line. The imports below keep it out of the browser anyway.)
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import pg from 'pg'

/** Any number will do, as long as nothing else locks it. */
const LOCK = 554_400_001

/** Returns the names of the files that were run now. If something is wrong, it throws and that file has changed nothing. */
export async function migrate(url: string, dir: string): Promise<string[]> {
  const files = await read(dir)
  const db = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000, application_name: 'guest-ai migrate' })
  // The query that is running reports a lost connection. Without this line it would also end the process.
  db.on('error', () => {})
  await db.connect()
  try {
    await db.query("set lock_timeout = '60s'")
    // Whoever comes second waits here, and then finds everything done. The lock ends with the connection.
    await db.query('select pg_advisory_lock($1)', [LOCK])
    await db.query('create table if not exists migrations (name text primary key, hash text not null, at timestamptz not null default now())')
    const done = (await db.query<{ name: string; hash: string }>('select name, hash from migrations order by name')).rows
    compare(files, done)
    const fresh = files.slice(done.length)
    for (const f of fresh) await apply(db, f)
    return fresh.map(f => f.name)
  } finally {
    await db.end().catch(() => {})
  }
}

/** What the server does when it starts (src/instrumentation.ts). An error here must end it: Next would go on, and answer every page with an error. */
export async function prepare() {
  try {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set. Start the site with "pnpm dev" or "pnpm start", which also start the database.')
    const dir = path.join(process.cwd(), 'db')
    // On Vercel a site is cut into parts, and a part without this folder does not look after the tables.
    if (process.env.VERCEL && !existsSync(dir)) return console.warn('The folder db is not in this part of the site.')
    if (await isReady(url, dir)) return
    // A migration locks the database for itself, which only a connection of its own can do.
    const direct = process.env.DATABASE_URL_UNPOOLED || url
    // A database far away can need a moment to wake up.
    const done = await migrate(direct, dir).catch(async (e: unknown) => {
      if (!process.env.VERCEL) throw e
      await wait(1500)
      return migrate(direct, dir)
    })
    if (done.length) console.log(`Database: applied ${done.join(', ')}`)
  } catch (e) {
    console.error(`The site cannot start, because its database is not ready. ${(e as Error).message}`)
    process.exit(1)
  }
}

/** Usually there is nothing to do, and one look is enough. Where a server sleeps and wakes up all day, somebody is waiting for this. */
async function isReady(url: string, dir: string): Promise<boolean> {
  const db = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000, application_name: 'guest-ai migrate' })
  db.on('error', () => {})
  try {
    await db.connect()
    const [files, { rows }] = [await read(dir), await db.query<{ name: string; hash: string }>('select name, hash from migrations order by name')]
    return files.length === rows.length && files.every((f, i) => f.name === rows[i]!.name && f.hash === rows[i]!.hash)
  } catch {
    // Whatever it is, migrate() finds it too, and says it better.
    return false
  } finally {
    await db.end().catch(() => {})
  }
}

interface File {
  name: string
  sql: string
  hash: string
}

async function read(dir: string): Promise<File[]> {
  const names = (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()
  names.forEach((name, i) => {
    if (!/^\d{4}_[a-z0-9_]+\.sql$/.test(name)) throw new Error(`db/${name}: name it like 0002_what_it_does.sql.`)
    if (names[i - 1]?.slice(0, 4) === name.slice(0, 4)) throw new Error(`db/${names[i - 1]} and db/${name} have the same number.`)
  })
  return Promise.all(
    names.map(async name => {
      const sql = (await readFile(path.join(dir, name), 'utf8')).replaceAll('\r\n', '\n')
      if (/^\s*(begin|commit|rollback|start\s+transaction)(\s+(work|transaction))?\s*;/im.test(sql)) throw new Error(`db/${name} must not begin or end a transaction. It already runs inside one.`)
      return { name, sql, hash: createHash('sha256').update(sql).digest('hex') }
    }),
  )
}

/** What was applied must be exactly the first files of the folder, unchanged. */
function compare(files: File[], done: { name: string; hash: string }[]) {
  done.forEach((d, i) => {
    const f = files.find(f => f.name === d.name)
    if (!f) throw new Error(`The database already has db/${d.name}, but the file is not there. This site is older than its database, or the file was renamed.`)
    if (f.hash !== d.hash) throw new Error(`db/${d.name} was changed after the database had taken it. Put the change into a new file. (If there is nothing to keep: pnpm db reset --yes)`)
    if (files[i] !== f) throw new Error(`db/${files[i]?.name} is new, but it comes before db/${done.at(-1)?.name}, which was already taken. Give it the next free number.`)
  })
}

async function apply(db: pg.Client, { name, sql, hash }: File) {
  await db.query('begin')
  try {
    await db.query(sql)
    if (db.getTransactionStatus() !== 'T') throw new Error('it ended its transaction')
    await db.query('insert into migrations (name, hash) values ($1, $2)', [name, hash])
    await db.query('commit')
  } catch (e) {
    await db.query('rollback').catch(() => {})
    const { message, position } = e as Error & { position?: string }
    const line = position ? `, line ${sql.slice(0, Number(position) - 1).split('\n').length}` : ''
    throw new Error(`db/${name}${line}: ${message}. Nothing of this file was kept.`, { cause: e })
  }
}

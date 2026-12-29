// The only door to PostgreSQL.
//
//   query(text, values)   one statement on its own
//   tx(fn)                several statements that all happen, or none
//   snapshot(fn)          several reads that must fit together
//   listen(channel, fn)   what other processes announce with NOTIFY
import 'server-only'
import { setTimeout as wait } from 'node:timers/promises'
import { attachDatabasePool } from '@vercel/functions'
import pg, { type PoolClient, type QueryResult, type QueryResultRow } from 'pg'
import { sleeps } from './where'

export interface Sql {
  query<R extends QueryResultRow = QueryResultRow>(text: string, values?: readonly unknown[]): Promise<QueryResult<R>>
}

// ---- Values
// date        '2026-12-24', as text
// timestamptz milliseconds since 1970. To write one: new Date(ms)
// bigint      a number, also for count(*)
// numeric     text, also for sum() of a bigint. Write sum(x)::bigint
// json        parsed. To write an array or a text into json: JSON.stringify(it), because an array would become a PostgreSQL array
// Nothing becomes a Date, which would quietly use the time zone of the server.

type Parse = (text: string) => unknown
const usual = pg.types.getTypeParser as (oid: number, format?: string) => Parse
const text: Parse = t => t
const whole: Parse = t => {
  const n = Number(t)
  if (!Number.isSafeInteger(n)) throw new Error(`${t} is too large for a number in JavaScript`)
  return n
}
const instant: Parse = t => {
  const at = usual(1184)(t) as Date | number | null
  if (at === null) throw new Error(`${t} is not a moment that can be read`)
  return Number(at)
}
const listOf = (item: Parse): Parse => {
  const each = (v: unknown): unknown => (Array.isArray(v) ? v.map(each) : v === null ? null : item(v as string))
  return t => each(usual(1009)(t))
}
const parsers = new Map<number, Parse>([
  [20, whole], //            bigint
  [1016, listOf(whole)],
  [1082, text], //           date
  [1182, listOf(text)],
  [1114, text], //           timestamp without time zone
  [1115, listOf(text)],
  [1184, instant], //        timestamptz
  [1185, listOf(instant)],
])
const types: pg.CustomTypesConfig = { getTypeParser: (oid, format) => (format !== 'binary' && parsers.get(oid)) || usual(oid, format) }

// ---- Connections

/** DATABASE_URL may lead to a pooler, which lends one connection to many. Whoever needs one for themselves takes the direct way, if there is another one. */
export const directUrl = () => process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL

function settings(connectionString = process.env.DATABASE_URL): pg.ClientConfig {
  if (!connectionString) throw new Error('DATABASE_URL is not set. Start the site with "pnpm dev" or "pnpm start", which also start the database.')
  return { connectionString, types, connectionTimeoutMillis: 5000, keepAlive: true, application_name: 'guest-ai' }
}

// Next loads this file again after every change to the code. The connections stay where they are, on globalThis.
const kept = globalThis as typeof globalThis & { guestAiPool?: pg.Pool }

function pool(): pg.Pool {
  if (!kept.guestAiPool) {
    // connectionTimeoutMillis is also how long a request waits when all ten are taken. A computer that is very busy can need that long, and a late answer is better than an error.
    // A server that sleeps gives its connections back first. As long as it holds one it is awake, and that costs money.
    const short = sleeps()
    kept.guestAiPool = new pg.Pool({ ...settings(), max: 10, connectionTimeoutMillis: 20_000, idleTimeoutMillis: short ? 1000 : 30_000, allowExitOnIdle: true, query_timeout: 30_000 })
    if (short) attachDatabasePool(kept.guestAiPool)
    // A connection that breaks while nobody uses it. The pool replaces it by itself. Without a listener this would end the process.
    kept.guestAiPool.on('error', e => console.warn('A database connection was lost:', e.message))
  }
  return kept.guestAiPool
}

/** The connection was gone, so nothing was done. A server or a database that slept leaves such connections behind. */
const LOST = new Set(['57P01', '57P02', '57P03', '08000', '08003', '08006', 'ECONNRESET', 'EPIPE'])
const isLost = (e: unknown) => LOST.has((e as { code?: string }).code ?? '') || /connection terminated|is not queryable|connection error/i.test((e as Error).message)

export const query: Sql['query'] = async <R extends QueryResultRow>(text: string, values?: readonly unknown[]) => {
  try {
    return await pool().query<R>(text, values as unknown[])
  } catch (e) {
    // Whoever only looks can look again. Something that was written may have arrived.
    if (!isLost(e) || !/^\s*select\b/i.test(text)) throw e
    return pool().query<R>(text, values as unknown[])
  }
}

/** Closes every connection. For scripts and tests. */
export async function closeDb() {
  const p = kept.guestAiPool
  delete kept.guestAiPool
  await p?.end()
}

// ---- Transactions

export interface TxOptions {
  /**
   * 'read committed' is right for "lock the hotel, then look": every statement sees what is true at that moment.
   * With the two others everything is seen as it was at the first statement, so after waiting for a lock they always have to start again.
   */
  level?: 'read committed' | 'repeatable read' | 'serializable'
  readOnly?: boolean
  /** How often to try in all, when PostgreSQL asks us to try again. */
  tries?: number
}

/** The time limits are for accidents: a request that hangs must not keep a hotel locked. They end with the transaction, because a pooler gives the connection to somebody else after it. */
const LIMITS = `set local statement_timeout = '20s'; set local lock_timeout = '10s'; set local idle_in_transaction_session_timeout = '20s'`
/** The transaction had not begun. */
class NotBegun extends Error {}

/** 40001: another transaction came first. 40P01: two waited for each other. PostgreSQL kept nothing, and asks to try again. */
const AGAIN = new Set(['40001', '40P01'])

/**
 * Everything `fn` does happens, or nothing does. If `fn` throws, nothing is kept.
 *
 * - `fn` can run more than once, so it must do nothing but talk to the database.
 * - Inside it, use only the `sql` it is given, one statement after the other (no Promise.all).
 */
export async function tx<T>(fn: (sql: Sql) => Promise<T>, { level = 'read committed', readOnly = false, tries = 6 }: TxOptions = {}): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await once(fn, `begin isolation level ${level}${readOnly ? ' read only' : ''}; ${LIMITS}`)
    } catch (e) {
      if (e instanceof NotBegun) {
        if (n < 3) continue
        throw e.cause
      }
      if (n >= tries || !AGAIN.has((e as { code?: string }).code ?? '')) throw e
      // A little longer each time, and never the same for two who collided.
      await wait(Math.random() * 15 * 2 ** n)
    }
  }
}

/** Reads that belong together, all as they were at one moment, even while others write. */
export const snapshot = <T>(fn: (sql: Sql) => Promise<T>) => tx(fn, { level: 'repeatable read', readOnly: true })

async function once<T>(fn: (sql: Sql) => Promise<T>, begin: string): Promise<T> {
  const client = await pool().connect()
  let broken: Error | undefined
  // The pool does not watch a connection while it is lent out. If it breaks between two statements and nobody listens, the process ends.
  const onError = (e: Error) => void (broken = e)
  client.on('error', onError)
  let over = false
  const sql: Sql = {
    query: (text, values) => (over ? Promise.reject(new Error('This transaction is already over. An await is missing somewhere.')) : client.query(text, values as unknown[])),
  }
  try {
    await client.query(begin).catch((e: unknown) => {
      if (!isLost(e)) throw e
      broken ??= e as Error
      throw new NotBegun('The connection was gone.', { cause: e })
    })
    const result = await fn(sql)
    over = true
    // After a failed statement PostgreSQL answers "commit" with a rollback, and no error.
    const { command } = await client.query('commit')
    if (command !== 'COMMIT') throw new Error('A statement in this transaction failed and its error was swallowed, so nothing was saved.')
    return result
  } catch (e) {
    over = true
    await undo(client).catch((failed: Error) => void (broken ??= failed))
    throw e
  } finally {
    client.off('error', onError)
    client.release(broken)
  }
}

async function undo(client: PoolClient) {
  if (client.getTransactionStatus() !== 'I') await client.query('rollback')
}

// ---- Announcements

/**
 * Calls `heard` for every NOTIFY on the channel, over a connection of its own that comes back after a failure.
 * What is announced while it is away is lost, so `connected(true)` tells when it is back: look then at what you may have missed.
 * Returns a function that stops it.
 */
export function listen(channel: string, heard: (payload: string) => void, connected: (again: boolean) => void = () => {}): () => Promise<void> {
  const stop = new AbortController()
  const tell = (fn: () => void) => {
    try {
      fn()
    } catch (e) {
      console.error(`Listening on "${channel}":`, e)
    }
  }
  const session = async (again: boolean, up: () => void) => {
    const client = new pg.Client({ ...settings(directUrl()), application_name: 'guest-ai listen', query_timeout: 10_000 })
    const lost = new Promise<void>(resolve => {
      client.on('error', () => resolve())
      client.on('end', () => resolve())
      stop.signal.addEventListener('abort', () => resolve(), { once: true })
    })
    try {
      await client.connect()
      client.on('notification', n => tell(() => heard(n.payload ?? '')))
      await client.query(`listen ${client.escapeIdentifier(channel)}`)
      up()
      tell(() => connected(again))
      // A network can go silent without closing the connection, so ask now and then.
      for (;;) {
        const gone = await Promise.race([lost.then(() => true), wait(30_000, false, { signal: stop.signal, ref: false }).catch(() => true)])
        if (gone) return
        await client.query('select 1')
      }
    } finally {
      // Not awaited: a dead network would never answer.
      void client.end().catch(() => {})
    }
  }
  const work = (async () => {
    let again = false
    let fails = 0
    while (!stop.signal.aborted) {
      await session(again, () => {
        again = true
        fails = 0
      }).catch((e: Error) => {
        if (fails === 0) console.warn(`Listening on "${channel}" was interrupted: ${e.message}`)
      })
      if (stop.signal.aborted) break
      await wait(Math.min(5000, 100 * 2 ** fails++) * (0.5 + Math.random() / 2), undefined, { signal: stop.signal }).catch(() => {})
    }
  })()
  return async () => {
    stop.abort()
    await work
  }
}

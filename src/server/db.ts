// The only door to MongoDB. Nothing else in src may import the package "mongodb".
//
//   db.of('rooms')   one collection, each call on its own
//   tx(fn)           several reads and writes that all happen, or none
//   snapshot(fn)     several reads that must fit together
//   listen(fn)       what is written into "news", the moment it is saved
//
// What the collections look like, and which rules MongoDB keeps by itself, stands in migrate.ts.
import 'server-only'
import { AsyncLocalStorage } from 'node:async_hooks'
import { setTimeout as wait } from 'node:timers/promises'
import { attachDatabasePool } from '@vercel/functions'
import { MongoBulkWriteError, MongoClient, MongoError, MongoInvalidArgumentError, MongoServerError, type Binary, type ChangeStreamDocument, type ClientSession, type Collection, type Document, type Filter, type UpdateFilter } from 'mongodb'
import type { Change, Entry, Hotel, Id, Table, Tables } from '@/core/types'
import type { SavedTurn } from '@/hotel/chats'
import { databaseAddress } from './address'
import { sleeps } from './where'

// ---- What is kept

/** Something that belongs to a hotel. Its _id begins with the hotel, so everything of one hotel stands together. */
interface Of {
  _id: string
  hotel: Id
}
/** The same person has the same key everywhere. */
interface OfSomebody extends Of {
  staffId: Id
  /** key(hotel, staffId) */
  staff: string
}
type Row<T extends Table> = Of & Tables[T]
export interface LogDoc extends Of, Omit<Entry, 'byId' | 'about' | 'changes'> {
  byId: Id | null
  about: Id[]
  changes: Change[]
  /** Instead of `changes` when there are very many: one document can hold 16 MB. */
  packed: Binary | null
}
export interface Kept {
  hotels: { _id: Id; version: number; madeAt: number; savedAt: number; usedAt: number; turn: number } & Hotel
  types: Row<'types'>
  rooms: Row<'rooms'>
  staff: Row<'staff'>
  guests: Row<'guests'> & { search: string; mail: string }
  bookings: Row<'bookings'> & { owes: boolean; refText: string; outsideNumber: string }
  stays: Row<'stays'>
  lines: Row<'lines'>
  notes: Row<'notes'>
  notices: Row<'notices'>
  threads: Row<'threads'> & { search: string }
  messages: Row<'messages'>
  rates: Row<'rates'>
  log: LogDoc
  removals: Of & { at: number; who: unknown; part: number; last: string }
  accounts: OfSomebody & { email: string; password: string; recovery: string; turn: number }
  sessions: OfSomebody & { madeAt: number; usedAt: number; endsAt: number; cookieAt: number }
  browsers: OfSomebody & { browser: string; usedAt: number }
  invites: OfSomebody & { madeBy: Id; endsAt: number }
  tries: { _id: string; last: number; all: { id: string; at: number }[] }
  questions: { _id: string; who: string; day: number; asked: number }
  /** What somebody has said to Guest AI and what became of it. Only they can read it. _id: hotel/person/chat */
  chats: OfSomebody & { title: string; at: number; turns: SavedTurn[] }
  news: Of & { at: number; version?: number; body?: string; person?: Id }
}
export type Name = keyof Kept

export const key = (hotel: Id, id: Id) => `${hotel}/${id}`
/** Everything of one hotel, found by the beginning of its _id, or of another field with a key in it. No hotel has a / in its id, and "0" is the letter after it. */
export const within = (hotel: Id) => ({ $gte: `${hotel}/`, $lt: `${hotel}0` })

// ---- What can be done with it

export interface Reading {
  /** 1: only these fields. 0: all but these. */
  fields?: Document
  sort?: Record<string, 1 | -1>
  limit?: number
}
export interface Rows<D extends { _id: string }> {
  find<R = D>(where: Filter<D>, how?: Reading): Promise<R[]>
  one<R = D>(where: Filter<D>, how?: Reading): Promise<R | null>
  /** Stops counting at `most`. */
  count(where: Filter<D>, most?: number): Promise<number>
  different(field: keyof D & string, where: Filter<D>): Promise<unknown[]>
  aggregate<R extends Document>(stages: Document[]): Promise<R[]>
  add(rows: readonly D[]): Promise<number>
  /** Changes everything that fits, and says how many that were. */
  change(where: Filter<D>, how: UpdateFilter<D> | Document[]): Promise<number>
  /** Changes each of these, by its _id, and says how many were there. */
  changeEach(rows: readonly { _id: string; set: Partial<D> }[]): Promise<number>
  /** Changes one and returns it as it is then. put: makes it if nothing fits. */
  changeOne(where: Filter<D>, how: UpdateFilter<D> | Document[], options?: Reading & { put?: boolean }): Promise<D | null>
  /** Writes the whole document, whether it is there or not. */
  put(row: D): Promise<void>
  remove(where: Filter<D>): Promise<number>
  /** Removes one and returns what it was. */
  take(where: Filter<D>): Promise<D | null>
}
export interface Db {
  of<N extends Name>(name: N): Rows<Kept[N]>
  /**
   * Until the transaction ends, nobody else can change this hotel, and everything that is read from now on is as true as this moment. Every order takes it first.
   * MongoDB does not wait for somebody else: it stops this transaction, and tx() begins it again a moment later. Null: there is no such hotel.
   */
  lock(hotel: Id): Promise<Kept['hotels'] | null>
  holds(hotel: Id): boolean
  /** What stands on a bill, in a message and in the record can never be changed or removed, except in here: when a person has to go from them, and when a whole demo hotel goes. */
  cleaning<T>(work: () => Promise<T>): Promise<T>
}

/** The database would not take it, or the check right after writing found that it does not fit. Nothing is saved. rule: the name of the index or of the rule, or the collection. */
export class Clash extends Error {
  constructor(readonly rule: string, options?: ErrorOptions) {
    super(`This does not fit with "${rule}".`, options)
  }
}
/**
 * Why the database did not answer, in a few words. Next writes the digest of an error into the page that says it failed, and nothing else of it, so whoever looks after the site can read the reason there.
 * Every address, name of a server and everything in quotes stays out of it.
 */
export function reason(e: unknown): string {
  const { name = 'Error', code, codeName, message = '' } = e as { name?: string; code?: unknown; codeName?: string; message?: string }
  const words = message.split('\n')[0]!.replace(/\S*(:\/\/|@|\.net|\.com|\d\.\d)\S*/g, '*').replace(/(["'`]).*?\1/g, '*').replace(/[^\w .:*()-]/g, ' ').slice(0, 160)
  return ['database', name, code ?? '', codeName ?? '', words].map(String).filter(Boolean).join(' ')
}
/** 11000: something with the same key is there. 121: a document is not as migrate.ts wants it. */
function clear(e: unknown, name: Name): unknown {
  const { code, message } = e as { code?: unknown; message: string }
  if (code === 11000) return new Clash(/ index: (\S+)/.exec(message)?.[1] ?? name, { cause: e })
  return code === 121 ? new Clash(name, { cause: e }) : e
}

// ---- Connections

export function address(): string {
  const uri = databaseAddress()
  if (!uri) throw new Error('MONGODB_URI is not set. Start the site with "pnpm dev" or "pnpm start", which also start the database.')
  return uri
}
/** The name of the database in an address. Without one it is guest_ai. */
export const nameIn = (uri: string) => decodeURIComponent(/^[^/]+\/\/[^/]+\/([^?]+)/.exec(uri)?.[1] ?? 'guest_ai')

// Next loads this file again after every change to the code. The connections stay where they are, on globalThis.
const kept = globalThis as typeof globalThis & { guestAiMongo?: MongoClient; guestAiLines?: Map<string, Promise<unknown>> }

function client(): MongoClient {
  if (!kept.guestAiMongo) {
    // A server that sleeps gives its connections back first.
    const short = sleeps()
    kept.guestAiMongo = new MongoClient(address(), {
      appName: 'guest-ai',
      maxPoolSize: 10,
      minPoolSize: 0,
      maxIdleTimeMS: short ? 5000 : 60_000,
      // How long a request waits when all ten are taken. A computer that is very busy can need that long, and a late answer is better than an error.
      waitQueueTimeoutMS: 20_000,
      connectTimeoutMS: 10_000,
      serverSelectionTimeoutMS: 10_000,
      socketTimeoutMS: 45_000,
      ignoreUndefined: true,
      // Saved means: most of the servers have it on their disk.
      writeConcern: { w: 'majority' },
      readPreference: 'primary',
    })
    if (short) attachDatabasePool(kept.guestAiMongo)
  }
  return kept.guestAiMongo
}
/** The connection failed, and not what was asked: the database itself gave no answer to it. */
function broken(e: unknown): boolean {
  // Several rows at once: the driver puts what happened inside an error of its own.
  const what = e instanceof MongoBulkWriteError && (e.errorResponse as unknown) instanceof MongoError ? e.errorResponse : e
  return what instanceof MongoError && !(what instanceof MongoServerError) && !(what instanceof MongoInvalidArgumentError)
}
/** One client serves every request of this process. If it broke for good, every page would fail until the process ends, so the next request gets a new one. */
function renew(old: MongoClient) {
  if (kept.guestAiMongo !== old) return
  delete kept.guestAiMongo
  // Others can still be waiting for an answer through the old one.
  setTimeout(() => void old.close().catch(() => {}), 60_000).unref()
}
/** Whoever has waited longer than this for a connection that then failed does not wait a second time, in milliseconds. */
const ENOUGH = 5000

/** The collection itself, without any of the rules below. For this file, and for tests that want to break something. */
export const raw = <N extends Name>(name: N) => client().db(nameIn(address())).collection(name) as unknown as Collection<Kept[N]>

/** Closes every connection. For scripts and tests. */
export async function closeDb() {
  const c = kept.guestAiMongo
  delete kept.guestAiMongo
  await c?.close()
}

/** A transaction, a snapshot, or neither. */
interface Frame {
  session?: ClientSession
  held: Set<Id>
  cleaning: boolean
  over: boolean
  /** The first thing that went wrong. After that MongoDB has given the whole transaction up. */
  failed?: { e: unknown }
}

/** Here a row is only ever added. */
const GROWS: ReadonlySet<Name> = new Set<Name>(['lines', 'messages', 'log'])
/** The one thing that may change in the record: that something was taken back. */
const onlyUndone = (name: Name, how: object) => name === 'log' && JSON.stringify(how) === '{"$set":{"undo":"undone"}}'

function door(frame: Frame): Db {
  const of = <N extends Name>(name: N): Rows<Kept[N]> => {
    type D = Kept[N]
    const c = () => raw(name) as unknown as Collection<Document & { _id: string }>
    const { session } = frame
    const ask = async <T>(work: () => Promise<T>, readsOnly = false): Promise<T> => {
      if (frame.over) throw new Error('This transaction is already over. An await is missing somewhere.')
      const used = client()
      const from = performance.now()
      try {
        try {
          return await work()
        } catch (e) {
          if (!broken(e)) throw e
          renew(used)
          // Reading a second time does no harm. A transaction begins again as a whole, see tx() and snapshot().
          if (!readsOnly || session || performance.now() - from > ENOUGH) throw e
          return await work()
        }
      } catch (e) {
        const why = clear(e, name)
        frame.failed ??= { e: why }
        if (why instanceof Error && !(why instanceof Clash) && !('digest' in why)) Object.assign(why, { digest: reason(why) })
        throw why
      }
    }
    /** The collection for somebody who wants to change what is there. */
    const free = (how?: object) => {
      if (GROWS.has(name) && !frame.cleaning && !(how && onlyUndone(name, how))) throw new Error(`Rows in "${name}" can never be changed or removed.`)
      return c()
    }
    const reading = ({ fields, sort, limit }: Reading = {}) => ({ session, ...(fields && { projection: fields }), ...(sort && { sort }), ...(limit && { limit }) })
    const w = (where: Filter<D>) => where as Filter<Document & { _id: string }>
    return {
      find: <R>(where: Filter<D>, how?: Reading) => ask(async () => (await c().find(w(where), reading(how)).toArray()) as unknown as R[], true),
      one: <R>(where: Filter<D>, how?: Reading) => ask(async () => (await c().findOne(w(where), reading(how))) as unknown as R | null, true),
      count: (where, most) => ask(() => c().countDocuments(w(where), { session, ...(most && { limit: most }) }), true),
      different: (field, where) => ask(() => c().distinct(field, w(where), { session }), true),
      aggregate: <R extends Document>(stages: Document[]) => ask(() => c().aggregate<R>(stages, { session }).toArray(), true),
      add: rows => ask(async () => (rows.length ? (await c().insertMany(rows as unknown as (Document & { _id: string })[], { session })).insertedCount : 0)),
      change: (where, how) => ask(async () => (await free(how).updateMany(w(where), how as Document, { session })).matchedCount),
      changeEach: rows => ask(async () => (rows.length ? (await free().bulkWrite(rows.map(r => ({ updateOne: { filter: { _id: r._id }, update: { $set: r.set as Document } } })), { session })).matchedCount : 0)),
      changeOne: (where, how, { put = false, ...more } = {}) => ask(async () => (await free(how).findOneAndUpdate(w(where), how as Document, { ...reading(more), upsert: put, returnDocument: 'after' })) as unknown as D | null),
      put: row => ask(async () => void (await free().replaceOne({ _id: row._id }, row as unknown as Document, { session, upsert: true }))),
      remove: where => ask(async () => (await free().deleteMany(w(where), { session })).deletedCount),
      take: where => ask(async () => (await free().findOneAndDelete(w(where), { session })) as unknown as D | null),
    }
  }
  return {
    of,
    async lock(hotel) {
      if (!frame.session?.inTransaction()) throw new Error('A hotel can only be held in a transaction.')
      const h = await of('hotels').changeOne({ _id: hotel }, { $inc: { turn: 1 } })
      if (h) frame.held.add(hotel)
      return h
    },
    holds: hotel => frame.held.has(hotel),
    async cleaning(work) {
      if (!frame.session?.inTransaction()) throw new Error('Cleaning is only possible in a transaction.')
      frame.cleaning = true
      try {
        return await work()
      } finally {
        frame.cleaning = false
      }
    },
  }
}

export const db: Db = door({ held: new Set(), cleaning: false, over: false })

// ---- Transactions

/** What this process is doing for one hotel right now, so that nobody waits for a turn that they have themselves. */
const inside = new AsyncLocalStorage<string>()
const lines = (kept.guestAiLines ??= new Map())
/** One after the other, in the order in which they came. It only spares the database: between several servers MongoDB itself makes sure. */
function inLine<T>(name: string, work: () => Promise<T>): Promise<T> {
  if (inside.getStore() === name) throw new Error(`Something for ${name} waits for itself.`)
  const mine = (lines.get(name) ?? Promise.resolve()).then(() => inside.run(name, work))
  const free = mine.then(() => {}, () => {})
  lines.set(name, free)
  void free.then(() => lines.get(name) === free && lines.delete(name))
  return mine
}

/** Somebody else was at the same document first, or the connection was lost before anything was saved. MongoDB kept nothing, and asks to try again. */
const again = (e: unknown) => e instanceof MongoError && e.hasErrorLabel('TransientTransactionError')
/** Nobody knows whether it was saved. Asking a second time does no harm. */
const unsure = (e: unknown) => e instanceof MongoError && e.hasErrorLabel('UnknownTransactionCommitResult')

export interface TxOptions {
  /** A hotel that this will change, or another name for what only one may do at a time. They wait for each other here and not in the database. */
  hotel?: Id
  /** How long it is tried again while others are at the same documents, in milliseconds. */
  patience?: number
}
/**
 * Everything `fn` does happens, or nothing does. If `fn` throws, nothing is kept.
 *
 * - `fn` can run more than once, so it must do nothing but talk to the database.
 * - Inside it, use only the `db` it is given, one call after the other (no Promise.all).
 * - It sees everything as it was at its first call. Whoever wants to change a hotel calls db.lock() first.
 */
export function tx<T>(fn: (db: Db) => Promise<T>, { hotel, patience = 15_000 }: TxOptions = {}): Promise<T> {
  const work = async () => {
    const from = performance.now()
    const until = from + patience
    for (let n = 1; ; n++) {
      try {
        return await once(fn, until)
      } catch (e) {
        const { cause } = e as Error
        // Nothing was saved, and by now there is a new connection.
        const lost = n === 1 && broken(e) && !unsure(e) && performance.now() - from < ENOUGH
        if (!(lost || again(e) || again(cause)) || performance.now() > until) throw e
        // A little longer each time, and never the same for two who collided.
        await wait(Math.random() * Math.min(200, 3 * 2 ** n))
      }
    }
  }
  return hotel ? inLine(hotel, work) : work()
}

async function once<T>(fn: (db: Db) => Promise<T>, until: number): Promise<T> {
  const session = client().startSession()
  const frame: Frame = { session, held: new Set(), cleaning: false, over: false }
  try {
    session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 20_000 })
    const result = await fn(door(frame))
    frame.over = true
    if (frame.failed) throw again(frame.failed.e) ? frame.failed.e : new Error('Something in this transaction failed and its error was swallowed, so nothing was saved.', { cause: frame.failed.e })
    for (;;) {
      try {
        await session.commitTransaction()
        return result
      } catch (e) {
        if (!unsure(e) || performance.now() > until) throw e
        await wait(20)
      }
    }
  } catch (e) {
    frame.over = true
    if (session.inTransaction()) await session.abortTransaction().catch(() => {})
    throw e
  } finally {
    await session.endSession().catch(() => {})
  }
}

/** A new collection or index a moment ago: MongoDB cannot look back past it. */
const TOO_NEW = new Set<unknown>([246, 239])
/** Reads that belong together, all as they were at one moment, even while others write. */
export async function snapshot<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const from = performance.now()
  for (let n = 1; ; n++) {
    const session = client().startSession({ snapshot: true })
    const frame: Frame = { session, held: new Set(), cleaning: false, over: false }
    try {
      return await fn(door(frame))
    } catch (e) {
      const lost = n === 1 && broken(e) && performance.now() - from < ENOUGH
      if (!lost && (n > 8 || !TOO_NEW.has((e as { code?: unknown }).code))) throw e
      await wait(20 * n)
    } finally {
      frame.over = true
      await session.endSession().catch(() => {})
    }
  }
}

// ---- What others have written

/**
 * Calls `heard` for everything that is put into "news", by any server, in the order in which it was saved. It never hears of something that was not saved.
 * After a short break it goes on where it was. After a long one something can be lost, so `connected(true)` tells when it is back: look then at what you may have missed.
 * Returns a function that stops it.
 */
export function listen(heard: (news: Kept['news']) => void, connected: (again: boolean) => void = () => {}): () => Promise<void> {
  const stop = new AbortController()
  const tell = (fn: () => void) => {
    try {
      fn()
    } catch (e) {
      console.error('Listening for news:', e)
    }
  }
  const session = async (before: boolean, up: () => void) => {
    const stream = raw('news').watch<Kept['news']>([{ $match: { operationType: { $in: ['insert', 'replace'] } } }])
    const close = () => void stream.close().catch(() => {})
    stop.signal.addEventListener('abort', close, { once: true })
    const hear = (c: ChangeStreamDocument<Kept['news']> | null) => c && 'fullDocument' in c && c.fullDocument && tell(() => heard(c.fullDocument!))
    try {
      // The first look also opens it.
      const first = await stream.tryNext()
      up()
      tell(() => connected(before))
      hear(first)
      while (!stop.signal.aborted) hear(await stream.next())
    } finally {
      stop.signal.removeEventListener('abort', close)
      close()
    }
  }
  const work = (async () => {
    let before = false
    let fails = 0
    while (!stop.signal.aborted) {
      await session(before, () => {
        before = true
        fails = 0
      }).catch((e: Error) => {
        if (fails === 0 && !stop.signal.aborted) console.warn(`Listening for news was interrupted: ${e.message}`)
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

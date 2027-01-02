// Sets up the database: which collections there are, what a document in them must look like, and how they are found quickly.
// Both the server and the command line use it, and Node runs it as it is, so it imports nothing of ours. ('server-only' would refuse the command line. The imports below keep it out of the browser anyway.)
//
// MongoDB keeps these rules by itself, whatever the program does: every field has its kind, and what may be there only once (an email address, a booking number) is there only once.
// Rules between two documents, such as one guest a night in a room, are checked in rows.ts, in the transaction that saves the change and holds the hotel.
//
// To change something, change it here. The next start of the site brings the database up to date. A new field of something that is kept already also needs a value in the documents that are there.
import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { MongoClient, type Db, type Document } from 'mongodb'

type Rule = Document
const NUMBER = ['int', 'long', 'double']
const text: Rule = { bsonType: 'string' }
const filled: Rule = { bsonType: 'string', minLength: 1 }
const yesNo: Rule = { bsonType: 'bool' }
const list: Rule = { bsonType: 'array' }
const thing: Rule = { bsonType: 'object' }
const whole = (minimum?: number, maximum?: number): Rule => ({ bsonType: NUMBER, multipleOf: 1, ...(minimum !== undefined && { minimum }), ...(maximum !== undefined && { maximum }) })
const one = (...values: string[]): Rule => ({ enum: values })
const orNull = (r: Rule): Rule => ({ ...r, bsonType: [...[r['bsonType']].flat(), 'null'] })
const words: Rule = { bsonType: 'array', items: { bsonType: 'string' } }
const minute = whole(0, 1439)

interface Index {
  name: string
  on: Record<string, 1 | -1>
  /** There can be only one. */
  once?: true
  /** Only documents in which this field is a text. */
  where?: string
}
export interface Shape {
  fields: Record<string, Rule>
  /** Fields that came later. Older documents do not have them. */
  later?: string[]
  /** What must be true between the fields of one document. */
  fit?: Document[]
  indexes?: Index[]
}
const gte = (a: unknown, b: unknown) => ({ $gte: [a, b] })
const nights = { $subtract: ['$to', '$from'] }
const mine = { hotel: filled, id: filled }
const theirs = { hotel: filled, staffId: filled, staff: filled }
const by = (name: string, ...fields: string[]): Index => ({ name, on: Object.fromEntries(['hotel', ...fields].map(f => [f, 1])) })

export const SHAPES: Record<string, Shape> = {
  hotels: {
    fields: {
      id: { bsonType: 'string', pattern: '^[A-Za-z0-9_-]{4,40}$' }, name: filled, timezone: text, currency: { bsonType: 'string', pattern: '^[A-Z]{3}$' },
      checkInFrom: minute, checkOutBy: minute, cleanFrom: minute, cleanUntil: minute, dayStarts: whole(0, 720), building: thing, rules: thing, facts: thing, taxes: list, extras: list, contact: thing,
      openDay: whole(), serviceEvery: whole(0, 14), secondLook: yesNo, clockShift: whole(), demo: yesNo, nextRef: whole(1),
      version: whole(1), madeAt: whole(), savedAt: whole(), usedAt: whole(), turn: whole(),
    },
    fit: [{ $lt: ['$cleanFrom', '$cleanUntil'] }, { $eq: ['$_id', '$id'] }],
    indexes: [{ name: 'hotels_used', on: { demo: 1, usedAt: 1 } }],
  },
  types: { fields: { ...mine, name: filled, beds: text, sleeps: whole(1, 20), price: whole(1), cleanMinutes: whole(5, 480), position: whole() } },
  staff: { fields: { ...mine, name: filled, role: one('manager', 'desk', 'cleaner'), email: text, active: yesNo, awayOn: orNull(whole()) } },
  rooms: {
    fields: {
      ...mine, number: filled, floor: whole(), typeId: filled, wing: text, side: one('north', 'south', 'east', 'west'), slot: whole(), clean: one('dirty', 'cleaning', 'clean', 'checked'),
      cleanSince: orNull(whole()), cleanedBy: orNull(text), cleanerId: orNull(text), cleanOrder: whole(), dnd: yesNo, dndSince: orNull(whole()), since: whole(), retired: yesNo, until: orNull(whole()), earlier: orNull(list),
    },
    fit: [{ $eq: ['$retired', { $ne: ['$until', null] }] }],
  },
  guests: { fields: { ...mine, name: filled, email: text, phone: text, home: text, forgotten: yesNo, search: text, mail: text }, later: ['home'] },
  bookings: {
    fields: {
      ...mine, ref: whole(), guestId: filled, status: one('booked', 'in', 'out', 'cancelled', 'noshow'), typeId: filled, from: whole(), to: whole(), people: whole(1, 99), eta: orNull(whole(0, 1679)), source: text,
      prices: { bsonType: 'array', items: whole(0) }, idSeen: yesNo, madeAt: whole(), inAt: orNull(whole()), outAt: orNull(whole()), endedAt: orNull(whole()), bookedTo: orNull(whole()), letOff: yesNo,
      waitingSince: orNull(whole()), leaveBy: orNull(minute), outside: orNull(text), leadId: orNull(text), taxedNights: whole(0), taxFree: text, owes: yesNo, refText: text, outsideNumber: text,
    },
    fit: [gte('$to', '$from'), { $or: [{ $not: [{ $in: ['$status', ['booked', 'in']] }] }, gte({ $size: '$prices' }, nights)] }],
    indexes: [
      { ...by('bookings_ref', 'ref'), once: true }, { ...by('bookings_outside', 'outside'), once: true, where: 'outside' }, { ...by('bookings_lead', 'leadId'), where: 'leadId' },
      by('bookings_guest', 'guestId'), by('bookings_time', 'to'), by('bookings_status', 'status'), by('bookings_owing', 'owes'), by('bookings_ref_text', 'refText'), by('bookings_outside_number', 'outsideNumber'),
    ],
  },
  stays: {
    fields: { ...mine, roomId: filled, bookingId: orNull(text), from: whole(), to: whole(), reason: text },
    fit: [gte('$to', '$from')],
    indexes: [by('stays_booking', 'bookingId'), by('stays_room', 'roomId', 'to')],
  },
  lines: {
    fields: { ...mine, bookingId: filled, kind: one('extra', 'fee', 'discount', 'payment', 'refund'), text: filled, cents: { ...whole(), not: { enum: [0] } }, at: whole(), by: text, voids: orNull(text), of: orNull(text), taxed: yesNo },
    indexes: [{ ...by('lines_voids', 'voids'), once: true, where: 'voids' }, by('lines_booking', 'bookingId'), by('lines_time', 'at')],
  },
  notes: { fields: { ...mine, bookingId: filled, text: filled, at: whole(), by: text }, indexes: [by('notes_booking', 'bookingId')] },
  notices: { fields: { ...mine, roomId: filled, kind: one('broken', 'inside', 'empty', 'other'), text, at: whole(), by: text, done: yesNo }, indexes: [by('notices_open', 'done'), by('notices_time', 'at')] },
  threads: {
    fields: { ...mine, guestId: orNull(text), name: text, via: text, open: yesNo, enquiry: orNull(thing), at: whole(), forgotten: yesNo, search: text },
    indexes: [by('threads_guest', 'guestId'), by('threads_open', 'open'), by('threads_time', 'at')],
  },
  messages: { fields: { ...mine, threadId: filled, from: one('guest', 'hotel'), text: filled, at: whole(), by: text }, indexes: [by('messages_thread', 'threadId')] },
  rates: {
    fields: { ...mine, typeId: filled, day: whole(), price: orNull(whole(1)), minStay: orNull(whole(2, 30)) },
    fit: [{ $or: [{ $ne: ['$price', null] }, { $ne: ['$minStay', null] }] }],
    indexes: [{ ...by('rates_night', 'typeId', 'day'), once: true }],
  },
  log: {
    fields: { ...mine, version: whole(1), at: whole(), byId: orNull(text), by: text, via: one('hand', 'ai', 'clock'), asked: text, lines: words, jobs: words, changes: list, packed: { bsonType: ['binData', 'null'] }, undo: one('yes', 'final', 'undone', 'undo'), undoes: orNull(text), about: words },
    indexes: [{ name: 'log_newest', on: { hotel: 1, version: -1, id: 1 } }, { name: 'log_about', on: { hotel: 1, about: 1, version: -1, id: 1 } }],
  },
  removals: { fields: { hotel: filled, at: whole(), who: thing, part: whole(0), last: text }, indexes: [{ name: 'removals_order', on: { at: 1 } }] },
  accounts: {
    fields: { ...theirs, email: filled, password: filled, recovery: text, turn: whole() },
    fit: [{ $eq: ['$email', { $toLower: '$email' }] }],
    indexes: [{ name: 'accounts_email', on: { email: 1 }, once: true }],
  },
  sessions: { fields: { ...theirs, madeAt: whole(), usedAt: whole(), endsAt: whole(), cookieAt: whole() }, indexes: [{ name: 'sessions_staff', on: { staff: 1 } }, { name: 'sessions_end', on: { endsAt: 1 } }] },
  browsers: { fields: { ...theirs, browser: filled, usedAt: whole() }, indexes: [{ name: 'browsers_staff', on: { staff: 1 } }, { name: 'browsers_used', on: { usedAt: 1 } }] },
  invites: { fields: { ...theirs, madeBy: filled, endsAt: whole() }, indexes: [{ name: 'invites_staff', on: { staff: 1 } }, { name: 'invites_end', on: { endsAt: 1 } }] },
  tries: { fields: { last: whole(), all: list }, indexes: [{ name: 'tries_last', on: { last: 1 } }] },
  questions: { fields: { who: filled, day: whole(), asked: whole(0) } },
  chats: { fields: { ...theirs, title: filled, at: whole(0), turns: list }, indexes: [{ name: 'chats_staff', on: { staff: 1, at: -1 } }] },
  news: { fields: { hotel: filled, at: whole() }, indexes: [by('news_version', 'version')] },
}

const validator = ({ fields, fit, later = [] }: Shape): Document => ({
  $jsonSchema: { bsonType: 'object', required: ['_id', ...Object.keys(fields).filter(f => !later.includes(f))], properties: { _id: filled, ...fields } },
  ...(fit && { $expr: { $and: fit } }),
})
/** One number for everything above. As long as the database has the same one, there is nothing to do. */
const mark = (shapes: Record<string, Shape>) => createHash('sha256').update(JSON.stringify(shapes)).digest('hex')
const META = 'meta'

/** The name of the database in an address, as in db.ts. */
const nameIn = (uri: string) => decodeURIComponent(/^[^/]+\/\/[^/]+\/([^?]+)/.exec(uri)?.[1] ?? 'guest_ai')
async function open<T>(uri: string, work: (db: Db) => Promise<T>): Promise<T> {
  const client = new MongoClient(uri, { appName: 'guest-ai migrate', connectTimeoutMS: 10_000, serverSelectionTimeoutMS: 10_000, maxPoolSize: 4, writeConcern: { w: 'majority' } })
  try {
    return await work(client.db(nameIn(uri)))
  } finally {
    await client.close().catch(() => {})
  }
}
const isDone = async (db: Db, shapes: Record<string, Shape>) => (await db.collection<{ _id: string; mark: string }>(META).findOne({ _id: 'shape' }))?.mark === mark(shapes)

/** Returns the names of the collections that were set up or changed now. Two at once do no harm: whoever comes second finds everything there. */
export const migrate = (uri: string, shapes: Record<string, Shape> = SHAPES, notAllowed: (names: string[]) => void = sayNotAllowed): Promise<string[]> =>
  open(uri, async db => {
    if (await isDone(db, shapes)) return []
    const there = await rulesIn(db)
    const changed: string[] = []
    const old: string[] = []
    // Four at a time: each one waits for the disk.
    const left = Object.entries(shapes)
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let next = left.shift(); next; next = left.shift()) if (await setUp(db, next[0], next[1], there, old)) changed.push(next[0])
    }))
    // Without the mark the next start tries again. Perhaps it is allowed by then.
    if (old.length) notAllowed(old.sort())
    else await db.collection<{ _id: string; mark: string }>(META).updateOne({ _id: 'shape' }, { $set: { mark: mark(shapes), at: Date.now() } }, { upsert: true })
    return changed.sort()
  })

/** The rules that each collection has now. */
const rulesIn = async (db: Db, name?: string) => new Map((await db.listCollections(name ? { name } : {}).toArray()).map(c => [c.name, (c as { options?: Document }).options?.['validator'] as Document | undefined]))
const sayNotAllowed = (names: string[]) =>
  console.warn(`The database user may not change the rules for ${names.join(', ')}, so the older ones stay. Everything else works. To finish it, give this user the role "Atlas admin" in MongoDB Atlas under Database Access, then start the site again.`)

/** old: here comes the name, if the rules are older ones and this user may not change them. The user that Vercel gets from MongoDB Atlas may make collections and indexes, but not change rules. */
async function setUp(db: Db, name: string, shape: Shape, there: Map<string, Document | undefined>, old: string[]): Promise<boolean> {
  const wanted = validator(shape)
  const has = async (was: Document | undefined) => {
    if (JSON.stringify(was) === JSON.stringify(wanted)) return false
    return db.command({ collMod: name, validator: wanted, validationLevel: 'strict', validationAction: 'error' }).then(() => true, (e: { code?: number }) => {
      // 13: not allowed.
      if (e.code !== 13) throw e
      old.push(name)
      return false
    })
  }
  let changed = there.has(name)
    ? await has(there.get(name))
    : await db.createCollection(name, { validator: wanted }).then(() => true, async (e: { code?: number }) => {
        // 48: somebody else has just made it.
        if (e.code !== 48) throw e
        return has((await rulesIn(db, name)).get(name))
      })
  const c = db.collection(name)
  const wants = shape.indexes ?? []
  const same = (a: Document, b: Index) => a['name'] === b.name && JSON.stringify(a['key']) === JSON.stringify(b.on) && !!a['unique'] === !!b.once && !!a['partialFilterExpression'] === !!b.where
  const have = await c.listIndexes().toArray()
  for (const h of have) {
    if (h['name'] === '_id_' || wants.some(w => same(h, w))) continue
    // 27: somebody else has just removed it.
    await c.dropIndex(h['name'] as string).catch((e: { code?: number }) => {
      if (e.code !== 27) throw e
    })
    changed = true
  }
  const fresh = wants.filter(w => !have.some(h => same(h, w)))
  if (fresh.length) await c.createIndexes(fresh.map(({ name, on, once, where }) => ({ name, key: on, ...(once && { unique: true }), ...(where && { partialFilterExpression: { [where]: { $type: 'string' } } }) })))
  return changed || fresh.length > 0
}

/** What the server does when it starts (src/instrumentation.ts). An error here must end it: Next would go on, and answer every page with an error. */
export async function prepare(uri: string | undefined) {
  try {
    if (!uri) throw new Error('MONGODB_URI is not set. Start the site with "pnpm dev" or "pnpm start", which also start the database.')
    // A database far away can need a moment to wake up.
    const done = await migrate(uri).catch(async (e: unknown) => {
      if (!process.env.VERCEL) throw e
      await wait(1500)
      return migrate(uri)
    })
    if (done.length) console.log(`Database: set up ${done.join(', ')}`)
  } catch (e) {
    console.error(`The site cannot start, because its database is not ready. ${(e as Error).message}`)
    process.exit(1)
  }
}

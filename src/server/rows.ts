// Moves rows between MongoDB and the program. A document has the same fields as the row, and a few more that the program never sees.
import 'server-only'
import { deflateSync, inflateSync } from 'node:zlib'
import { Binary, type Document } from 'mongodb'
import type { Past } from '@/core/demo-past'
import { searchText, searchWords } from '@/core/find'
import { Look } from '@/core/look'
import { asChanges } from '@/core/pack'
import { HotelState } from '@/core/state'
import { TABLES, type Booking, type Change, type HotelData, type Id, type Table, type Tables } from '@/core/types'
import { Clash, key, within, type Db, type Kept, type LogDoc, type Rows } from './db'

type FieldsOf = { [T in Table]: readonly (keyof Tables[T])[] }
/** Every field of every row. What is not here is never written and never read. */
export const FIELDS: FieldsOf = {
  hotel: ['name', 'timezone', 'currency', 'checkInFrom', 'checkOutBy', 'cleanFrom', 'cleanUntil', 'dayStarts', 'building', 'rules', 'facts', 'taxes', 'extras', 'contact', 'openDay', 'serviceEvery', 'secondLook', 'clockShift', 'demo', 'nextRef'],
  types: ['name', 'beds', 'sleeps', 'price', 'position', 'cleanMinutes'],
  rooms: ['number', 'wing', 'side', 'clean', 'floor', 'slot', 'typeId', 'cleanSince', 'cleanedBy', 'cleanerId', 'cleanOrder', 'dnd', 'retired', 'dndSince', 'since', 'until', 'earlier'],
  staff: ['name', 'role', 'email', 'active', 'awayOn'],
  guests: ['name', 'email', 'phone', 'home', 'forgotten'],
  bookings: ['ref', 'people', 'eta', 'guestId', 'status', 'source', 'typeId', 'from', 'to', 'prices', 'idSeen', 'madeAt', 'inAt', 'outAt', 'endedAt', 'bookedTo', 'letOff', 'waitingSince', 'leaveBy', 'outside', 'leadId', 'taxedNights', 'taxFree'],
  stays: ['roomId', 'bookingId', 'from', 'to', 'reason'],
  lines: ['bookingId', 'kind', 'text', 'by', 'voids', 'of', 'cents', 'at', 'taxed'],
  notes: ['bookingId', 'text', 'by', 'at'],
  notices: ['roomId', 'kind', 'text', 'by', 'at', 'done'],
  threads: ['guestId', 'name', 'via', 'open', 'enquiry', 'at', 'forgotten'],
  messages: ['threadId', 'from', 'text', 'by', 'at'],
  rates: ['typeId', 'day', 'price', 'minStay'],
}
/** What the program works out from a row when it writes one, so that MongoDB can search for it. It is never read back. */
const EXTRA: { [T in Table]?: (row: Tables[T]) => Record<string, unknown> } = {
  guests: g => ({ search: searchText(g), mail: g.email.toLowerCase() }),
  threads: t => ({ search: searchText(t) }),
  bookings: (b: Booking) => ({ refText: String(b.ref), outsideNumber: b.outside?.split(' ').at(-1) ?? '' }),
}
const nameOf = (t: Table) => (t === 'hotel' ? 'hotels' : t)
/** The collections are too different for TypeScript to see them as one. Here they are all the same. */
const of = (db: Db, t: Table) => db.of(nameOf(t)) as unknown as Rows<Document & { _id: string }>
const only = (t: Table): Document => ({ _id: 0, id: 1, ...Object.fromEntries(FIELDS[t].map(f => [f, 1])) })
/** As a document has it. A field that is missing is null there. */
const written = (t: Table, row: Tables[Table]): Document => ({
  ...Object.fromEntries(FIELDS[t].map(f => [f, (row as unknown as Record<string, unknown>)[f as string] ?? null])),
  ...(EXTRA[t] as ((row: Tables[Table]) => Record<string, unknown>) | undefined)?.(row),
})

/** What stands in a document that was written before there was this field. */
const BEFORE: { [T in Table]?: Partial<Tables[T]> } = { guests: { home: '' } }
const read = async <T extends Table>(db: Db, t: T, where: Document): Promise<Tables[T][]> => {
  const all = await of(db, t).find<Tables[T]>(where, { fields: only(t) })
  return BEFORE[t] ? all.map(x => ({ ...BEFORE[t], ...x })) : all
}
const keys = (hotelId: Id, ids: Iterable<Id>) => ({ $in: [...ids].map(id => key(hotelId, id)) })

/** How many days back a hotel is kept in memory. Older stays are read when somebody asks for them. */
export const BACK = 62

/** The hotel as it is now: everything that is open or not paid, and the last two months, also of the money. Call it in a transaction that holds the hotel, or in a snapshot. */
export async function loadHotel(db: Db, hotelId: Id, today: number): Promise<HotelState | null> {
  const doc = await db.of('hotels').one({ _id: hotelId }, { fields: { ...only('hotel'), version: 1 } })
  if (!doc) return null
  const { version, ...hotel } = doc
  const here = { _id: within(hotelId) }
  const at = (today - BACK) * 86_400_000 - hotel.clockShift
  // An old debt that was paid last week belongs to the money of last week.
  const paid = await paidFor(db, { hotel: hotelId, at: { $gte: at } })
  const data: HotelData = {
    hotel: [hotel as Tables['hotel']],
    types: await read(db, 'types', here),
    rooms: await read(db, 'rooms', here),
    staff: await read(db, 'staff', here),
    notices: await read(db, 'notices', { hotel: hotelId, $or: [{ done: false }, { at: { $gte: at } }] }),
    ...(await readBookings(db, hotelId, { hotel: hotelId, $or: [{ status: { $in: ['booked', 'in'] } }, { to: { $gte: today - BACK } }, { owes: true }] }, { since: at, bills: paid })),
    rates: await read(db, 'rates', { ...here, day: { $gte: today - BACK } }),
  }
  data.stays.push(...(await read(db, 'stays', { hotel: hotelId, bookingId: null, to: { $gte: today - BACK } })))
  return HotelState.from(data, version)
}
/** The bookings on whose bills these entries stand. */
const paidFor = (db: Db, where: Document) => db.of('lines').different('bookingId', where) as Promise<Id[]>

type Part = Pick<HotelData, 'guests' | 'bookings' | 'stays' | 'lines' | 'notes' | 'threads' | 'messages'>
/** Bookings with everything that belongs to them. bills: these bookings as well. */
async function readBookings(db: Db, hotelId: Id, where: Document, also: { since?: number; ids?: readonly Id[]; bills?: readonly Id[]; /** Without what was written about them, and to them. */ silent?: boolean } = {}): Promise<Part> {
  const bookings = await read(db, 'bookings', where)
  const there = new Set(bookings.map(b => b.id))
  const add = async (more: Document) => {
    for (const b of await read(db, 'bookings', more)) if (!there.has(b.id)) bookings.push((there.add(b.id), b))
  }
  const bills = (also.bills ?? []).filter(id => !there.has(id))
  if (bills.length) await add({ _id: keys(hotelId, bills) })
  // Rooms of one party are always there together, also when some of them are long over.
  const parties = [...new Set(bookings.flatMap(b => b.leadId ?? []))]
  if (parties.length) await add({ hotel: hotelId, leadId: { $in: parties } })
  const child = <T extends 'stays' | 'lines' | 'notes'>(t: T) => (there.size ? read(db, t, { hotel: hotelId, bookingId: { $in: [...there] } }) : Promise.resolve([]))
  const stays = await child('stays')
  const lines = await child('lines')
  const notes = also.silent ? [] : await child('notes')
  const known = [...new Set(bookings.map(b => b.guestId))]
  const { ids, since } = also
  // Conversations: those with the guests of these bookings, and for the whole hotel also the open and the newer ones.
  const threads = also.silent ? [] : await read(db, 'threads', { hotel: hotelId, $or: [{ guestId: { $in: [...known, ...(ids ?? [])] } }, ...(ids?.length ? [{ _id: keys(hotelId, ids) }] : []), ...(since === undefined ? [] : [{ open: true }, { at: { $gte: since } }])] })
  const guests = await read(db, 'guests', { _id: keys(hotelId, new Set([...known, ...threads.flatMap(t => t.guestId ?? [])])) })
  const messages = threads.length ? await read(db, 'messages', { hotel: hotelId, threadId: { $in: threads.map(t => t.id) } }) : []
  return { bookings, stays, lines, notes, threads, guests, messages }
}

/** Everything from any time that belongs to these guests, bookings, conversations or entries on a bill, as rows to add to a hotel in memory. */
export async function loadOlder(db: Db, hotelId: Id, ids: readonly Id[]): Promise<Change[]> {
  const bills = await paidFor(db, { _id: keys(hotelId, ids) })
  return asChanges(await readBookings(db, hotelId, { hotel: hotelId, $or: [{ _id: keys(hotelId, ids) }, { guestId: { $in: [...ids] } }] }, { ids, bills }))
}

/** Who was in which room on these nights, however long ago, and what they paid. between: the same days in milliseconds, with room to spare. Then every payment of these days is there too, whoever it was for. */
export async function loadPeriod(db: Db, hotelId: Id, from: number, to: number, between: readonly [number, number] | null): Promise<HotelState | null> {
  const [hotel] = await read(db, 'hotel', { _id: hotelId })
  if (!hotel) return null
  const here = { _id: within(hotelId) }
  // Somebody who left early still has a price for the nights after that. Somebody who is still here has been here every night since they came.
  const slept = { ...here, from: { $lt: to }, $or: [{ status: 'in' }, { to: { $gt: from } }, { $expr: { $gt: [{ $add: ['$from', { $size: '$prices' }] }, from] } }] }
  const bills = between ? await paidFor(db, { hotel: hotelId, at: { $gte: between[0], $lte: between[1] } }) : []
  const part = await readBookings(db, hotelId, slept, { silent: true, bills })
  const data: HotelData = { hotel: [hotel], types: await read(db, 'types', here), rooms: await read(db, 'rooms', here), staff: await read(db, 'staff', here), ...part, notices: [], rates: [] }
  data.stays.push(...(await read(db, 'stays', { hotel: hotelId, bookingId: null, from: { $lt: to }, to: { $gt: from } })))
  return HotelState.from(data, 1)
}

/** A text as a pattern that means exactly this text. */
export const exactly = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')

/** Bookings, and conversations with people who never booked, that match what was typed, from any time, the best first and then the newest. The same rule as Look.find(), but a slip of the finger is not forgiven. */
export async function findOlder(db: Db, hotelId: Id, text: string, most: number): Promise<Id[]> {
  const { said, name, words, phone, ref } = searchWords(text)
  if (!said) return []
  const has = (pattern: string) => ({ search: { $regex: pattern } })
  /** Every word is there, in one of its spellings. */
  const every = (before: string, after = '') => (words.length ? { $and: words.map(w => has(w.ways.map(x => exactly(before + x + after)).join('|'))) } : null)
  const inside = words.length ? { $and: words.map(w => has([...w.ways.map(exactly), ...(w.joined ? [w.joined.source] : [])].join('|'))) } : null
  // 0: the whole name. 1: whole words. 2: words begin like this. 3: it is somewhere inside. One letter can be a whole name, but it is also in nearly every other one.
  const whole = every(' ', ' ')
  const ways: (Document | null)[] = [name ? has(`^${exactly(name)}`) : null, whole, every(' '), inside || phone.length ? { $or: [...(inside ? [inside] : []), ...phone.map(p => has(exactly(p)))] } : null]
  const short = said.length < 2
  const ranks = short ? 2 : 4
  const fits = (rank: number) => (short && ways[rank] && whole ? { $and: [ways[rank], whole] } : short && !whole ? null : ways[rank])

  const found: Id[] = []
  const there = new Set<Id>()
  const take = (rows: readonly { id: Id }[], limit: number) => {
    for (const { id } of rows) if (there.size < limit && !there.has(id)) found.push((there.add(id), id))
  }
  const seen: Id[] = []
  // Only the number that another program gave can be a long one.
  const numbers = (how: (n: string) => unknown) => (ref && !short ? [{ refText: how(ref) }, ...(ref.length > 3 ? [{ outsideNumber: how(ref) }] : [])] : [])
  for (let rank = 0; rank < ranks && there.size < most; rank++) {
    const way = fits(rank)
    const guests = way ? await db.of('guests').find<{ id: Id }>({ _id: within(hotelId), ...way }, { fields: { _id: 0, id: 1 } }) : []
    const old = new Set(seen)
    const fresh = guests.map(g => g.id).filter(id => !old.has(id))
    seen.push(...fresh)
    const or = [...(fresh.length ? [{ guestId: { $in: fresh } }] : []), ...(rank === 0 ? numbers(n => n) : rank === 2 ? numbers(n => ({ $regex: `^${n}` })) : [])]
    if (or.length) take(await db.of('bookings').find<{ id: Id }>({ hotel: hotelId, $or: or } as Document, { fields: { _id: 0, id: 1 }, sort: { from: -1, ref: -1 }, limit: most + there.size }), most)
  }
  const until = there.size + most
  for (let rank = 0; rank < ranks && there.size < until; rank++) {
    const way = fits(rank)
    if (way) take(await db.of('threads').find<{ id: Id }>({ _id: within(hotelId), guestId: null, forgotten: false, ...way } as Document, { fields: { _id: 0, id: 1 }, sort: { at: -1, id: 1 }, limit: most * 2 }), until)
  }
  return found
}

/** Writes down which of these stays are over but not settled, so that they are loaded however long ago they were. */
async function noteDebts(db: Db, hotelId: Id, h: HotelState, ids: readonly Id[]) {
  if (!ids.length) return
  const l = Look.at(h, 0)
  const rows = ids.flatMap(id => l.booking(id) ?? []).map(b => ({ id: b.id, owes: b.status !== 'booked' && b.status !== 'in' && l.bill(b).due !== 0 }))
  for (const owes of [true, false]) {
    const mine = rows.filter(r => r.owes === owes)
    if (mine.length) await db.of('bookings').change({ _id: keys(hotelId, mine.map(r => r.id)), owes: !owes }, { $set: { owes } })
  }
}

/** Writes changes. after: the hotel with these changes in it. Throws when a row is not as expected, or does not fit with the others, and then the whole transaction must be given up. */
export async function saveChanges(db: Db, hotelId: Id, changes: readonly Change[], after: HotelState) {
  if (!db.holds(hotelId)) throw new Error('Whoever changes a hotel must hold it, see lock() in db.ts.')
  for (const t of TABLES) {
    const mine = changes.filter(c => c.t === t)
    if (!mine.length) continue
    const fresh = mine.filter(c => !c.was && c.now)
    const old = mine.filter(c => c.was && c.now)
    const gone = mine.filter(c => c.was && !c.now)
    const check = (done: number, wanted: number, what: string) => {
      if (done !== wanted) throw new Error(`${what} ${done} of ${wanted} rows in ${t}`)
    }
    // What goes makes room for what comes.
    if (gone.length) {
      if (t === 'hotel') throw new Error('A hotel cannot be removed like this')
      check(await of(db, t).remove({ _id: keys(hotelId, gone.map(c => c.id)) }), gone.length, 'Removed')
    }
    if (old.length) check(await of(db, t).changeEach(old.map(c => ({ _id: t === 'hotel' ? hotelId : key(hotelId, c.id), set: written(t, c.now!) }))), old.length, 'Changed')
    if (fresh.length) check(await insertRows(db, hotelId, t, fresh.map(c => c.now!)), fresh.length, 'Added')
  }
  await noteDebts(db, hotelId, after, [...new Set(changes.flatMap(c => (c.t === 'bookings' ? [c.id] : c.t === 'lines' ? [(c.now ?? c.was)!.bookingId] : [])))])
  await fits(db, hotelId, changes, after)
}

export async function insertRows<T extends Table>(db: Db, hotelId: Id, t: T, rows: readonly Tables[T][]): Promise<number> {
  if (t === 'hotel') throw new Error('Use insertHotel')
  return of(db, t).add(rows.map(r => ({ _id: key(hotelId, r.id), hotel: hotelId, id: r.id, ...written(t, r), ...(t === 'bookings' && { owes: false }) })))
}

// ---- Rules between rows
//
// MongoDB only looks at one document at a time. So these are checked right after writing, with what stands in the database and not in memory: something can be too old to be in memory.
// It is safe because whoever writes holds the hotel until everything is saved.

/** Where a row names another one. */
const LINKS: { [T in Table]?: Record<string, Exclude<Table, 'hotel'>> } = {
  rooms: { typeId: 'types', cleanedBy: 'staff', cleanerId: 'staff' },
  bookings: { guestId: 'guests', typeId: 'types', leadId: 'bookings' },
  stays: { roomId: 'rooms', bookingId: 'bookings' },
  lines: { bookingId: 'bookings', voids: 'lines', of: 'lines' },
  notes: { bookingId: 'bookings' },
  notices: { roomId: 'rooms' },
  threads: { guestId: 'guests' },
  messages: { threadId: 'threads' },
  rates: { typeId: 'types' },
}
const twice = (all: readonly string[]) => new Set(all).size < all.length

async function fits(db: Db, hotelId: Id, changes: readonly Change[], after: HotelState) {
  const here = { _id: within(hotelId) }
  /** Whether one of these fields is another one now. */
  const moved = (t: Table, ...fields: string[]) => changes.some(c => c.t === t && c.now && (!c.was || fields.some(f => (c.was as unknown as Record<string, unknown>)[f] !== (c.now as unknown as Record<string, unknown>)[f])))
  if (moved('types', 'name') && twice((await db.of('types').find(here, { fields: { name: 1 } })).map(t => t.name.toLowerCase()))) throw new Clash('types_name')
  if (moved('rooms', 'number', 'wing', 'floor', 'side', 'slot', 'retired')) {
    const rooms = await db.of('rooms').find({ ...here, retired: false }, { fields: { number: 1, wing: 1, floor: 1, side: 1, slot: 1 } })
    if (twice(rooms.map(r => r.number.toLowerCase()))) throw new Clash('rooms_number')
    if (twice(rooms.map(r => JSON.stringify([r.wing, r.floor, r.side, r.slot])))) throw new Clash('rooms_place')
  }

  const stays = changes.flatMap(c => (c.t === 'stays' && c.now && c.now.from < c.now.to ? [c.now] : []))
  if (stays.length) {
    const [from, to] = [Math.min(...stays.map(s => s.from)), Math.max(...stays.map(s => s.to))]
    const near = await db.of('stays').find({ hotel: hotelId, roomId: { $in: [...new Set(stays.map(s => s.roomId))] }, to: { $gt: from }, from: { $lt: to } }, { fields: { roomId: 1, from: 1, to: 1 }, sort: { roomId: 1, from: 1 } })
    const until = new Map<Id, number>()
    for (const s of near) {
      // A stay without a night takes no room.
      if (s.from === s.to) continue
      if (s.from < (until.get(s.roomId) ?? -Infinity)) throw new Clash('one_guest_a_night')
      until.set(s.roomId, s.to)
    }
  }

  const missing = new Map<Exclude<Table, 'hotel'>, Set<Id>>()
  const gone = new Map<Table, Id[]>()
  for (const c of changes) {
    if (!c.now) gone.set(c.t, [...(gone.get(c.t) ?? []), c.id])
    else for (const [field, t] of Object.entries(LINKS[c.t] ?? {})) {
      const id = (c.now as unknown as Record<string, Id | null>)[field]
      if (id && !after.get(t, id)) missing.set(t, (missing.get(t) ?? new Set()).add(id))
    }
  }
  for (const [t, ids] of missing) if ((await of(db, t).count({ _id: keys(hotelId, ids) })) < ids.size) throw new Clash(`${t}_missing`)
  if (gone.size)
    for (const [t, links] of Object.entries(LINKS) as [Table, Record<string, Table>][])
      for (const [field, to] of Object.entries(links)) {
        const ids = gone.get(to)
        if (ids && (await of(db, t).count({ hotel: hotelId, [field]: { $in: ids } }, 1))) throw new Clash(`${t}_${field}`)
      }
}

// ---- The record

/** A document can hold 16 MB. Bringing over thousands of bookings at once can come near it, so then it is written small. */
const LARGE = 4_000_000
export function kept(changes: readonly Change[]): Pick<LogDoc, 'changes' | 'packed'> {
  const text = changes.length > 1000 ? JSON.stringify(changes) : ''
  return text.length > LARGE ? { changes: [], packed: new Binary(deflateSync(text)) } : { changes: changes as Change[], packed: null }
}
export const changesOf = ({ changes, packed }: Pick<LogDoc, 'changes' | 'packed'>): Change[] => (packed ? (JSON.parse(inflateSync(packed.buffer).toString()) as Change[]) : changes)

/** What was done in a demo hotel before it opened. All of it belongs to the version it opens with, and the ids keep the order. */
const insertPast = (db: Db, hotelId: Id, version: number, past: readonly Past[]) =>
  db.of('log').add(past.map(p => ({ _id: key(hotelId, p.id), hotel: hotelId, id: p.id, version, at: p.at, byId: p.staffId, by: p.by, via: p.via, asked: p.asked, lines: p.lines, jobs: p.jobs, ...kept(p.changes), undo: p.undo, undoes: null, about: p.about })))

/** Everything of a hotel, in every collection. */
const OF_HOTEL = ['types', 'rooms', 'guests', 'bookings', 'stays', 'lines', 'notes', 'notices', 'threads', 'messages', 'rates', 'log', 'removals', 'chats', 'news'] as const
const OF_PEOPLE = ['accounts', 'sessions', 'browsers', 'invites'] as const

/** Puts a fresh demo hotel in the place of an old one. Its address, the people who are signed in and the open screens stay. Returns its version. The caller holds the hotel. */
export async function replaceDemo(db: Db, { data, past }: { data: HotelData; past: readonly Past[] }, now: number): Promise<number> {
  const hotel = data.hotel[0]!
  const staff = keys(hotel.id, data.staff.map(s => s.id))
  await db.cleaning(async () => {
    for (const name of OF_HOTEL) await db.of(name).remove({ _id: within(hotel.id) })
  })
  // Whoever was added by a visitor goes, with everything that let them in.
  await db.of('staff').remove({ _id: { ...within(hotel.id), $nin: staff.$in } })
  for (const name of OF_PEOPLE) await db.of(name).remove({ staff: { ...within(hotel.id), $nin: staff.$in } })
  const known = new Set((await db.of('staff').find({ _id: within(hotel.id) }, { fields: { id: 1 } })).map(s => s.id))
  await saveRest(db, data, [{ t: 'hotel', id: hotel.id, was: hotel, now: hotel }, ...data.staff.map((s): Change => ({ t: 'staff', id: s.id, was: known.has(s.id) ? s : null, now: s }))])
  const { version } = (await db.of('hotels').changeOne({ _id: hotel.id }, { $inc: { version: 1 }, $set: { madeAt: now, savedAt: now, usedAt: now } }))!
  await insertPast(db, hotel.id, version, past)
  return version
}
/** first: the hotel and its people. Everything else is new. */
const saveRest = (db: Db, data: HotelData, first: readonly Change[]) =>
  saveChanges(db, data.hotel[0]!.id, [...first, ...TABLES.flatMap(t => (t === 'hotel' || t === 'staff' ? [] : data[t].map(row => ({ t, id: row.id, was: null, now: row }) as Change)))], HotelState.from(data, 1))

/** A whole new hotel. past: what was done there before, in the demo. */
export async function insertHotel(db: Db, data: HotelData, now: number, past: readonly Past[] = []) {
  const hotel = data.hotel[0]!
  await db.of('hotels').add([{ _id: hotel.id, id: hotel.id, version: 1, madeAt: now, savedAt: now, usedAt: now, turn: 0, ...written('hotel', hotel) } as Kept['hotels']])
  await db.lock(hotel.id)
  await saveRest(db, data, data.staff.map(s => ({ t: 'staff', id: s.id, was: null, now: s })))
  if (past.length) await insertPast(db, hotel.id, 1, past)
}

/** A demo hotel with everything in it. False: somebody has looked at it since. */
export async function removeDemo(db: Db, hotelId: Id, usedBefore: number): Promise<boolean> {
  if (!(await db.of('hotels').remove({ _id: hotelId, demo: true, usedAt: { $lte: usedBefore } }))) return false
  await db.cleaning(async () => {
    for (const name of [...OF_HOTEL, 'staff'] as const) await db.of(name).remove({ _id: within(hotelId) })
  })
  for (const name of OF_PEOPLE) await db.of(name).remove({ staff: within(hotelId) })
  return true
}

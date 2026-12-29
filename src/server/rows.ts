// Moves rows between PostgreSQL and the program. Field by field the same, only the names differ: fromDay is from_day there.
import 'server-only'
import type { Past } from '@/core/demo-past'
import { searchText, searchWords } from '@/core/find'
import { Look } from '@/core/look'
import { asChanges } from '@/core/pack'
import { HotelState } from '@/core/state'
import { TABLES, type Change, type HotelData, type Id, type Table, type Tables } from '@/core/types'
import type { Sql } from './db'

type Kind = 'text' | 'integer' | 'bigint' | 'boolean' | 'jsonb' | 'integer[]'
type Column = readonly [field: string, column: string, kind: Kind]
const same = (kind: Kind, ...names: string[]): Column[] => names.map(n => [n, n, kind])
const as = (field: string, column: string, kind: Kind): Column => [field, column, kind]

const COLUMNS: { [T in Table]: readonly Column[] } = {
  hotel: [...same('text', 'name', 'timezone', 'currency'), as('checkInFrom', 'check_in_from', 'integer'), as('checkOutBy', 'check_out_by', 'integer'), as('cleanFrom', 'clean_from', 'integer'), as('cleanUntil', 'clean_until', 'integer'), as('dayStarts', 'day_starts', 'integer'), ...same('jsonb', 'building', 'rules', 'facts', 'taxes', 'extras', 'contact'), as('openDay', 'open_day', 'integer'), as('serviceEvery', 'service_every', 'integer'), as('secondLook', 'second_look', 'boolean'), as('clockShift', 'clock_shift', 'bigint'), ...same('boolean', 'demo'), as('nextRef', 'next_ref', 'integer')],
  types: [...same('text', 'name', 'beds'), ...same('integer', 'sleeps', 'price', 'position'), as('cleanMinutes', 'clean_minutes', 'integer')],
  rooms: [...same('text', 'number', 'wing', 'side', 'clean'), ...same('integer', 'floor', 'slot'), as('typeId', 'type_id', 'text'), as('cleanSince', 'clean_since', 'bigint'), as('cleanedBy', 'cleaned_by', 'text'), as('cleanerId', 'cleaner_id', 'text'), as('cleanOrder', 'clean_order', 'integer'), ...same('boolean', 'dnd', 'retired'), as('dndSince', 'dnd_since', 'integer'), ...same('integer', 'since', 'until'), ...same('jsonb', 'earlier')],
  staff: [...same('text', 'name', 'role', 'email'), ...same('boolean', 'active'), as('awayOn', 'away_on', 'integer')],
  guests: [...same('text', 'name', 'email', 'phone'), ...same('boolean', 'forgotten')],
  bookings: [...same('integer', 'ref', 'people', 'eta'), as('guestId', 'guest_id', 'text'), ...same('text', 'status', 'source'), as('typeId', 'type_id', 'text'), as('from', 'from_day', 'integer'), as('to', 'to_day', 'integer'), ...same('integer[]', 'prices'), as('idSeen', 'id_seen', 'boolean'), as('madeAt', 'made_at', 'bigint'), as('inAt', 'in_at', 'bigint'), as('outAt', 'out_at', 'bigint'), as('endedAt', 'ended_at', 'bigint'), as('bookedTo', 'booked_to', 'integer'), as('letOff', 'let_off', 'boolean'), as('waitingSince', 'waiting_since', 'bigint'), as('leaveBy', 'leave_by', 'integer'), ...same('text', 'outside'), as('leadId', 'lead_id', 'text'), as('taxedNights', 'taxed_nights', 'integer'), as('taxFree', 'tax_free', 'text')],
  stays: [as('roomId', 'room_id', 'text'), as('bookingId', 'booking_id', 'text'), as('from', 'from_day', 'integer'), as('to', 'to_day', 'integer'), ...same('text', 'reason')],
  lines: [as('bookingId', 'booking_id', 'text'), ...same('text', 'kind', 'text', 'by', 'voids'), as('of', 'refund', 'text'), ...same('bigint', 'cents', 'at'), ...same('boolean', 'taxed')],
  notes: [as('bookingId', 'booking_id', 'text'), ...same('text', 'text', 'by'), ...same('bigint', 'at')],
  notices: [as('roomId', 'room_id', 'text'), ...same('text', 'kind', 'text', 'by'), ...same('bigint', 'at'), ...same('boolean', 'done')],
  threads: [as('guestId', 'guest_id', 'text'), ...same('text', 'name', 'via'), ...same('boolean', 'open'), ...same('jsonb', 'enquiry'), ...same('bigint', 'at'), ...same('boolean', 'forgotten')],
  messages: [as('threadId', 'thread_id', 'text'), as('from', 'sender', 'text'), ...same('text', 'text', 'by'), ...same('bigint', 'at')],
  rates: [as('typeId', 'type_id', 'text'), ...same('integer', 'day', 'price'), as('minStay', 'min_stay', 'integer')],
}
/** What the program works out from a row when it writes one, so that PostgreSQL can search for it. It is never read back. */
const EXTRA: { [T in Table]?: readonly [column: string, kind: Kind, value: (row: Tables[T]) => unknown] } = {
  guests: ['search', 'text', searchText],
  threads: ['search', 'text', searchText],
}
const nameOf = (t: Table) => (t === 'hotel' ? 'hotels' : t)
const fields = (t: Table, from = '') => ['id', ...COLUMNS[t].map(([f, c]) => (f === c ? c : `${c} as "${f}"`))].map(c => from + c).join(', ')

async function read<T extends Table>(sql: Sql, t: T, where: string, values: readonly unknown[]): Promise<Tables[T][]> {
  return (await sql.query(`select ${fields(t)} from ${nameOf(t)} where ${where}`, values)).rows as unknown as Tables[T][]
}

/** How many days back a hotel is kept in memory. Older stays are read when somebody asks for them. */
export const BACK = 62

/** The hotel as it is now: everything that is open or not paid, and the last two months, also of the money. Call it in a transaction that has locked the hotel, or in a snapshot. */
export async function loadHotel(sql: Sql, hotelId: Id, today: number): Promise<HotelState | null> {
  const [hotel] = await read(sql, 'hotel', 'id = $1', [hotelId])
  if (!hotel) return null
  const version = (await sql.query<{ version: number }>('select version from hotels where id = $1', [hotelId])).rows[0]!.version
  const here = [hotelId]
  const since = [hotelId, today - BACK]
  const at = (today - BACK) * 86_400_000 - hotel.clockShift
  const data: HotelData = {
    hotel: [hotel],
    types: await read(sql, 'types', 'hotel_id = $1', here),
    rooms: await read(sql, 'rooms', 'hotel_id = $1', here),
    staff: await read(sql, 'staff', 'hotel_id = $1', here),
    notices: await read(sql, 'notices', 'hotel_id = $1 and (not done or at >= $2)', [hotelId, at]),
    // An old debt that was paid last week belongs to the money of last week.
    ...(await readBookings(sql, hotelId, `(b.status in ('booked', 'in') or b.to_day >= $2 or b.owes or b.id in (select l.booking_id from lines l where l.hotel_id = $1 and l.at >= $3))`, [today - BACK, at], { since: at })),
    rates: await read(sql, 'rates', 'hotel_id = $1 and day >= $2', since),
  }
  data.stays.push(...(await read(sql, 'stays', 'hotel_id = $1 and booking_id is null and to_day >= $2', since)))
  return HotelState.from(data, version)
}

type Part = Pick<HotelData, 'guests' | 'bookings' | 'stays' | 'lines' | 'notes' | 'threads' | 'messages'>
/** Bookings with everything that belongs to them. where speaks about bookings b and its values begin at $2. */
async function readBookings(sql: Sql, hotelId: Id, where: string, values: readonly unknown[], also: { since?: number; ids?: readonly Id[]; /** Without what was written about them, and to them. */ silent?: boolean } = {}): Promise<Part> {
  const bookings = (await sql.query(`select ${fields('bookings', 'b.')} from bookings b where b.hotel_id = $1 and ${where}`, [hotelId, ...values])).rows as unknown as Tables['bookings'][]
  // Rooms of one party are always there together, also when some of them are long over.
  const [there, parties] = [new Set(bookings.map(b => b.id)), [...new Set(bookings.flatMap(b => b.leadId ?? []))]]
  if (parties.length) bookings.push(...(await read(sql, 'bookings', 'hotel_id = $1 and lead_id = any($2)', [hotelId, parties])).filter(b => !there.has(b.id)))
  // By their ids. PostgreSQL has not counted a hotel that is new, takes it for one row, and would compare every line with every booking.
  const child = <T extends 'stays' | 'lines' | 'notes'>(t: T) => read(sql, t, 'hotel_id = $1 and booking_id = any($2)', [hotelId, bookings.map(b => b.id)])
  const stays = await child('stays')
  const lines = await child('lines')
  const notes = also.silent ? [] : await child('notes')
  const known = [...new Set(bookings.map(b => b.guestId))]
  // Conversations: those with the guests of these bookings, and for the whole hotel also the open and the newer ones.
  const threads = also.silent ? [] : await read(sql, 'threads', 'hotel_id = $1 and (guest_id = any($2) or guest_id = any($3) or id = any($3) or ($4::bigint is not null and (open or at >= $4)))', [hotelId, known, also.ids ?? [], also.since ?? null])
  const guests = await read(sql, 'guests', 'hotel_id = $1 and id = any($2)', [hotelId, [...new Set([...known, ...threads.flatMap(t => t.guestId ?? [])])]])
  const messages = threads.length ? await read(sql, 'messages', 'hotel_id = $1 and thread_id = any($2)', [hotelId, threads.map(t => t.id)]) : []
  return { bookings, stays, lines, notes, threads, guests, messages }
}

/** Everything from any time that belongs to these guests, bookings, conversations or entries on a bill, as rows to add to a hotel in memory. */
export async function loadOlder(sql: Sql, hotelId: Id, ids: readonly Id[]): Promise<Change[]> {
  const part = await readBookings(sql, hotelId, '(b.id = any($2) or b.guest_id = any($2) or b.id in (select l.booking_id from lines l where l.hotel_id = $1 and l.id = any($2)))', [ids], { ids })
  return asChanges(part)
}

/** Who was in which room on these nights, however long ago, and what they paid. between: the same days in milliseconds, with room to spare. Then every payment of these days is there too, whoever it was for. */
export async function loadPeriod(sql: Sql, hotelId: Id, from: number, to: number, between: readonly [number, number] | null): Promise<HotelState | null> {
  const [hotel] = await read(sql, 'hotel', 'id = $1', [hotelId])
  if (!hotel) return null
  const here = [hotelId]
  // Somebody who left early still has a price for the nights after that. Somebody who is still here has been here every night since they came.
  const slept = `b.from_day < $3 and (b.status = 'in' or b.from_day + greatest(cardinality(b.prices), b.to_day - b.from_day) > $2)`
  const part = await readBookings(sql, hotelId, `((${slept}) or b.id in (select l.booking_id from lines l where l.hotel_id = $1 and l.at between $4 and $5))`, [from, to, ...(between ?? [1, 0])], { silent: true })
  const data: HotelData = { hotel: [hotel], types: await read(sql, 'types', 'hotel_id = $1', here), rooms: await read(sql, 'rooms', 'hotel_id = $1', here), staff: await read(sql, 'staff', 'hotel_id = $1', here), ...part, notices: [], rates: [] }
  data.stays.push(...(await read(sql, 'stays', 'hotel_id = $1 and booking_id is null and from_day < $3 and to_day > $2', [hotelId, from, to])))
  return HotelState.from(data, 1)
}

/** Bookings, and conversations with people who never booked, that match what was typed, from any time, the best first and then the newest. The same rule as Look.find(), but a slip of the finger is not forgiven. */
export async function findOlder(sql: Sql, hotelId: Id, text: string, most: number): Promise<Id[]> {
  const { said, name, words, phone, ref } = searchWords(text)
  if (!said) return []
  const look = async (from: string, order: string, numbers: readonly string[]) => {
    const values: unknown[] = [hotelId, most]
    const value = (x: string) => `$${values.push(x)}`
    const has = (x: string) => `position(${value(x)} in x.search) > 0`
    const every = (how: (w: (typeof words)[number]) => string[]) => words.map(w => `(${how(w).join(' or ')})`).join(' and ') || 'false'
    const all = (before: string, after = '') => every(w => w.ways.map(x => has(before + x + after)))
    const inside = () => every(w => [...w.ways.map(has), ...(w.joined ? [`x.search ~ ${value(w.joined.source)}`] : [])])
    const begins = ref && numbers.length ? numbers.map(n => `starts_with(${n}, ${value(ref)})`).join(' or ') : 'false'
    // One letter can be a whole name, but it is also in nearly every other one.
    const hits = said.length < 2 ? [all(' ', ' ')] : [inside(), ...phone.map(has), begins]
    const whole = [name ? `starts_with(x.search, ${value(name)})` : 'false', ...(ref ? numbers.map(n => `${n} = ${value(ref)}`) : [])]
    const best = `case when ${whole.join(' or ')} then 0 when ${all(' ', ' ')} then 1 when (${all(' ')}) or ${begins} then 2 else 3 end`
    return (await sql.query<{ id: Id }>(`select ${from} and (${hits.map(h => `(${h})`).join(' or ')}) order by ${best}, ${order} limit $2`, values)).rows.map(r => r.id)
  }
  // Each booking looks up its one guest. PostgreSQL takes a hotel that it has not counted yet for one row, and in a join it would compare every booking with every guest.
  const bookings = await look('b.id from bookings b cross join lateral (select g.search from guests g where g.hotel_id = $1 and g.id = b.guest_id limit 1) x where b.hotel_id = $1', 'b.from_day desc, b.ref desc', ['b.ref::text', ...(ref.length > 3 ? ["coalesce(split_part(b.outside, ' ', -1), '')"] : [])])
  return [...bookings, ...(await look('x.id from threads x where x.hotel_id = $1 and x.guest_id is null and not x.forgotten', 'x.at desc, x.id', []))]
}

/** Writes down which of these stays are over but not settled, so that they are loaded however long ago they were. */
async function noteDebts(sql: Sql, hotelId: Id, h: HotelState, ids: readonly Id[]) {
  if (!ids.length) return
  const l = Look.at(h, 0)
  const rows = ids.flatMap(id => l.booking(id) ?? []).map(b => ({ id: b.id, owes: b.status !== 'booked' && b.status !== 'in' && l.bill(b).due !== 0 }))
  await sql.query('update bookings b set owes = x.owes from jsonb_to_recordset($2::jsonb) as x(id text, owes boolean) where b.hotel_id = $1 and b.id = x.id and b.owes <> x.owes', [hotelId, JSON.stringify(rows)])
}

/** Writes changes. after: the hotel with these changes in it. Throws when a row is not as expected, and then the whole transaction must be given up. */
export async function saveChanges(sql: Sql, hotelId: Id, changes: readonly Change[], after: HotelState) {
  for (const t of TABLES) {
    const mine = changes.filter(c => c.t === t)
    if (!mine.length) continue
    const fresh = mine.filter(c => !c.was && c.now)
    const old = mine.filter(c => c.was && c.now)
    const gone = mine.filter(c => c.was && !c.now)
    const check = (done: number | null, wanted: number, what: string) => {
      if (done !== wanted) throw new Error(`${what} ${done} of ${wanted} rows in ${t}`)
    }
    if (fresh.length) check(await insertRows(sql, hotelId, t, fresh.map(c => c.now!)), fresh.length, 'Added')
    if (old.length) {
      const set = written(t).map(([c]) => `${c} = x.${c}`).join(', ')
      const where = t === 'hotel' ? 'r.id = $1 and x.id = r.id' : 'r.hotel_id = $1 and r.id = x.id'
      check((await sql.query(`update ${nameOf(t)} r set ${set} from ${incoming(t)} where ${where}`, [hotelId, pack(t, old.map(c => c.now!))])).rowCount, old.length, 'Changed')
    }
    if (gone.length) {
      if (t === 'hotel') throw new Error('A hotel cannot be removed like this')
      check((await sql.query(`delete from ${nameOf(t)} where hotel_id = $1 and id = any($2)`, [hotelId, gone.map(c => c.id)])).rowCount, gone.length, 'Removed')
    }
  }
  await noteDebts(sql, hotelId, after, [...new Set(changes.flatMap(c => (c.t === 'bookings' ? [c.id] : c.t === 'lines' ? [(c.now ?? c.was)!.bookingId] : [])))])
}

type Write = readonly [column: string, kind: Kind, value: (row: Tables[Table]) => unknown]
const written = (t: Table): Write[] => [...COLUMNS[t].map(([f, c, k]): Write => [c, k, r => (r as unknown as Record<string, unknown>)[f]]), ...(EXTRA[t] ? [EXTRA[t] as unknown as Write] : [])]
const incoming = (t: Table) => `jsonb_to_recordset($2::jsonb) as x(id text, ${written(t).map(([c, k]) => `${c} ${k}`).join(', ')})`
const pack = (t: Table, rows: readonly Tables[Table][]) => {
  const all = written(t)
  return JSON.stringify(rows.map(r => Object.fromEntries([['id', r.id], ...all.map(([c, , value]) => [c, value(r)])])))
}

export async function insertRows<T extends Table>(sql: Sql, hotelId: Id, t: T, rows: readonly Tables[T][]): Promise<number> {
  if (t === 'hotel') throw new Error('Use insertHotel')
  const names = written(t).map(([c]) => c).join(', ')
  return (await sql.query(`insert into ${nameOf(t)} (hotel_id, id, ${names}) select $1, id, ${names} from ${incoming(t)}`, [hotelId, pack(t, rows)])).rowCount ?? 0
}

/** What was done in a demo hotel before it opened. All of it belongs to the version it opens with, and the ids keep the order. */
async function insertPast(sql: Sql, hotelId: Id, version: number, past: readonly Past[]) {
  const rows = past.map(p => ({ id: p.id, at: p.at, staff_id: p.staffId, by: p.by, via: p.via, asked: p.asked, lines: p.lines, jobs: p.jobs, changes: p.changes, undo: p.undo, about: p.about }))
  await sql.query(
    `insert into log (hotel_id, version, id, at, staff_id, by, via, asked, lines, jobs, changes, undo, about) select $1, $2, id, at, staff_id, by, via, asked, lines, jobs, changes, undo, about
     from jsonb_to_recordset($3::jsonb) as x(id text, at bigint, staff_id text, by text, via text, asked text, lines text[], jobs text[], changes jsonb, undo text, about text[])`,
    [hotelId, version, JSON.stringify(rows)],
  )
}

/** Puts a fresh demo hotel in the place of an old one. Its address, the people who are signed in and the open screens stay. Returns its version. */
export async function replaceDemo(sql: Sql, { data, past }: { data: HotelData; past: readonly Past[] }, now: number): Promise<number> {
  const hotel = data.hotel[0]!
  const here = [hotel.id]
  await sql.query(`set local guest_ai.cleaning = 'on'`)
  for (const t of ['removals', 'log', 'messages', 'threads', 'notes', 'notices', 'lines', 'stays', 'bookings', 'guests', 'rates', 'rooms', 'types']) await sql.query(`delete from ${t} where hotel_id = $1`, here)
  await sql.query('delete from staff where hotel_id = $1 and not id = any($2)', [hotel.id, data.staff.map(s => s.id)])
  await sql.query(`set local guest_ai.cleaning = 'off'`)
  const known = new Set((await sql.query<{ id: Id }>('select id from staff where hotel_id = $1', here)).rows.map(r => r.id))
  await saveChanges(sql, hotel.id, [{ t: 'hotel', id: hotel.id, was: hotel, now: hotel }, ...data.staff.map((s): Change => ({ t: 'staff', id: s.id, was: known.has(s.id) ? s : null, now: s }))], HotelState.from(data, 1))
  for (const t of TABLES) if (t !== 'hotel' && t !== 'staff' && data[t].length) await insertRows(sql, hotel.id, t, data[t])
  await noteDebts(sql, hotel.id, HotelState.from(data, 1), data.bookings.map(b => b.id))
  const { version } = (await sql.query<{ version: number }>('update hotels set version = version + 1, made_at = $2, saved_at = $2, used_at = $2 where id = $1 returning version', [hotel.id, now])).rows[0]!
  await insertPast(sql, hotel.id, version, past)
  return version
}

/** A whole new hotel. past: what was done there before, in the demo. */
export async function insertHotel(sql: Sql, data: HotelData, now: number, past: readonly Past[] = []) {
  const hotel = data.hotel[0]!
  const names = written('hotel').map(([c]) => c).join(', ')
  await sql.query(`insert into hotels (id, version, made_at, saved_at, used_at, ${names}) select id, 1, $1, $1, $1, ${names} from ${incoming('hotel')}`, [now, pack('hotel', [hotel])])
  for (const t of TABLES) if (t !== 'hotel' && data[t].length) await insertRows(sql, hotel.id, t, data[t])
  await noteDebts(sql, hotel.id, HotelState.from(data, 1), data.bookings.map(b => b.id))
  if (past.length) await insertPast(sql, hotel.id, 1, past)
}

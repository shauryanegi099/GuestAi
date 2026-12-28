// What is long ago: old debts, old guests, people who left, and personal details that have to disappear.
import { describe, expect, it } from 'vitest'
import { searchText, searchWords } from '@/core/find'
import { GET as nights } from '@/app/api/nights/route'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { unpack } from '@/core/pack'
import { run, sentences } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { Actor, Room, RoomType } from '@/core/types'
import { joined } from '@/hotel/parts/past'
import { makeInvite, signIn, whoCanSignIn } from '@/server/accounts'
import { query, snapshot, tx } from '@/server/db'
import { openDemo } from '@/server/demo'
import { act, readHotel, readLog, undoEntry, type Answer } from '@/server/hotel'
import { join as joinWith } from '@/server/register'
import { nightsFor } from '@/server/read'
import { findOlder, loadHotel, loadOlder } from '@/server/rows'
import { differ, inspect } from '../core/kit'
import { dice } from '../core/play'
import { ownDatabase, whoHas } from './database'
import { Visitor } from './visitor'

ownDatabase()
const LENA: Actor = { id: 'lena', name: 'Lena Ortiz', role: 'manager' }
let n = 0
const seed = () => `past${Date.now().toString(36)}${++n}`
const demo = async () => (await whoHas(await openDemo()))!.hotelId
const hotel = async (id: string) => (await readHotel(id))!
/** Does it as a browser that knows everything. */
async function send(id: string, steps: Step[], ids: string[] = []): Promise<Answer> {
  const h = await hotel(id)
  const more = ids.length ? (await snapshot(sql => loadOlder(sql, id, ids))).filter(c => !h.get(c.t, c.id)) : []
  const s = seed()
  const o = run(h.with(more), steps, { now: Date.now(), by: LENA, seed: s })
  if (!o.ok) throw new Error(`Refused here: ${o.error}`)
  return act(id, LENA, { seed: s, steps, via: 'hand', expect: sentences(o.done) })
}
const good = (a: Answer) => {
  if (!a.ok) throw new Error(`Refused: ${a.error} ${a.ask?.join(' | ') ?? ''}`)
  return a.saved.at(-1)!
}
/** Moves a booking and its bill into the past, as if the time had gone by. */
async function longAgo(id: string, booking: string, days: number) {
  await tx(async sql => {
    await sql.query(`set local guest_ai.cleaning = 'on'`)
    await sql.query('update lines set at = at - $3::bigint * 86400000 where hotel_id = $1 and booking_id = $2', [id, booking, days])
  })
  await query('update stays set from_day = from_day - $3, to_day = to_day - $3 where hotel_id = $1 and booking_id = $2', [id, booking, days])
  await query('update bookings set from_day = from_day - $3, to_day = to_day - $3 where hotel_id = $1 and id = $2', [id, booking, days])
  await query('update hotels set version = version + 1 where id = $1', [id])
}
const truth = async (id: string) => snapshot(async sql => (await loadHotel(sql, id, Look.at(await hotel(id), Date.now()).today))!)
const leftBooking = (h: HotelState) => h.all('bookings').find(b => b.status === 'out' && Look.at(h, Date.now()).bill(b).due === 0 && Look.at(h, Date.now()).bill(b).paid > 9000)!

describe('an old debt', () => {
  it('is there until it is paid, however long ago the stay was', async () => {
    const id = await demo()
    const old = leftBooking(await hotel(id))
    good(await send(id, [step('charge', { booking: old.id, text: 'Broken lamp', cents: 4500 })]))
    await longAgo(id, old.id, 500)
    const l = Look.at(await hotel(id), Date.now())
    expect(l.unsettled().find(u => u.booking.id === old.id)?.due).toBe(4500)
    good(await send(id, [step('pay', { booking: old.id, cents: 4500, how: 'bank' })]))
    expect(Look.at(await hotel(id), Date.now()).unsettled().some(u => u.booking.id === old.id)).toBe(false)
    // Read from nothing, it is no longer among what is still open. It is at hand all the same, because its money came today.
    expect((await query('select owes from bookings where hotel_id = $1 and id = $2', [id, old.id])).rows).toEqual([{ owes: false }])
    expect(Look.at(await truth(id), Date.now()).unsettled().some(u => u.booking.id === old.id)).toBe(false)
    expect((await truth(id)).by('lines', 'booking', old.id).some(x => x.kind === 'payment' && x.cents === -4500)).toBe(true)
    // Taking the payment back brings it back too.
    const paid = (await readLog({ query }, id))[0]!
    good(await undoEntry(id, LENA, seed(), paid.id))
    expect(Look.at(await truth(id), Date.now()).unsettled().find(u => u.booking.id === old.id)?.due).toBe(4500)
  })
  it('of the demo hotel is known from the start', async () => {
    const id = await demo()
    const l = Look.at(await hotel(id), Date.now())
    const owing = (await query<{ id: string }>('select id from bookings where hotel_id = $1 and owes order by id', [id])).rows.map(r => r.id)
    expect(owing).toEqual(l.unsettled().map(u => u.booking.id).sort())
  })
})

describe('something from long ago', () => {
  it('can still be taken back, when nothing speaks against it', async () => {
    const id = await demo()
    const old = leftBooking(await hotel(id))
    const { entries } = good(await send(id, [step('note', { booking: old.id, text: 'Left an umbrella' })]))
    await longAgo(id, old.id, 200)
    const before = await hotel(id)
    expect(before.get('bookings', old.id)).toBeUndefined()
    const saved = good(await undoEntry(id, LENA, seed(), entries[0]!.id))
    expect(saved.more!.some(c => c.t === 'bookings' && c.id === old.id)).toBe(true)
    // A browser that did not know the stay ends up with exactly what the server has.
    expect(differ(before.with([...saved.more!, ...saved.changes], saved.version), await hotel(id))).toEqual([])
    expect((await query('select 1 from notes where hotel_id = $1 and booking_id = $2 and text like $3', [id, old.id, '%umbrella%'])).rows).toEqual([])
  })

  it('is found by the same rule as what is recent', async () => {
    const id = await demo()
    for (const [name, email, phone] of [['Zoë Änderung', 'zoe@example.com', '+49 (30) 1234-567'], ['Seán O’Brien', '', ''], ['Łukasz Żółć', 'l.z@example.pl', '0048 22 555 01 77'], ['Anna-Lena Groß', '', '']] as const) good(await send(id, [step('newBooking', { name, email, phone, type: 'king', from: Look.at(await hotel(id), Date.now()).today + 40, to: Look.at(await hotel(id), Date.now()).today + 41, people: 1 })]))
    good(await send(id, [step('thread', { thread: (await hotel(id)).all('threads').find(t => t.guestId === null && t.open)!.id, open: false })]))
    const h = await hotel(id)
    const l = Look.at(h, Date.now())
    const d = dice(7)
    const texts = [...h.all('guests').flatMap(g => [g.name, g.email, g.phone]), ...h.all('threads').map(t => t.name), ...h.all('bookings').map(b => String(b.ref))].filter(Boolean)
    const piece = (t: string) => {
      const from = d.int(0, Math.max(0, t.length - 3))
      return t.slice(from, from + d.int(2, 9))
    }
    const all = ['zoe', 'aenderung', 'AENDERUNG zo', 'obrien', "o'brien", 'lukasz zolc', 'gross', 'anna lena', '030 1234', '+48 22 555', '#48', '%', '_', "'; drop table bookings; --", '\\', ...Array.from({ length: 300 }, () => piece(d.one(texts)))]
    let hits = 0
    for (const text of all) {
      if (text.trim().length < 2) continue
      const found = new Set(await snapshot(sql => findOlder(sql, id, text, 5000)))
      const here = l.find(text, 5000)
      hits += found.size
      // Here a slip of the finger is forgiven when nobody has it as a word of their name. There it is not. After a slip a word is missing.
      const { words } = searchWords(text)
      const slip = (id: string) => !words.every(w => w.ways.some(x => searchText(h.get('threads', id) ?? l.guest(l.booking(id)!)).includes(x)))
      const wanted = [...here.bookings, ...here.threads].map(x => x.id).filter(x => found.has(x) || !slip(x))
      expect([...found].sort(), JSON.stringify(text)).toEqual(wanted.sort())
    }
    expect(hits).toBeGreaterThan(500)
  })
})

describe('personal details that have to go', () => {
  it('are gone from everywhere, and everything else stays', async () => {
    const id = await demo()
    const today = Look.at(await hotel(id), Date.now()).today
    const free = (h: HotelState) => {
      const l = Look.at(h, Date.now())
      return l.rooms.find(r => l.isReady(r) && l.stateOf(r) === 'available' && !l.conflict(r.id, today, today + 1))!
    }
    // A guest with a stay last year, who comes again, gets another name on the way, writes, and leaves.
    const first = good(await send(id, [step('newBooking', { name: 'Quentin Zebra', email: 'quentin@zebra.example', phone: '+1 906 555 7788', type: free(await hotel(id)).typeId, from: today, to: today + 1, people: 1, room: free(await hotel(id)).id, note: 'Quentin is afraid of heights' })]))
    const one = first.changes.find(c => c.t === 'bookings')!.id
    const guest = first.changes.find(c => c.t === 'guests')!.id
    const live = [step('seeId', { booking: one, seen: true }), step('checkIn', { booking: one }), step('message', { booking: one, text: 'Dear Quentin, welcome' }), step('editGuest', { guest, name: 'Quentin Zebrastein' })]
    for (const s of live) good(await send(id, [s]))
    const due = Look.at(await hotel(id), Date.now()).bill((await hotel(id)).get('bookings', one)!).due
    good(await send(id, [step('pay', { booking: one, cents: due, how: 'card' }), step('checkOut', { booking: one })]))
    const r = free(await hotel(id))
    good(await send(id, [step('newBooking', { guest, name: 'Quentin Zebrastein', type: r.typeId, from: today, to: today + 1, people: 1, room: r.id })]))
    const two = (await hotel(id)).by('bookings', 'guest', guest).find(b => b.id !== one)!.id
    good(await send(id, [step('note', { booking: two, text: 'Quentin likes tea' }), step('cancel', { booking: two })]))
    await longAgo(id, one, 300)
    const other = (await hotel(id)).all('bookings').find(b => b.status === 'in')!
    good(await send(id, [step('note', { booking: other.id, text: 'Asked for a taxi' })]))
    const texts = async () => (await Promise.all(['guests', 'bookings', 'notes', 'threads', 'messages', 'lines', 'notices', 'log'].map(async t => (await query<{ row: string }>(`select t::text as row from ${t} t where hotel_id = $1`, [id])).rows.map(x => x.row).join('\n')))).join('\n')
    const secret = /quentin|zebra|906 555 7788|9065557788|afraid of heights|likes tea/i
    expect(await texts()).toMatch(secret)
    const lines = (await query('select count(*) as n from lines where hotel_id = $1', [id])).rows[0]!
    const entries = (await readLog({ query }, id, { most: 500 })).length

    const gone = good(await send(id, [step('forget', { guest })], [guest]))
    expect(JSON.stringify(gone)).not.toMatch(secret)
    expect(await texts()).not.toMatch(secret)
    // The money, the nights and the record are still there, only without a name.
    expect((await query('select count(*) as n from lines where hotel_id = $1', [id])).rows[0]).toEqual(lines)
    const record = await readLog({ query }, id, { most: 500 })
    expect(record).toHaveLength(entries + 1)
    const said = record.flatMap(e => e.lines)
    const slept = (await query<{ room: string }>('select room_id as room from stays where hotel_id = $1 and booking_id = $2', [id, one])).rows[0]!.room
    expect(said).toContain(`Checked in Former guest to ${(await hotel(id)).get('rooms', slept)!.number}`)
    expect(said).toContain(`Added a note to ${Look.at(await hotel(id), Date.now()).name(other)}`)
    expect(await query('select text from messages m join threads t on t.hotel_id = m.hotel_id and t.id = m.thread_id where m.hotel_id = $1 and t.guest_id = $2', [id, guest]).then(x => x.rows)).toEqual([{ text: 'Removed' }])
    expect(inspect(await hotel(id), Date.now())).toBe('')
    const fresh = await truth(id)
    for (const g of fresh.all('guests')) expect(g.name).not.toMatch(secret)
    // Nobody can be brought back out of the record.
    for (const e of record.filter(e => e.undo === 'yes' && e.lines.some(x => x.includes('Former guest')))) await undoEntry(id, LENA, seed(), e.id)
    expect(await texts()).not.toMatch(secret)
    expect(inspect(await hotel(id), Date.now())).toBe('')
  })
  it('cannot be changed in any other way', async () => {
    const id = await demo()
    good(await send(id, [step('message', { booking: (await hotel(id)).all('bookings').find(b => b.status === 'in')!.id, text: 'Hello' })]))
    for (const q of [`update messages set text = 'x' where hotel_id = $1`, 'delete from messages where hotel_id = $1', 'update lines set cents = 1 where hotel_id = $1', 'delete from lines where hotel_id = $1', `update log set asked = 'x' where hotel_id = $1`, 'delete from log where hotel_id = $1']) await expect(query(q, [id]), q).rejects.toThrow('can never be changed or removed')
  })
})

describe('a colleague who leaves', () => {
  const join = async (id: string, staff: string, email: string) => {
    const x = await joinWith(await tx(sql => makeInvite(sql, id, staff, 'lena')), email, 'mop and bucket 9')
    if (!x.ok) throw new Error(x.error)
    return x.keys.token
  }
  it('is signed out, and can sign in again when they come back', async () => {
    const id = await demo()
    const token = await join(id, 'joel', 'joel@example.com')
    expect(await whoCanSignIn(id)).toEqual({ can: ['joel'], invited: [], code: [] })
    const left = good(await send(id, [step('setStaff', { staff: 'joel', active: false })])).entries[0]!
    expect(await whoHas(token)).toBeNull()
    expect(await signIn('joel@example.com', 'mop and bucket 9')).toBeNull()
    good(await undoEntry(id, LENA, seed(), left.id))
    // The old session stays closed.
    expect(await whoHas(token)).toBeNull()
    expect(await signIn('joel@example.com', 'mop and bucket 9')).not.toBeNull()
  })
  it('gives their address free for somebody who needs it', async () => {
    const [id, other] = [await demo(), await demo()]
    await join(id, 'amira', 'amira@example.com')
    await expect(join(other, 'amira', 'Amira@example.com')).rejects.toThrow('Somebody already signs in with that email address.')
    good(await send(id, [step('setStaff', { staff: 'amira', active: false })]))
    const token = await join(other, 'amira', 'amira@example.com')
    expect(await whoHas(token)).toMatchObject({ hotelId: other })
    good(await send(id, [step('setStaff', { staff: 'amira', active: true })]))
    expect(await whoCanSignIn(id)).toEqual({ can: [], invited: [], code: [] })
    expect(await whoHas((await signIn('amira@example.com', 'mop and bucket 9'))!.token)).toMatchObject({ hotelId: other })
  })
})

describe('nights from long ago', () => {
  it('come month by month, whole and exactly as they were, but only for the desk', async () => {
    const lena = await Visitor.toDemo()
    const me = (await lena.me())!
    const before = Look.at(await hotel(me.hotelId), Date.now())
    const gone = before.h.all('bookings').filter(b => b.status === 'out' && before.bill(b).due === 0).slice(0, 12)
    for (const b of gone) await longAgo(me.hotelId, b.id, 200)
    const from = before.today - 270
    const get = async (a: number, b: number) => lena.get<{ rows: string }>(nights, `/api/nights?from=${a}&to=${b}`)
    const months = await Promise.all([0, 31, 62, 93].map(async n => unpack((await get(from + n, from + n + 31)).rows)))
    const live = await lena.look()
    expect(gone.some(b => live.booking(b.id))).toBe(false)
    const now = Look.at(joined(live.h, months), Date.now())
    for (const b of gone) {
      const then = now.booking(b.id)!
      expect([now.name(then), then.from, now.roomOf(then)?.number, now.bill(then).charged]).toEqual([before.name(b), b.from - 200, before.roomOf(b)?.number, before.bill(b).charged])
    }
    // Nothing is sent twice, and nothing that was written about somebody.
    expect(months[0]!.hotel.length + months[0]!.rooms.length + months[0]!.notes.length + months[0]!.messages.length).toBe(0)
    expect((await lena.ask(nights, `/api/nights?from=${from}&to=${from + 32}`)).status).toBe(400)
    expect(await nightsFor({ ...me, role: 'cleaner' }, from, from + 30)).toBeNull()
  })
})

it('two room types can trade names, and two rooms their numbers, in one go', async () => {
  const id = await demo()
  const h = await hotel(id)
  const [a, b] = h.all('types') as unknown as [RoomType, RoomType]
  const [r, q] = h.all('rooms') as unknown as [Room, Room]
  good(await send(id, [step('setType', { type: a.id, name: 'In between' }), step('setType', { type: b.id, name: a.name }), step('setType', { type: a.id, name: b.name })]))
  good(await send(id, [step('setRoom', { room: r.id, number: '999' }), step('setRoom', { room: q.id, number: r.number }), step('setRoom', { room: r.id, number: q.number })]))
  const now = await truth(id)
  expect([now.get('types', a.id)!.name, now.get('types', b.id)!.name, now.get('rooms', r.id)!.number, now.get('rooms', q.id)!.number]).toEqual([b.name, a.name, q.number, r.number])
  expect(differ(now, await hotel(id))).toEqual([])
})

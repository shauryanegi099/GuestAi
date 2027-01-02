import { describe, expect, it } from 'vitest'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run, sentences } from '@/core/run'
import { HotelState } from '@/core/state'
import type { Actor, Change, Stay } from '@/core/types'
import { attempt, endSession, hashPassword, invited, makeInvite, setAccount, signIn, startSession } from '@/server/accounts'
import { Clash, db, key, raw, snapshot, tx } from '@/server/db'
import { openDemo, sweepDemos } from '@/server/demo'
import { act, readHotel, readLog, savedSince, undoEntry, type Answer } from '@/server/hotel'
import { answerFor } from '@/server/read'
import { join } from '@/server/register'
import { loadHotel, loadOlder, saveChanges } from '@/server/rows'
import { differ, inspect } from '../core/kit'
import { moveBack, ownDatabase, setHotel, whoHas } from './database'
import { everything } from './visitor'

ownDatabase()

const LENA: Actor = { id: 'lena', name: 'Lena Ortiz', role: 'manager' }
const AMIRA: Actor = { id: 'amira', name: 'Amira', role: 'cleaner' }
let n = 0
const seed = () => `seed-${Date.now().toString(36)}-${++n}`

async function demo() {
  const me = (await whoHas(await openDemo()))!
  return { id: me.hotelId, me }
}
/** What a browser does: run it here first, then send it with the sentences the person saw. */
async function send(id: string, steps: Step[], { by = LENA, via = 'hand' as 'hand' | 'ai', from, yes, s = seed() }: { by?: Actor; via?: 'hand' | 'ai'; from?: HotelState; yes?: boolean; s?: string } = {}): Promise<Answer> {
  const h = from ?? (await readHotel(id))!
  const o = run(h, steps, { now: Date.now(), by, seed: s, via })
  return act(id, by, { seed: s, steps, via, yes, expect: o.ok ? sentences(o.done) : [] })
}
const good = (a: Answer) => {
  if (!a.ok) throw new Error(`Refused: ${a.error} ${a.ask?.join(' | ') ?? ''}`)
  return a.saved
}
/** The database read from nothing, to compare with what the server keeps in memory. */
const truth = async (id: string) => snapshot(async db => (await loadHotel(db, id, Look.at((await readHotel(id))!, Date.now()).today))!)
const find = (h: HotelState, name: string) => h.all('bookings').find(b => h.get('guests', b.guestId)!.name === name && b.status !== 'out')!.id

describe('a hotel in the database', () => {
  it('comes back exactly as it was written', async () => {
    const { id, me } = await demo()
    expect(me).toMatchObject({ id: 'lena', name: 'Lena Ortiz', role: 'manager', demo: true })
    const h = (await readHotel(id))!
    expect(inspect(h, Date.now())).toBe('')
    expect(h.all('rooms')).toHaveLength(56)
    expect(h.hotel.building.wings).toHaveLength(7)
    expect(differ(await truth(id), h)).toEqual([])
  })

  it('keeps what was done, and gives it to everybody in order', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const [saved] = good(await send(id, [step('seeId', { booking: find(h, 'Priya Nair'), seen: true }), step('note', { booking: find(h, 'Priya Nair'), text: 'Vegetarian' })]))
    expect(saved!.version).toBe(2)
    expect(saved!.entries[0]!.lines).toEqual(['Saw the ID of Priya Nair', 'Added a note to Priya Nair'])
    const after = (await readHotel(id))!
    expect(after.version).toBe(2)
    expect(differ(h.with(saved!.changes, 2), after)).toEqual([])
    expect(differ(await truth(id), after)).toEqual([])
    expect(await savedSince(db, id, 1)).toEqual([saved])
    // Below it stands what was done in the demo before it opened.
    expect((await readLog(db, id)).filter(e => e.version > 1)).toEqual(saved!.entries)
    expect(saved!.entries[0]).toMatchObject({ byId: 'lena', about: expect.arrayContaining([find(h, 'Priya Nair')]) })
  })

  it('opens guests who were saved before anybody could say where they live', async () => {
    const { id } = await demo()
    await raw('guests').updateMany({ hotel: id } as never, { $unset: { home: '' } } as never)
    const h = await truth(id)
    const elena = h.get('bookings', find(h, 'Elena Ruiz'))!.guestId
    expect([...new Set(h.all('guests').map(g => g.home))]).toEqual([''])
    // Both kinds of changes reach the old document.
    good(await send(id, [step('editGuest', { guest: elena, phone: '+1 207 555 0188' })]))
    good(await send(id, [step('editGuest', { guest: elena, home: 'Vermont' })]))
    expect((await truth(id)).get('guests', elena)).toMatchObject({ home: 'US-VT', phone: '+1 207 555 0188' })
  })

  it('does the same request only once', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const steps = [step('charge', { booking: find(h, 'Elena Ruiz'), text: 'Minibar', cents: 900 })]
    const s = seed()
    const all = await Promise.all(Array.from({ length: 6 }, () => send(id, steps, { from: h, s })))
    for (const a of all) expect(good(a)[0]!.version).toBe(2)
    expect((await truth(id)).all('lines').filter(l => l.text === 'Minibar' && l.cents === 900 && l.id.startsWith(s))).toHaveLength(1)
  })

  it('of twenty people who want the last room, one gets it', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const l = Look.at(h, Date.now())
    const r = l.rooms.find(r => l.stateOf(r) === 'available' && !l.conflict(r.id, l.today, l.today + 1))!
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => send(id, [step('newBooking', { name: `Guest ${'ABCDEFGHIJKLMNOPQRST'[i]}`, type: r.typeId, from: l.today, to: l.today + 1, people: 1, room: r.id })], { from: h })))
    expect(all.filter(a => a.ok)).toHaveLength(1)
    for (const a of all) if (!a.ok) expect(a.error).toMatch(/^\S+ is taken by Guest [A-T] from /)
    const after = (await readHotel(id))!
    expect(after.version).toBe(2)
    expect(inspect(after, Date.now())).toBe('')
  })

  it('asks again when the hotel changed after the person looked', async () => {
    const { id } = await demo()
    const old = (await readHotel(id))!
    const elena = find(old, 'Elena Ruiz')
    const l = Look.at(old, Date.now())
    good(await send(id, [step('moveGuest', { booking: elena, room: l.roomsFor(l.booking(elena)!)[0]!.id })]))
    // Somebody still looking at the old hotel moves her too: from another room than they think.
    const other = l.roomsFor(l.booking(elena)!)[1]!.id
    const a = await send(id, [step('moveGuest', { booking: elena, room: other })], { from: old })
    expect(a.ok).toBe(false)
    if (!a.ok) {
      expect(a.ask).toHaveLength(1)
      expect(a.ask![0]).toMatch(/^Move Elena Ruiz from (?!109)/)
    }
  })

  it('nothing is saved that does not fit with what is in the database, whatever the program believes', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const s = h.all('stays').find(s => s.bookingId && s.to - s.from > 1)!
    /** Saves it as a program would that does not know what is in the way. */
    const save = (...changes: Change[]) => tx(async db => {
      await db.lock(id)
      await saveChanges(db, id, changes, h.with(changes))
    }).then(() => 'saved', (e: unknown) => (e instanceof Clash ? e.rule : e))
    const stay = (more: Partial<Stay>): Change => ({ t: 'stays', id: more.id ?? 'x', was: null, now: { id: 'x', roomId: s.roomId, bookingId: null, from: s.from, to: s.from + 1, reason: 'New carpet', ...more } })
    expect(await save(stay({}))).toBe('one_guest_a_night')
    expect(await save(stay({ from: s.from - 400, to: s.to + 400 }))).toBe('one_guest_a_night')
    expect(await save(stay({ from: s.to + 900, to: s.to + 903 }), stay({ id: 'y', from: s.to + 902, to: s.to + 904 }))).toBe('one_guest_a_night')
    // A stay without a night takes no room, and the day they leave is free for the next guest.
    expect(await save(stay({ to: s.from }))).toBe('saved')
    expect(await save(stay({ id: 'y', from: s.to + 900, to: s.to + 903 }), stay({ id: 'z', from: s.to + 903, to: s.to + 904 }))).toBe('saved')

    const room = h.get('rooms', s.roomId)!
    const other = h.all('rooms').find(r => r.id !== room.id && !r.retired)!
    const type = h.all('types')[0]!
    expect(await save({ t: 'rooms', id: other.id, was: other, now: { ...other, number: room.number } })).toBe('rooms_number')
    expect(await save({ t: 'rooms', id: other.id, was: other, now: { ...other, wing: room.wing, floor: room.floor, side: room.side, slot: room.slot } })).toBe('rooms_place')
    expect(await save({ t: 'types', id: 'new', was: null, now: { ...type, id: 'new', name: type.name.toUpperCase() } })).toBe('types_name')
    // Everything that is named must be there, and nothing goes that is still named somewhere.
    expect(await save(stay({ id: 'w', roomId: 'nowhere', from: 0, to: 1 }))).toBe('rooms_missing')
    expect(await save({ t: 'notes', id: 'n', was: null, now: { id: 'n', bookingId: 'nobody', text: 'x', at: 1, by: 'x' } })).toBe('bookings_missing')
    expect(await save({ t: 'rooms', id: room.id, was: room, now: null })).toMatch(/_(roomId|cleanerId)$/)
    // Without holding the hotel nothing at all.
    await expect(tx(db => saveChanges(db, id, [stay({ from: 0, to: 1 })], h))).rejects.toThrow('must hold it')
    // Somebody else has removed it already.
    expect(await save({ t: 'notes', id: 'gone', was: { id: 'gone', bookingId: s.bookingId!, text: 'x', at: 1, by: 'x' }, now: null })).toMatchObject({ message: 'Removed 0 of 1 rows in notes' })
  })

  it('takes things back', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const mei = find(h, 'Mei Tanaka')
    const [a] = good(await send(id, [step('cancel', { booking: mei })]))
    const cancelled = (await readHotel(id))!
    expect(cancelled.get('bookings', mei)!.status).toBe('cancelled')
    const [u] = good(await undoEntry(id, LENA, seed(), a!.entries[0]!.id))
    expect(u!.entries[0]).toMatchObject({ undo: 'undo', undoes: a!.entries[0]!.id })
    const back = (await readHotel(id))!
    expect(differ(back, h, ['lines'])).toEqual([])
    expect(differ(await truth(id), back)).toEqual([])
    expect(await undoEntry(id, LENA, seed(), a!.entries[0]!.id)).toEqual({ ok: false, error: 'That is already undone.' })
    expect(await undoEntry(id, LENA, seed(), u!.entries[0]!.id)).toMatchObject({ ok: false })
    expect((await readLog(db, id)).filter(e => e.version > 1).map(e => e.undo)).toEqual(['undo', 'undone'])
  })

  it('says exactly what has to be taken back first, and when nobody can take it back any more', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const elena = h.get('bookings', find(h, 'Elena Ruiz'))!
    const email = async (email: string) => good(await send(id, [step('editGuest', { guest: elena.guestId, email })]))[0]!.entries[0]!
    const [first, second] = [await email('one@example.com'), await email('two@example.com')]
    good(await send(id, [step('note', { booking: elena.id, text: 'Likes tea' })]))
    const no = await undoEntry(id, LENA, seed(), first.id)
    expect(no).toMatchObject({ ok: false, error: 'Something else changed since then. Undo the newer change first.', newer: { id: second.id, lines: second.lines, undo: 'yes' } })
    expect((no as { newer: object }).newer).not.toHaveProperty('changes')
    good(await undoEntry(id, LENA, seed(), second.id))
    good(await undoEntry(id, LENA, seed(), first.id))
    expect((await readHotel(id))!.get('guests', elena.guestId)!.email).toBe(h.get('guests', elena.guestId)!.email)
    // Somebody has written to the guest since then. Nobody can take that back, so this stays too.
    const thread = h.all('threads').find(t => t.open && t.guestId && h.by('bookings', 'guest', t.guestId).some(b => b.status === 'in' || b.status === 'booked'))!
    const [done] = good(await send(id, [step('thread', { thread: thread.id, open: false })]))
    const [again] = good(await send(id, [step('thread', { thread: thread.id, open: true })]))
    good(await send(id, [step('message', { thread: thread.id, text: 'Your room is ready.' })]))
    const stuck = await undoEntry(id, LENA, seed(), again!.entries[0]!.id)
    expect(stuck).toMatchObject({ ok: false, error: 'Something else changed since then, so this cannot be taken back any more. Change it by hand instead.' })
    expect((stuck as { newer?: object }).newer).toBeUndefined()
    expect(done!.entries[0]!.undo).toBe('yes')
    // Housekeeping never reads what it could not have done itself.
    const me = { id: 'amira', name: 'Amira', role: 'cleaner', hotelId: id, demo: true, email: '' } as Parameters<typeof answerFor>[0]
    expect(answerFor(me, no)).toMatchObject({ ok: false, newer: undefined })
  })

  it('a message is recorded on its own, and the rest can still be undone', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const elena = find(h, 'Elena Ruiz')
    const l = Look.at(h, Date.now())
    const [s] = good(await send(id, [step('moveGuest', { booking: elena, room: l.roomsFor(l.booking(elena)!)[0]!.id }), step('message', { booking: elena, text: 'Your new room is ready.' })]))
    expect(s!.entries.map(e => e.undo)).toEqual(['yes', 'final'])
    good(await undoEntry(id, LENA, seed(), s!.entries[0]!.id))
    expect(await undoEntry(id, LENA, seed(), s!.entries[1]!.id)).toEqual({ ok: false, error: 'A message that was sent cannot be taken back.' })
    const after = Look.at((await readHotel(id))!, Date.now())
    expect(after.roomOf(after.booking(elena)!)!.number).toBe('109')
  })

  it('Guest AI cannot skip the question', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const steps = [step('refund', { booking: find(h, 'Elena Ruiz'), cents: 1000, why: 'noise' })]
    expect(await send(id, steps, { via: 'ai' })).toMatchObject({ ok: false, error: 'This needs a yes.' })
    good(await send(id, steps, { via: 'ai', yes: true }))
    expect(await send(id, [step('setRule', { job: 'refund', rule: 'never' })], { via: 'ai', yes: true })).toEqual({ ok: false, error: 'Only a person can do that.' })
  })

  it('cleaners can only do their own work', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const busy = h.by('rooms', 'cleaner', 'amira').find(r => r.clean === 'cleaning')!
    good(await send(id, [step('clean', { room: busy.id, to: 'clean' })], { by: AMIRA }))
    expect(await send(id, [step('cancel', { booking: find(h, 'Mei Tanaka') })], { by: AMIRA })).toEqual({ ok: false, error: 'Only the front desk can do that.' })
    expect(await send(id, [step('setHotel', { name: 'X Y' })], { by: { id: 'marco', name: 'Marco', role: 'desk' } })).toEqual({ ok: false, error: 'Only a manager can do that.' })
  })

  it('starts the new day once, whoever comes first', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    // The clock of the demo jumps to 5 am tomorrow.
    await setHotel(id, { add: { clockShift: 18 * 3_600_000 } })
    const all = await Promise.all(Array.from({ length: 5 }, () => readHotel(id)))
    for (const x of all) expect(x!.hotel.openDay).toBe(h.hotel.openDay + 1)
    const log = (await readLog(db, id)).filter(e => e.version > 1)
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ via: 'clock', undo: 'final', jobs: ['newDay'] })
    expect(differ(await truth(id), all[0]!)).toEqual([])
  })

  it('works on a stay from long ago', async () => {
    const { id } = await demo()
    const h = (await readHotel(id))!
    const old = h.all('bookings').find(b => b.status === 'out' && Look.at(h, Date.now()).bill(b).paid > 5000)!
    await moveBack(id, [old.id], 200)
    const now = (await readHotel(id))!
    expect(now.get('bookings', old.id)).toBeUndefined()
    // The browser has looked it up, so it knows the same.
    const here = now.with(await snapshot(db => loadOlder(db, id, [old.id])))
    const [saved] = good(await send(id, [step('refund', { booking: old.id, cents: 5000, why: 'a late complaint' })], { from: here }))
    expect(saved!.more!.length).toBeGreaterThan(2)
    expect(differ(now.with([...saved!.more!, ...saved!.changes], saved!.version), (await readHotel(id))!)).toEqual([])
  })

  it('stays correct under a storm of random work from many people', async () => {
    const { id } = await demo()
    const people = Array.from({ length: 8 }, async (_, p) => {
      let done = 0
      for (let i = 0; i < 12; i++) {
        const h = (await readHotel(id))!
        const l = Look.at(h, Date.now())
        const b = [...l.arriving(), ...l.staying(), ...l.unplaced()][(p * 7 + i * 3) % 30]!
        const r = l.rooms[(p * 11 + i * 5) % l.rooms.length]!
        const steps: Step[] = [
          [step('moveGuest', { booking: b.id, room: (l.roomsFor(b)[(p + i) % 3] ?? r).id })],
          [step('clean', { room: r.id, to: i % 2 ? 'clean' : 'dirty' })],
          [step('changeDates', { booking: b.id, to: b.to + 1 })],
          [step('charge', { booking: b.id, text: 'Drinks', cents: 700 + i })],
          [step('newBooking', { name: `Visitor ${'ABCDEFGH'[p]}`, type: r.typeId, from: l.today + i, to: l.today + i + 2, people: 1 })],
        ][(p + i) % 5]!
        if ((await send(id, steps, { from: h })).ok) done++
      }
      return done
    })
    const done = (await Promise.all(people)).reduce((a, b) => a + b, 0)
    const h = (await readHotel(id))!
    expect(done).toBeGreaterThan(20)
    expect(h.version).toBe(1 + done)
    expect(inspect(h, Date.now())).toBe('')
    expect(differ(await truth(id), h)).toEqual([])
  })
})

describe('signing in', () => {
  it('works with the right password only', async () => {
    const { id } = await demo()
    await tx(async db => setAccount(db, { hotelId: id, staffId: 'marco', email: 'Marco@Example.com' }, await hashPassword('a long secret')))
    const { token } = (await signIn('marco@example.COM', 'a long secret'))!
    expect(await whoHas(token)).toMatchObject({ name: 'Marco Diaz', role: 'desk', hotelId: id })
    expect(await signIn('marco@example.com', 'a long secreT')).toBeNull()
    expect(await signIn('nobody@example.com', 'a long secret')).toBeNull()
    await endSession(token)
    expect(await whoHas(token)).toBeNull()
    for (const t of [undefined, '', 'x', 'x'.repeat(500)]) expect(await whoHas(t)).toBeNull()
  })
  it('invites a colleague once, and signs out whoever leaves', async () => {
    const { id } = await demo()
    const link = await tx(db => makeInvite(db, id, 'amira', 'lena'))
    expect(await invited(link)).toMatchObject({ name: 'Amira', hotel: 'Presque Isle Hotel' })
    const a = await join(link, 'amira@example.org', 'broom and bucket')
    expect(a.ok).toBe(true)
    expect(await join(link, 'amira@example.org', 'broom and bucket')).toMatchObject({ ok: false })
    const { token } = (await signIn('amira@example.org', 'broom and bucket'))!
    expect(await whoHas(token)).toMatchObject({ role: 'cleaner' })
    good(await send(id, [step('setStaff', { staff: 'amira', active: false })]))
    expect(await whoHas(token)).toBeNull()
    expect(await signIn('amira@example.org', 'broom and bucket')).toBeNull()
  })
  it('keeps the address of a colleague the same everywhere', async () => {
    const { id } = await demo()
    const other = await demo()
    await tx(async db => {
      for (const [hotelId, email] of [[id, 'joel@example.net'], [other.id, 'other@example.net']] as const) await setAccount(db, { hotelId, staffId: 'joel', email }, await hashPassword('mop and bucket'))
    })
    await raw('staff').updateOne({ _id: key(id, 'joel') }, { $set: { email: 'joel@example.net' } })
    await setHotel(id)
    expect(await send(id, [step('setStaff', { staff: 'joel', email: 'other@example.net' })])).toEqual({ ok: false, error: 'Somebody already signs in with that email address.' })
    expect(await send(id, [step('setStaff', { staff: 'joel', email: '' })])).toMatchObject({ ok: false })
    good(await send(id, [step('setStaff', { staff: 'joel', email: 'new@example.net' })]))
    expect(await signIn('new@example.net', 'mop and bucket')).not.toBeNull()
    expect(await signIn('joel@example.net', 'mop and bucket')).toBeNull()
  })
  it('stops whoever tries too often', async () => {
    const tries = await Promise.all(Array.from({ length: 12 }, () => attempt(['k', 5, 10])))
    const counted = tries.filter(t => !!t)
    expect(counted).toHaveLength(5)
    // What is refused for one reason does not count for another.
    for (let i = 0; i < 4; i++) expect(await attempt(['other', 2, 10], ['k', 5, 10])).toBeNull()
    expect(await attempt(['other', 1, 10])).not.toBeNull()
    // And what was fine does not count at all.
    await counted[0]!()
    expect(await attempt(['k', 5, 10])).not.toBeNull()
    expect(await attempt(['k', 5, 10])).toBeNull()
  })
})

it('old demo hotels disappear completely, real ones never', async () => {
  const { id } = await demo()
  const fresh = await demo()
  good(await send(id, [step('message', { booking: find((await readHotel(id))!, 'Elena Ruiz'), text: 'Hello' })]))
  await setHotel(id, { set: { usedAt: 0 } })
  expect(await sweepDemos()).toBeGreaterThanOrEqual(1)
  expect(await readHotel(id)).toBeNull()
  expect((await everything(id))).toBe('')
  expect(await readHotel(fresh.id)).not.toBeNull()
  await setHotel(fresh.id, { set: { usedAt: 0, demo: false } })
  await sweepDemos()
  expect(await readHotel(fresh.id)).not.toBeNull()
  expect(await startSession(db, fresh.id, 'lena')).toBeTruthy()
})

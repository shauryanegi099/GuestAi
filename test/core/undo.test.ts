// Taking things back: exactly, by whoever may do it, and never over something newer.
import { describe, expect, it } from 'vitest'
import { inTheWay } from '@/core/entries'
import { step, type ArgsOf, type JobName, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { undo, type Outcome, type Past } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { Actor, Blocked } from '@/core/types'
import { AMIRA, book, demo, differ, doAll, doOne, inspect, LENA, lively, MARCO, must, NOW, past, refusal, tiny } from './kit'
import { anyStep, dice } from './play'

const [HOUR, DAY] = [3_600_000, 86_400_000]
const today = Look.at(tiny(), NOW).today
type Good = Extract<Outcome, { ok: true }>
let n = 0
/** Something that was done, remembered the way the record remembers it. */
const does = (h: HotelState, steps: Step[], now = NOW) => ({ ...must(doAll(h, steps, { now })), at: now })
const does1 = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, now = NOW) => does(h, [step(job, args)], now)
const back = (h: HotelState, o: Good & { at: number }, now = o.at, by: Actor = LENA) => undo(h, past(o, o.at), { now, by, seed: `b${++n}` })
const good = (h: HotelState, o: Good & { at: number }, now = o.at) => {
  const { state } = must(back(h, o, now))
  expect(inspect(state, now, h)).toBe('')
  return state
}
const bill = (h: HotelState, id: string) => { const { charged, paid } = Look.at(h, NOW).bill(h.get('bookings', id)!); return [charged / 100, paid / 100] }
const guest = (nights = 3, name = 'Ann Lee', room = 'r1', h = tiny()) => {
  const b = book(h, name, h.get('rooms', room)!.typeId, today, today + nights, { room })
  return { id: b.id, h: must(doAll(b.h, [step('seeId', { booking: b.id, seen: true }), step('checkIn', { booking: b.id })])).state }
}

describe('undo', () => {
  it('needs the same right as the job itself', () => {
    const h = must(doOne(tiny(), 'addStaff', { name: 'Marco Diaz', role: 'manager', email: '' })).state
    const marco = h.all('staff').find(s => s.name === 'Marco Diaz')!
    const less = does1(h, 'setStaff', { staff: marco.id, role: 'desk' })
    expect(refusal(back(less.state, less, NOW, MARCO))).toBe('Only a manager can do that.')
    const { h: g, id } = guest()
    const paid = does1(g, 'pay', { booking: id, cents: 100_00 })
    expect(refusal(back(paid.state, paid, NOW, AMIRA))).toBe('Only the front desk can do that.')
    expect(back(paid.state, paid, NOW, MARCO).ok).toBe(true)
  })
  it('of a cancellation gives back the bill, also after a refund', () => {
    const b = book(tiny(), 'Hannah Boyd', 'a', today + 1, today + 3, { room: 'r1' })
    const paid = must(doOne(b.h, 'pay', { booking: b.id, cents: 98_00 })).state
    const gone = does1(paid, 'cancel', { booking: b.id })
    const refunded = does1(gone.state, 'refund', { booking: b.id, cents: 98_00, why: 'Cancelled' })
    expect(bill(refunded.state, b.id)).toEqual([0, 0])
    expect(bill(good(refunded.state, gone), b.id)).toEqual([200, 0])
    // And the other way round: the refund was a mistake.
    expect(bill(good(refunded.state, refunded), b.id)).toEqual([98, 98])
  })
  it('of a refund brings the money and the bill back', () => {
    const { h, id } = guest(2)
    const paid = must(doOne(h, 'pay', { booking: id, cents: 100_00 })).state
    const r = does1(paid, 'refund', { booking: id, cents: 24_00, why: 'Noise' })
    expect(bill(r.state, id)).toEqual([176, 76])
    expect(bill(good(r.state, r), id)).toEqual([200, 100])
  })
  it('of something that was taken back writes it down again', () => {
    const { h, id } = guest(2)
    const added = does1(h, 'charge', { booking: id, text: 'Breakfast', cents: 24_00 })
    const line = added.state.all('lines').at(-1)!
    const taken = does1(added.state, 'voidLine', { line: line.id })
    const again = good(taken.state, taken, NOW + 60_000)
    expect(bill(again, id)).toEqual([224, 0])
    expect(Look.at(again, NOW).bill(again.get('bookings', id)!).rows.map(r => [r.line.text, r.gone])).toEqual([['Breakfast', false]])
    expect(refusal(back(taken.state, added))).toBe('That was already taken back on the bill.')
  })
  it('never puts a cancellation fee on a booking that is back', () => {
    const b = book(tiny(), 'Ann Lee', 'a', today + 1, today + 3, { room: 'r1' })
    const gone = must(doOne(b.h, 'cancel', { booking: b.id, fee: 200_00 })).state
    const waived = does1(gone, 'voidLine', { line: gone.all('lines')[0]!.id })
    const again = must(doOne(waived.state, 'bringBack', { booking: b.id })).state
    expect(refusal(back(again, waived))).toBe('Something else changed since then. Undo the newer change first.')
    expect(bill(good(waived.state, waived), b.id)).toEqual([200, 0])
  })
  it('is not possible for messages, new days and removed details', () => {
    const b = book(tiny(), 'Ann Lee', 'a', today, today + 1, { email: 'ann@x.org' })
    const m = does1(b.h, 'message', { booking: b.id, text: 'Welcome' })
    expect(refusal(back(m.state, m))).toBe('A message that was sent cannot be taken back.')
    const d = does1(tiny(), 'newDay', {}, NOW + DAY)
    expect(refusal(back(d.state, d))).toBe('A new day cannot be taken back.')
  })
  it('never goes over something newer', () => {
    const { h, id } = guest(3)
    const longer = does1(h, 'changeDates', { booking: id, to: today + 5 })
    const again = must(doOne(longer.state, 'changeDates', { booking: id, to: today + 6 })).state
    expect(refusal(back(again, longer))).toBe('Something else changed since then. Undo the newer change first.')
    const noted = does1(h, 'editBooking', { booking: id, people: 2 })
    const other = must(doOne(noted.state, 'editBooking', { booking: id, eta: 900 })).state
    // Another detail of the same booking is no reason to refuse.
    expect(good(other, noted).get('bookings', id)).toMatchObject({ people: 1, eta: 900 })
    expect(refusal(back(good(other, noted), noted))).toBe('Something else changed since then. Undo the newer change first.')
  })
  it('of a move works after a cleaner was in the old room', () => {
    const { h, id } = guest(3)
    const moved = does1(h, 'moveGuest', { booking: id, room: 'r2' })
    const begun = must(doOne(moved.state, 'clean', { room: 'r1', to: 'cleaning' })).state
    const g = good(begun, moved)
    expect(Look.at(g, NOW).roomOf(g.get('bookings', id)!)!.number).toBe('1')
    expect(g.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanerId: 'amira', cleanSince: null })
    const done = must(doOne(begun, 'clean', { room: 'r1', to: 'clean' })).state
    expect(good(done, moved).get('rooms', 'r1')).toMatchObject({ clean: 'clean', cleanerId: null })
  })
  it('takes the sign on the door along, and leaves none on an empty room', () => {
    const { h, id } = guest(3)
    const moved = does1(h, 'moveGuest', { booking: id, room: 'r2' })
    const sign = must(doOne(moved.state, 'dnd', { room: 'r2', on: true })).state
    const g = good(sign, moved)
    expect([g.get('rooms', 'r1')!.dnd, g.get('rooms', 'r2')!.dnd]).toEqual([true, false])
    const b = book(tiny(), 'Ann Lee', 'a', today, today + 2, { room: 'r1' })
    const seen = must(doOne(b.h, 'seeId', { booking: b.id, seen: true })).state
    const entered = does1(seen, 'checkIn', { booking: b.id })
    const quiet = must(doOne(entered.state, 'dnd', { room: 'r1', on: true })).state
    expect(good(quiet, entered).get('rooms', 'r1')).toMatchObject({ dnd: false, dndSince: null })
  })
  it('of a check-out works after a cleaner was there, unless somebody else has moved in', () => {
    const { h, id } = guest(2)
    const paid = must(doOne(h, 'pay', { booking: id, cents: 200_00 })).state
    const out = does1(paid, 'checkOut', { booking: id }, NOW + 86_400_000)
    const begun = must(doOne(out.state, 'clean', { room: 'r1', to: 'cleaning' }, { now: out.at })).state
    const g = good(begun, out)
    expect([g.get('bookings', id)!.status, g.get('rooms', 'r1')!.clean]).toEqual(['in', 'dirty'])
    const clean = must(doOne(begun, 'clean', { room: 'r1', to: 'clean' }, { now: out.at })).state
    const next = book(clean, 'Bo Ek', 'a', today + 1, today + 3, { room: 'r1' }, { now: out.at })
    expect(back(next.h, out)).toMatchObject({ ok: false })
  })
})

describe('undo on another day', () => {
  const later = NOW + DAY
  it('leaves alone where people slept', () => {
    const { h, id } = guest(3)
    const moved = does1(h, 'moveGuest', { booking: id, room: 'r2' })
    expect(refusal(back(moved.state, moved, later))).toBe('That was on Thu 24 Dec. Change it instead.')
    const b = book(tiny(), 'Ann Lee', 'a', today, today + 3, { room: 'r1' })
    const seen = must(doOne(b.h, 'seeId', { booking: b.id, seen: true })).state
    const entered = does1(seen, 'checkIn', { booking: b.id })
    expect(refusal(back(entered.state, entered, later))).toBe('That was on Thu 24 Dec. Take back the check-in instead.')
    expect(back(entered.state, entered, NOW + HOUR).ok).toBe(true)
  })
  it('still works for what is ahead', () => {
    const b = book(tiny(), 'Ann Lee', 'a', today + 5, today + 7, { room: 'r1' })
    const moved = does1(b.h, 'moveGuest', { booking: b.id, room: 'r2' })
    expect(Look.at(good(moved.state, moved, later), later).roomOf(moved.state.get('bookings', b.id)!)!.number).toBe('1')
    const price = does1(tiny(), 'setPrice', { cells: [{ type: 'a', day: today + 9, cents: 130_00 }] })
    expect(good(price.state, price, later).all('rates')).toEqual([])
  })
  it('does not bring back yesterday’s cleaning', () => {
    const h = must(doOne(tiny(), 'clean', { room: 'r1', to: 'dirty' })).state
    const done = does1(h, 'clean', { room: 'r1', to: 'clean' })
    expect(refusal(back(done.state, done, later))).toBe('That was on Thu 24 Dec. Change it instead.')
  })
})

describe('undo of changes to the hotel', () => {
  it('never makes two rooms, kinds or people alike', () => {
    const renamed = does1(tiny(), 'setRoom', { room: 'r1', number: '30' })
    const taken = must(doOne(renamed.state, 'setRoom', { room: 'r2', number: '1' })).state
    expect(refusal(back(taken, renamed))).toBe('That cannot be undone now. There is already a room 1.')
    const left = does1(tiny(), 'setStaff', { staff: 'joel', active: false })
    const twin = must(doOne(left.state, 'addStaff', { name: 'JOEL', role: 'desk' })).state
    expect(refusal(back(twin, left))).toBe('That cannot be undone now. Somebody called JOEL is already on the team.')
    const type = does1(tiny(), 'setType', { type: 'a', name: 'Cosy' })
    const small = must(doOne(type.state, 'addType', { name: 'small', beds: 'One bed', sleeps: 1, price: 80_00, cleanMinutes: 20 })).state
    expect(refusal(back(small, type))).toBe('That cannot be undone now. There is already a room type called Small.')
  })
  it('never leaves the hotel without a manager, or a new room with a guest', () => {
    const second = does1(tiny(), 'addStaff', { name: 'Marco Diaz', role: 'manager' })
    const only = must(doOne(second.state, 'setStaff', { staff: 'lena', role: 'desk' })).state
    expect(refusal(back(only, second))).toMatch(/^(Something else changed since then|That cannot be undone now\. Marco Diaz is the only manager)/)
    const room = does1(tiny(), 'addRooms', { rooms: [{ number: '9', type: 'a', wing: 'main', floor: 1, side: 'north', slot: 0 }] })
    const id = room.state.all('rooms').find(r => r.number === '9')!.id
    const used = book(room.state, 'Ann Lee', 'a', today, today + 1, { room: id }).h
    expect(refusal(back(used, room))).toBe('Something else changed since then. Undo the newer change first.')
  })
  it('never brings something back for a room or a kind of room that is gone', () => {
    const made = does1(tiny(), 'addRooms', { rooms: [{ number: '9', type: 'a', wing: 'main', floor: 1, side: 'north', slot: 0 }] })
    const room = made.state.all('rooms').find(r => r.number === '9')!.id
    const closed = must(doOne(made.state, 'block', { room, from: today + 1, to: today + 2, why: 'Paint' })).state
    const open = does1(closed, 'unblock', { room })
    const gone = good(open.state, made)
    expect(gone.get('rooms', room)).toBeUndefined()
    expect(refusal(back(gone, open))).toBe('Something else changed since then. Undo the newer change first.')
    // A kind of room that an old booking still names.
    const type = does1(tiny(), 'addType', { name: 'Suite', beds: 'One bed', sleeps: 2, price: 200_00, cleanMinutes: 40 })
    const suite = type.state.all('types').find(t => t.name === 'Suite')!.id
    const [b] = [book(must(doOne(type.state, 'setRoom', { room: 'r1', type: suite })).state, 'Ann Lee', suite, today + 1, today + 2)]
    const free = must(doAll(must(doOne(b.h, 'cancel', { booking: b.id })).state, [step('setRoom', { room: 'r1', type: 'a' })])).state
    expect(refusal(back(free, type))).toBe('Something else changed since then. Undo the newer change first.')
  })
  it('never breaks a promise to somebody who waits for a room', () => {
    // Room 1 opens early, and that night is sold at once.
    const closed = must(doOne(tiny(), 'block', { room: 'r1', from: today, to: today + 3, why: 'Bath' })).state
    const open = does1(closed, 'unblock', { room: 'r1', clean: true })
    let h = book(open.state, 'Ann Lee', 'a', today + 1, today + 2).h
    h = book(h, 'Bo Ek', 'a', today + 1, today + 2).h
    expect(refusal(back(h, open))).toBe('That cannot be undone now. No room of the type Small would be left for Bo Ek on Fri 25 Dec.')
  })
})

describe('what is in the way of an undo', () => {
  type Done = Past & { says: string }
  /** A hotel in which many things happen, and nothing that nobody can take back. Newest first, as in the record. */
  function busy(seed: number, turns: number) {
    const d = dice(seed)
    let h = lively()
    let record: Done[] = []
    for (let i = 0; i < turns; i++) {
      const o = doAll(h, [anyStep(Look.at(h, NOW), d)], { seed: `w${seed}-${i}` })
      if (!o.ok || o.done.some(x => x.final)) continue
      h = o.state
      record = [{ ...past(o, NOW), says: o.done.map(x => x.past).join('; ') }, ...record]
    }
    return { h, record, d }
  }
  it('always has a name, and taking that back first is always a way', () => {
    let [refused, freed, other] = [0, 0, 0]
    for (let seed = 1; seed <= 90; seed++) {
      const { h, record, d } = busy(seed, 90)
      for (let k = 0; k < 12 && record.length; k++) {
        let e = d.one(record.slice(0, 40))
        for (let last = record.length; ; ) {
          const u = undo(h, e, { now: NOW, by: LENA, seed: `z${seed}-${k}-${last}` })
          if (u.ok) {
            freed++
            break
          }
          if (!u.blocked) {
            expect(u.error, e.says).not.toMatch(/Something else changed/)
            other++
            break
          }
          refused++
          expect(u.error).toBe('Something else changed since then. Undo the newer change first.')
          const at = record.indexOf(e)
          const newer = inTheWay(record.slice(0, at), u.blocked)
          expect(newer, `seed ${seed}: ${e.says} ${JSON.stringify(u.blocked)}`).toBeDefined()
          // It is newer every time, so this comes to an end.
          expect(record.indexOf(newer!)).toBeLessThan(at)
          e = newer!
          last = at
        }
      }
    }
    expect(refused).toBeGreaterThan(200)
    expect(freed).toBeGreaterThan(500)
    expect(other).toBeGreaterThan(0)
  })
  it('is what stands on the same bill, in the same room or in the new type', () => {
    const { h, id } = guest(2)
    const added = does1(h, 'charge', { booking: id, text: 'Breakfast', cents: 24_00 })
    const gone = does1(added.state, 'voidLine', { line: added.state.all('lines').at(-1)!.id })
    // A line on a bill says it itself.
    expect(refusal(back(gone.state, added))).toBe('That was already taken back on the bill.')
    // Somebody has booked the new room since then.
    const room = does1(tiny(), 'addRooms', { rooms: [{ number: '77', type: 'a', wing: 'main', floor: 1, side: 'south', slot: 9 }] })
    const b = doOne(room.state, 'newBooking', { name: 'Bo Ek', type: 'a', from: today, to: today + 2, people: 1, room: room.done[0]!.made ?? room.state.all('rooms').find(r => r.number === '77')!.id })
    const no = back(must(b).state, room)
    expect(no).toMatchObject({ ok: false, error: 'Something else changed since then. Undo the newer change first.', blocked: { t: 'stays', key: 'roomId' } })
    expect(inTheWay([past(must(b), NOW)], (no as { blocked: Blocked }).blocked)).toBeTruthy()
    // Something else happened to it that does not matter for this.
    const { h: g, id: other } = guest(2, 'Bo Ek', 'r2')
    const note = must(doOne(g, 'note', { booking: other, text: 'Likes tea' }))
    expect(inTheWay([past(note, NOW)], { t: 'bookings', id: other, key: 'to' })).toBeUndefined()
  })
})

describe('undo in the demo hotel', () => {
  it('gives back exactly what was there, for the big jobs', () => {
    const h = demo()
    const l = Look.at(h, NOW)
    const inside = h.by('bookings', 'status', 'in').filter(b => b.to > l.today + 1)
    for (const s of [step('moveGuest', { booking: inside[0]!.id, room: l.roomsFor(inside[0]!).find(r => l.isReady(r))!.id }), step('changeDates', { booking: inside[1]!.id, to: inside[1]!.to - 1 }), step('cancel', { booking: l.arriving()[0]!.id }), step('shift', { staff: 'amira', here: false })]) {
      const o = does(h, [s])
      expect(differ(good(o.state, o), h).filter(x => !/^lines/.test(x)), s.job).toEqual([])
    }
  })
})

// What happens at the front desk when things do not go as planned.
import { describe, expect, it } from 'vitest'
import { eraser } from '@/core/erase'
import { step, type ArgsOf, type JobName, type Step } from '@/core/jobs'
import { FORGOTTEN, traceIn, withoutThem } from '@/core/jobs/forget'
import { Look } from '@/core/look'
import { report, totals } from '@/core/report'
import type { HotelState } from '@/core/state'
import type { Table } from '@/core/types'
import { AMIRA, book, demo, doAll, doOne, inspect, MARCO, must, NOW, refusal, tiny } from './kit'

const DAY = 86_400_000
const today = Look.at(tiny(), NOW).today
type More = Parameters<typeof doAll>[2]
const on = (n: number): More => ({ now: NOW + n * DAY })
const act = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => must(doOne(h, job, args, more))
const after = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => {
  const { state } = act(h, job, args, more)
  expect(inspect(state, more?.now ?? NOW, h)).toBe('')
  return state
}
const now = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => act(h, job, args, more).done[0]!.now
const no = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: More) => refusal(doOne(h, job, args, more))
const look = (h: HotelState, n = 0) => Look.at(h, NOW + n * DAY)
/** Nights that count as sold, and the money for them, in the first two days. */
const sold = (h: HotelState, n: number) => { const t = totals(report(look(h, n), today, today + 2).days); return [t.sold, t.room / 100] }
const bill = (h: HotelState, id: string) => { const { charged, paid, due } = look(h).bill(h.get('bookings', id)!); return [charged / 100, paid / 100, due / 100] }
/** Somebody who is in the house since today. */
function guest(nights: number, paid = 0, name = 'Ann Lee', room = 'r1', h = tiny()) {
  const b = book(h, name, h.get('rooms', room)!.typeId, today, today + nights, { room })
  const steps: Step[] = [step('checkIn', { booking: b.id }), ...(paid ? [step('pay', { booking: b.id, cents: paid * 100 })] : [])]
  return { h: must(doAll(must(doOne(b.h, 'seeId', { booking: b.id, seen: true })).state, steps)).state, id: b.id }
}

describe('leaving early', () => {
  it('keeps the bill, or takes the nights off that nobody sleeps', () => {
    const { h, id } = guest(3, 300)
    expect(now(h, 'checkOut', { booking: id }, on(1))).toBe('Check out Ann Lee from 1, 2 nights early. The bill stays the same')
    const kept = after(h, 'checkOut', { booking: id }, on(1))
    expect(bill(kept, id)).toEqual([300, 300, 0])
    expect(kept.get('bookings', id)).toMatchObject({ status: 'out', to: today + 1 })
    const off = act(h, 'checkOut', { booking: id, unused: 'off' }, on(1))
    expect([off.done[0]!.now, off.done[0]!.unusual, off.done[0]!.asks]).toEqual(['Check out Ann Lee from 1, 2 nights early. The bill gets $200.00 smaller', 'The hotel still has $200.00 to give back to Ann Lee.', true])
    expect(bill(off.state, id)).toEqual([100, 300, -200])
    expect(look(off.state, 1).unsettled().map(u => u.due)).toEqual([-200_00])
    expect(no(guest(3).h, 'checkOut', { booking: guest(3).id, unused: 'off' }, on(1))).toBe('I cannot find that booking.')
    const poor = guest(3)
    expect(no(poor.h, 'checkOut', { booking: poor.id, unused: 'off' }, on(1))).toBe('Without those nights, Ann Lee still has $100.00 to pay.')
  })
  it('on the first evening: no night, the money stays, and the room can be sold again', () => {
    const { h, id } = guest(1, 100)
    const g = after(h, 'checkOut', { booking: id })
    expect(g.get('bookings', id)).toMatchObject({ from: today, to: today, prices: [100_00] })
    expect(bill(g, id)).toEqual([100, 100, 0])
    expect(no(g, 'newBooking', { name: 'Bo Ek', type: 'a', from: today, to: today + 1, people: 1, room: 'r1' })).toMatch(/^\(it was done/)
    expect(sold(g, 1)).toEqual([0, 100])
  })
  it('never takes more off than is on the bill, and says what to take back first', () => {
    const { h, id } = guest(4, 0)
    const g = after(h, 'discount', { booking: id, cents: 350_00, why: 'Cold water.' }, on(1))
    expect(no(g, 'changeDates', { booking: id, to: today + 2 }, on(1))).toBe('More would be taken off the bill of Ann Lee than is on it. Take back the $350.00 discount first.')
    expect(no(g, 'checkOut', { booking: id, unused: 'off' }, on(1))).toBe('Without those nights, more was taken off the bill of Ann Lee than is on it. Take back $250.00 of that first.')
  })
})

describe('leaving without paying', () => {
  it('needs a reason, frees the room, and nobody forgets the money', () => {
    const { h, id } = guest(1)
    expect(no(h, 'checkOut', { booking: id }, on(1))).toBe('Ann Lee still has $100.00 to pay.')
    expect(no(h, 'checkOut', { booking: id, owes: ' . ' }, on(1))).toBe('The reason is empty.')
    const o = act(h, 'checkOut', { booking: id, owes: 'The company pays.' }, on(1))
    expect(o.done[0]).toMatchObject({ now: 'Check out Ann Lee from 1, leaving without paying $100.00: The company pays', asks: true })
    const g = o.state
    expect(g.by('notes', 'booking', id).map(n => n.text)).toEqual(['Left without paying $100.00: The company pays'])
    expect(look(g, 9).unsettled().map(u => [u.booking.id, u.due])).toEqual([[id, 100_00]])
    // Weeks later the money comes, and a minibar nobody had seen.
    const more = after(g, 'charge', { booking: id, text: 'Minibar', cents: 7_00 }, on(9))
    expect(look(more, 9).unsettled()[0]!.due).toBe(107_00)
    expect(look(after(more, 'pay', { booking: id, cents: 107_00, how: 'bank' }, on(12)), 12).unsettled()).toEqual([])
    const rich = guest(1, 100)
    expect(no(rich.h, 'checkOut', { booking: rich.id, owes: 'The company pays' }, on(1))).toBe('Ann Lee has nothing to pay.')
  })
})

describe('somebody who should have left', () => {
  it('left yesterday, or slept here and pays for it', () => {
    const { h, id } = guest(1, 100)
    const late = on(2)
    expect(look(h, 2).overstays('r1')).toBeTruthy()
    expect(act(h, 'checkOut', { booking: id }, late).done[0]).toMatchObject({ now: 'Check out Ann Lee from 1', unusual: 'Ann Lee was booked until Fri 25 Dec. The extra night is not on the bill.' })
    // The night counts as used even when nobody pays for it.
    const left = after(h, 'checkOut', { booking: id }, late)
    expect(left.by('stays', 'booking', id).map(s => s.to - today)).toEqual([2])
    expect(sold(left, 2)).toEqual([2, 100])
    const o = must(doAll(h, [step('changeDates', { booking: id, to: today + 2 }), step('pay', { booking: id, cents: 100_00 }), step('checkOut', { booking: id })], late))
    expect(o.done.map(d => d.past)).toEqual(["Changed Ann Lee's dates: Thu 24 Dec to Sat 26 Dec, adds $100.00", 'Recorded $100.00 from Ann Lee, by card', 'Checked out Ann Lee from 1'])
    expect(sold(o.state, 2)).toEqual([2, 200])
  })
  it('gets another night in another room in one go', () => {
    const { h, id } = guest(1, 100)
    const next = book(h, 'Bo Ek', 'a', today + 1, today + 3, { room: 'r1' })
    for (const n of [1, 2]) {
      expect(no(next.h, 'moveGuest', { booking: id, room: 'r2' }, on(n))).toBe('Ann Lee leaves today, so there is no night to move.')
      expect(no(next.h, 'changeDates', { booking: id, to: today + n + 1 }, on(n))).toBe('1 is taken by Bo Ek from Fri 25 Dec. Move one of them first.')
      const g = after(next.h, 'changeDates', { booking: id, to: today + n + 1, room: 'r3' }, on(n))
      expect(look(g, n).roomOf(g.get('bookings', id)!)!.number).toBe('3')
      expect(g.get('rooms', 'r1')).toMatchObject({ clean: 'dirty' })
    }
    expect(now(next.h, 'changeDates', { booking: id, to: today + 2, room: 'r3' }, on(1))).toBe("Change Ann Lee's dates: Thu 24 Dec to Sat 26 Dec, in 3 (Big, at the price of Small), adds $100.00")
  })
  it('has the room again tomorrow under another booking', () => {
    const { h, id } = guest(1, 100)
    const next = book(h, 'Ann Lee', 'a', today + 1, today + 3, { room: 'r1', guest: h.get('bookings', id)!.guestId })
    const g = after(next.h, 'checkIn', { booking: next.id }, { now: NOW + DAY })
    expect([g.get('bookings', id)!.status, g.get('bookings', next.id)!.status, g.get('rooms', 'r1')!.clean]).toEqual(['out', 'in', 'dirty'])
  })
})

describe('bookings that end and come back', () => {
  const later = (paid = 0) => {
    const b = book(tiny(), 'Ann Lee', 'a', today + 1, today + 3, { room: 'r1' })
    return paid ? { id: b.id, h: after(b.h, 'pay', { booking: b.id, cents: paid * 100 }) } : b
  }
  it.each<[paid: number, fee: number | undefined, sentence: string, due: number]>([
    [0, undefined, "Cancel Ann Lee's booking, Fri 25 Dec to Sun 27 Dec", 0],
    [0, 100, "Cancel Ann Lee's booking, Fri 25 Dec to Sun 27 Dec. They still owe $100.00", 100],
    [98, undefined, "Cancel Ann Lee's booking, Fri 25 Dec to Sun 27 Dec. $98.00 already paid is kept, unless you refund it", 0],
    [98, 0, "Cancel Ann Lee's booking, Fri 25 Dec to Sun 27 Dec. $98.00 goes back to them", -98],
    [98, 50, "Cancel Ann Lee's booking, Fri 25 Dec to Sun 27 Dec. $48.00 goes back to them, $50.00 is kept", -48],
    [98, 200, "Cancel Ann Lee's booking, Fri 25 Dec to Sun 27 Dec. They still owe $102.00", 102],
  ])('paid %s, fee %s', (paid, fee, sentence, due) => {
    const { h, id } = later(paid)
    const o = act(h, 'cancel', { booking: id, ...(fee !== undefined && { fee: fee * 100 }) })
    expect(o.done[0]!.now).toBe(sentence)
    expect(bill(o.state, id)[2]).toBe(due)
    expect(look(o.state).unsettled().map(u => u.due / 100)).toEqual(due ? [due] : [])
    // Whatever happened in between, the bill of a booking that comes back is what it was.
    const settled = due < 0 ? after(o.state, 'refund', { booking: id, cents: -due * 100, why: 'Cancelled' }) : o.state
    const again = after(settled, 'bringBack', { booking: id })
    expect(bill(again, id)[0]).toBe(200)
    expect(look(again).roomOf(again.get('bookings', id)!)!.number).toBe('1')
  })
  it('cannot cost more than the booking', () => {
    const { h, id } = later()
    expect(no(h, 'cancel', { booking: id, fee: 200_01 })).toBe('The whole booking is only $200.00.')
  })
  it('come back into the old room, another one, or none', () => {
    const { h, id } = later()
    const gone = after(h, 'cancel', { booking: id })
    expect(now(gone, 'bringBack', { booking: id })).toBe("Bring back Ann Lee's booking, Fri 25 Dec to Sun 27 Dec, in 1, with $200.00 to pay")
    expect(now(gone, 'bringBack', { booking: id, room: 'r3' })).toBe("Bring back Ann Lee's booking, Fri 25 Dec to Sun 27 Dec, in 3 (Big, same price as booked), with $200.00 to pay")
    expect(now(gone, 'bringBack', { booking: id, room: null })).toBe("Bring back Ann Lee's booking, Fri 25 Dec to Sun 27 Dec, without a room, with $200.00 to pay")
    expect(no(h, 'bringBack', { booking: id })).toBe('Ann Lee is already marked "booked".')
    expect(no(gone, 'bringBack', { booking: id }, on(4))).toBe("Ann Lee's nights are over. Let them begin today, or make a new booking.")
    const taken = book(gone, 'Bo Ek', 'a', today, today + 5, { room: 'r1' }).h
    expect(now(taken, 'bringBack', { booking: id })).toBe("Bring back Ann Lee's booking, Fri 25 Dec to Sun 27 Dec, with $200.00 to pay. 1 is not free any more, so they need another room")
    expect(no(taken, 'bringBack', { booking: id, room: 'r1' })).toBe('1 is taken by Bo Ek from Thu 24 Dec.')
    const full = book(taken, 'Cy Oz', 'a', today, today + 5, { room: 'r2' }).h
    expect(no(full, 'bringBack', { booking: id })).toBe('Small is full on Fri 25 Dec and Sat 26 Dec.')
  })
  it('a guest who did not come stands at the desk the next day', () => {
    const { h, id } = book(tiny(), 'Ann Lee', 'a', today, today + 2, { room: 'r1' })
    const gone = after(h, 'noShow', { booking: id, fee: 100_00 }, { now: NOW + 10 * 3_600_000 })
    expect(bill(gone, id)).toEqual([100, 0, 100])
    const called = after(gone, 'charge', { booking: id, text: 'Phone calls', cents: 5_00 }, on(1))
    expect(bill(called, id)).toEqual([105, 0, 105])
    // The fee goes, and what somebody wrote on the bill stays there.
    const back = after(called, 'bringBack', { booking: id }, on(1))
    expect(bill(back, id)).toEqual([205, 0, 205])
    const here = must(doAll(after(back, 'seeId', { booking: id, seen: true }, on(1)), [step('checkIn', { booking: id })], on(1))).state
    // The night they missed could have been given to somebody else, so nobody had the room then. They pay for it all the same.
    expect(sold(here, 1)).toEqual([1, 200])
  })
  it('a guest who was checked out by mistake is staying again, whatever the cleaner did since', () => {
    const { h, id } = guest(2, 200)
    const out = after(h, 'checkOut', { booking: id }, on(1))
    const begun = after(out, 'clean', { room: 'r1', to: 'cleaning' }, on(1))
    expect(now(begun, 'bringBack', { booking: id }, on(1))).toBe("Take back Ann Lee's check-out from 1. They stay until Sat 26 Dec")
    const back = after(begun, 'bringBack', { booking: id }, on(1))
    expect(back.get('bookings', id)).toMatchObject({ status: 'in', outAt: null, to: today + 2 })
    expect(back.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanSince: null })
    expect(now(out, 'bringBack', { booking: id }, on(2))).toBe("Take back Ann Lee's check-out from 1. They leave today")
    expect(no(out, 'bringBack', { booking: id }, on(3))).toBe('Ann Lee left on Fri 25 Dec. Make a new booking instead.')
    expect(now(out, 'bringBack', { booking: id, room: 'r2' }, on(1))).toBe("Take back Ann Lee's check-out from 1, and give them 2. They stay until Sat 26 Dec")
    // They really are in the room, so it can be said even when the hotel is full tonight.
    const one = guest(1, 100)
    const gone = after(one.h, 'checkOut', { booking: one.id }, on(1))
    expect(act(gone, 'bringBack', { booking: one.id }, on(2)).done[0]!.unusual).toBe('')
    const full = book(book(gone, 'Bo Ek', 'a', today + 2, today + 3, { room: 'r2' }).h, 'Cy Oz', 'a', today + 2, today + 3).h
    expect(act(full, 'bringBack', { booking: one.id }, on(2)).done[0]!.unusual).toBe('Small is full tonight, so they cannot stay another night.')
    expect(inspect(after(full, 'bringBack', { booking: one.id }, on(2)), NOW + 2 * DAY, full)).toBe('')
    // Not when somebody else is in the room by now.
    const free = after(out, 'clean', { room: 'r1', to: 'clean' }, on(1))
    const next = book(free, 'Bo Ek', 'a', today + 1, today + 2, { room: 'r1' }, on(1))
    const both = must(doAll(must(doOne(next.h, 'seeId', { booking: next.id, seen: true }, on(1))).state, [step('checkIn', { booking: next.id })], on(1))).state
    expect(no(both, 'bringBack', { booking: id }, on(1))).toBe('Bo Ek is in 1 now.')
  })
})

describe('waiting for a room', () => {
  it('puts the room first, and ends when they are in', () => {
    const { h, id } = book(tiny(), 'Ann Lee', 'a', today, today + 2, { room: 'r1' })
    const both = book(h, 'Cy Oz', 'a', today, today + 1, { room: 'r2', eta: 800 }).h
    const lists = ['r2', 'r1'].reduce((g, room) => must(doAll(g, [step('clean', { room, to: 'dirty' }), ...(room === 'r1' ? [step('cleaner', { room, staff: 'amira' })] : [])])).state, both)
    expect(look(lists).order('amira').map(r => r.number)).toEqual(['2', '1'])
    const o = act(lists, 'waits', { booking: id, on: true })
    expect([o.done[0]!.now, o.done[0]!.past]).toEqual(['Let Ann Lee wait for 1, and clean it first', 'Ann Lee waits for 1, which is cleaned first'])
    expect(look(o.state).order('amira').map(r => r.number)).toEqual(['1', '2'])
    expect(look(o.state).atTheDesk().map(b => b.id)).toEqual([id])
    expect(no(o.state, 'waits', { booking: id, on: true })).toBe('Ann Lee is already waiting.')
    expect(act(o.state, 'noShow', { booking: id }).done[0]!.unusual).toBe('Ann Lee is here and waits for a room.')
    const clean = after(o.state, 'clean', { room: 'r1', to: 'clean' })
    const here = must(doAll(clean, [step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id })])).state
    expect(here.get('bookings', id)!.waitingSince).toBeNull()
    expect(no(here, 'waits', { booking: id, on: true })).toMatch(/^Ann Lee is already marked "staying"\.$|^Ann Lee is marked "staying"/)
  })
  it('is only for today', () => {
    const { h, id } = book(tiny(), 'Ann Lee', 'a', today + 1, today + 2)
    expect(no(h, 'waits', { booking: id, on: true })).toBe('Ann Lee arrives on Fri 25 Dec, not today.')
    expect(no(h, 'waits', { booking: id, on: true }, on(3))).toBe("Ann Lee's booking ended on Sat 26 Dec. Change the dates first.")
    expect(now(h, 'waits', { booking: id, on: true }, on(1))).toBe('Let Ann Lee wait for a room')
  })
})

describe('money', () => {
  it('asks when the same amount comes twice within ten minutes', () => {
    const { h, id } = guest(3)
    const p = act(h, 'pay', { booking: id, cents: 100_00 })
    expect(p.done[0]!.unusual).toBe('')
    expect(act(p.state, 'pay', { booking: id, cents: 100_00 }, { now: NOW + 60_000 }).done[0]!.unusual).toBe('$100.00 was already recorded at 11:20 am.')
    expect(act(p.state, 'pay', { booking: id, cents: 90_00 }, { now: NOW + 60_000 }).done[0]!.unusual).toBe('')
    expect(act(p.state, 'pay', { booking: id, cents: 100_00 }, { now: NOW + 11 * 60_000 }).done[0]!.unusual).toBe('')
  })
  it('a refund and what it takes off the bill belong together', () => {
    const { h, id } = guest(2, 100)
    const r = act(h, 'refund', { booking: id, cents: 50_00, why: 'Noise' })
    expect(r.done[0]!.now).toBe('Refund $50.00 to Ann Lee: Noise. The bill gets $50.00 smaller')
    expect(bill(r.state, id)).toEqual([150, 50, 100])
    const [paid, off] = [r.state.all('lines').find(x => x.kind === 'refund')!, r.state.all('lines').find(x => x.of)!]
    expect(no(r.state, 'voidLine', { line: off.id })).toBe('That belongs to a refund. Take back the refund instead.')
    expect(bill(after(r.state, 'voidLine', { line: paid.id }), id)).toEqual([200, 100, 100])
    expect(no(guest(2).h, 'refund', { booking: 'x', cents: 1, why: 'x' })).toBe('I cannot find that booking.')
    const none = guest(2)
    expect(no(none.h, 'refund', { booking: none.id, cents: 1_00, why: 'x' })).toBe('Ann Lee has not paid anything yet.')
  })
})

describe('another room, another price', () => {
  it('keeps the price as booked, or takes the new one from tonight on', () => {
    const { h, id } = guest(3)
    expect(now(h, 'moveGuest', { booking: id, room: 'r3' }, on(1))).toBe('Move Ann Lee from 1 to 3 (Big, same price as booked)')
    const o = act(h, 'moveGuest', { booking: id, room: 'r3', price: 'new' }, on(1))
    expect([o.done[0]!.now, o.done[0]!.asks]).toEqual(['Move Ann Lee from 1 to 3 (Big, adds $100.00)', true])
    expect(o.state.get('bookings', id)).toMatchObject({ typeId: 'b', prices: [100_00, 150_00, 150_00] })
  })
  it('two guests in the house swap, and both rooms are cleaned in between', () => {
    const a = guest(3)
    const b = guest(3, 0, 'Bo Ek', 'r2', a.h)
    const o = act(after(b.h, 'dnd', { room: 'r1', on: true }), 'swapRooms', { a: a.id, b: b.id })
    expect(o.done[0]).toMatchObject({ now: 'Swap Ann Lee to 2 and Bo Ek to 1', unusual: 'Both rooms need cleaning before the other guest goes in.' })
    expect(inspect(o.state)).toBe('')
    for (const r of ['r1', 'r2']) expect(o.state.get('rooms', r)).toMatchObject({ clean: 'dirty', dnd: false })
  })
  it('takes the wish not to be disturbed along', () => {
    const { h, id } = guest(3)
    const g = after(after(h, 'dnd', { room: 'r1', on: true }), 'moveGuest', { booking: id, room: 'r2' }, on(1))
    expect([g.get('rooms', 'r1')!.dnd, g.get('rooms', 'r2')]).toMatchObject([false, { dnd: true, dndSince: today }])
  })
})

describe('booking for somebody', () => {
  const ask = { type: 'a', from: today, to: today + 1, people: 1 }
  it('who has stayed before never renames them', () => {
    const { h, id } = book(tiny(), 'Tomas Berg', 'a', today + 20, today + 21, { email: 'tomas@x.org' })
    const { guestId } = h.get('bookings', id)!
    expect(no(h, 'newBooking', { ...ask, guest: guestId, name: 'Anna Berg' })).toBe('You chose Tomas Berg, but the name says Anna Berg. Is this a new guest?')
    const o = act(h, 'newBooking', { ...ask, guest: guestId, name: '', phone: '555 0100 22' })
    expect(o.done[0]!.now).toBe('Book Tomas Berg, Small, Thu 24 Dec to Fri 25 Dec, 1 person, $100.00, with a new phone number')
    expect(o.state.get('guests', guestId)).toMatchObject({ name: 'Tomas Berg', email: 'tomas@x.org', phone: '555 0100 22' })
    expect(o.state.all('guests')).toHaveLength(1)
  })
  it('who came before the sun did', () => {
    const night: More = { now: NOW - 7 * 3_600_000 } // 4:20 am
    const o = act(tiny(), 'newBooking', { ...ask, name: 'Ann Lee', from: today - 1, to: today, room: 'r1' }, night)
    expect(o.done[0]!.unusual).toBe('That is a booking for last night, Wed 23 Dec.')
    const id = o.done[0]!.made!
    const here = must(doAll(o.state, [step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id })], night)).state
    expect(here.get('bookings', id)!.status).toBe('in')
    expect(no(tiny(), 'newBooking', { ...ask, name: 'Ann Lee', from: today - 1, to: today }, { now: NOW + 4 * 3_600_000 })).toBe('That arrival date has passed.')
  })
  it('says what fits when they are too many', () => {
    expect(no(tiny(), 'newBooking', { ...ask, name: 'Ann Lee', people: 3 })).toBe('Small sleeps 2.')
    expect(no(tiny(), 'newBooking', { ...ask, name: 'Ann Lee', people: 5 })).toBe('No room sleeps 5. Make two bookings.')
  })
  it('who is made in the same go can be used at once', () => {
    const o = must(doAll(tiny(), [step('newBooking', { ...ask, name: 'Ann Lee', room: 'r1' }), step('seeId', { booking: '#1', seen: true }), step('checkIn', { booking: '#1' }), step('newBooking', { ...ask, name: '', guest: '#1', from: today + 1, to: today + 2 })]))
    expect(o.done.map(d => d.past)).toEqual(['Booked Ann Lee, Small 1, Thu 24 Dec to Fri 25 Dec, 1 person, $100.00', 'Saw the ID of Ann Lee', 'Checked in Ann Lee to 1', 'Booked Ann Lee, Small, Fri 25 Dec to Sat 26 Dec, 1 person, $100.00'])
    expect(o.state.all('guests')).toHaveLength(1)
    expect(refusal(doAll(tiny(), [step('checkIn', { booking: '#2' })]))).toBe('I cannot find that booking.')
  })
})

describe('personal details', () => {
  it('are removed for good, by a manager, when everything is settled', () => {
    const { h, id } = guest(1, 100)
    const who = h.get('bookings', id)!.guestId
    expect(no(h, 'forget', { guest: who })).toBe('Ann Lee still has a booking for Thu 24 Dec to Fri 25 Dec.')
    const left = after(after(h, 'note', { booking: id, text: 'Snores' }), 'checkOut', { booking: id }, on(1))
    expect(no(left, 'forget', { guest: who }, { ...on(1), by: MARCO })).toBe('Only a manager can do that.')
    expect(no(left, 'forget', { guest: who }, { ...on(1), by: AMIRA })).toBe('Only a manager can do that.')
    const o = act(left, 'forget', { guest: who }, on(1))
    // Guest AI may plan it, and somebody always says yes first.
    expect(act(left, 'forget', { guest: who }, { ...on(1), via: 'ai' }).done[0]).toMatchObject({ asks: true })
    expect(o.done[0]).toMatchObject({ now: 'Remove the name, contact details, notes and messages of Ann Lee', past: 'Removed the personal details of a guest', final: 'Personal details that were removed cannot be brought back.' })
    expect([o.state.get('guests', who), o.state.all('notes')]).toEqual([{ id: who, name: 'Former guest', email: '', phone: '', home: '', forgotten: true }, []])
    expect(bill(o.state, id)).toEqual([100, 100, 0])
    expect(no(o.state, 'forget', { guest: who }, on(1))).toBe('Their details are removed already.')
    expect(no(o.state, 'bringBack', { booking: id }, on(1))).toBe('The personal details of this guest were removed. Make a new booking instead.')
  })
  it('stay while somebody owes something', () => {
    const { h, id } = guest(1)
    const g = after(h, 'checkOut', { booking: id, owes: 'The company pays' }, on(1))
    expect(no(g, 'forget', { guest: g.get('bookings', id)!.guestId }, on(1))).toBe('The bill of Ann Lee for Thu 24 Dec to Fri 25 Dec is not settled yet.')
  })
  it('go from messages too', () => {
    const h = demo()
    const t = h.all('threads').find(x => x.guestId && !h.by('bookings', 'guest', x.guestId).some(b => b.status === 'in' || b.status === 'booked'))
    if (!t) return
    const g = after(h, 'forget', { guest: t.guestId! })
    expect(g.get('threads', t.id)!.name).toBe('Former guest')
    expect(g.by('messages', 'thread', t.id).every(m => m.text === 'Removed')).toBe(true)
    // Nobody can write to them any more, and nothing of theirs can be opened again.
    expect(no(g, 'message', { thread: t.id, text: 'Hello' })).toBe('The personal details of this guest were removed.')
    expect(no(g, 'thread', { thread: t.id, open: true })).toBe('The personal details of this guest were removed.')
  })
  it('go from everything that was typed about them', () => {
    // The server takes them out of every row that somebody typed into (src/server/forget.ts). This is what it does with a row.
    const typedNow = <T extends Table>(h: HotelState, t: T, booking: string) => {
      const { guestId } = h.get('bookings', booking)!
      const ids = new Set([booking, guestId])
      const e = eraser(traceIn(h, [h.get('guests', guestId)!], ids), FORGOTTEN)
      return h.all(t).map(row => withoutThem(t, row, ids, e))
    }
    const { h, id } = guest(1)
    const who = h.get('bookings', id)!.guestId
    let g = after(h, 'editGuest', { guest: who, email: 'ann.lee@example.com', phone: '+49 171 5558899' })
    const typed = ['Taxi for Ann Lee', 'Ann Leeman paid', 'Call 0171 555-8899', 'ann.lee@example.com']
    for (const text of typed) g = after(g, 'charge', { booking: id, text, cents: 5_00 })
    g = after(g, 'pay', { booking: id, cents: 120_00 })
    g = after(g, 'notice', { room: 'r3', kind: 'other', text: 'Ann Lee left her ring here, +49 (171) 555 88 99' })
    g = after(g, 'block', { room: 'r4', from: today, to: today + 3, why: 'Flooded by Ann Lee' })
    g = after(g, 'checkOut', { booking: id }, on(1))
    expect(typedNow(g, 'lines', id).filter(x => x.kind === 'extra').map(x => x.text)).toEqual(['Taxi for Former guest', 'Ann Leeman paid', 'Call Former guest', 'Former guest'])
    expect(typedNow(g, 'notices', id).map(x => x.text)).toEqual(['Former guest left her ring here, Former guest'])
    expect(typedNow(g, 'stays', id).find(x => x.bookingId === null)!.reason).toBe('Flooded by Former guest')
    expect(bill(after(g, 'forget', { guest: who }, on(1)), id)).toEqual([120, 120, 0])
    // A name of one word could be anybody.
    const b = guest(1, 100, 'Ed')
    let e = after(b.h, 'charge', { booking: b.id, text: 'Taxi for Ed', cents: 1 })
    e = after(after(e, 'pay', { booking: b.id, cents: 1 }), 'notice', { room: 'r3', kind: 'other', text: 'Ed Miller left his coat' })
    e = after(e, 'checkOut', { booking: b.id }, on(1))
    expect([typedNow(e, 'lines', b.id).find(x => x.kind === 'extra')!.text, typedNow(e, 'notices', b.id)[0]!.text]).toEqual(['Taxi for Former guest', 'Ed Miller left his coat'])
  })
  it('of somebody who only wrote go too', () => {
    const h = demo()
    const t = h.all('threads').find(x => !x.guestId)!
    expect(no(h, 'forget', { thread: t.id }, { by: MARCO })).toBe('Only a manager can do that.')
    expect(no(h, 'forget', { thread: h.all('threads').find(x => x.guestId)!.id })).toMatch(/Remove the details of that guest instead/)
    expect(no(h, 'forget', {})).toBe('I cannot find that guest.')
    const o = act(h, 'forget', { thread: t.id })
    expect(o.done[0]).toMatchObject({ now: `Remove the name and the messages of ${t.name}`, past: 'Removed the personal details of somebody who wrote' })
    expect(o.state.get('threads', t.id)).toMatchObject({ name: 'Former guest', open: false, enquiry: null })
    expect(o.state.by('messages', 'thread', t.id).every(m => m.text === 'Removed')).toBe(true)
    expect(no(o.state, 'forget', { thread: t.id })).toBe('Their details are removed already.')
    expect(no(o.state, 'message', { thread: t.id, text: 'Hello' })).toBe('The personal details of this guest were removed.')
  })
})

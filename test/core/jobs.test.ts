// Every job, sentence by sentence: what it says before, what it says after, what it refuses and what it leaves behind.
import { describe, expect, it } from 'vitest'
import { buildingFrom, numberOf, placesOf } from '@/core/building'
import { JOBS, step, type ArgsOf, type JobName, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { ruleOf, run, sentences, undo } from '@/core/run'
import type { HotelState } from '@/core/state'
import type { Actor } from '@/core/types'
import { AMIRA, book, demo, differ, doAll, doOne, inspect, LENA, lively, MARCO, must, NOW, refusal, tiny } from './kit'

const HOUR = 3_600_000
const EVENING = NOW + 10 * HOUR // 9:20 pm
const today = Look.at(tiny(), NOW).today
const past = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: Parameters<typeof doOne>[3]) => must(doOne(h, job, args, more)).done[0]!
const after = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: Parameters<typeof doOne>[3]) => must(doOne(h, job, args, more)).state
const no = <N extends JobName>(h: HotelState, job: N, args: ArgsOf<N>, more?: Parameters<typeof doOne>[3]) => refusal(doOne(h, job, args, more))
const look = (h: HotelState, now = NOW) => Look.at(h, now)
/** Ann Lee arrives today for two nights in room 1. */
const ann = (h = tiny(), more: Partial<ArgsOf<'newBooking'>> = {}) => book(h, 'Ann Lee', 'a', today, today + 2, { room: 'r1', ...more })
const inside = (h = tiny(), name = 'Ann Lee', room = 'r1', nights = 2) => {
  const b = book(h, name, h.get('rooms', room)!.typeId, today, today + nights, { room })
  return { id: b.id, h: must(doAll(b.h, [step('seeId', { booking: b.id, seen: true }), step('checkIn', { booking: b.id })])).state }
}

describe('checking in', () => {
  it('needs a room, clean and empty, and a person who saw the ID', () => {
    const { h, id } = ann(tiny(), { room: null })
    expect(no(h, 'checkIn', { booking: id })).toBe('No room chosen yet.')
    let g = after(h, 'moveGuest', { booking: id, room: 'r1' })
    expect(no(g, 'checkIn', { booking: id })).toBe('Nobody has seen their ID.')
    g = after(g, 'seeId', { booking: id, seen: true })
    const dirty = after(g, 'clean', { room: 'r1', to: 'dirty' })
    expect(no(dirty, 'checkIn', { booking: id })).toBe('Room 1 is ready at 11:50 am.')
    expect(no(after(dirty, 'cleaner', { room: 'r1', staff: null }), 'checkIn', { booking: id })).toBe('Nobody is cleaning 1 yet.')
    const d = past(g, 'checkIn', { booking: id })
    expect([d.now, d.past, d.asks]).toEqual(['Check in Ann Lee to 1', 'Checked in Ann Lee to 1', false])
    const done = after(g, 'checkIn', { booking: id })
    expect(done.get('bookings', id)).toMatchObject({ status: 'in', inAt: NOW })
    expect(no(done, 'checkIn', { booking: id })).toBe('Ann Lee is already marked "staying".')
  })
  it('not before the day, and not after the stay', () => {
    const { h, id } = book(tiny(), 'Bo Ek', 'a', today + 1, today + 2, { room: 'r1' })
    expect(no(h, 'checkIn', { booking: id })).toBe('Bo Ek arrives on Fri 25 Dec, not today.')
    expect(no(h, 'checkIn', { booking: id }, { now: NOW + 72 * HOUR })).toBe("Bo Ek's booking ended on Sat 26 Dec. Change the dates first.")
    expect(no(h, 'checkIn', { booking: 'nobody' })).toBe('I cannot find that booking.')
  })
  it('not while the guest before is still there', () => {
    const a = inside(tiny(), 'Ann Lee', 'r1', 1)
    const { h, id } = book(a.h, 'Bo Ek', 'a', today + 1, today + 2, { room: 'r1' })
    const seen = after(h, 'seeId', { booking: id, seen: true })
    expect(no(seen, 'checkIn', { booking: id }, { now: NOW + 24 * HOUR })).toBe('Ann Lee is still in 1.')
  })
})

describe('checking out', () => {
  it('needs a paid bill, and leaves a room to clean', () => {
    const { h, id } = inside()
    expect(no(h, 'checkOut', { booking: id })).toBe('Ann Lee still has $200.00 to pay.')
    const paid = after(h, 'pay', { booking: id, cents: 200_00 })
    const early = past(paid, 'checkOut', { booking: id })
    expect([early.now, early.asks]).toEqual(['Check out Ann Lee from 1, 2 nights early. The bill stays the same', true])
    const done = after(paid, 'checkOut', { booking: id }, { now: NOW + 48 * HOUR })
    expect(done.get('bookings', id)).toMatchObject({ status: 'out', to: today + 2 })
    expect(done.get('rooms', 'r1')).toMatchObject({ clean: 'dirty' })
    expect(done.get('rooms', 'r1')!.cleanerId).toBeTruthy()
    expect(no(done, 'checkOut', { booking: id })).toBe('Ann Lee is not staying right now.')
  })
  it('notices nights that are not on the bill, and money to give back', () => {
    const { h, id } = inside()
    const paid = after(h, 'pay', { booking: id, cents: 200_00 })
    expect(past(paid, 'checkOut', { booking: id }, { now: NOW + 72 * HOUR }).unusual).toBe('Ann Lee was booked until Sat 26 Dec. The extra night is not on the bill.')
    const less = after(paid, 'discount', { booking: id, cents: 50_00, why: 'the noise' })
    expect(past(less, 'checkOut', { booking: id }, { now: NOW + 48 * HOUR }).unusual).toBe('The hotel still has $50.00 to give back to Ann Lee.')
  })
})

describe('rooms for guests', () => {
  it('gives and changes rooms', () => {
    const { h, id } = ann(tiny(), { room: null })
    expect(past(h, 'moveGuest', { booking: id, room: 'r1' }).past).toBe('Gave Ann Lee room 1')
    const placed = after(h, 'moveGuest', { booking: id, room: 'r1' })
    expect(past(placed, 'moveGuest', { booking: id, room: 'r3' }).past).toBe('Moved Ann Lee from 1 to 3 (Big, same price as booked)')
    expect(no(placed, 'moveGuest', { booking: id, room: 'r1' })).toBe('Ann Lee already has 1.')
    expect(no(placed, 'moveGuest', { booking: id, room: 'r99' })).toBe('I cannot find that room.')
    const two = book(placed, 'Bo Ek', 'b', today + 1, today + 3, { room: 'r3', people: 4 })
    expect(no(two.h, 'moveGuest', { booking: id, room: 'r3' })).toBe('3 is taken by Bo Ek from Fri 25 Dec.')
    expect(no(two.h, 'moveGuest', { booking: two.id, room: 'r2' })).toBe('2 sleeps 2. Bo Ek booked for 4 people.')
  })
  it('a guest who moves keeps the nights that were slept, and only gets a clean room', () => {
    const { h, id } = inside(tiny(), 'Ann Lee', 'r1', 4)
    const later = { now: NOW + 48 * HOUR }
    const dirty = after(h, 'clean', { room: 'r2', to: 'dirty' })
    expect(no(dirty, 'moveGuest', { booking: id, room: 'r2' }, later)).toBe('2 is not clean yet.')
    const moved = after(h, 'moveGuest', { booking: id, room: 'r2' }, later)
    expect(moved.by('stays', 'booking', id).map(s => [s.roomId, s.from - today, s.to - today])).toEqual([['r1', 0, 2], ['r2', 2, 4]])
    expect(moved.get('rooms', 'r1')!.clean).toBe('dirty')
    expect(no(h, 'moveGuest', { booking: id, room: 'r2' }, { now: NOW + 96 * HOUR })).toBe('Ann Lee leaves today, so there is no night to move.')
  })
  it('swaps two who have not arrived', () => {
    const a = ann()
    const b = book(a.h, 'Bo Ek', 'a', today, today + 1, { room: 'r2' })
    const d = past(b.h, 'swapRooms', { a: a.id, b: b.id })
    expect(d.past).toBe('Swapped Ann Lee to 2 and Bo Ek to 1')
    const h = after(b.h, 'swapRooms', { a: a.id, b: b.id })
    expect([look(h).roomOf(h.get('bookings', a.id)!)!.number, look(h).roomOf(h.get('bookings', b.id)!)!.number]).toEqual(['2', '1'])
    expect(no(b.h, 'swapRooms', { a: a.id, b: a.id })).toBe('Choose two different bookings.')
    const c = book(b.h, 'Cy Oz', 'a', today + 2, today + 3, { room: 'r1' })
    expect(no(c.h, 'swapRooms', { a: a.id, b: c.id })).toBe('They both have 1, one after the other.')
    const late = book(b.h, 'Di Ma', 'a', today + 1, today + 2, { room: 'r2' })
    expect(no(late.h, 'swapRooms', { a: a.id, b: b.id })).toBe('2 is taken by Di Ma from Fri 25 Dec.')
  })
})

describe('bookings', () => {
  it('are made with everything that belongs to them', () => {
    const o = must(doOne(tiny(), 'newBooking', { name: '  ann   lee ', email: ' ANN@Example.COM ', phone: '+1 (555) 010-0', type: 'a', from: today, to: today + 2, people: 2, room: 'r1', eta: 900, note: 'Late', source: 'Email' }))
    expect(o.done[0]).toMatchObject({ now: 'Book ann lee, Small 1, Thu 24 Dec to Sat 26 Dec, 2 people, $200.00', asks: true })
    const b = o.state.get('bookings', o.done[0]!.made)!
    expect(b).toMatchObject({ ref: 1001, status: 'booked', prices: [100_00, 100_00], eta: 900, source: 'Email', madeAt: NOW })
    expect(o.state.hotel.nextRef).toBe(1002)
    expect(o.state.get('guests', b.guestId)).toMatchObject({ name: 'ann lee', email: 'ANN@example.com', phone: '+1 (555) 010-0' })
    expect(o.state.by('notes', 'booking', b.id).map(n => n.text)).toEqual(['Late'])
  })
  it.each<[string, Partial<ArgsOf<'newBooking'>>]>([
    ['The guest name is missing.', { name: ' ' }], ['The guest name needs letters.', { name: '123' }], ['That email address has no @.', { email: 'ann' }], ['That phone number is too short.', { phone: '123' }],
    ['That arrival date has passed.', { from: today - 2 }], ['Leaving must be after arriving.', { to: today }], ['Leaving must be after arriving.', { to: today - 3 }], ['One booking can be up to 365 nights.', { to: today + 366 }], ['Rooms are sold up to Sat 23 Dec 2028.', { from: today + 700, to: today + 740 }],
    ['Choose a room type.', { type: 'x' }], ['How many people are coming?', { people: 0 }], ['Small sleeps 2.', { people: 3 }], ['Choose where the booking came from.', { source: 'Pigeon' }],
    ['I cannot find that room.', { room: 'x' }], ['3 is of the type Big, not Small.', { room: 'r3' }], ['I cannot find that guest.', { guest: 'x' }], ['The note is too long. Keep it under 500 letters.', { note: 'x'.repeat(501) }],
  ])('refuses: %s', (error, wrong) => {
    expect(no(tiny(), 'newBooking', { name: 'Ann Lee', type: 'a', from: today, to: today + 1, people: 1, ...wrong })).toBe(error)
  })
  it('never sells a room twice, also when nobody has chosen one', () => {
    let h = tiny()
    h = book(h, 'Ann Lee', 'a', today, today + 2).h
    h = book(h, 'Bo Ek', 'a', today + 1, today + 3).h
    expect(no(h, 'newBooking', { name: 'Cy Oz', type: 'a', from: today + 1, to: today + 2, people: 1 })).toBe('Small is full on Fri 25 Dec.')
    // One room is free on each night, but not the same one, as soon as both have a room.
    let g = book(tiny(), 'Ann Lee', 'a', today, today + 1, { room: 'r1' }).h
    g = book(g, 'Bo Ek', 'a', today + 1, today + 2, { room: 'r2' }).h
    expect(no(g, 'newBooking', { name: 'Cy Oz', type: 'a', from: today, to: today + 2, people: 1 })).toBe('No room of the type Small is free for all those nights.')
    expect(no(g, 'block', { room: 'r1', from: today + 1, to: today + 2, why: 'Paint' })).toMatch(/^\(it was done/)
  })
  it('notice a second booking for the same person, and long stays', () => {
    const { h } = ann()
    expect(past(h, 'newBooking', { name: 'ANN LEE', type: 'a', from: today + 1, to: today + 3, people: 1 }, { now: NOW + 60_000 }).unusual).toBe('Ann Lee already has a booking for Thu 24 Dec to Sat 26 Dec.')
    expect(past(tiny(), 'newBooking', { name: 'Ann Lee', type: 'a', from: today, to: today + 40, people: 1 }).unusual).toBe('That is a long stay: 40 nights.')
  })
  it('respect the shortest stay', () => {
    const h = after(tiny(), 'minStay', { types: ['a'], days: [today + 2], nights: 3 })
    expect(no(h, 'newBooking', { name: 'Ann Lee', type: 'a', from: today + 2, to: today + 4, people: 1 })).toBe('Small needs at least 3 nights from Sat 26 Dec.')
  })
  it('change their dates, and only new nights get the new price', () => {
    const { h, id } = ann()
    const dear = after(h, 'setPrice', { cells: [{ type: 'a', day: today + 1, cents: 300_00 }, { type: 'a', day: today + 2, cents: 150_00 }] })
    const d = past(dear, 'changeDates', { booking: id, to: today + 3 })
    expect(d.now).toBe("Change Ann Lee's dates: Thu 24 Dec to Sun 27 Dec, adds $150.00")
    expect(after(dear, 'changeDates', { booking: id, to: today + 3 }).get('bookings', id)!.prices).toEqual([100_00, 100_00, 150_00])
    expect(past(dear, 'changeDates', { booking: id, to: today + 1 }).past).toBe("Changed Ann Lee's dates: Thu 24 Dec to Fri 25 Dec, takes off $100.00")
    expect(no(h, 'changeDates', { booking: id, to: today + 2 })).toBe('Those are already the dates.')
    const b = book(h, 'Bo Ek', 'a', today + 2, today + 4, { room: 'r1' })
    expect(no(b.h, 'changeDates', { booking: id, to: today + 3 })).toBe('1 is taken by Bo Ek from Sat 26 Dec. Move one of them first.')
  })
  it('of a guest who is here can only end on another day', () => {
    const { h, id } = inside()
    expect(no(h, 'changeDates', { booking: id, from: today - 1, to: today + 3 })).toBe('Ann Lee is already here, so only the leaving date can change.')
    expect(no(h, 'changeDates', { booking: id, to: today }, { now: NOW + 24 * HOUR })).toBe('Leaving must be after arriving.')
    expect(no(h, 'changeDates', { booking: id, to: today + 1 }, { now: NOW + 24 * HOUR })).toBe('They are still here today. Check them out instead.')
    expect(after(h, 'changeDates', { booking: id, to: today + 5 }).by('stays', 'booking', id)[0]!.to).toBe(today + 5)
  })
  it('are cancelled, and money that was paid is kept until somebody refunds it', () => {
    const { h, id } = ann()
    const paid = after(h, 'pay', { booking: id, cents: 100_00 })
    expect(past(paid, 'cancel', { booking: id }).now).toBe("Cancel Ann Lee's booking, Thu 24 Dec to Sat 26 Dec. $100.00 already paid is kept, unless you refund it")
    const gone = after(paid, 'cancel', { booking: id })
    expect(look(gone).bill(gone.get('bookings', id)!)).toMatchObject({ room: 0, charged: 100_00, paid: 100_00, due: 0 })
    expect(look(gone).conflict('r1', today, today + 2)).toBeNull()
    const back = after(gone, 'refund', { booking: id, cents: 100_00, why: 'a mistake' })
    expect(look(back).bill(back.get('bookings', id)!)).toMatchObject({ charged: 0, paid: 0, due: 0 })
    expect(no(gone, 'cancel', { booking: id })).toBe('Ann Lee is marked "cancelled", so there is nothing to cancel.')
  })
  it('are marked when nobody came', () => {
    const { h, id } = ann()
    for (const now of [NOW, EVENING]) expect(past(h, 'noShow', { booking: id }, { now }).unusual).toBe('Ann Lee could still arrive tonight.')
    expect(past(h, 'noShow', { booking: id }, { now: EVENING }).past).toBe('Marked Ann Lee as did not come')
    expect(no(book(tiny(), 'Bo Ek', 'a', today + 1, today + 2).h, 'noShow', { booking: 'x' })).toBe('I cannot find that booking.')
  })
  it('change people, time, source and guest details', () => {
    const { h, id } = ann()
    expect(past(h, 'editBooking', { booking: id, people: 2, eta: 1320 }).past).toBe("Changed Ann Lee's booking: 2 people, arriving about 10:00 pm")
    expect(past(h, 'editBooking', { booking: id, source: 'Expedia' }).past).toBe("Changed Ann Lee's booking: booked through Expedia")
    expect(no(h, 'editBooking', { booking: id, people: 3 })).toBe('1 sleeps 2.')
    expect(no(h, 'editBooking', { booking: id })).toBe('Nothing changed.')
    const guest = h.get('bookings', id)!.guestId
    expect(past(h, 'editGuest', { guest, name: 'Anna Lee' }).past).toBe('Changed Ann Lee to Anna Lee')
    expect(past(h, 'editGuest', { guest, email: 'ann@lee.org' }).past).toBe('Changed the email address of Ann Lee')
    expect(no(h, 'editGuest', { guest, email: 'ann@lee' })).toBe('The part after the @ is incomplete, for example hotel.com.')
    expect(no(h, 'editGuest', { guest })).toBe('Nothing changed.')
    expect(past(h, 'note', { booking: id, text: ' Vegan ' }).now).toBe('Add a note to Ann Lee: "Vegan"')
  })
})

describe('a room that is no longer there', () => {
  it('is not given to a guest who never came and gets new dates', () => {
    const { h, id } = ann()
    const now = NOW + 4 * 86_400_000
    const l = Look.at(h, now)
    const room = l.roomOf(l.booking(id)!)!
    const cancelled = must(doOne(h, 'cancel', { booking: id }))
    const gone = must(doOne(h, 'dropRoom', { room: room.id }, { now })).state
    const o = must(doOne(gone, 'changeDates', { booking: id, from: l.today, to: l.today + 2 }, { now }))
    expect(o.done[0]!.now).toMatch(new RegExp(`\\. ${room.number} is no longer part of the hotel, so they need another room$`))
    expect(Look.at(o.state, now).unplaced().map(b => b.id)).toEqual([id])
    expect(inspect(o.state, now)).toBe('')
    // Undoing something from the time when the room was there does not bring it back either.
    const late = must(doOne(cancelled.state, 'dropRoom', { room: room.id })).state
    expect(refusal(undo(late, { changes: cancelled.changes, jobs: ['cancel'], at: NOW }, { now: NOW, by: LENA, seed: 'u' }))).toBe(`That cannot be undone now. Room ${room.number} is no longer part of the hotel.`)
  })
})

describe('money', () => {
  it('is added, paid, taken off, refunded and taken back', () => {
    const { h: first, id } = ann()
    let h = first
    const due = () => look(h).bill(h.get('bookings', id)!).due
    const go = <N extends JobName>(job: N, args: ArgsOf<N>) => {
      const o = must(doOne(h, job, args))
      h = o.state
      expect(inspect(h)).toBe('')
      return o.done[0]!.past
    }
    expect(go('charge', { booking: id, text: 'Breakfast for two', cents: 24_00 })).toBe('Added $24.00 for Breakfast for two to the bill of Ann Lee')
    expect(due()).toBe(224_00)
    expect(no(h, 'pay', { booking: id, cents: 224_01 })).toBe('Ann Lee only owes $224.00.')
    expect(go('pay', { booking: id, cents: 224_00, how: 'cash' })).toBe('Recorded $224.00 from Ann Lee, in cash')
    expect(no(h, 'pay', { booking: id, cents: 1 })).toBe('Ann Lee has nothing to pay.')
    expect(go('discount', { booking: id, cents: 20_00, why: 'Cold water' })).toBe('Took $20.00 off the bill of Ann Lee: Cold water')
    expect(due()).toBe(-20_00)
    // 20 of these 50 were owed anyway.
    expect(go('refund', { booking: id, cents: 50_00, why: 'the noise' })).toBe('Refunded $50.00 to Ann Lee: the noise. The bill gets $30.00 smaller')
    expect(due()).toBe(0)
    expect(no(h, 'refund', { booking: id, cents: 174_01, why: 'x' })).toBe('Ann Lee has only paid $174.00.')
    const payment = h.all('lines').find(l => l.kind === 'payment')!
    expect(no(h, 'voidLine', { line: payment.id })).toBe('Part of this payment was refunded. Take back the refund first.')
    expect(go('voidLine', { line: h.all('lines').find(l => l.text === 'Breakfast for two')!.id })).toBe('Took back "Breakfast for two", $24.00, on the bill of Ann Lee')
    expect(due()).toBe(-24_00)
    expect(no(h, 'voidLine', { line: h.all('lines').find(l => l.text === 'Breakfast for two')!.id })).toBe('That line was already taken back.')
  })
  it('looks twice at large charges and needs a reason', () => {
    const { h, id } = ann()
    expect(past(h, 'charge', { booking: id, text: 'Party', cents: 2000_01 }).unusual).toBe('$2,000.01 is a lot for one charge.')
    expect(no(h, 'charge', { booking: id, text: '', cents: 100 })).toBe('Write what it is for, for example breakfast.')
    expect(no(h, 'discount', { booking: id, cents: 100, why: '' })).toBe('The reason is empty.')
    expect(no(h, 'discount', { booking: id, cents: 200_01, why: 'x' })).toBe('The whole bill is only $200.00.')
    expect(no(h, 'charge', { booking: id, text: 'x', cents: 0 })).toBe('Enter an amount above zero.')
    expect(no(h, 'charge', { booking: id, text: 'x', cents: 1e12 })).toBe('That amount is too large.')
    expect(no(h, 'charge', { booking: id, text: 'x', cents: 1.5 })).toBe('Some details are missing or wrong.')
  })
})

describe('rooms', () => {
  it('are closed and opened', () => {
    const h = tiny()
    expect(past(h, 'block', { room: 'r1', from: today, to: today + 3, why: ' New bath ' }).past).toBe('Closed 1 until Sun 27 Dec: New bath')
    expect(past(h, 'block', { room: 'r1', from: today + 2, to: today + 3, why: 'x' }).now).toBe('Close 1 from Sat 26 Dec until Sun 27 Dec: x')
    const closed = after(h, 'block', { room: 'r1', from: today, to: today + 3, why: 'Bath' })
    expect(look(closed).counts()).toMatchObject({ closed: 1, available: 3 })
    expect(no(closed, 'block', { room: 'r1', from: today + 1, to: today + 2, why: 'x' })).toBe('1 is already closed from Thu 24 Dec.')
    expect(past(closed, 'unblock', { room: 'r1' }).past).toBe('Opened 1 again, and it needs cleaning')
    expect(no(h, 'unblock', { room: 'r1' })).toBe('1 is not closed.')
    expect(no(ann().h, 'block', { room: 'r1', from: today + 1, to: today + 4, why: 'x' })).toBe('Ann Lee has 1 from Thu 24 Dec. Move them first.')
    expect(no(h, 'block', { room: 'r1', from: today - 1, to: today + 4, why: 'x' })).toBe('That first day has passed.')
    expect(no(h, 'block', { room: 'r1', from: today + 4, to: today + 4, why: 'x' })).toBe('The room has to open after it closes.')
    // Two bookings wait for a room of this type, so neither room can be closed.
    let full = book(h, 'Ann Lee', 'a', today + 1, today + 2).h
    full = book(full, 'Bo Ek', 'a', today + 1, today + 2).h
    expect(no(full, 'block', { room: 'r1', from: today, to: today + 4, why: 'x' })).toBe('No room of the type Small would be left for Bo Ek on Fri 25 Dec.')
  })
  it('are cleaned, by whoever starts', () => {
    let h = after(tiny(), 'clean', { room: 'r1', to: 'dirty' })
    expect(h.get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanerId: 'amira' })
    h = after(h, 'cleaner', { room: 'r1', staff: 'joel' })
    const mine = after(h, 'clean', { room: 'r1', to: 'cleaning' }, { by: AMIRA })
    expect(mine.get('rooms', 'r1')).toMatchObject({ clean: 'cleaning', cleanSince: NOW, cleanerId: 'amira' })
    expect(after(h, 'clean', { room: 'r1', to: 'cleaning' }, { by: MARCO }).get('rooms', 'r1')).toMatchObject({ cleanerId: 'joel' })
    const done = after(mine, 'clean', { room: 'r1', to: 'clean' }, { by: AMIRA })
    expect(done.get('rooms', 'r1')).toMatchObject({ clean: 'clean', cleanSince: null, cleanerId: null })
    expect(past(mine, 'clean', { room: 'r1', to: 'clean' }, { by: AMIRA }).past).toBe('Marked 1 as "clean"')
    expect(no(mine, 'clean', { room: 'r1', to: 'checked' })).toBe('1 has to be clean before it can be checked.')
    expect(no(done, 'clean', { room: 'r1', to: 'clean' })).toBe('1 is already marked "clean".')
    expect(past(done, 'clean', { room: 'r1', to: 'checked' }).past).toBe('Marked 1 as "clean and checked"')
  })
  it('are cleaned in the order somebody chooses', () => {
    let h = tiny()
    for (const r of ['r1', 'r2', 'r3']) h = must(doAll(h, [step('clean', { room: r, to: 'dirty' }), ...(h.get('rooms', r)!.cleanerId === 'amira' ? [] : [])])).state
    for (const r of ['r1', 'r2', 'r3']) if (h.get('rooms', r)!.cleanerId !== 'amira') h = after(h, 'cleaner', { room: r, staff: 'amira' })
    const order = (x: HotelState) => look(x).plan('amira').map(j => j.room.number)
    const last = order(h).at(-1)!
    const id = h.all('rooms').find(r => r.number === last)!.id
    expect(past(h, 'cleanFirst', { room: id }).past).toBe(`Put ${last} next on the list of Amira`)
    expect(order(after(h, 'cleanFirst', { room: id }))[0]).toBe(last)
    expect(no(after(h, 'cleanFirst', { room: id }), 'cleanFirst', { room: id })).toBe(`${last} is already next.`)
    expect(no(h, 'cleanFirst', { room: 'r4' })).toBe('4 is clean already.')
    expect(past(h, 'cleaner', { room: id, staff: null }).past).toBe(`Took ${last} off the cleaning lists`)
    expect(no(h, 'cleaner', { room: id, staff: 'lena' })).toBe('That person does not clean rooms today.')
  })
  it('are left alone when the guest asks for it', () => {
    const { h } = inside()
    expect(no(h, 'dnd', { room: 'r2', on: true })).toBe('Nobody is staying in 2.')
    const quiet = after(h, 'dnd', { room: 'r1', on: true })
    expect(past(h, 'dnd', { room: 'r1', on: true }).past).toBe('Turned on do not disturb for 1')
    expect(no(after(quiet, 'clean', { room: 'r1', to: 'dirty' }), 'clean', { room: 'r1', to: 'cleaning' })).toBe('1 does not want to be disturbed.')
  })
})

describe('messages', () => {
  it('go to the open conversation, or start one', () => {
    const { h, id } = ann(tiny(), { email: 'ann@lee.org' })
    const o = must(doOne(h, 'message', { booking: id, text: ' See you\n\n\n\nsoon ' }))
    expect(o.done[0]).toMatchObject({ now: 'Send to Ann Lee: "See you soon"', past: 'Sent a message to Ann Lee', asks: true, final: 'A message that was sent cannot be taken back.' })
    expect(o.state.all('threads')[0]).toMatchObject({ via: 'Email', open: false, name: 'Ann Lee' })
    const twice = after(o.state, 'message', { booking: id, text: 'Again' })
    expect([twice.all('threads').length, twice.all('messages').length]).toEqual([1, 2])
    const byPhone = ann(tiny(), { phone: '555 0100 22' })
    expect(after(byPhone.h, 'message', { booking: byPhone.id, text: 'Hi' }).all('threads')[0]!.via).toBe('Phone')
    const unknown = ann()
    expect(no(unknown.h, 'message', { booking: unknown.id, text: 'Hi' })).toBe('There is no email address or phone number for Ann Lee yet.')
    expect(no(h, 'message', { booking: id, text: '' })).toBe('The message is empty.')
    expect(no(h, 'message', { text: 'x' })).toBe('Choose who the message is for.')
    expect(no(h, 'message', { thread: 'x', text: 'x' })).toBe('I cannot find that conversation.')
  })
  it('are marked as done', () => {
    const h = demo()
    const t = h.all('threads').find(t => t.name === 'Samuel Osei')!
    expect(past(h, 'thread', { thread: t.id, open: false }).past).toBe('Marked the conversation with Samuel Osei as done')
    expect(no(h, 'thread', { thread: t.id, open: true })).toBe('That conversation is already open.')
  })
})

describe('prices', () => {
  it('change by night, and go back to normal', () => {
    const h = after(tiny(), 'setPrice', { cells: [{ type: 'a', day: today + 1, cents: 130_00 }] })
    expect(look(h).cost('a', today, today + 2)).toBe(230_00)
    expect(no(h, 'setPrice', { cells: [{ type: 'a', day: today + 1, cents: 130_00 }] })).toMatch(/already/)
    // A price somebody chose stays when the usual one changes, even if the two were equal once.
    const chosen = after(after(h, 'setPrice', { cells: [{ type: 'a', day: today + 1, cents: 100_00 }] }), 'setType', { type: 'a', price: 120_00 })
    expect([look(chosen).price('a', today), look(chosen).price('a', today + 1)]).toEqual([120_00, 100_00])
    expect(past(h, 'setPrice', { cells: [{ type: 'a', day: today + 1, cents: null }] }).past).toBe('Priced Small on Fri 25 Dec: the usual price, $100.00')
    expect(after(h, 'setPrice', { cells: [{ type: 'a', day: today + 1, cents: null }] }).all('rates')).toHaveLength(0)
    expect(no(tiny(), 'setPrice', { cells: [{ type: 'a', day: today + 1, cents: null }] })).toBe('Those nights already have the usual price.')
    expect(past(tiny(), 'setPrice', { cells: [{ type: 'a', day: today, cents: 1000_00 }] }).unusual).toBeTruthy()
  })
})

describe('the hotel', () => {
  it('changes its name, times and what guests are told', () => {
    const h = tiny()
    expect(past(h, 'setHotel', { name: ' Grand  Tiny ', checkInFrom: 960 }).past).toBe('Changed the name to Grand Tiny and check-in to 4:00 pm')
    expect(past(h, 'setHotel', { checkOutBy: 930 }).unusual).toBe('New guests could arrive before the old ones have left.')
    expect(after(h, 'setHotel', { facts: { pets: ' Dogs only ' } }).hotel.facts).toEqual({ pets: 'Dogs only' })
    expect(no(h, 'setHotel', { facts: { secret: 'x' } })).toBe('I do not know that question.')
    expect(no(h, 'setHotel', { name: 'Tiny' })).toBe('Nothing changed.')
    expect(after(h, 'setHotel', { currency: 'EUR' }).hotel.currency).toBe('EUR')
    const one = ann()
    expect(no(after(one.h, 'cancel', { booking: one.id }), 'setHotel', { currency: 'EUR' })).toBe('The currency cannot change once there are bookings.')
  })
  it('decides what Guest AI may do', () => {
    const h = tiny()
    expect(past(h, 'setRule', { job: 'clean', rule: 'ask' }).past).toBe('Set "Change how clean a room is" to "Shows it and waits for yes"')
    expect(no(h, 'setRule', { job: 'refund', rule: 'do' })).toBe('"Refund a guest" always waits for a person. It can only be made stricter.')
    expect(no(h, 'setRule', { job: 'bring', rule: 'ask' })).toBe('Only a person can ever do that.')
    expect(no(h, 'setRule', { job: 'clean', rule: 'do' })).toBe('That is already the rule.')
    for (const job of ['seeId', 'forget', 'addStaff', 'setStaff', 'setBuilding']) expect(no(h, 'setRule', { job, rule: 'do' }), job).toMatch(/always waits for a person/)
    const never = after(h, 'setRule', { job: 'clean', rule: 'never' })
    expect(refusal(doOne(never, 'clean', { room: 'r1', to: 'dirty' }, { via: 'ai' }))).toBe('Guest AI is not allowed to do that here: change how clean a room is.')
    expect(doOne(never, 'clean', { room: 'r1', to: 'dirty' }).ok).toBe(true)
    // Even if somebody wrote a looser rule into the database.
    expect(ruleOf({ ...h.hotel, rules: { refund: 'do', seeId: 'do' } }, 'refund')).toBe('ask')
    expect(ruleOf({ ...h.hotel, rules: { refund: 'do', seeId: 'do' } }, 'seeId')).toBe('ask')
    expect(ruleOf({ ...h.hotel, rules: { setRule: 'do' } }, 'setRule')).toBe('never')
  })
  it('gets new rooms and room types, and loses old ones', () => {
    const h = tiny()
    const room = { number: ' 12 a ', type: 'a', wing: 'main', floor: 1, side: 'north' as const, slot: 3 }
    expect(past(h, 'addRooms', { rooms: [room] }).past).toBe('Added room 12 a, Small')
    expect(no(h, 'addRooms', { rooms: [{ ...room, number: '1' }] })).toBe('There is already a room 1.')
    expect(no(h, 'addRooms', { rooms: [{ ...room, slot: 14 }] })).toBe('There is no place for 12 a in the building.')
    expect(no(h, 'addRooms', { rooms: [{ ...room, side: 'south', slot: 0 }] })).toBe('There is already a room where 12 a should go.')
    expect(past(h, 'setRoom', { room: 'r1', number: '1b', type: 'b' }).past).toBe('Changed room 1: number 1b, type Big')
    expect(past(h, 'dropRoom', { room: 'r1' }).past).toBe('Removed room 1')
    expect(no(ann().h, 'dropRoom', { room: 'r1' })).toBe('1 has 1 booking ahead: Ann Lee from Thu 24 Dec. Move it first.')
    expect(no(inside().h, 'dropRoom', { room: 'r1' })).toBe('Ann Lee is staying in 1.')
    expect(past(h, 'addType', { name: 'Suite', beds: 'One bed', sleeps: 2, price: 300_00, cleanMinutes: 60 }).past).toBe('Added room type Suite, sleeps 2, $300.00 a night')
    expect(no(h, 'addType', { name: 'small', beds: 'x', sleeps: 2, price: 100, cleanMinutes: 60 })).toBe('There is already a room type called small.')
    expect(no(h, 'dropType', { type: 'a' })).toBe('2 rooms still have this type. Give them another one first.')
    expect(past(h, 'setType', { type: 'a', price: 1000_00 }).unusual).toBe('$1,000 is far from the price until now, $100.')
  })
  it('changes its building, and keeps rooms with the same number', () => {
    const { h, id } = ann()
    const building = buildingFrom({ form: 'straight', floors: 2, roomsPerFloor: 4, roof: 'flat', shared: [] })
    const places = placesOf(building)
    const rooms = places.map((p, i) => ({ number: i < 4 ? String(i + 1) : numberOf(p), type: i < 2 ? 'a' : 'b', wing: p.wing, floor: p.floor, side: p.side, slot: p.slot }))
    const d = past(h, 'setBuilding', { building, rooms })
    expect(d.past).toBe('Changed the building: 2 floors, 8 rooms, 4 new (201 to 204, Big)')
    const g = after(h, 'setBuilding', { building, rooms })
    expect(inspect(g)).toBe('')
    expect(look(g).roomOf(g.get('bookings', id)!)).toMatchObject({ number: '1', wing: places[0]!.wing })
    expect(no(h, 'setBuilding', { building, rooms: rooms.slice(1) })).toBe('The new building has no room 1. 1 has 1 booking ahead: Ann Lee from Thu 24 Dec. Move it first.')
    expect(past(h, 'setBuilding', { building, rooms: rooms.slice(0, 3) }).past).toBe('Changed the building: 2 floors, 3 rooms, 1 removed (4)')
    expect(no(h, 'setBuilding', { building: { floors: 0, wings: [] }, rooms })).toBe('A building has 1 to 30 floors.')
    expect(no(g, 'setBuilding', { building, rooms })).toBe('Nothing changed.')
    const u = undo(g, { changes: must(doOne(h, 'setBuilding', { building, rooms }, { seed: 'again' })).changes, jobs: ['setBuilding'], at: NOW }, { now: NOW, by: LENA_, seed: 'u' })
    expect(u.ok).toBe(false) // the other run made rooms with other ids
    const o = must(doOne(h, 'setBuilding', { building, rooms }))
    const back = undo(o.state, { changes: o.changes, jobs: o.done.map(d => d.job), at: NOW }, { now: NOW, by: LENA_, seed: 'u' })
    expect(back.ok && differ(back.state, h)).toEqual([])
  })
  it('has people, and always a manager', () => {
    const h = tiny()
    expect(past(h, 'addStaff', { name: 'Omar', role: 'desk', email: 'OMAR@x.org' }).past).toBe('Added Omar as front desk')
    expect(no(h, 'addStaff', { name: 'amira', role: 'desk' })).toBe('Somebody called Amira is already on the team. Add a last name or initial.')
    expect(no(h, 'addStaff', { name: 'Omar', role: 'desk', email: 'LENA@example.com' })).toBe('Lena Ortiz already uses that email address.')
    expect(no(h, 'setStaff', { staff: 'lena', role: 'desk' })).toBe('Lena Ortiz is the only manager. Make somebody else a manager first.')
    expect(no(h, 'setStaff', { staff: 'lena', active: false })).toBe('Lena Ortiz is the only manager. Make somebody else a manager first.')
    const dirty = after(h, 'clean', { room: 'r1', to: 'cleaning' })
    expect(dirty.get('rooms', 'r1')!.cleanerId).toBe('amira')
    expect(after(dirty, 'setStaff', { staff: 'amira', active: false }).get('rooms', 'r1')).toMatchObject({ cleanerId: 'joel', clean: 'dirty', cleanSince: null })
  })
  it('starts a new day', () => {
    const { h } = inside(tiny(), 'Ann Lee', 'r1', 3)
    expect(no(h, 'newDay', {})).toBe('This day has already started.')
    const d = past(h, 'newDay', {}, { now: NOW + 24 * HOUR })
    expect(d.past).toBe('Started Friday 25 December')
    expect(after(h, 'newDay', {}, { now: NOW + 24 * HOUR }).get('rooms', 'r1')).toMatchObject({ clean: 'dirty', cleanerId: 'amira' })
    expect(after(h, 'newDay', {}, { now: NOW + 24 * HOUR }).hotel.openDay).toBe(today + 1)
  })
})
const LENA_: Actor = { id: 'lena', name: 'Lena Ortiz', role: 'manager' }

describe('all jobs', () => {
  it('are refused for people who may not do them', () => {
    const h = lively()
    for (const [name, j] of Object.entries(JOBS)) {
      if (!(j.who as readonly string[]).includes('cleaner')) expect(refusal(doAll(h, [{ job: name, args: {} } as Step], { by: AMIRA })), name).toMatch(/^Only (a manager|the front desk) can do that\.$/)
      if (!(j.who as readonly string[]).includes('desk')) expect(refusal(doAll(h, [{ job: name, args: {} } as Step], { by: MARCO })), name).toBe('Only a manager can do that.')
    }
  })
  it('never do anything with nonsense', () => {
    const h = lively()
    const junk = [null, undefined, 1, 'x', [], {}, { booking: 1 }, { booking: {} }, { room: '__proto__' }, { booking: 'constructor' }, { rooms: [] }, { cells: [] }, { job: '__proto__', rule: 'do' }, { text: 'x', cents: NaN, booking: 'b' }, { facts: { __proto__: 'x' } }]
    for (const name of [...Object.keys(JOBS), 'nothing', '__proto__', 'constructor', 'toString'])
      for (const args of junk) {
        const o = run(h, [{ job: name, args } as never], { now: NOW, by: LENA_, seed: 'j' })
        if (!o.ok) expect(o.error, `${name} ${JSON.stringify(args)}`).toMatch(/^[A-Z"].*[.?]$/)
        else expect(name).toMatch(/^(newDay|setHotel)$/)
      }
    expect(refusal(doAll(h, []))).toBe('There is nothing to do.')
  })
  it('happen together or not at all', () => {
    const { h, id } = ann()
    const o = doAll(h, [step('note', { booking: id, text: 'one' }), step('checkIn', { booking: id })])
    expect(o).toEqual({ ok: false, error: 'Nobody has seen their ID.', at: 1 })
    expect(h.all('notes')).toHaveLength(0)
    const both = must(doAll(h, [step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id })]))
    expect(sentences(both.done)).toEqual(['Mark the ID of Ann Lee as seen', 'Check in Ann Lee to 1'])
  })
  it('make the same ids for the same request, and others for another', () => {
    const make = (seed: string) => must(doOne(tiny(), 'newBooking', { name: 'Ann Lee', type: 'a', from: today, to: today + 1, people: 1 }, { seed })).done[0]!.made
    expect(make('s')).toBe(make('s'))
    expect(make('s')).not.toBe(make('t'))
  })
})

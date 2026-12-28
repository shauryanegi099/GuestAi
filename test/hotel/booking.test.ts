// The numbers and the words of an open booking: what a press would do to the bill, and what every closed line says.
import { describe, expect, it } from 'vitest'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { HotelState } from '@/core/state'
import { lessOf, earlyOf, keepWays, readShare, usuals } from '@/hotel/open/booking/sums'
import { cameBy, span, textOf } from '@/hotel/open/booking/lines'
import { LINES, type LineName } from '@/hotel/open/booking/next'
import { book, demo, doAll, doOne, LENA, must, NOW, tiny } from '../core/kit'

const HOUR = 3_600_000
const today = Look.at(tiny(), NOW).today
/** Somebody in the house for so many nights, with something paid. */
function guest(nights: number, paid: number) {
  const made = book(tiny(), 'Ida Bell', 'a', today, today + nights, { room: 'r1' })
  const { id } = made
  let h = made.h
  h = must(doAll(h, [step('seeId', { booking: id, seen: true }), step('checkIn', { booking: id }), ...(paid ? [step('pay', { booking: id, cents: paid, how: 'card' })] : [])])).state
  return { h, id }
}
const look = (h: HotelState, now = NOW) => Look.at(h, now)

describe('money that comes off a bill', () => {
  it.each([['24', 24_00], ['$24.50', 24_50], ['10%', 20_00], ['10 percent', 20_00], ['half', 100_00], ['50%', 100_00], ['Half ', 100_00], ['a half', 100_00]])('%s of $200.00', (text, cents) => expect(readShare(text, 200_00, 'USD')).toEqual({ ok: true, value: cents }))
  it.each(['', '-5', '0', '110%', 'zorp', '0%'])('refuses %j', text => expect(readShare(text, 200_00, 'USD')).toMatchObject({ ok: false, error: expect.stringMatching(/\.$/) }))

  /** Does what the form says, and compares the bill with its words. */
  const check = (paid: number, cents: number) => {
    const { h, id } = guest(2, paid)
    const l = look(h)
    const less = lessOf(l, l.booking(id)!, cents, 'Noise')
    const after = look(must(doAll(h, less.steps)).state)
    return { ...less, steps: less.steps.map(s => s.job).join(' + '), bill: after.bill(after.booking(id)!) }
  }
  it('only makes the bill smaller while something is still to pay', () => {
    expect(check(0, 24_00)).toMatchObject({ steps: 'discount', says: 'The bill goes from $200.00 to $176.00. Ida Bell then has $176.00 to pay.', button: 'Take $24.00 off', bill: { charged: 176_00, paid: 0, due: 176_00 } })
    expect(check(176_00, 24_00)).toMatchObject({ steps: 'discount', says: 'The bill goes from $200.00 to $176.00. Ida Bell then has nothing to pay.', bill: { due: 0 } })
  })
  it('gives back what was already paid', () => {
    expect(check(200_00, 24_00)).toMatchObject({ steps: 'refund', says: 'The bill goes from $200.00 to $176.00. The hotel gives back $24.00.', button: 'Refund $24.00', bill: { charged: 176_00, paid: 176_00, due: 0 } })
    expect(check(190_00, 24_00)).toMatchObject({ steps: 'discount + refund', says: 'The bill goes from $200.00 to $176.00. $10.00 of it was still to pay, $14.00 goes back to Ida Bell.', button: 'Take $24.00 off and give back $14.00', bill: { charged: 176_00, paid: 176_00, due: 0 } })
  })
  it('says what the hotel already owed', () => {
    const made = guest(2, 200_00)
    const { id } = made
    let h = made.h
    h = must(doOne(h, 'discount', { booking: id, cents: 10_00, why: 'Noise' })).state
    const l = look(h)
    expect(lessOf(l, l.booking(id)!, 5_00, 'Noise').says).toBe('The bill goes from $190.00 to $185.00. The hotel then has $15.00 to give back to Ida Bell.')
  })
})

describe('leaving and staying away', () => {
  it('knows what the nights are worth that nobody uses', () => {
    const { h, id } = guest(3, 0)
    const at = (now: number) => earlyOf(look(h, now), look(h, now).booking(id)!)
    expect(at(NOW + 24 * HOUR)).toEqual({ nights: 2, worth: 200_00 })
    expect(at(NOW + 72 * HOUR)).toEqual({ nights: 0, worth: 0 })
  })
  it('offers one night only where that is less than what was paid', () => {
    const { h, id } = book(tiny(), 'Per Lund', 'b', today + 2, today + 4)
    const ways = (paid: number) => {
      const l = look(paid ? must(doOne(h, 'pay', { booking: id, cents: paid, how: 'card' })).state : h)
      return keepWays(l, l.booking(id)!)
    }
    expect(ways(300_00)).toEqual([{ key: 'all', text: 'Keep the $300.00', fee: undefined }, { key: 'night', text: 'Keep one night, and give back $150.00', fee: 150_00 }, { key: 'none', text: 'Give back the $300.00', fee: 0 }])
    expect(ways(150_00).map(w => w.key)).toEqual(['all', 'none'])
    // Each of them does what it says.
    for (const [key, paid] of [['all', 300_00], ['night', 150_00], ['none', 0]] as const) {
      const had = must(doOne(h, 'pay', { booking: id, cents: 300_00, how: 'card' })).state
      const { fee } = keepWays(look(had), look(had).booking(id)!).find(w => w.key === key)!
      const l = look(must(doOne(had, 'cancel', { booking: id, ...(fee !== undefined && { fee }) })).state)
      const bill = l.bill(l.booking(id)!)
      expect([key, bill.charged, bill.due]).toEqual([key, paid, paid - 300_00 || 0])
    }
  })
  it('remembers what the hotel adds most, and the last price of it', () => {
    const made = guest(2, 0)
    const { id } = made
    let h = made.h
    expect(usuals(look(h)).map(u => [u.text, u.cents])).toEqual([['Breakfast', null], ['Minibar', null], ['Parking', null], ['Late check-out', null]])
    for (const [text, cents, at] of [['Laundry', 9_00, 1], ['Laundry', 11_00, 2], ['Parking', 12_00, 3]] as const) h = must(doOne(h, 'charge', { booking: id, text, cents }, { now: NOW + at * 1000 })).state
    expect(usuals(look(h)).map(u => [u.text, u.cents])).toEqual([['Laundry', 11_00], ['Breakfast', null], ['Minibar', null], ['Parking', 12_00]])
  })
})

describe('the closed lines', () => {
  it('say the one thing somebody would open them for', () => {
    const made = guest(2, 0)
    const { id } = made
    let h = made.h
    const says = (line: LineName, now = NOW) => textOf(look(h, now), look(h, now).booking(id)!, line)
    const go = (...steps: Step[]) => {
      h = must(doAll(h, steps)).state
    }
    expect(Object.fromEntries(LINES.map(n => [n, says(n).text]))).toEqual({ dates: 'Thu 24 to Sat 26 Dec', bill: '$200.00 to pay', room: '1, Small, floor 1', notes: 'No notes', messages: 'No messages', guest: 'No email or phone', changes: 'Booked today by phone' })
    go(step('pay', { booking: id, cents: 50_00, how: 'cash' }), step('note', { booking: id, text: 'Likes\n\nquiet   rooms' }), step('editGuest', { guest: look(h).booking(id)!.guestId, email: 'ida@example.com' }), step('editBooking', { booking: id, leaveBy: 780 }))
    expect([says('bill').text, says('notes').text, says('guest').text, says('dates').text]).toEqual(['$150.00 to pay of $200.00', 'Likes quiet rooms', 'ida@example.com', 'Thu 24 to Sat 26 Dec, until 1:00 pm'])
    go(step('pay', { booking: id, cents: 150_00, how: 'cash' }))
    expect(says('bill').text).toBe('$200.00, paid in full')
    go(step('discount', { booking: id, cents: 20_00, why: 'Noise' }))
    expect(says('bill').text).toBe('The hotel has $20.00 to give back')
  })
  it('do not ask for a room when the booking is over', () => {
    const { h, id } = book(tiny(), 'Per Lund', 'b', today + 2, today + 4, { room: null })
    const text = (s: HotelState) => textOf(look(s), look(s).booking(id)!, 'room').text
    expect(text(h)).toBe('Big, no room chosen yet')
    expect(text(must(doOne(h, 'cancel', { booking: id })).state)).toBe('Big')
  })
  it('say the month once where that is enough', () => {
    const l = look(tiny())
    expect(span(l, today, today + 4)).toBe('Thu 24 to Mon 28 Dec')
    expect(span(l, today + 6, today + 9)).toMatch(/^Wed 30 Dec.* to Sat 2 Jan/)
  })
  it('say how the booking came', () => {
    expect(['Phone', 'Email', 'Walk-in', 'Hotel website', 'Travel agent', 'Booking.com', ''].map(s => `Booking 7${cameBy(s)}`)).toEqual(['Booking 7 by phone', 'Booking 7 by email', 'Booking 7, a walk-in', 'Booking 7 from the hotel website', 'Booking 7 through a travel agent', 'Booking 7 from Booking.com', 'Booking 7'])
  })
  it('never say anything broken for any booking of the demo', () => {
    const l = look(demo())
    for (const b of l.h.all('bookings')) for (const line of LINES) expect(textOf(l, b, line).text, `${l.name(b)}: ${line}`).toMatch(/^(?!.*(undefined|null|NaN)).+$/)
    expect(LENA.role).toBe('manager')
  })
})

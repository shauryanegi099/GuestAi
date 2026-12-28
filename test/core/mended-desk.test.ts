// What careful testers found at the front desk after everything had been repaired once. Each story happened exactly like this.
import { describe, expect, it } from 'vitest'
import { buildingFrom, placesOf } from '@/core/building'
import { step, type Step } from '@/core/jobs'
import { retyped } from '@/core/jobs/kit'
import { pack, unpack } from '@/core/pack'
import { report, totals } from '@/core/report'
import { run, undo } from '@/core/run'
import { HotelState } from '@/core/state'
import { changesFor, dataFor } from '@/core/view'
import { waysFor } from '@/core/ways'
import { Desk, today } from './front'
import { AMIRA, demo, differ, doAll, doOne, inspect, LENA, must, tiny, worked } from './kit'

describe('the bill', () => {
  it('keeps an extra that somebody wrote after "did not come", when the booking comes back', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 3)
    d.do('charge', { booking: ann, text: 'Airport transfer', cents: 70_00 })
    d.time(1, 1).do('noShow', { booking: ann })
    d.do('charge', { booking: ann, text: 'Second airport transfer', cents: 70_00 })
    expect(d.bill(ann)).toEqual([140, 0, 140])
    d.time(1, 9)
    const o = d.do('bringBack', { booking: ann })
    expect([o.said, o.odd]).toEqual(["Bring back Ann Lee's booking, Thu 24 Dec to Sun 27 Dec, in 1, with $440.00 to pay", 'Second airport transfer, $70.00, stays on the bill.'])
    expect([d.lines(ann), d.bill(ann)]).toEqual([['Airport transfer 70', 'Second airport transfer 70'], [440, 0, 440]])
  })
  it('keeps an extra that was paid after a cancellation, so the money does not pay for the room', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 3)
    d.do('cancel', { booking: ann })
    d.do('charge', { booking: ann, text: 'Airport transfer', cents: 70_00 })
    d.do('pay', { booking: ann, cents: 70_00 })
    const o = d.do('bringBack', { booking: ann })
    expect(o.said).toMatch(/with \$300\.00 to pay$/)
    expect(d.bill(ann)).toEqual([370, 70, 300])
  })
  it('never asks again for what was taken off after a cancellation', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 3)
    d.do('charge', { booking: ann, text: 'Airport transfer', cents: 70_00 })
    d.time(0, 12).do('cancel', { booking: ann })
    d.do('discount', { booking: ann, cents: 70_00, why: 'The transfer never came' })
    expect(d.bill(ann)).toEqual([0, 0, 0])
    const o = d.do('bringBack', { booking: ann })
    expect([o.odd, d.bill(ann)]).toEqual(['Taken off: The transfer never came, $70.00, stays on the bill.', [300, 0, 300]])
  })
  it('loses a refunded fee together with the fee, and keeps a refunded extra', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 1, 2)
    d.do('charge', { booking: ann, text: 'Airport transfer', cents: 70_00 })
    d.do('pay', { booking: ann, cents: 170_00 })
    d.do('cancel', { booking: ann })
    // $100 of it was only kept because she cancelled, $20 was for the transfer.
    d.do('refund', { booking: ann, cents: 120_00, why: 'She was ill' })
    expect(d.bill(ann)).toEqual([50, 50, 0])
    d.do('bringBack', { booking: ann })
    expect(d.bill(ann)).toEqual([250, 50, 200])
  })
  it('asks no more for a cancellation than what stood on the bill, and the rest stays owed to the guest', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 3, 4)
    d.do('pay', { booking: ann, cents: 400_00 })
    d.do('changeDates', { booking: ann, to: today + 4 })
    expect(d.no('cancel', { booking: ann, fee: 400_00 })).toBe('The whole booking is only $100.00.')
    expect(d.do('cancel', { booking: ann }).said).toBe("Cancel Ann Lee's booking, Sun 27 Dec to Mon 28 Dec. $300.00 goes back to them, $100.00 is kept")
    expect([d.bill(ann), d.l.unsettled().map(u => u.due)]).toEqual([[100, 400, -300], [-300_00]])
    // The same for somebody who did not come, after a discount.
    const bo = d.book('Bo Ek', 'r3', 0, 1)
    d.do('pay', { booking: bo, cents: 150_00 })
    d.do('discount', { booking: bo, cents: 100_00, why: 'No heating' })
    d.time(0, 22)
    expect(d.do('noShow', { booking: bo }).said).toBe('Mark Bo Ek as did not come. $100.00 goes back to them, $50.00 is kept')
    expect(d.bill(bo)).toEqual([50, 150, -100])
  })
  it('has no note about leaving without paying after a check-out was taken back', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 2)
    d.do('note', { booking: ann, text: 'Left without paying attention to the door' })
    d.time(1, 9).do('checkOut', { booking: ann, owes: 'Card refused' })
    expect(d.h.all('notes').map(n => n.text)).toEqual(['Left without paying attention to the door', 'Left without paying $200.00: Card refused'])
    d.do('bringBack', { booking: ann })
    expect(d.h.all('notes').map(n => n.text)).toEqual(['Left without paying attention to the door'])
  })
  it('of somebody whose details were removed gets no new words, and can still be paid', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.time(1, 10).do('checkOut', { booking: ann })
    d.do('forget', { guest: d.h.get('bookings', ann)!.guestId })
    const no = 'The personal details of this guest were removed.'
    expect([d.no('charge', { booking: ann, text: 'Taxi for Ann', cents: 100 }), d.no('discount', { booking: ann, why: 'Ann', cents: 100 }), d.no('refund', { booking: ann, why: 'Ann', cents: 100 })]).toEqual([no, no, no])
    expect(d.do('voidLine', { line: d.h.all('lines')[0]!.id }).said).toMatch(/^Take back "Paid by card", \$100\.00/)
  })
  it('says how somebody paid the way people say it', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 2)
    expect(['cash', 'card', 'bank'].map(how => d.do('pay', { booking: ann, cents: how.length * 1000, how: how as 'cash' }).said)).toEqual(['Record $40.00 from Ann Lee, in cash', 'Record $40.00 from Ann Lee, by card', 'Record $40.00 from Ann Lee, by bank transfer'])
    expect(d.lines(ann)).toEqual(['Paid in cash -40', 'Paid by card -40', 'Paid by bank transfer -40'])
  })
  it('says what to write when nobody wrote what a charge is for', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 2)
    for (const text of ['', '.', '-', '🍳']) expect(d.no('charge', { booking: ann, text, cents: 100 })).toBe('Write what it is for, for example breakfast.')
    expect(d.no('charge', { booking: ann, text: 'x'.repeat(5000), cents: 100 })).toBe('That is too long. Keep it under 80 letters.')
  })
  it('of somebody who has not paid for the last stay is named with the next booking, and at check-in', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 2)
    d.time(1, 9).do('checkOut', { booking: ann, owes: 'Card refused' })
    const ask = { type: 'a', from: today + 3, to: today + 5, people: 1, room: 'r1' }
    const guest = d.h.get('bookings', ann)!.guestId
    expect(d.do('newBooking', { ...ask, name: 'Ann Lee', guest }).odd).toBe('Ann Lee still owes $200.00 from Thu 24 Dec.')
    d.time(1, 10)
    expect(d.do('newBooking', { ...ask, name: '\u202aann lee\u202c', room: 'r2' }).odd).toBe('Ann Lee already has a booking for Sun 27 Dec to Tue 29 Dec. Somebody called Ann Lee still owes $200.00 from Thu 24 Dec.')
    const [next, other] = d.h.all('bookings').slice(-2)
    d.time(3, 14)
    expect(d.l.checklist(next!).find(c => c.key === 'owes')).toEqual({ key: 'owes', ok: false, soft: true, text: 'Ann Lee (room 1) still owes $200.00 from Thu 24 Dec' })
    expect(d.l.checklist(other!).some(c => c.key === 'owes')).toBe(false)
    d.do('clean', { room: 'r1', to: 'clean' })
    d.enter(next!.id)
  })
  it('gets another price only for the nights that are named', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 3)
    d.do('agree', { booking: ann, cents: 90_00, nights: [today] })
    d.do('agree', { booking: ann, cents: 110_00, nights: [today + 1] })
    d.do('agree', { booking: ann, cents: 120_00, nights: [today + 2] })
    expect(d.do('agree', { booking: ann, cents: 100_00, nights: [today, today + 1] }).said).toBe("Change Ann Lee's price to $100.00 on Thu 24 Dec and Fri 25 Dec, the bill stays the same")
    expect(d.do('agree', { booking: ann, cents: 100_00, nights: [today + 1, today + 2] }).said).toBe("Change Ann Lee's price to $100.00 a night, takes off $20.00")
    expect(d.do('agree', { booking: ann, cents: 80_00, nights: [today + 1, today + 2] }).said).toBe("Change Ann Lee's price to $80.00 on Fri 25 Dec and Sat 26 Dec, takes off $40.00")
    expect(d.do('agree', { booking: ann, cents: 80_00 }).said).toBe("Change Ann Lee's price to $80.00 a night, takes off $20.00")
  })
})

describe('the numbers', () => {
  it('count the price of a night only where somebody slept', () => {
    // Two guests with the same booking come a day late. One of them was marked as did not come, and brought back.
    const [d, e] = [new Desk(), new Desk()]
    const [ann, bo] = [d.book('Ann Lee', 'r1', 0, 3), e.book('Bo Ek', 'r1', 0, 3)]
    d.time(0, 23).do('noShow', { booking: ann })
    d.time(1, 9).do('bringBack', { booking: ann })
    d.enter(ann)
    e.time(1, 9).enter(bo)
    for (const x of [d, e]) expect([x.bill(x === d ? ann : bo), totals(report(x.l, today, today + 3).days)]).toMatchObject([[300, 0, 300], { room: 300_00, perSold: 100_00 }])
    const r = report(d.l, today, today + 3)
    expect(r.days.map(x => [x.sold, x.room, x.unused])).toEqual([[0, 100_00, 100_00], [1, 100_00, 0], [1, 100_00, 0]])
    expect([r.types, r.sources]).toEqual([[{ key: 'a', nights: 2, cents: 300_00, unused: 100_00 }], [{ key: 'Phone', nights: 2, cents: 300_00, unused: 100_00 }]])
  })
  it('of a past day count the rooms that were there then', () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.do('dropRoom', { room: 'r4' })
    d.time(1, 9).do('addRooms', { rooms: ['5', '6'].map((number, slot) => ({ number, type: 'a', wing: 'main', floor: 1, side: 'north' as const, slot })) })
    const { occupied, available, service, closed } = d.l.counts(today)
    expect([occupied + available + service + closed, occupied]).toEqual([d.l.night(today).total, 1])
    expect(d.l.night(today).total).toBe(3)
  })
  it('know the old type of a room in every browser', () => {
    const d = new Desk()
    d.time(2, 10).do('setRoom', { room: 'r4', type: 'a' })
    const sent = HotelState.from(unpack(pack(d.h.data())), 1)
    expect(sent.get('rooms', 'r4')!.earlier).toEqual([{ typeId: 'b', until: today + 2 }])
    expect(differ(sent, d.h)).toEqual([])
  })
  it('of a night stay with the type the room had then', () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.time(1, 9).do('checkOut', { booking: d.h.all('bookings')[0]!.id })
    const room = d.h.get('rooms', 'r1')!
    const patch = retyped(d.l, room, 'b')
    expect(patch).toEqual({ typeId: 'b', earlier: [{ typeId: 'a', until: today + 1 }] })
    d.h = d.h.with([{ t: 'rooms', id: 'r1', was: room, now: { ...room, ...patch } }])
    expect(report(d.l, today, today + 2).types).toEqual([{ key: 'a', nights: 1, cents: 100_00, unused: 0 }])
    expect([today, today + 1].map(day => [d.l.left('a', day), d.l.left('b', day)])).toEqual([[1, 2], [1, 3]])
    // Changed again on the same day: nobody slept in between, so nothing is left of either change.
    expect(retyped(d.l, d.h.get('rooms', 'r1')!, 'a')).toEqual({ typeId: 'a', earlier: null })
  })
  it('put a night and its money to the same type of room, also while somebody stays too long', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r3', 0, 3, 450)
    d.do('moveGuest', { booking: ann, room: 'r1' })
    d.do('changeDates', { booking: ann, to: today + 1, unused: 'keep' })
    d.time(2, 9)
    const types = () => report(d.l, today, today + 2).types.map(t => [t.key, t.nights, t.cents / 100, t.unused])
    expect(types()).toEqual([['a', 2, 300, 0]])
    d.do('checkOut', { booking: ann })
    expect(types()).toEqual([['a', 2, 300, 0]])
  })
  it('name and count the extra night of somebody who leaves after midnight', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.time(2, 3.5)
    const o = d.do('checkOut', { booking: ann })
    expect([o.said, o.odd]).toEqual(['Check out Ann Lee from 1', 'Ann Lee was booked until Fri 25 Dec. The extra night is not on the bill.'])
    d.time(2, 9)
    expect(report(d.l, today, today + 2).days.map(x => x.sold)).toEqual([1, 1])
    // The room was somebody else's that night, so it is on their bill already.
    const e = new Desk()
    const bo = e.guest('Bo Ek', 'r1', 0, 1, 100)
    e.book('Cy Oz', 'r1', 1, 2)
    e.time(2, 3.5)
    expect(e.do('checkOut', { booking: bo }).odd).toBe('Bo Ek was booked until Fri 25 Dec. The extra night is not on the bill.')
    e.time(2, 9)
    expect(report(e.l, today, today + 2).days.map(x => x.sold)).toEqual([1, 1])
  })
})

describe('a bed for tonight', () => {
  /** Ann in 1 and Una in 2 should have left yesterday, and Cy stays in 3. */
  const crowded = () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.guest('Una Cole', 'r2', 0, 1, 100)
    d.guest('Cy Oz', 'r3', 0, 5)
    return d
  }
  it('is not sold to a walk-in while a guest with a booking has no room yet', () => {
    const d = crowded()
    const bo = d.book('Bo Ek', null, 2, 2)
    d.time(2, 19)
    expect(d.l.checklist(d.h.get('bookings', bo)!)[0]).toEqual({ key: 'room', ok: false, soft: false, text: 'No room chosen yet' })
    const walk = { name: 'Walk In', type: 'b', from: today + 2, to: today + 3, people: 1, room: 'r4' }
    expect(d.do('newBooking', walk).odd).toBe('Bo Ek arrives today and has no room yet. This is the last free room.')
    // Now there is none, and the reason is named, with what helps.
    expect(d.no('checkIn', { booking: bo })).toBe('Every Small still has a guest inside. Ann Lee should have left on Fri 25 Dec. Una Cole should have left on Fri 25 Dec.')
    expect(d.texts('checkIn', { booking: bo })).toEqual(['Ann Lee has left, give them 1', 'Una Cole has left, give them 2'])
    d.press('checkIn', { booking: bo }, 'Ann Lee has left, give them 1')
    expect(d.room(bo)).toBe('1')
  })
  it('is still taken when its guest should have left at noon and has not', () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    for (const [name, room] of [['Una Cole', 'r2'], ['Cy Oz', 'r3'], ['Di Ek', 'r4']] as const) d.guest(name, room, 0, 3)
    const ask = { name: 'Eve Ek', type: 'a', from: today + 1, to: today + 2, people: 1 }
    d.time(1, 10)
    const morning = d.h
    expect(d.do('newBooking', { ...ask, room: 'r1' }).odd).toBe('')
    d.h = morning
    d.time(1, 21)
    expect(d.do('newBooking', { ...ask, room: 'r1' }).odd).toBe('Ann Lee is still in 1 and should have left at 12:00 pm. No other room is free.')
    d.h = morning
    const sold = d.do('newBooking', ask)
    expect(sold.odd).toBe('Every Small still has a guest inside. Ann Lee should have left at 12:00 pm.')
    const eve = sold.done[0]!.made!
    expect(d.no('checkIn', { booking: eve })).toBe('Every Small still has a guest inside. Ann Lee should have left at 12:00 pm.')
    expect(d.texts('checkIn', { booking: eve })).toEqual(['Give them 1, when Ann Lee has left', 'Ann Lee has left, give them 1'])
  })
  it('in an empty room comes before one with somebody inside', () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r2', 0, 1, 100)
    for (const [name, room] of [['Cy Oz', 'r3'], ['Di Ek', 'r4']] as const) d.guest(name, room, 0, 3)
    d.do('clean', { room: 'r1', to: 'dirty' })
    const eve = d.book('Eve Ek', null, 1, 1)
    d.time(1, 21)
    expect(d.texts('checkIn', { booking: eve })).toEqual(['Give them 1', 'Give them 2, when Ann Lee has left'])
    expect(d.l.pickRoom('a', today + 1, today + 2)!.number).toBe('1')
  })
  it('is missing for a guest whose room is closed or given away, whatever takes it', () => {
    const story = () => {
      const d = crowded()
      d.book('Bo Ek', 'r1', 2, 2)
      const di = d.book('Di Ek', 'r3', 5, 1)
      return Object.assign(d.time(2, 19), { di })
    }
    const last = 'Bo Ek arrives today and Ann Lee is still in 1. This is the last free room.'
    expect(story().do('block', { room: 'r4', from: today + 2, to: today + 4, why: 'Paint' }).odd).toBe(last)
    const d = story()
    expect(d.do('changeDates', { booking: d.di, from: today + 2, to: today + 3, room: 'r4' }).odd).toBe(last)
    const e = story()
    e.do('cancel', { booking: e.di })
    expect(e.do('bringBack', { booking: e.di, from: today + 2, room: 'r4' }).odd).toBe(last)
    // With two free rooms and two guests who need one, both are named.
    const f = new Desk()
    f.guest('Ann Lee', 'r1', 0, 1, 100)
    f.guest('Cy Oz', 'r3', 0, 5)
    f.book('Bo Ek', 'r1', 2, 2)
    f.book('Di Ek', null, 2, 1)
    f.time(2, 19)
    expect(f.do('newBooking', { name: 'Walk In', type: 'b', from: today + 2, to: today + 3, people: 1, room: 'r4' }).odd).toBe('Bo Ek and Di Ek still need a room for tonight, and only 2 are free.')
  })
  it('is counted right when no room is free at all, and when a new building takes several away', () => {
    const d = new Desk()
    const [ann, una] = [d.guest('Ann Lee', 'r1', 0, 1, 100), d.guest('Una Cole', 'r2', 0, 1, 100)]
    for (const [name, room] of [['Cy Oz', 'r3'], ['Flo Ash', 'r4']] as const) d.guest(name, room, 0, 3)
    d.time(1, 12.5)
    for (const booking of [ann, una]) d.do('checkOut', { booking })
    d.book('Bo Ek', 'r1', 1, 1)
    d.book('Di Ek', 'r2', 1, 1)
    // Neither of them had left after all.
    expect(d.do('bringBack', { booking: ann }).odd).toBe('Bo Ek arrives today and Ann Lee is still in 1. No other room is free.')
    expect(d.do('bringBack', { booking: una }).odd).toBe('Bo Ek and Di Ek still need a room for tonight, and none is free.')
    const e = new Desk()
    e.guest('Ann Lee', 'r1', 0, 1, 100)
    e.book('Bo Ek', null, 1, 2)
    e.time(1, 19)
    const rooms = e.l.rooms.slice(0, 1).map(({ number, typeId, wing, floor, side, slot }) => ({ number, type: typeId, wing, floor, side, slot }))
    expect(e.do('setBuilding', { building: e.h.hotel.building, rooms }).odd).toBe('Bo Ek would have no room for tonight.')
  })
  it('is not what the leaving day of the next guest depends on, when the guest before is still marked in the room', () => {
    const d = new Desk()
    d.guest('Una Cole', 'r2', 0, 1, 100)
    const max = d.book('Max Roth', 'r2', 2, 2)
    const lia = d.book('Lia Kern', 'r4', 1, 3)
    // At one in the morning after her last day Una Cole still has the room of the night before.
    d.guest('Per Lund', 'r4', 0, 1, 150)
    d.time(1, 25)
    expect(d.do('changeDates', { booking: lia, to: today + 5 }).said).toBe("Change Lia Kern's dates: Fri 25 Dec to Tue 29 Dec, adds $150.00")
    d.time(2, 10)
    for (const to of [today + 6, today + 3]) d.do('changeDates', { booking: max, to })
    for (const to of [today + 7, today + 3]) d.do('changeDates', { booking: lia, to })
    expect([max, lia].map(id => [d.room(id), d.h.get('bookings', id)!.to])).toEqual([['2', today + 3], ['4', today + 3]])
    // An arrival that moves to today does depend on it.
    const cy = d.book('Cy Dahl', 'r2', 3, 1)
    d.do('cancel', { booking: max })
    const now = { booking: cy, from: today + 2, to: today + 4 }
    expect(d.no('changeDates', now)).toBe('Una Cole is still in 2. Choose another room.')
    expect(d.texts('changeDates', now)).toEqual(['1 for all nights', '3 for all nights', 'Una Cole has left'])
    expect(d.no('moveGuest', { booking: lia, room: 'r2' })).toBe('Una Cole is still in 2.')
    expect(d.press('changeDates', now, 'Una Cole has left').said).toBe("Check out Una Cole from 2 | Change Cy Dahl's dates: Sat 26 Dec to Mon 28 Dec, adds $100.00")
    expect([d.room(cy), d.h.get('bookings', cy)!.from]).toEqual(['2', today + 2])
  })
  it('that nobody has checked is not offered where the hotel wants a second look', () => {
    const d = new Desk()
    d.do('setHotel', { secondLook: true })
    d.do('clean', { room: 'r1', to: 'checked' })
    const ann = d.guest('Ann Lee', 'r1', 0, 3)
    d.do('clean', { room: 'r3', to: 'checked' })
    expect(d.l.roomsFor(d.h.get('bookings', ann)!).map(r => r.number)).toEqual(['3'])
    expect([d.l.readyAt(d.h.get('rooms', 'r2')!), d.l.readyAt(d.h.get('rooms', 'r3')!)]).toEqual([null, 680])
    expect(d.l.pickRoom('b', today, today + 1)!.number).toBe('3')
    const bo = d.book('Bo Ek', 'r2', 0, 1)
    d.do('waits', { booking: bo, on: true })
    expect(d.l.lateFor(d.h.get('bookings', bo)!)).toEqual({ at: null })
  })
})

describe('somebody who stands at the desk after all', () => {
  it('was checked out by mistake on the last day', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.time(1, 9).do('checkOut', { booking: ann })
    expect(d.no('checkIn', { booking: ann })).toBe('Ann Lee is already marked "left".')
    for (const job of ['checkIn', 'checkOut'] as const) expect(d.texts(job, { booking: ann })).toEqual(['They are still here, in 1'])
    expect(d.press('checkOut', { booking: ann }, 'They are still here, in 1').said).toBe("Take back Ann Lee's check-out from 1. They leave today")
    expect(d.h.get('bookings', ann)!.status).toBe('in')
  })
  it('was checked out by mistake and stays for longer', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.time(1, 9).do('checkOut', { booking: ann })
    const longer = { booking: ann, to: today + 2 }
    expect(d.no('changeDates', longer)).toBe('Ann Lee is marked "left".')
    expect(d.texts('changeDates', longer)).toEqual(['They are still here, until Sat 26 Dec'])
    d.press('changeDates', longer, 'They are still here, until Sat 26 Dec')
    expect([d.h.get('bookings', ann)!.status, d.bill(ann)]).toEqual(['in', [200, 100, 100]])
  })
  it('was checked out by mistake, and the room was given to somebody else since then', () => {
    const d = new Desk()
    const per = d.guest('Per Lund', 'r1', 0, 2, 200)
    d.time(1, 10).do('checkOut', { booking: per })
    d.book('Bo Ek', 'r1', 1, 3)
    for (const hour of [10, 14]) expect(d.time(2, hour).no('bringBack', { booking: per })).toBe('1 is taken by Bo Ek from Fri 25 Dec.')
  })
  it('was checked out by mistake, and the room was taken out of the hotel since then', () => {
    const d = new Desk()
    const [per, una] = [d.guest('Per Lund', 'r1', 0, 1, 100), d.guest('Una Cole', 'r3', 0, 3, 450)]
    d.time(1, 10)
    for (const booking of [per, una]) d.do('checkOut', { booking })
    for (const room of ['r1', 'r3']) d.do('dropRoom', { room })
    expect(d.no('bringBack', { booking: per })).toBe('Their room is no longer part of the hotel. Make a new booking instead.')
    expect(d.no('bringBack', { booking: una })).toBe('Their room is no longer part of the hotel. Choose another room.')
    expect(d.texts('bringBack', { booking: una })).toEqual(['They are still here, in 4', 'They are still here, in 2'])
  })
  it('was marked as did not come: the hotel says whether there is a bed', () => {
    const story = () => {
      const d = new Desk()
      const ann = d.book('Ann Lee', 'r1', 0, 2, { eta: 1500 })
      for (const [name, room] of [['Bo Ek', 'r2'], ['Cy Oz', 'r3']] as const) d.guest(name, room, 0, 3)
      return Object.assign(d.time(0, 21), { ann })
    }
    const d = story()
    expect(d.do('noShow', { booking: d.ann }).odd).toBe('They said they come at 1:00 am.')
    d.guest('Eve Ek', 'r1', 0, 1)
    d.time(1, 1)
    // Small is full. Another room is offered with its type, and the price stays.
    expect(d.no('checkIn', { booking: d.ann })).toBe('Ann Lee is already marked "did not come". Small is full on Thu 24 Dec.')
    expect(d.press('checkIn', { booking: d.ann }, 'ID seen, bring the booking back and check in to 4').said).toBe("Bring back Ann Lee's booking, Thu 24 Dec to Sat 26 Dec, in 4 (Big, same price as booked), with $200.00 to pay | Mark the ID of Ann Lee as seen | Check in Ann Lee to 4")
    // With every room taken, nothing is offered that is not there.
    const e = story()
    e.do('noShow', { booking: e.ann })
    e.guest('Eve Ek', 'r1', 0, 1)
    e.guest('Di Ek', 'r4', 0, 3)
    e.time(1, 1)
    expect(e.no('checkIn', { booking: e.ann })).toBe('Ann Lee is already marked "did not come". Small is full on Thu 24 Dec.')
    expect(e.texts('checkIn', { booking: e.ann })).toEqual([])
  })
  it('comes days later than booked: the old room is theirs again from today on, whoever slept there since', () => {
    const d = new Desk()
    const max = d.book('Max Roth', 'r1', 0, 1)
    d.time(1, 14)
    const per = d.guest('Per Lund', 'r1', 1, 1, 100)
    d.time(2, 10).do('checkOut', { booking: per })
    d.do('clean', { room: 'r1', to: 'clean' })
    d.time(3, 14)
    const o = d.do('changeDates', { booking: max, to: today + 5 })
    expect(o.said).toBe("Change Max Roth's dates: Thu 24 Dec to Tue 29 Dec, adds $400.00")
    const nights = () => d.h.by('stays', 'room', 'r1').map(s => [d.l.name(d.h.get('bookings', s.bookingId)!), s.from - today, s.to - today])
    expect(nights()).toEqual([['Per Lund', 1, 2], ['Max Roth', 3, 5]])
    expect(d.undo(o)).toBe('')
    expect(nights()).toEqual([['Max Roth', 0, 1], ['Per Lund', 1, 2]])
    d.do('changeDates', { booking: max, to: today + 5 })
    d.enter(max)
    expect(d.l.guestIn('r1')!.id).toBe(max)
  })
  it('comes days later than booked: a night on which the room was held for them stays held', () => {
    const d = new Desk()
    const una = d.guest('Una Cole', 'r1', 0, 1, 100)
    const max = d.book('Max Roth', 'r1', 1, 3)
    // Una Cole stays one night too long, and on the night after that nobody is there.
    d.time(2, 10).do('checkOut', { booking: una })
    d.time(3, 10).do('changeDates', { booking: max, to: today + 5 })
    expect(d.h.by('stays', 'booking', max).map(s => [s.from - today, s.to - today])).toEqual([[1, 1], [2, 5]])
    expect(report(d.l, today, today + 3).days.map(x => x.sold)).toEqual([1, 1, 1])
  })
  it('could still come: that is asked until the new day begins, whatever the hour', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 2)
    const at = (hour: number) => {
      const was = d.h
      const { odd } = d.time(hour < 4 ? 1 : 0, hour).do('noShow', { booking: ann })
      d.h = was
      return odd
    }
    expect([15, 20, 23, 3].map(at)).toEqual(Array(4).fill('Ann Lee could still arrive tonight.'))
    d.time(1, 9)
    expect(d.do('noShow', { booking: ann }).odd).toBe('')
  })
  it('lives here already: a check-in by mistake does not end the stay before it', () => {
    const story = () => {
      const d = new Desk()
      const ann = d.guest('Ann Lee', 'r1', 0, 1, 100)
      const next = d.do('newBooking', { name: '', guest: ann, type: 'a', from: today + 1, to: today + 3, people: 1, room: 'r1' }).done[0]!.made!
      d.time(1, 9).do('checkIn', { booking: next })
      expect(d.h.get('bookings', ann)!.status).toBe('out')
      return Object.assign(d, { ann, next })
    }
    const d = story()
    const o = d.do('notHere', { booking: d.next })
    expect([o.said, o.odd]).toEqual(['Take back the check-in of Ann Lee to 1. They are still in 1 with their booking until Fri 25 Dec', ''])
    expect([d.ann, d.next].map(id => d.h.get('bookings', id)!.status)).toEqual(['in', 'booked'])
    expect([d.l.guestIn('r1')!.id, d.h.get('rooms', 'r1')!.cleanerId !== null]).toEqual([d.ann, true])
    // Somebody else has the room by now: it says so, and what to do.
    const e = story()
    e.do('moveGuest', { booking: e.next, room: 'r2' })
    e.do('clean', { room: 'r1', to: 'clean' })
    e.guest('Bo Ek', 'r1', 1, 1)
    expect(e.do('notHere', { booking: e.next }).odd).toBe('Their stay until Fri 25 Dec ended with this check-in and stays closed, because 1 is not theirs any more. If they are still here, bring that booking back in another room.')
    expect(e.h.get('bookings', e.ann)!.status).toBe('out')
  })
})

describe('guests who wait for their room', () => {
  /** One cleaner, and rooms 1, 2 and 3 are dirty. Bo waits for 3 since 11:20, Ann waits for 1 ten minutes longer from now. */
  const story = () => {
    const d = new Desk()
    d.do('shift', { staff: 'joel', here: false })
    for (const room of ['r1', 'r2', 'r3']) d.do('clean', { room, to: 'dirty' })
    const [ann, bo] = [d.book('Ann Lee', 'r1', 0, 2), d.book('Bo Ek', 'r3', 0, 2)]
    const list = () => d.l.order('amira').map(r => r.number).join(' ')
    expect(d.do('waits', { booking: bo, on: true }).said).toBe('Let Bo Ek wait for 3, and clean it first')
    expect(list()).toBe('3 1 2')
    d.now += 600_000
    return Object.assign(d, { ann, bo, list })
  }
  it('are served in the order they came', () => {
    const d = story()
    expect(d.do('waits', { booking: d.ann, on: true }).said).toBe('Let Ann Lee wait for 1, and clean it right after 3')
    expect(d.list()).toBe('3 1 2')
    // Whoever presses "Clean it next" afterwards still wins.
    d.do('cleanFirst', { room: 'r2' })
    expect(d.list()).toBe('2 3 1')
  })
  it('come before what somebody put first earlier, and behind those who wait longer', () => {
    const d = new Desk()
    d.do('shift', { staff: 'joel', here: false })
    for (const room of ['r1', 'r2', 'r3', 'r4']) d.do('clean', { room, to: 'dirty' })
    const [ann, bo] = [d.book('Ann Lee', 'r1', 0, 2), d.book('Bo Ek', 'r3', 0, 2)]
    const list = () => d.l.order('amira').map(r => r.number).join(' ')
    d.do('cleanFirst', { room: 'r2' })
    d.do('cleanFirst', { room: 'r4' })
    expect(list()).toBe('4 2 1 3')
    d.do('waits', { booking: bo, on: true })
    expect(list()).toBe('3 4 2 1')
    d.now += 600_000
    const o = d.do('waits', { booking: ann, on: true })
    expect([o.said, list()]).toEqual(['Let Ann Lee wait for 1, and clean it right after 3', '3 1 4 2'])
    expect(d.undo(o)).toBe('')
    expect(list()).toBe('3 4 2 1')
    d.do('waits', { booking: bo, on: false })
    expect(list()).toBe('4 2 1 3')
  })
  it('and do not wait any more: their old room is not first any longer', () => {
    const ends: ((d: ReturnType<typeof story>) => void)[] = [
      d => d.do('moveGuest', { booking: d.bo, room: 'r4' }),
      d => d.do('cancel', { booking: d.bo }),
      d => d.do('changeDates', { booking: d.bo, from: today + 1, to: today + 3 }),
      d => d.do('waits', { booking: d.bo, on: false }),
    ]
    for (const end of ends) {
      const d = story()
      d.do('waits', { booking: d.ann, on: true })
      end(d)
      expect(d.list().split(' ')[0]).toBe('1')
    }
    const d = story()
    d.do('changeDates', { booking: d.bo, from: today + 1, to: today + 3 })
    expect(d.l.atTheDesk()).toEqual([])
  })
  it('and what is said about their turn is what the list does', () => {
    const start = () => {
      const d = new Desk()
      d.do('shift', { staff: 'joel', here: false })
      for (const room of ['r1', 'r2', 'r3', 'r4']) d.do('clean', { room, to: 'dirty' })
      const [ann, bo, cy] = [d.book('Ann Lee', 'r1', 0, 1), d.book('Bo Ek', 'r2', 0, 1), d.book('Cy Oz', 'r3', 0, 1)]
      return { d, ann, bo, cy, list: () => d.l.order('amira').map(r => r.number).join(' ') }
    }
    // Two in one order: whoever is named first was here first.
    const a = start()
    a.d.do('cleanFirst', { room: 'r4' })
    expect(a.d.does(step('waits', { booking: a.bo, on: true }), step('waits', { booking: a.ann, on: true })).said).toBe('Let Bo Ek wait for 2, and clean it first | Let Ann Lee wait for 1, and clean it right after 2')
    expect(a.list()).toBe('2 1 4 3')
    // The room of the guest who waits longer is being cleaned, so the next one is the first.
    const b = start()
    b.d.do('waits', { booking: b.bo, on: true })
    b.d.do('clean', { room: 'r2', to: 'cleaning' })
    b.d.do('cleanFirst', { room: 'r4' })
    b.d.now += 60_000
    expect(b.d.do('waits', { booking: b.ann, on: true }).said).toBe('Let Ann Lee wait for 1, and clean it first')
    expect(b.list()).toBe('2 1 4 3')
    // Somebody has put the room of Ann Lee before the one of Bo Ek, who waits longer.
    const c = start()
    for (const booking of [c.bo, c.ann]) c.d.do('waits', { booking, on: true })
    c.d.do('cleanFirst', { room: 'r1' })
    expect(c.d.do('waits', { booking: c.cy, on: true }).said).toBe('Let Cy Oz wait for 3, and clean it right after 2')
    expect(c.list()).toBe('1 2 3 4')
    // Somebody had put the room of Cy Oz before all others already, and then room 4.
    const e = start()
    e.d.do('waits', { booking: e.ann, on: true })
    for (const room of ['r3', 'r4']) e.d.do('cleanFirst', { room })
    expect(e.d.do('waits', { booking: e.cy, on: true }).said).toBe('Let Cy Oz wait for 3, and clean it right after 4')
    expect(e.list()).toBe('4 3 1 2')
    // Nobody is sent into a room that does not want to be disturbed.
    const f = new Desk()
    f.guest('Di Ma', 'r1', 0, 1, 100)
    const next = f.book('Ed Fox', 'r1', 1, 1)
    f.time(1, 9)
    f.do('clean', { room: 'r1', to: 'dirty' })
    f.do('dnd', { room: 'r1', on: true })
    f.do('cleaner', { room: 'r1', staff: null })
    expect(f.do('waits', { booking: next, on: true }).said).toBe('Let Ed Fox wait for 1')
  })
  it('and their room stays on a list, so taking it off says why that is not possible', () => {
    const d = new Desk()
    const bo = d.book('Bo Ek', 'r3', 0, 1)
    d.do('clean', { room: 'r3', to: 'dirty' })
    d.do('waits', { booking: bo, on: true })
    const off = { room: 'r3', staff: null }
    const [has, other] = d.h.get('rooms', 'r3')!.cleanerId === 'amira' ? ['amira', 'Joel'] : ['joel', 'Amira']
    expect(d.no('cleaner', off)).toBe('Bo Ek waits for 3, so it stays on a list. Give it to somebody else.')
    expect(d.no('cleaner', off, { by: AMIRA })).toBe('A guest waits for 3, so it stays on a list. Give it to somebody else.')
    expect(d.texts('cleaner', off)).toEqual([`Give 3 to ${other}`])
    d.press('cleaner', off, `Give 3 to ${other}`)
    d.do('shift', { staff: has, here: false })
    expect(d.no('cleaner', off)).toBe('Bo Ek waits for 3, so it stays on a list. Mark it as clean when it is done.')
    // Nobody waits any more.
    d.do('waits', { booking: bo, on: false })
    expect(d.do('cleaner', off).said).toBe('Take 3 off the cleaning lists')
    expect(d.h.get('rooms', 'r3')!.cleanerId).toBe(null)
  })
  it('in the evening nobody promises that their room is cleaned first', () => {
    const d = story()
    d.time(0, 18)
    expect(d.do('waits', { booking: d.ann, on: true }).said).toBe('Let Ann Lee wait for 1')
  })
  it('and nobody promises them a turn that only comes after the cleaners have gone home', () => {
    const story = (hour: number) => {
      const d = new Desk()
      d.do('shift', { staff: 'joel', here: false })
      const [bo, una] = [d.book('Bo Ek', 'r1', 0, 1), d.book('Una Cole', 'r4', 0, 1)]
      d.time(0, hour)
      for (const room of ['r1', 'r3', 'r4']) d.do('clean', { room, to: 'dirty' })
      const said = [bo, una].map(booking => d.do('waits', { booking, on: true }).said)
      return [...said, d.l.checklist(d.h.get('bookings', una)!).find(c => c.key === 'clean')!.text]
    }
    // Room 1 takes half an hour, and cleaning ends at five.
    expect(story(16.25)).toEqual(['Let Bo Ek wait for 1', 'Let Una Cole wait for 4, and clean it right after 1', 'Room 4 would only be ready at 5:30 pm, after cleaning ends at 5:00 pm. Ask Amira'])
    expect(story(16.5)).toEqual(['Let Bo Ek wait for 1', 'Let Una Cole wait for 4', 'Nobody gets to 4 before cleaning ends at 5:00 pm'])
  })
})

describe('two people with one name', () => {
  it('are never named alike', () => {
    const d = new Desk()
    const [one, two] = [d.guest('Anna Berg', 'r1', 0, 1, 100), d.guest('Anna Berg', 'r2', 0, 1, 100)]
    const guest = (id: string) => d.h.get('bookings', id)!.guestId
    const both = (say: (id: string) => string) => [one, two].map(say)
    expect(both(id => d.no('checkIn', { booking: id }))).toEqual(['Anna Berg (room 1) is already marked "staying".', 'Anna Berg (room 2) is already marked "staying".'])
    d.time(1, 9).do('checkOut', { booking: one })
    d.do('checkOut', { booking: two })
    const said = (f: () => { said: string }) => {
      const was = d.h
      const { said } = f()
      d.h = was
      return said
    }
    expect(both(id => said(() => d.do('editGuest', { guest: guest(id), email: 'anna@example.com' })))).toEqual(d.h.all('bookings').map(b => `Change the contact details of Anna Berg (booking ${b.ref}): email anna@example.com`))
    expect(both(id => d.no('pay', { booking: id, cents: 5_00 }))).toEqual(d.h.all('bookings').map(b => `Anna Berg (booking ${b.ref}) has nothing to pay.`))
    expect(both(id => said(() => d.do('bringBack', { booking: id })))).toEqual(d.h.all('bookings').map((b, i) => `Take back Anna Berg's (booking ${b.ref}) check-out from ${i + 1}. They leave today`))
  })
  it('or one guest with two bookings: the button says which one is cancelled', () => {
    const d = new Desk()
    const one = d.book('Anna Berg', 'r1', 2, 2)
    const two = d.do('newBooking', { guest: one, name: '', type: 'a', from: today + 2, to: today + 4, people: 1, room: 'r2' }).done[0]!.made!
    const nights = 'booking, Sat 26 Dec to Mon 28 Dec'
    expect([d.do('cancel', { booking: one }).said, d.do('cancel', { booking: two }).said]).toEqual([`Cancel Anna Berg's (room 1) ${nights}`, `Cancel Anna Berg's ${nights}`])
    const refs = d.h.all('bookings').map(b => b.ref)
    expect(d.do('bringBack', { booking: one }).said).toBe(`Bring back Anna Berg's (booking ${refs[0]}) ${nights}, in 1, with $200.00 to pay`)
    expect(d.do('bringBack', { booking: two }).said).toBe(`Bring back Anna Berg's ${nights}, in 2, with $200.00 to pay`)
  })
  it('new details stand in the sentence before, and only their kind in the record', () => {
    const d = new Desk()
    d.book('Ann Lee', 'r1', 0, 1, { phone: '+1 555 010 4477' })
    const guest = d.h.all('guests')[0]!.id
    const o = d.do('editGuest', { guest, name: 'Anna Lee', email: 'anna@example.com', phone: '' })
    expect([o.said, o.done[0]!.past]).toEqual(['Change Ann Lee to Anna Lee, email anna@example.com and no phone number', 'Changed Ann Lee to Anna Lee, and the email address and phone number'])
  })
  it('a room that somebody was kept out of is named, not the one they get now', () => {
    const d = new Desk()
    d.guest('Ida Bell', 'r1', 0, 1, 100)
    const bo = d.book('Bo Ek', 'r1', 1, 3)
    d.time(2, 9).do('checkOut', { booking: d.l.guestIn('r1')!.id })
    d.does(step('moveGuest', { booking: bo, room: 'r2' }), step('seeId', { booking: bo, seen: true }))
    expect(d.do('checkIn', { booking: bo }).odd).toBe('Ida Bell was still in 1 on Fri 25 Dec. That night, $100.00, is on the bill of Bo Ek.')
  })
})

describe('housekeeping', () => {
  it('marks a room clean while its guest, who is in the house, waits for it', () => {
    const d = new Desk()
    const [ann, bo] = [d.guest('Ann Lee', 'r1', 0, 3, 300), d.guest('Bo Ek', 'r2', 0, 3, 300)]
    d.do('swapRooms', { a: ann, b: bo })
    // Amira's own copy of the hotel has no names and no prices. It has to come to the same answer as the server.
    const mine = HotelState.from(dataFor('cleaner', d.h.data()), 1)
    const o = must(doOne(mine, 'clean', { room: 'r1', to: 'clean' }, { by: AMIRA, now: d.now }))
    const server = must(doOne(d.h, 'clean', { room: 'r1', to: 'clean' }, { by: AMIRA, now: d.now }))
    expect(o.done[0]!.now).toBe(server.done[0]!.now)
    expect(differ(o.state, HotelState.from(dataFor('cleaner', server.state.data()), 1))).toEqual([])
    const u = undo(o.state, { changes: changesFor('cleaner', server.changes), jobs: ['clean'], at: d.now }, { now: d.now, by: AMIRA, seed: 'u' })
    expect(u.ok ? '' : u.error).toBe('')
  })
  it('is here after all when somebody who was marked as away starts a room, and gets work again', () => {
    const d = new Desk()
    for (const staff of ['joel', 'amira']) d.do('shift', { staff, here: false })
    for (const room of ['r1', 'r2']) d.do('clean', { room, to: 'dirty' })
    const o = must(doOne(d.h, 'clean', { room: 'r1', to: 'cleaning' }, { by: AMIRA, now: d.now }))
    expect(o.done[0]!.now).toBe('Mark 1 as "being cleaned". Amira is here today after all')
    expect(inspect(o.state, d.now, d.h)).toBe('')
    d.h = o.state
    expect([d.l.cleaners.map(s => s.name), d.l.order('amira').map(r => r.number)]).toEqual([['Amira'], ['1', '2']])
  })
  it('gets the rooms of guests who leave today back as well, when the only cleaner is here again', () => {
    const d = new Desk()
    d.do('shift', { staff: 'joel', here: false })
    d.guest('Cy Ek', 'r3', 0, 1, 150)
    const bo = d.book('Bo Ek', 'r3', 1, 2)
    d.time(1, 9).do('newDay', {})
    d.do('shift', { staff: 'joel', here: false })
    expect(d.l.order('amira').map(r => r.number)).toEqual(['3'])
    d.do('shift', { staff: 'amira', here: false })
    d.do('shift', { staff: 'amira', here: true })
    expect(d.l.order('amira').map(r => r.number)).toEqual(['3'])
    expect(d.l.lateFor(d.h.get('bookings', bo)!)).toBeNull()
  })
  it('has no room on a list that was taken out of the hotel, although somebody once waited for it', () => {
    const d = new Desk()
    d.do('clean', { room: 'r1', to: 'dirty' })
    const ann = d.book('Ann Lee', 'r1', 0, 1)
    d.do('waits', { booking: ann, on: true })
    // On the last morning she can still come, and after check-out time nobody waits for her any more.
    d.time(1, 9).do('dropRoom', { room: 'r1' })
    expect([d.h.get('rooms', 'r1')!.cleanerId, d.l.atTheDesk().length]).toEqual([null, 1])
    expect(d.time(1, 13).l.atTheDesk()).toEqual([])
  })
  it('cleans first for guests who can still come, not for a booking whose nights are over', () => {
    const d = new Desk()
    d.book('Ann Lee', 'r1', 0, 1)
    d.time(2, 9)
    d.book('Bo Ek', 'r2', 2, 2, { eta: 780 })
    d.does(step('shift', { staff: 'joel', here: false }), step('clean', { room: 'r1', to: 'dirty' }), step('clean', { room: 'r2', to: 'dirty' }))
    expect(d.l.order('amira').map(r => r.number)).toEqual(['2', '1'])
  })
})

describe('a report about a room', () => {
  it('keeps every word, or says why it cannot', () => {
    const d = new Desk()
    const long = 'Somebody lies on the bed. '.repeat(12)
    for (const kind of ['inside', 'empty'] as const) {
      expect(d.no('notice', { room: 'r1', kind, text: long })).toBe('The report is too long. Keep it under 200 letters.')
      expect(d.no('notice', { room: 'r1', kind, text: '4111 1111 1111 1111 lies on the table' })).toMatch(/card/)
      expect(d.do('notice', { room: 'r1', kind, text: 'Two suitcases' }).said).toMatch(/Two suitcases$/)
    }
    expect(d.do('notice', { room: 'r2', kind: 'inside' }).said).toBe('Tell the front desk about 2: somebody is still inside')
  })
  it('is one report, however it ends', () => {
    const d = new Desk()
    d.do('notice', { room: 'r1', kind: 'broken', text: 'The lamp is broken.' })
    for (const text of ['The lamp is broken.', 'the lamp is broken', 'The  lamp is broken!!']) expect(d.no('notice', { room: 'r1', kind: 'broken', text })).toBe('The front desk knows about that already.')
    d.do('notice', { room: 'r1', kind: 'broken', text: 'The lamp is gone' })
  })
  it('never ends with two full stops', () => {
    const d = new Desk()
    for (const [room, text] of [['r1', 'Water everywhere!'], ['r2', 'Is the heating off?'], ['r3', 'The door sticks.'], ['r4', 'It smells...']] as const) d.do('notice', { room, kind: 'broken', text })
    expect(['r1', 'r2', 'r3', 'r4'].map(r => d.l.troubleText(r).split(': ')[1])).toEqual(['Water everywhere!', 'Is the heating off?', 'The door sticks.', 'It smells...'])
    const ann = d.book('Ann Lee', 'r1', 0, 1)
    expect(d.l.checklist(d.h.get('bookings', ann)!).find(c => c.key === 'report')!.text).toBe('Lena Ortiz reported a problem in 1 at 11:20 am: Water everywhere!')
  })
})

describe('a message', () => {
  it('for one guest never goes into the conversation with another one', () => {
    const d = new Desk()
    const [ann, bo] = [d.book('Ann Lee', 'r1', 0, 1, { email: 'ann@example.com' }), d.book('Bo Ek', 'r2', 0, 1, { email: 'bo@example.com' })]
    const thread = d.do('message', { booking: ann, text: 'Your room is ready.' }).done[0]!.made!
    expect(d.no('message', { thread, booking: bo, text: 'Your room is ready.' })).toBe('That conversation is with Ann Lee.')
    expect(d.do('message', { thread, booking: ann, text: 'Welcome.' }).said).toBe('Send to Ann Lee: "Welcome."')
  })
  it('stands in one line, because the second line is a warning', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 1, { email: 'ann@example.com' })
    const o = d.do('message', { booking: ann, text: 'Hello Ann,\nYour room is ready.' })
    expect(o.said).toBe('Send to Ann Lee: "Hello Ann, Your room is ready."')
    expect(d.h.all('messages').at(-1)!.text).toBe('Hello Ann,\nYour room is ready.')
  })
})

describe('undo asks what the jobs ask:', () => {
  const NO = 'That cannot be undone now. '
  it('people have a bed in their room', () => {
    const small = `${NO}1 sleeps 2. Ann Lee booked for 4 people.`
    const move = new Desk()
    const ann = move.book('Ann Lee', 'r1', 0, 2, { people: 2 })
    const moved = move.do('moveGuest', { booking: ann, room: 'r3' })
    move.do('editBooking', { booking: ann, people: 4 })
    expect(move.undo(moved)).toBe(small)
    const fewer = new Desk()
    const four = fewer.book('Ann Lee', 'r3', 0, 2, { people: 4 })
    const less = fewer.do('editBooking', { booking: four, people: 2 })
    fewer.do('moveGuest', { booking: four, room: 'r1' })
    expect(fewer.undo(less)).toBe(small)
    const other = new Desk()
    const large = other.do('setRoom', { room: 'r1', type: 'b' })
    other.book('Ann Lee', 'r1', 0, 2, { people: 4 })
    expect(other.undo(large)).toBe(small)
    const type = new Desk()
    const sleeps = type.do('setType', { type: 'a', sleeps: 4 })
    type.book('Ann Lee', null, 0, 2, { people: 4 })
    expect(type.undo(sleeps)).toBe(`${NO}Small sleeps 2. Ann Lee booked for 4 people.`)
  })
  it('money keeps its currency, and cleaning ends after it begins', () => {
    const d = new Desk()
    const yen = d.do('setHotel', { currency: 'JPY' })
    d.book('Ann Lee', 'r1', 0, 2)
    expect(d.undo(yen)).toBe(`${NO}The currency cannot change once there are bookings.`)
    const later = d.do('setHotel', { cleanUntil: 20 * 60 })
    d.do('setHotel', { cleanFrom: 18 * 60 })
    expect(d.undo(later)).toBe(`${NO}Cleaning has to end after it begins.`)
  })
  it('a room has its place in the building', () => {
    const d = new Desk()
    const { building } = d.h.hotel
    const rooms = () => d.l.rooms.map(({ number, typeId, wing, floor, side, slot }) => ({ number, type: typeId, wing, floor, side, slot }))
    const higher = d.do('setBuilding', { building: { floors: 3, wings: building.wings.map(w => (w.id === 'main' ? { ...w, floors: 3 } : w)) }, rooms: rooms() })
    d.do('addRooms', { rooms: [{ number: '301', type: 'a', wing: 'main', floor: 3, side: 'south', slot: 0 }] })
    expect(d.undo(higher)).toBe(`${NO}Room 301 would have no place in the building.`)
  })
  it('but a cancellation is taken back at once, also when the room sleeps fewer people by now', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r3', 0, 2, { people: 4 })
    d.do('setType', { type: 'b', sleeps: 3 })
    const cancelled = d.do('cancel', { booking: ann })
    expect(d.undo(cancelled)).toBe('')
    expect([d.h.get('bookings', ann)!.status, d.room(ann)]).toEqual(['booked', '3'])
  })
  it('two rooms never look the same', () => {
    const d = new Desk()
    const two = d.do('setRoom', { room: 'r2', number: '22' })
    d.do('setRoom', { room: 'r1', number: '2' })
    expect(d.undo(two)).toBe(`${NO}There is already a room 2.`)
  })
})

describe('undo', () => {
  it('of an order with two steps about one thing takes both back', () => {
    const d = new Desk()
    d.do('clean', { room: 'r1', to: 'dirty' })
    const before = d.h
    const checked = d.does(step('clean', { room: 'r1', to: 'clean' }), step('clean', { room: 'r1', to: 'checked' }))
    expect([d.undo(checked), differ(d.h, before)]).toEqual(['', []])
    const ann = d.book('Ann Lee', 'r2', 0, 2)
    const longer = d.does(step('changeDates', { booking: ann, to: today + 4 }), step('moveGuest', { booking: ann, room: 'r3' }), step('moveGuest', { booking: ann, room: 'r4' }))
    expect([d.undo(longer), d.room(ann), d.h.get('bookings', ann)!.to]).toEqual(['', '2', today + 2])
  })
  it('of a new room type leaves the nights since then as they were sold', () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 4, 400)
    const big = d.do('setRoom', { room: 'r1', type: 'b' })
    const nights = (...days: number[]) => days.map(n => d.l.typeOn(d.h.get('rooms', 'r1')!, today + n))
    const thursday = () => report(d.l, today, today + 1).types.filter(t => t.nights).map(t => [t.key, t.nights])
    d.time(1, 9)
    expect([nights(-1, 0, 1), thursday()]).toEqual([['a', 'b', 'b'], [['b', 1]]])
    expect(d.undo(big)).toBe('')
    expect([nights(-1, 0, 1), thursday()]).toEqual([['a', 'b', 'a'], [['b', 1]]])
    // On the same day nobody has slept in it yet, so nothing is left of the change.
    const before = d.h
    const again = d.do('setRoom', { room: 'r2', type: 'b' })
    expect([d.undo(again), differ(d.h, before)]).toEqual(['', []])
    // Changed three times on one day, and the first two are taken back, the older one first.
    const [there, back] = ['b', 'a', 'b'].map(type => d.do('setRoom', { room: 'r2', type }))
    expect([d.undo(there!), d.undo(back!)]).toEqual(['', ''])
    expect([-1, 0, 1].map(n => d.l.typeOn(d.h.get('rooms', 'r2')!, today + n))).toEqual(['a', 'a', 'b'])
  })
  it('of a guest who waits does not depend on the rooms of the others', () => {
    const d = new Desk()
    d.do('shift', { staff: 'joel', here: false })
    for (const room of ['r1', 'r2', 'r3', 'r4']) d.do('clean', { room, to: 'dirty' })
    const [bo, ann] = [d.book('Bo Ek', 'r3', 0, 1), d.book('Ann Lee', 'r1', 0, 1)]
    const order = () => d.l.order('amira').map(r => r.number)
    d.do('cleanFirst', { room: 'r2' })
    d.do('waits', { booking: bo, on: true })
    const four = d.do('cleanFirst', { room: 'r4' })
    d.now += 6 * 60_000
    const waits = d.do('waits', { booking: ann, on: true })
    expect(order()).toEqual(['4', '3', '1', '2'])
    // Putting a room first can be taken back too, whoever waits by now.
    expect([d.undo(four), order()]).toEqual(['', ['3', '1', '2', '4']])
    d.do('clean', { room: 'r3', to: 'cleaning' })
    d.do('clean', { room: 'r3', to: 'clean' })
    expect([d.undo(waits), d.h.get('bookings', ann)!.waitingSince, order()]).toEqual(['', null, ['2', '1', '4']])
  })
  it('of what happened to a guest who waits: their room is on a list for as long as they wait', () => {
    const d = new Desk()
    const bo = d.book('Bo Ek', 'r3', 0, 1)
    d.do('clean', { room: 'r3', to: 'dirty' })
    d.do('waits', { booking: bo, on: true })
    const left = d.do('waits', { booking: bo, on: false })
    d.do('cleaner', { room: 'r3', staff: null })
    expect([d.undo(left), !!d.h.get('bookings', bo)!.waitingSince, !!d.h.get('rooms', 'r3')!.cleanerId]).toEqual(['', true, true])
  })
  it('of the waiting works also when the room went to another list and back', () => {
    const d = new Desk()
    const bo = d.book('Bo Ek', 'r3', 0, 1)
    d.do('shift', { staff: 'joel', here: false })
    for (const room of ['r2', 'r3', 'r4']) d.do('clean', { room, to: 'dirty' })
    d.do('shift', { staff: 'joel', here: true })
    d.do('cleaner', { room: 'r3', staff: 'joel' })
    d.do('cleanFirst', { room: 'r4' })
    const away = d.do('shift', { staff: 'joel', here: false })
    const waits = d.do('waits', { booking: bo, on: true })
    expect([d.undo(away), d.undo(waits), d.h.get('bookings', bo)!.waitingSince]).toEqual(['', '', null])
  })
  it('of a price from before a change of the currency brings back the number that people saw', () => {
    const d = new Desk()
    d.do('addType', { name: 'Loft', beds: 'One bed', sleeps: 2, price: 119_00, cleanMinutes: 30 })
    const gone = d.do('dropType', { type: d.l.types.find(t => t.name === 'Loft')!.id })
    d.do('setPrice', { cells: [{ type: 'a', day: today + 3, cents: 94_00 }] })
    const usual = d.do('setPrice', { cells: [{ type: 'a', day: today + 3, cents: null }] })
    d.do('setHotel', { currency: 'KRW' })
    expect([d.undo(gone), d.undo(usual)]).toEqual(['', ''])
    expect([...d.l.types.map(t => t.price), d.l.price('a', today + 3)]).toEqual([100, 150, 119, 94])
  })
})

describe('what would work instead', () => {
  it('a room to clean first is only named when that helps', () => {
    const d = new Desk()
    d.do('shift', { staff: 'joel', here: false })
    const bo = d.guest('Bo Ek', 'r1', 0, 2)
    d.book('Una Cole', 'r2', 0, 2)
    const di = d.book('Di Ma', 'r3', 0, 1)
    for (const room of ['r2', 'r3', 'r4']) d.do('clean', { room, to: 'dirty' })
    d.do('waits', { booking: di, on: true })
    expect(d.no('moveGuest', { booking: bo, room: 'r2' })).toBe('2 is taken by Una Cole from Thu 24 Dec.')
    expect(d.texts('moveGuest', { booking: bo, room: 'r2' })).not.toContain('Clean 2 first')
    // Nobody else needs 4, so it can be cleaned for this.
    expect(d.texts('moveGuest', { booking: bo, room: 'r4' })).toEqual(['4 is ready now, move them there', 'Clean 4 first'])
    const four = d.book('Per Lund', 'r4', 0, 1, { people: 4 })
    expect([d.no('swapRooms', { a: four, b: bo }), d.no('swapRooms', { a: bo, b: four })]).toEqual(['1 sleeps 2. Per Lund booked for 4 people.', '4 is not clean yet.'])
    expect([d.texts('swapRooms', { a: four, b: bo }), d.texts('swapRooms', { a: bo, b: four })]).toEqual([[], []])
  })
  it('nobody gets a time that is after the cleaners have gone home, and nobody waits for that', () => {
    const d = new Desk()
    d.do('shift', { staff: 'joel', here: false })
    const [ann, , , di] = (['r1', 'r2', 'r3', 'r4'] as const).map((room, i) => d.book(['Ann Lee', 'Bo Ek', 'Cy Oz', 'Di Ma'][i]!, room, 0, 1))
    for (const room of ['r1', 'r2', 'r3', 'r4']) d.do('clean', { room, to: 'dirty' })
    d.time(0, 16.25)
    const ready = (id: string) => d.l.checklist(d.h.get('bookings', id)!).find(c => c.key === 'clean')!.text
    expect([ready(ann!), ready(di!)]).toEqual(['Room 1 is ready at 4:45 pm', 'Nobody gets to 4 before cleaning ends at 5:00 pm'])
    // Whoever waits comes first, and 4 takes 45 minutes.
    expect(d.texts('checkIn', { booking: di! })).toEqual(['They wait for 4', '4 is ready now, ID seen, check in'])
    d.time(0, 17.5)
    expect(d.texts('checkIn', { booking: di! })).toEqual(['4 is ready now, ID seen, check in'])
    d.press('checkIn', { booking: di! }, '4 is ready now, ID seen, check in')
    expect(d.room(di!)).toBe('4')
  })
  it('a room that somebody could still begin is not one that nobody gets to', () => {
    const d = new Desk()
    d.do('shift', { staff: 'joel', here: false })
    const [bo, cy, di] = [d.book('Bo Ek', 'r1', 0, 1), d.book('Cy Oz', 'r2', 0, 1), d.guest('Di Ma', 'r3', 0, 2)]
    for (const room of ['r1', 'r2', 'r3']) d.do('clean', { room, to: 'dirty' })
    const ready = (id: string) => d.l.checklist(d.h.get('bookings', id)!).find(c => c.key === 'clean')!.text
    // Di Ma lives there, so no new guest can have the room, although it is cleaned in time.
    expect(ready(di)).toBe('Nobody is cleaning 3 yet')
    d.time(0, 16 + 40 / 60)
    expect([ready(bo), ready(cy)]).toEqual(['Room 1 would only be ready at 5:10 pm, after cleaning ends at 5:00 pm. Ask Amira', 'Nobody gets to 2 before cleaning ends at 5:00 pm'])
    expect(d.no('checkIn', { booking: bo })).toBe('Room 1 would only be ready at 5:10 pm, after cleaning ends at 5:00 pm. Ask Amira.')
    d.do('clean', { room: 'r1', to: 'cleaning' })
    expect(ready(bo)).toBe('Room 1 is ready at 5:10 pm')
  })
  it('the guest before has left perhaps, and nobody wrote it down', () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 1, 100)
    const bo = d.book('Bo Ek', 'r1', 1, 2)
    d.time(1, 14)
    expect(d.no('checkIn', { booking: bo })).toBe('Ann Lee is still in 1.')
    expect(d.press('checkIn', { booking: bo }, 'Ann Lee has left').said).toBe('Check out Ann Lee from 1')
    expect(d.no('checkIn', { booking: bo })).toMatch(/^Room 1 is ready at /)
  })
  it('nobody who does not wait gets a button to come in with, when somebody says that they do not wait', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 2)
    expect(d.no('waits', { booking: ann, on: false })).toBe('Ann Lee is not waiting.')
    expect(d.texts('waits', { booking: ann, on: false })).toEqual([])
  })
  it('two buttons never do the same', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 0, 1)
    d.do('cancel', { booking: ann })
    expect(d.texts('checkIn', { booking: ann })).toEqual(['ID seen, bring the booking back and check in to 1', 'ID seen, bring the booking back and check in to 2', 'Bring the booking back, in 1'])
    const ways = waysFor(d.h, step('checkIn', { booking: ann }), { now: d.now, by: LENA }, 20).map(w => w.text)
    expect(ways.filter(t => t.startsWith('Bring the booking back'))).toEqual(['Bring the booking back, in 1', 'Bring the booking back, in 2', 'Bring the booking back, in 3'])
    // At one in the morning the only night is slept already.
    const bo = d.guest('Bo Ek', 'r2', 0, 1, 100)
    d.time(1, 1)
    expect(d.texts('changeDates', { booking: bo, to: today })).toEqual(['Check out, the bill stays the same'])
  })
  it('leaving today is a check-out, also when they still have to pay or never came', () => {
    const d = new Desk()
    const [ann, bo] = [d.guest('Ann Lee', 'r1', 0, 3), d.book('Bo Ek', 'r2', 0, 2)]
    d.time(1, 10)
    expect(d.no('changeDates', { booking: ann, to: today + 1 })).toBe('They are still here today. Check them out instead.')
    expect(d.texts('changeDates', { booking: ann, to: today + 1 })).toEqual(['Record $100.00 by card, check out, and take off 2 nights', 'Record $100.00 in cash, check out, and take off 2 nights', 'Record $300.00 by card, check out, the bill stays the same'])
    expect(d.no('changeDates', { booking: bo, to: today + 1 })).toBe('Leaving today is a check-out, and Bo Ek has not been checked in.')
    expect(d.texts('changeDates', { booking: bo, to: today + 1 })).toEqual(['They did not come', 'Cancel the booking'])
    expect(d.no('changeDates', { booking: bo, to: today })).toBe('Leaving must be after arriving.')
  })
  it('somebody who was marked as left keeps the leaving day they had, and nobody has to choose another one', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 4, 400)
    d.time(1, 9).do('checkOut', { booking: ann })
    for (const [day, hour] of [[1, 9], [2, 9]] as const) {
      d.time(day, hour)
      expect(d.no('changeDates', { booking: ann, to: today + 4 })).toBe('Ann Lee is marked "left".')
      expect(d.texts('changeDates', { booking: ann, to: today + 4 })).toEqual(['They are still here, until Mon 28 Dec'])
    }
    expect(d.press('changeDates', { booking: ann, to: today + 4 }, 'They are still here, until Mon 28 Dec').said).toBe("Take back Ann Lee's check-out from 1. They stay until Mon 28 Dec")
    expect([d.h.get('bookings', ann)!.status, d.room(ann), d.bill(ann)]).toEqual(['in', '1', [400, 400, 0]])
    // The same for a booking that ended without a stay.
    const bo = d.book('Bo Ek', 'r2', 2, 3)
    d.do('cancel', { booking: bo })
    d.time(3, 10)
    expect(d.texts('changeDates', { booking: bo, to: today + 5 })).toEqual(['Bring the booking back'])
    expect(d.texts('changeDates', { booking: bo, from: today + 3, to: today + 6, room: 'r3' })).toEqual(['Bring the booking back with the new dates'])
  })
  it('a leaving day that has passed is a check-out as well', () => {
    const d = new Desk()
    const [per, ann] = [d.guest('Per Lund', 'r1', 0, 2, 200), d.guest('Ann Lee', 'r2', 0, 3)]
    d.time(2, 10)
    for (const booking of [per, ann]) expect(d.no('changeDates', { booking, to: today + 1 })).toBe('They are still here today. Check them out instead.')
    expect(d.texts('changeDates', { booking: per, to: today + 1 })).toEqual(['Check out, the bill stays the same'])
    expect(d.texts('changeDates', { booking: ann, to: today + 1 })[0]).toBe('Record $200.00 by card, check out, and take off 1 night')
    // Who should have left yesterday did not leave the day before either.
    d.time(3, 10)
    expect(d.texts('changeDates', { booking: per, to: today + 1 })).toEqual(['Check out, the bill stays the same'])
  })
  it('a long stay gets a room that is free every night, and a refusal names the guest who needs the last one', () => {
    const d = new Desk()
    d.do('addRooms', { rooms: ['5', '6'].map((number, slot) => ({ number, type: 'a', wing: 'main', floor: 1, side: 'north' as const, slot })) })
    const id = (number: string) => d.l.rooms.find(r => r.number === number)!.id
    d.book('Eva Lind', id('5'), 10, 1)
    d.book('Fay Moss', id('6'), 11, 1)
    const dan = d.book('Dan Roe', id('1'), 11, 1)
    // Three have no room yet. Tom comes much earlier, Bo has two rooms to choose from, and only room 2 is free for Zoe.
    for (const [name, from, nights] of [['Tom Hale', 1, 1], ['Bo Ek', 9, 2], ['Zoe Hart', 10, 2]] as const) d.book(name, null, from, nights)
    const stay = { name: 'Cy Oz', type: 'a', from: today + 10, to: today + 12, people: 1 }
    expect(d.no('newBooking', stay)).toBe('The last room of the type Small is needed for Zoe Hart.')
    expect(d.texts('newBooking', stay)[0]).toBe('1 for all nights, Dan Roe gets room 5')
    d.press('newBooking', stay, '1 for all nights, Dan Roe gets room 5')
    expect([d.room(dan), d.room(d.l.find('Cy Oz').bookings[0]!.id)]).toEqual(['5', '1'])
  })
  it('new dates that begin later: the button says what they do to the bill', () => {
    const d = new Desk()
    const ann = d.book('Ann Lee', 'r1', 10, 3)
    d.do('pay', { booking: ann, cents: 300_00 })
    const later = (to: number) => ({ booking: ann, from: today + 12, to: today + to, unused: 'keep' }) as const
    expect(d.no('changeDates', later(15))).toBe('To keep the first 2 nights on the bill, leave the dates as they are. They can check in on any day until Tue 5 Jan.')
    expect([15, 17, 14].map(to => d.texts('changeDates', later(to)))).toEqual([['Change the dates, same price'], ['Change the dates, $200.00 more'], ['Change the dates, $100.00 less']])
    // The same when all of the new nights come before the old ones.
    expect(d.texts('changeDates', { booking: ann, from: today + 5, to: today + 9, unused: 'keep' })).toEqual(['Change the dates, $100.00 more'])
    d.press('changeDates', later(17), 'Change the dates, $200.00 more')
    expect(d.bill(ann)).toEqual([500, 300, 200])
  })
  it('a room that is no longer part of the hotel is not offered to the guest who once had it', () => {
    const d = new Desk()
    const una = d.book('Una Cole', 'r2', 0, 2)
    d.time(2, 9).do('dropRoom', { room: 'r2' })
    // In the morning after the last night, and in the afternoon.
    for (const [hour, why] of [[9, 'No room chosen yet.'], [15, "Una Cole's booking ended on Sat 26 Dec. Change the dates first."]] as const) {
      d.time(2, hour)
      expect(d.no('checkIn', { booking: una })).toBe(why)
      expect(d.texts('checkIn', { booking: una })).toEqual(['Let their nights begin today, in 1', 'Let their nights begin today, in 3', 'Let their nights begin today'])
    }
    d.press('checkIn', { booking: una }, 'Let their nights begin today, in 1')
    d.enter(una)
    expect(d.room(una)).toBe('1')
  })
  it('who comes on the last morning and finds no bed gets all of their nights from today on', () => {
    const start = () => {
      const d = new Desk()
      return { d, una: d.book('Una Cole', 'r2', 0, 2) }
    }
    const others = ['1', '3', '4'].map(n => `Let their nights begin today, in ${n}`)
    // Their room is closed since this morning, or somebody else has moved in.
    const a = start()
    a.d.do('block', { room: 'r2', from: today + 2, to: today + 5, why: 'Paint' })
    a.d.time(2, 9)
    expect([a.d.no('checkIn', { booking: a.una }), a.d.texts('checkIn', { booking: a.una })]).toEqual(['Room 2 is closed.', others])
    const b = start()
    b.d.time(2, 8).guest('Di Ma', 'r2', 2, 2)
    b.d.time(2, 9)
    expect([b.d.no('checkIn', { booking: b.una }), b.d.texts('checkIn', { booking: b.una })]).toEqual(['Di Ma is still in 2.', others])
    b.d.press('checkIn', { booking: b.una }, others[0]!)
    b.d.enter(b.una)
    expect([b.d.room(b.una), b.d.h.get('bookings', b.una)!.to]).toEqual(['1', today + 4])
    // They were marked as did not come, and last night every room was taken.
    const c = start()
    c.d.time(1, 9).do('noShow', { booking: c.una })
    const last = ['Al Roe', 'Di Ma', 'Ed Fox', 'Flo Hay'].map((name, i) => c.d.guest(name, `r${i + 1}`, 1, 1, i < 2 ? 100 : 150))
    c.d.time(2, 8).do('checkOut', { booking: last[0]! })
    c.d.do('clean', { room: 'r1', to: 'clean' })
    expect(c.d.no('bringBack', { booking: c.una })).toBe("Una Cole's nights end today, and their room is not free any more.")
    expect(c.d.texts('bringBack', { booking: c.una })).toEqual(['1', '2', '3'].map(n => `Let their nights begin today, in ${n}`))
    expect(c.d.texts('checkIn', { booking: c.una })).toEqual(['ID seen, let their nights begin today and check in to 1', 'Let their nights begin today, in 1', 'Let their nights begin today'])
  })
  it('the guest before has left perhaps: that helps wherever their name stands in the way', () => {
    const d = new Desk()
    d.do('addRooms', { rooms: [{ number: '5', type: 'a', wing: 'main', floor: 1, side: 'north', slot: 0 }] })
    const five = d.l.roomNumbered('5')!.id
    const una = d.guest('Una Cole', 'r1', 0, 1, 100)
    const [ann, bo] = [d.guest('Ann Lee', 'r2', 0, 5, 500), d.book('Bo Ek', five, 2, 3)]
    const max = d.book('Max Roth', 'r1', 2, 2)
    d.time(2, 10)
    const has = 'Una Cole has left'
    const why = 'Una Cole is still in 1.'
    // Two who are not here yet swap their rooms.
    const swap = { a: max, b: bo }
    expect([d.no('swapRooms', swap), d.texts('swapRooms', swap)]).toEqual([why, [has]])
    // Somebody who is in the house wants that room. It has to be cleaned before they go in.
    d.do('moveGuest', { booking: max, room: 'r3' })
    const move = { booking: ann, room: 'r1' }
    expect([d.no('moveGuest', move), d.texts('moveGuest', move)]).toEqual([why, ['4 instead', has]])
    // A cleaner begins there, somebody walks in, the room is closed or leaves the hotel.
    const walk = { name: 'Cy Oz', type: 'a', from: today + 2, to: today + 3, people: 1, room: 'r1' }
    expect([d.no('clean', { room: 'r1', to: 'cleaning' }), d.no('newBooking', walk), d.no('block', { room: 'r1', from: today + 2, to: today + 4, why: 'Paint' })]).toEqual([why, why, why])
    for (const texts of [d.texts('clean', { room: 'r1', to: 'cleaning' }), d.texts('newBooking', walk), d.texts('block', { room: 'r1', from: today + 2, to: today + 4, why: 'Paint' }), d.texts('dropRoom', { room: 'r1' })]) expect(texts).toContain(has)
    d.press('moveGuest', move, has)
    expect([d.h.get('bookings', una)!.status, d.texts('moveGuest', move)[0]]).toEqual(['out', '1 is ready now, move them there'])
  })
  it('new dates in another room that has to be cleaned first: there is a way for somebody in the house', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.do('shift', { staff: 'joel', here: false })
    for (const room of ['r3', 'r2']) d.do('clean', { room, to: 'dirty' })
    const longer = { booking: ann, to: today + 3, room: 'r2' }
    expect(d.no('changeDates', longer)).toBe('2 is not clean yet.')
    expect(d.texts('changeDates', longer)).toEqual(['2 is ready now, move them there', 'Clean 2 first', 'Move them to 4 now'])
    d.press('changeDates', longer, '2 is ready now, move them there')
    expect([d.room(ann), d.h.get('bookings', ann)!.to]).toEqual(['2', today + 3])
  })
  it('who comes early stays as long as they planned, or until the day they planned', () => {
    const d = new Desk()
    const [bo, cy] = [d.book('Bo Ek', 'r1', 22, 2), d.book('Cy Oz', 'r2', 2, 3)]
    expect(d.texts('checkIn', { booking: bo })).toEqual(['Arrive today, 2 nights, in 1', 'Arrive today, 2 nights, in 2', 'Arrive today, 2 nights, in 3'])
    expect(d.texts('checkIn', { booking: cy })).toEqual(['Arrive today, 3 nights, in 2', 'Arrive today, 3 nights, in 1', 'Arrive today, 5 nights, in 2, $200.00 more'])
    // The nights they come for now can have another price than those they had booked.
    d.do('setPrice', { cells: [today, today + 1].map(day => ({ type: 'a', day, cents: 130_00 })) })
    expect(d.texts('checkIn', { booking: bo })[0]).toBe('Arrive today, 2 nights, in 1, $60.00 more')
    d.time(2, 2)
    expect(d.texts('checkIn', { booking: cy })[0]).toBe('Add the night of Fri 25 Dec, in 2, $130.00 more')
    expect(d.texts('checkIn', { booking: cy })).toContain('Arrive now, 3 nights until Mon 28 Dec, in 2, $30.00 more')
  })
  it('a closed room stays closed for longer, when the guest who has it then gets another one', () => {
    const d = new Desk()
    d.do('block', { room: 'r1', from: today, to: today + 1, why: 'Leak' })
    d.book('Bo Ek', 'r1', 2, 2)
    expect(d.no('openOn', { room: 'r1', to: today + 4 })).toBe('Bo Ek has 1 from Sat 26 Dec. Move them first.')
    expect(d.texts('openOn', { room: 'r1', to: today + 4 })).toEqual(['Bo Ek gets room 2, 1 stays closed until Mon 28 Dec', 'Bo Ek gets room 3, 1 stays closed until Mon 28 Dec', 'Only until Sat 26 Dec'])
    expect(d.texts('block', { room: 'r1', from: today, to: today + 4, why: 'Leak' })[0]).toBe('Bo Ek gets room 2, 1 stays closed until Mon 28 Dec')
    expect(d.texts('openOn', { room: 'r1', to: today })).toEqual(['Open 1 now'])
    d.press('openOn', { room: 'r1', to: today + 4 }, 'Bo Ek gets room 2, 1 stays closed until Mon 28 Dec')
    expect(d.l.closure('r1')!.to).toBe(today + 4)
  })
  it('works that began yesterday are written down from today, and nobody has missed a day that is still ahead', () => {
    const d = new Desk()
    const bo = d.book('Bo Ek', 'r1', 2, 2)
    expect(d.texts('block', { room: 'r2', from: today - 1, to: today + 1, why: 'Leak' })).toEqual(['From today'])
    expect(d.texts('block', { room: 'r2', from: today - 3, to: today, why: 'Leak' })).toEqual([])
    expect(d.no('noShow', { booking: bo })).toBe('Bo Ek arrives on Sat 26 Dec.')
    expect(d.texts('noShow', { booking: bo })).toEqual(['Cancel the booking'])
  })
  it('a discount that is larger than what stays on the bill gets smaller', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 3)
    d.do('discount', { booking: ann, cents: 250_00, why: 'Broken heating' })
    d.do('pay', { booking: ann, cents: 50_00 })
    d.time(1, 10)
    const out = { booking: ann, unused: 'off' } as const
    expect(d.no('checkOut', out)).toBe('Without those nights, more was taken off the bill of Ann Lee than is on it. Take back $150.00 of that first.')
    expect(d.texts('checkOut', out)).toEqual(['Take off $100.00 instead of $250.00, and check out'])
    expect(d.texts('changeDates', { booking: ann, to: today + 2 })).toEqual(['Take off $200.00 instead of $250.00, and change the dates'])
    d.press('checkOut', out, 'Take off $100.00 instead of $250.00, and check out')
    expect(d.bill(ann)).toEqual([0, 50, -50])
    expect(d.lines(ann).at(-1)).toMatch(/Broken heating/)
  })
  it('personal details can go as soon as nothing is open any more', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1)
    d.time(1, 10).do('checkOut', { booking: ann, owes: 'Card refused' })
    const guest = d.h.get('bookings', ann)!.guestId
    expect(d.texts('forget', { guest })).toEqual(['Write off $100.00, then remove the details'])
    d.book('Ann Lee', 'r2', 5, 2, { guest: ann })
    expect(d.texts('forget', { guest })).toEqual(['Cancel the booking for Tue 29 Dec to Thu 31 Dec, write off $100.00, then remove the details'])
    d.press('forget', { guest }, 'Cancel the booking for Tue 29 Dec to Thu 31 Dec, write off $100.00, then remove the details')
    expect(d.h.get('guests', guest)!.forgotten).toBe(true)
    const bo = d.guest('Bo Ek', 'r3', 1, 2, 300)
    d.time(2, 9).do('checkOut', { booking: bo, unused: 'off' })
    expect(d.texts('forget', { guest: d.h.get('bookings', bo)!.guestId })).toEqual(['Refund $150.00, then remove the details'])
  })
  it('a guest who should have left stays until tomorrow, and the button says what that costs', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1, 100)
    d.time(2, 10)
    expect(d.texts('moveGuest', { booking: ann, room: 'r2' })).toEqual(['They stay until Sun 27 Dec, in 2, $200.00 more'])
    expect(d.texts('block', { room: 'r1', from: today + 2, to: today + 5, why: 'Leak' })[0]).toBe('Ann Lee stays until Sun 27 Dec in 2, $200.00 more, then close 1')
  })
})

describe('what would work instead, when every room of one type is promised', () => {
  /** Six rooms of the type Small and two of the type Big. Whoever books a small one now gets its number on arrival. */
  const hotel = () => {
    const d = new Desk()
    d.do('addRooms', { rooms: ['5', '6', '7', '8'].map((number, slot) => ({ number, type: 'a', wing: 'main', floor: 1, side: 'north' as const, slot })) })
    return d
  }
  const five = (d: Desk) => d.l.rooms.find(r => r.number === '5')!.id
  /** So many of them are promised for these nights. */
  const promise = (d: Desk, n: number, from = 0, nights = 1) => ['Kay Bell', 'Lou Lund', 'Max Cole', 'Nan Roth', 'Oda Kern', 'Pim Hale'].slice(0, n).map(name => d.book(name, null, from, nights))
  const leak = (d: Desk, from: number, to: number, room = 'r1') => ({ room, from: d.l.today + from, to: d.l.today + to, why: 'Water' })

  it('somebody comes a day early and gets one of the others', () => {
    const d = hotel()
    const bo = d.book('Bo Ek', 'r1', 1, 2)
    promise(d, 6)
    expect(d.no('checkIn', { booking: bo })).toBe('Bo Ek arrives on Fri 25 Dec, not today.')
    expect(d.texts('checkIn', { booking: bo })).toEqual(['Arrive today, 2 nights, in 3', 'Arrive today, 2 nights, in 4', 'Arrive today, 3 nights, in 3, $100.00 more'])
    const dates = { booking: bo, from: today, to: today + 1 }
    expect(d.no('changeDates', dates)).toBe('No room of the type Small would be left for Pim Hale on Thu 24 Dec.')
    expect(d.texts('changeDates', dates)).toEqual(['Pim Hale gets room 3, Bo Ek stays in 1', 'Pim Hale gets room 4, Bo Ek stays in 1', '3 for all nights'])
    d.press('changeDates', dates, '3 for all nights')
    expect(d.room(bo)).toBe('3')
  })
  it('there is water in a room: its guest moves into one that nobody else needs, and so does whoever comes after them', () => {
    const d = hotel()
    const ann = d.guest('Ann Lee', 'r1', 0, 1)
    promise(d, 5)
    expect(d.no('block', leak(d, 0, 1))).toBe('Ann Lee has 1 from Thu 24 Dec. Move them first.')
    expect(d.texts('block', leak(d, 0, 1))).toEqual(['Move Ann Lee to 3 now, then close 1', 'Move Ann Lee to 4 now, then close 1'])
    const bo = d.book('Bo Ek', 'r1', 1, 1)
    expect(d.texts('block', leak(d, 0, 3))).toEqual(['Move Ann Lee to 3 now, Bo Ek gets room 2, then close 1', 'Move Ann Lee to 4 now, Bo Ek gets room 2, then close 1', 'Bo Ek gets room 2, then close it from Fri 25 Dec, when Ann Lee has left'])
    d.press('block', leak(d, 0, 3), 'Move Ann Lee to 3 now, Bo Ek gets room 2, then close 1')
    expect([d.room(ann), d.room(bo), d.l.closure('r1')!.to]).toEqual(['3', '2', today + 3])
  })
  it('works begin while somebody still lives there: they can move before', () => {
    const d = new Desk()
    d.guest('Ann Lee', 'r1', 0, 4)
    expect(d.no('block', leak(d, 2, 6))).toBe('Ann Lee has 1 from Thu 24 Dec. Move them first.')
    expect(d.texts('block', leak(d, 2, 6))).toEqual(['Move Ann Lee to 2 now, then close 1', 'Move Ann Lee to 3 now, then close 1', 'Close it from Mon 28 Dec, when Ann Lee has left'])
    // Whoever has left before that is in nobody's way.
    const bo = d.book('Bo Ek', 'r1', 5, 2)
    expect(d.texts('block', leak(d, 5, 6))).toEqual(['Bo Ek gets room 2, then close 1', 'Bo Ek gets room 3, then close 1', 'Bo Ek gets room 4, then close 1'])
    expect(d.room(bo)).toBe('1')
  })
  it('a room is closed next week, stays closed for longer or leaves the hotel: whoever has it then gets another type', () => {
    const d = hotel()
    const bo = d.book('Bo Ek', 'r1', 5, 2)
    promise(d, 5, 5, 2)
    expect(d.texts('block', leak(d, 5, 7))).toEqual(['Bo Ek gets room 3, then close 1', 'Bo Ek gets room 4, then close 1'])
    expect(d.texts('dropRoom', { room: 'r1' })).toEqual(['Bo Ek gets room 3, then remove 1', 'Bo Ek gets room 4, then remove 1'])
    d.do('block', leak(d, 0, 1))
    expect(d.texts('openOn', { room: 'r1', to: today + 7 })).toEqual(['Bo Ek gets room 3, 1 stays closed until Thu 31 Dec', 'Bo Ek gets room 4, 1 stays closed until Thu 31 Dec', 'Only until Tue 29 Dec'])
    d.press('openOn', { room: 'r1', to: today + 7 }, 'Bo Ek gets room 3, 1 stays closed until Thu 31 Dec')
    expect([d.room(bo), d.l.closure('r1')!.to]).toEqual(['3', today + 7])
  })
  it('somebody stays longer or wants a certain room: whoever has it then gets another type', () => {
    const d = hotel()
    const [ann, bo] = [d.guest('Ann Lee', 'r1', 0, 2), d.book('Bo Ek', 'r1', 2, 2)]
    promise(d, 5, 2, 2)
    expect(d.no('changeDates', { booking: ann, to: today + 4 })).toBe('1 is taken by Bo Ek from Sat 26 Dec. Move one of them first.')
    expect(d.texts('changeDates', { booking: ann, to: today + 4 })[0]).toBe('Bo Ek gets room 3, Ann Lee stays in 1')
    const cy = d.book('Cy Oz', 'r4', 2, 2)
    expect(d.texts('moveGuest', { booking: cy, room: 'r1' })).toEqual(['Bo Ek gets room 3, Cy Oz gets room 1', '3 instead'])
    d.press('moveGuest', { booking: cy, room: 'r1' }, 'Bo Ek gets room 3, Cy Oz gets room 1')
    expect([d.room(cy), d.room(bo)]).toEqual(['1', '3'])
  })
  it('only guests of those nights get another room, and never more of them than it takes', () => {
    const d = hotel()
    for (let i = 0; i < 7; i++) d.book(`Later ${'ABCDEFG'[i]}`, null, 10 + i, 1)
    promise(d, 6)
    expect(d.no('block', leak(d, 0, 1))).toBe('No room of the type Small would be left for Pim Hale on Thu 24 Dec.')
    expect(d.texts('block', leak(d, 0, 1))).toEqual(['Pim Hale gets room 3, then close 1', 'Pim Hale gets room 4, then close 1'])
    // Every night one small room is free, but only 5 is free for both nights of Zoe, and only 3 instead of it.
    const x = new Desk()
    x.do('addRooms', { rooms: [{ number: '5', type: 'a', wing: 'main', floor: 1, side: 'north', slot: 0 }] })
    for (const [name, room, from, nights] of [['Eva Lind', 'r1', 10, 1], ['Fay Moss', 'r2', 11, 1], ['Gus Hill', 'r4', 10, 2], ['Bo Ek', null, 9, 1], ['Zoe Hart', null, 10, 2]] as const) x.book(name, room, from, nights)
    expect(x.no('block', leak(x, 10, 12, five(x)))).toBe('No room of the type Small would be free for all nights of Zoe Hart.')
    expect(x.texts('block', leak(x, 10, 12, five(x)))).toEqual(['Zoe Hart gets room 3, then close 5'])
  })
  it('two guests who come one after the other can both have the same room', () => {
    const d = new Desk()
    const [ann, bo] = [d.book('Ann Lee', 'r1', 3, 1), d.book('Bo Ek', 'r1', 4, 1)]
    for (const room of ['r3', 'r4']) d.book(`Guest ${room === 'r3' ? 'A' : 'B'}`, room, 3, 2)
    expect(d.texts('block', leak(d, 3, 5))).toEqual(['2 guests get other rooms, then close 1'])
    d.press('block', leak(d, 3, 5), '2 guests get other rooms, then close 1')
    expect([d.room(ann), d.room(bo)]).toEqual(['2', '2'])
  })
  it('when no room is ready, one that still has to be cleaned is better than none', () => {
    const d = new Desk()
    const bo = d.book('Bo Ek', 'r1', 1, 1)
    const cy = d.book('Cy Oz', 'r2', 0, 1)
    d.do('noShow', { booking: cy })
    for (const [name, room] of [['Ann Lee', 'r1'], ['Di Ma', 'r2'], ['Per Lund', 'r3']] as const) d.guest(name, room, 0, 1)
    d.do('clean', { room: 'r4', to: 'dirty' })
    expect(d.texts('checkIn', { booking: bo })).toEqual(['Arrive today, 1 night, in 4, when it is clean', 'Arrive today, 2 nights, in 4, when it is clean, $100.00 more'])
    expect(d.texts('checkIn', { booking: cy })).toEqual(['Bring the booking back, in 4, when it is clean'])
    d.press('checkIn', { booking: cy }, 'Bring the booking back, in 4, when it is clean')
    expect(d.no('checkIn', { booking: cy })).toMatch(/^Room 4 is ready at /)
  })
  it('new dates from today: an empty room comes before one that somebody still has to leave, and the button says who', () => {
    const d = hotel()
    d.guest('Ann Lee', 'r3', 0, 1)
    d.time(1, 9)
    const bo = d.book('Bo Ek', null, 2, 1)
    promise(d, 6, 1)
    expect(d.texts('changeDates', { booking: bo, from: today + 1, to: today + 2 })).toEqual(['4 for all nights', '3 for all nights, when Ann Lee has left'])
  })
  it('a type that costs much more is offered when all the nearer ones are full', () => {
    const d = new Desk()
    const types = ['Loft', 'Suite', 'Attic', 'Cabin', 'Tower'].map((name, i) => {
      d.do('addType', { name, beds: 'One bed', sleeps: 2, price: (110 + 10 * i) * 100, cleanMinutes: 30 })
      const type = d.l.types.find(t => t.name === name)!.id
      d.do('addRooms', { rooms: [{ number: `${20 + i}`, type, wing: 'main', floor: 1, side: 'north', slot: i }] })
      return type
    })
    for (const type of ['a', 'a', 'b', 'b', ...types.slice(0, 4)]) d.book('Kay Bell', null, 0, 2, { type })
    expect(d.texts('newBooking', { name: 'Cy Oz', type: 'a', from: today, to: today + 2, people: 1 })).toEqual(['Tower, $300'])
  })
  it('in a large hotel nobody is sent away while clean rooms are free', () => {
    const d = new Desk(demo()).time(0, 18)
    while (d.l.left('king', today) > 0) d.book('Kay Bell', null, 0, 1, { type: 'king' })
    const all = d.h.all('bookings').filter(b => b.typeId === 'king')
    const [soon, here] = [all.filter(b => b.status === 'booked' && b.from === today + 1), all.filter(b => b.status === 'in' && b.to > today)]
    expect([soon.length > 3, here.length > 3]).toEqual([true, true])
    expect(soon.filter(b => !d.texts('checkIn', { booking: b.id }).length)).toEqual([])
    expect(here.filter(b => !d.texts('block', leak(d, 0, 1, d.l.roomOf(b)!.id)).length)).toEqual([])
  })
})

describe('a text that is too long', () => {
  it('gets the sentence that says how long it may be', () => {
    const d = new Desk()
    const ann = d.guest('Ann Lee', 'r1', 0, 1)
    const long = 'word '.repeat(2000)
    const [ask, guest] = [{ name: 'Bo Ek', type: 'a', from: today, to: today + 1, people: 1 }, d.h.get('bookings', ann)!.guestId]
    const under = (what: string, most: number) => `${what} is too long. Keep it under ${most} letters.`
    d.do('editGuest', { guest, email: 'ann@example.com' })
    for (const more of [{ name: long }, { email: long }, { phone: '1'.repeat(150) }]) {
      const error = 'name' in more ? under('The guest name', 80) : 'email' in more ? 'That email address is too long.' : 'That phone number is too long.'
      expect([d.no('newBooking', { ...ask, ...more }), d.no('editGuest', { guest, ...more })]).toEqual([error, error])
    }
    expect([d.no('newBooking', { ...ask, note: long }), d.no('note', { booking: ann, text: long })]).toEqual([under('The note', 500), under('The note', 500)])
    expect([d.no('checkOut', { booking: ann, owes: long }), d.no('discount', { booking: ann, why: long, cents: 100 })]).toEqual([under('The reason', 120), under('The reason', 120)])
    expect(d.no('block', { room: 'r2', from: today, to: today + 1, why: long })).toBe(under('The reason', 80))
    expect(d.no('charge', { booking: ann, text: long, cents: 100 })).toBe(under('That', 80))
    expect(d.no('notice', { room: 'r2', kind: 'other', text: long })).toBe(under('The report', 200))
    expect(d.no('message', { booking: ann, text: long })).toBe(under('The message', 900))
    expect(d.no('note', { booking: ann, text: 'word '.repeat(5000) })).toBe('That text is too long.')
  })
  it('is no text when nobody can see it', () => {
    const d = new Desk()
    const ann = d.do('newBooking', { name: 'Ann Lee', type: 'a', from: today, to: today + 1, people: 1, note: '\u200b' })
    expect(d.h.all('notes')).toEqual([])
    const guest = ann.changes.find(c => c.t === 'bookings')!.id
    expect(d.do('newBooking', { guest, name: '\u200b', type: 'a', from: today + 3, to: today + 4, people: 1 }).said).toMatch(/^Book Ann Lee, /)
  })
})

describe('prices', () => {
  it('ideas never work against a price that somebody set', () => {
    const d = new Desk()
    d.do('addRooms', { rooms: Array.from({ length: 8 }, (_, i) => ({ number: String(50 + i), type: 'a', wing: 'main', floor: 1, side: 'north' as const, slot: i })) })
    const night = today + 7
    const idea = () => d.l.priceIdea('a', night)
    const price = (cents: number | null) => d.do('setPrice', { cells: [{ type: 'a', day: night, cents }] })
    // A hotel in which nobody has booked yet learns nothing from an empty night.
    expect(idea()).toBeNull()
    for (let i = 0; i < 5; i++) d.book(`Early ${'ABCDE'[i]}x`, null, 12, 1)
    expect(idea()).toEqual({ price: 92_00, why: '10 of 10 still empty' })
    for (const cents of [70_00, 110_00]) {
      price(cents)
      expect(idea()).toBeNull()
    }
    for (let i = 0; i < 9; i++) d.book(`Guest ${'ABCDEFGHI'[i]}x`, null, 7, 1)
    // The last room is worth more, unless somebody asks for more already.
    expect(idea()).toEqual({ price: 115_00, why: 'only 1 of 10 left' })
    price(300_00)
    expect(idea()).toBeNull()
  })
  it('of many room types change for two years in one go', () => {
    const d = new Desk()
    d.does(...Array.from({ length: 12 }, (_, i) => step('addType', { name: `Type ${'ABCDEFGHIJKL'[i]}`, beds: 'One bed', sleeps: 2, price: 100_00, cleanMinutes: 30 })))
    const cells = d.l.types.flatMap(t => Array.from({ length: 730 }, (_, i) => ({ type: t.id, day: today + i, cents: 123_00 })))
    expect(cells.length).toBeGreaterThan(10_000)
    expect(d.do('setPrice', { cells }).said).toBe('Price all room types every night from Thu 24 Dec to Fri 22 Dec 2028: $123.00')
    expect(d.no('setPrice', { cells: [...cells, ...cells, ...cells] })).toBe('That is too much at once. Do it in smaller parts.')
  })
})

describe('a copy of the hotel', () => {
  it('and the hotel it was made from never see what is changed in the other one', () => {
    const h = tiny()
    const call = (x: HotelState, id: string, typeId: string) => x.put('rooms', id, { ...x.get('rooms', id)!, typeId })
    const small = (x: HotelState) => x.by('rooms', 'type', 'a').map(r => r.id).join()
    const one = h.fork()
    call(one, 'r1', 'b')
    const two = one.fork()
    expect([h, one, two].map(small)).toEqual(['r1,r2', 'r2', 'r2'])
    call(one, 'r2', 'b')
    call(two, 'r3', 'a')
    expect([h, one, two].map(small)).toEqual(['r1,r2', '', 'r2,r3'])
  })
})

describe('a very large hotel', () => {
  it('closes all of its rooms for the winter in a moment, and opens them again', () => {
    const building = buildingFrom({ form: 'courtyard', floors: 20, roomsPerFloor: 60, roof: 'flat', shared: ['reception'] })
    const known = tiny().all('rooms')
    const rooms = placesOf(building).map((p, i) => ({ number: known[i]?.number ?? `X${i}`, type: known[i]?.typeId ?? 'a', wing: p.wing, floor: p.floor, side: p.side, slot: p.slot }))
    const d = new Desk()
    d.does({ job: 'setBuilding', args: { building, rooms } })
    const all = d.l.rooms.map(r => r.id)
    const go = (steps: Step[]) => {
      const from = worked()
      d.h = must(doAll(d.h, steps)).state
      return worked() - from
    }
    expect(go(all.map(room => step('block', { room, from: today + 1, to: today + 101, why: 'Winter' })))).toBeLessThan(3000)
    expect([0, 1, 100, 101].map(n => d.l.night(today + n).closed)).toEqual([0, 1200, 1200, 0])
    expect(go(all.map(room => step('unblock', { room })))).toBeLessThan(3000)
    expect(d.l.night(today + 1)).toEqual({ sold: 0, closed: 0, free: 1200, total: 1200 })
  })
})

describe('an order that is far too large', () => {
  it('is given up when its time is over, and nothing of it is done', () => {
    const d = new Desk()
    const steps = ['r1', 'r2', 'r3'].map(room => step('clean', { room, to: 'dirty' }))
    const go = (until?: number) => run(d.h, steps, { now: d.now, by: LENA, seed: 's', ...(until !== undefined && { until }) })
    expect(go(Date.now() - 1)).toEqual({ ok: false, error: 'That is too much at once. Do it in smaller parts.', at: 0 })
    expect([go().ok, go(Date.now() + 60_000).ok]).toEqual([true, true])
  })
})

describe('a room is called late when it will be, and not before', () => {
  const HOUR = 60
  const late = (d: Desk, id: string) => d.l.lateFor(d.h.get('bookings', id)!)
  it('while its guest of last night is still in it', () => {
    const d = new Desk()
    d.guest('Una Cole', 'r2', 0, 1, 100)
    const bo = d.book('Bo Ek', 'r2', 1, 1, { eta: 16 * HOUR })
    // She should have left at 11:00 am. If she goes now, there is enough time.
    expect([12, 14].map(h => late(d.time(1, h), bo))).toEqual([null, null])
    // Now there is not, whenever she goes.
    expect(late(d.time(1, 15.75), bo)).toEqual({ at: null })
    // Nobody who cleans is here: it goes on no list when she leaves.
    d.time(1, 12)
    d.does(...['amira', 'joel'].map(staff => step('shift', { staff, here: false })))
    expect(late(d, bo)).toEqual({ at: null })
  })
  it('when nobody is on it, or somebody waits for it', () => {
    const d = new Desk()
    d.do('clean', { room: 'r1', to: 'dirty' })
    const bo = d.book('Bo Ek', 'r1', 0, 1, { eta: 17 * HOUR })
    expect(late(d, bo)).toBeNull()
    d.do('cleaner', { room: 'r1', staff: null })
    expect(late(d, bo)).toEqual({ at: null })
  })
  it('for its second look only when the guest is nearly here', () => {
    const d = new Desk()
    d.do('setHotel', { secondLook: true })
    const bo = d.book('Bo Ek', 'r1', 0, 1, { eta: 15 * HOUR })
    expect(late(d.time(0, 12), bo)).toBeNull()
    expect(late(d.time(0, 15), bo)).toEqual({ at: null })
  })
})

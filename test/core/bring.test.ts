// Bookings from the program a hotel had before: they come as they were, with the same balance, and never twice.
import { describe, expect, it } from 'vitest'
import { fromIso } from '@/core/days'
import { Look } from '@/core/look'
import { bookingsIn, sourceOf, type Moved, type MovedRoom } from '@/core/moved'
import { report, totals } from '@/core/report'
import { doOne, inspect, must, NOW, refusal, tiny } from './kit'

const day = (text: string) => fromIso(text)!
/** Today in these tests is Thursday 24 December 2026. */
const today = day('2026-12-24')
const DAY = 86_400_000
const room = (x: Partial<MovedRoom> = {}): MovedRoom => {
  const [from, to] = [x.from ?? today + 2, x.to ?? today + 4]
  return { id: '7001', type: 'a', room: 'r1', from, to, status: 'booked', people: 2, prices: Array.from({ length: to - from }, () => 100_00), guest: '', ...x }
}
const moved = (x: Partial<Moved> = {}): Moved => {
  const rooms = x.rooms ?? [room()]
  return { id: '7001', name: 'Ann Lee', email: 'ann@example.com', phone: '+1 906 555 0101', home: '', source: 'Booking.com', made: NOW - 20 * DAY, ended: null, eta: 960, rooms, total: rooms.reduce((n, r) => n + r.prices.reduce((a, b) => a + b, 0), 0), paid: 0, notes: [], ...x }
}
const bring = (bookings: Moved[], h = tiny(), settle = false) => doOne(h, 'bring', { from: 'Cloudbeds', bookings, settle })
/** The hotel afterwards, and it is correct. */
const after = (bookings: Moved[], h = tiny(), settle = false) => {
  const o = must(bring(bookings, h, settle))
  expect(inspect(o.state)).toBe('')
  return { l: Look.at(o.state, NOW), h: o.state, done: o.done[0]! }
}
const of = (l: Look, id: string) => l.h.by('bookings', 'outside', `Cloudbeds ${id}`)[0]!

describe('a booking from another program', () => {
  it('keeps its number, its prices and its balance, and the taxes stand on the bill', () => {
    const { l, done } = after([moved({ total: 230_00, paid: 80_00, notes: ['Needs a cot', 'x'.repeat(700)] })])
    const b = of(l, '7001')
    expect(b).toMatchObject({ ref: 1001, status: 'booked', typeId: 'a', from: today + 2, to: today + 4, people: 2, eta: 960, source: 'Booking.com', prices: [100_00, 100_00], madeAt: NOW - 20 * DAY, idSeen: false, leadId: null, taxedNights: 2 })
    expect(l.guest(b)).toMatchObject({ name: 'Ann Lee', email: 'ann@example.com', phone: '+1 906 555 0101' })
    expect(l.roomOf(b)!.number).toBe('1')
    expect(l.bill(b)).toMatchObject({ charged: 230_00, paid: 80_00, due: 150_00 })
    expect(l.bill(b).rows.map(r => [r.line.text, r.line.cents])).toEqual([['Extras and taxes', 30_00], ['Paid before, in Cloudbeds', -80_00]])
    expect(l.h.by('notes', 'booking', b.id).map(n => n.text.length)).toEqual([11, 480, 220])
    expect([done.now, done.past]).toEqual(['Bring 1 booking over from Cloudbeds', 'Brought 1 booking over from Cloudbeds'])
  })
  it('never counts its money as money of today', () => {
    const { l } = after([moved({ paid: 50_00, made: NOW - 60_000 })])
    for (const x of l.h.all('lines')) expect(l.clock(x.at).day).toBeLessThan(today)
  })
  it('comes once, also when it is sent again with others', () => {
    const { h } = after([moved()])
    expect(refusal(bring([moved()], h))).toBe('It is here already.')
    const { l, done } = after([moved(), moved({ id: '7002', rooms: [room({ id: '7002', room: 'r2' })] })], h)
    expect(l.h.all('bookings')).toHaveLength(2)
    expect(done.past).toBe('Brought 1 booking over from Cloudbeds')
    expect(refusal(bring([moved({ id: '9' }), moved({ id: '9' })], h))).toBe('One of the bookings is in it twice.')
  })
  it('belongs to a guest who was here before, when name and address are the same', () => {
    const { l } = after([moved(), moved({ id: '7002', email: 'ANN@example.com', phone: '', rooms: [room({ id: '7002', room: 'r2' })] }), moved({ id: '7003', email: '', phone: '', rooms: [room({ id: '7003', type: 'b', room: 'r3' })] })])
    expect(of(l, '7002').guestId).toBe(of(l, '7001').guestId)
    // A name alone says nothing.
    expect(of(l, '7003').guestId).not.toBe(of(l, '7001').guestId)
  })
  it('with several rooms becomes one booking for each, and the first one pays for all', () => {
    const rooms = [room(), room({ id: '7001-2', room: 'r2', guest: 'Bo Ek' }), room({ id: '7001-3', type: 'b', room: null })]
    const { l } = after([moved({ rooms, total: 660_00, paid: 600_00 })])
    const all = l.h.by('bookings', 'lead', of(l, '7001').id)
    expect(all.map(b => b.outside)).toEqual(['Cloudbeds 7001', 'Cloudbeds 7001-2', 'Cloudbeds 7001-3'])
    expect(all.map(b => l.name(b))).toEqual(['Ann Lee', 'Bo Ek', 'Ann Lee'])
    // Whatever is still open stands on the bill of whoever booked.
    expect(all.map(b => l.bill(b).due)).toEqual([60_00, 0, 0])
    expect(l.roomOf(all[2]!)).toBeNull()
  })
  it('with several rooms and a large discount leaves no bill below zero', () => {
    const { l } = after([moved({ rooms: [room(), room({ id: '7001-2', room: 'r2' })], total: 150_00, paid: 170_00 })])
    const bills = l.h.by('bookings', 'lead', of(l, '7001').id).map(b => l.bill(b))
    expect(bills.map(b => [b.charged, b.paid, b.due])).toEqual([[0, 20_00, -20_00], [150_00, 150_00, 0]])
  })
  it('of somebody who changed rooms stays one booking', () => {
    const rooms = [room({ from: today - 2, to: today, status: 'in' }), room({ id: '7001-2', type: 'b', room: 'r3', from: today, to: today + 2, status: 'in' })]
    expect(bookingsIn(moved({ rooms }))).toHaveLength(1)
    const { l } = after([moved({ rooms })])
    expect(l.h.all('bookings')).toHaveLength(1)
    expect(l.h.all('stays').map(s => [s.roomId, s.from - today, s.to - today])).toEqual([['r1', -2, 0], ['r3', 0, 2]])
    expect(l.roomOf(of(l, '7001'))!.number).toBe('3')
  })
})

describe('what the booking is today', () => {
  it('somebody in the house is in their room, with the ID seen', () => {
    const { l } = after([moved({ rooms: [room({ from: today - 1, to: today + 1, status: 'in' })] })])
    expect(l.guestIn('r1')!.outside).toBe('Cloudbeds 7001')
    expect(of(l, '7001')).toMatchObject({ status: 'in', idSeen: true })
  })
  it('somebody in the house without a room is refused', () => {
    expect(refusal(bring([moved({ rooms: [room({ from: today - 1, to: today + 1, status: 'in', room: null })] })]))).toBe('Ann Lee would be here without a room.')
  })
  it('a stay that is over is over, also when nobody has closed it there', () => {
    for (const status of ['in', 'booked', 'out'] as const) {
      const { l } = after([moved({ rooms: [room({ from: today - 9, to: today - 7, status })] })])
      expect(of(l, '7001'), status).toMatchObject({ status: 'out', to: today - 7, bookedTo: null })
    }
  })
  it('nights from before the first day here are nights like any other, in the calendar and in the reports', () => {
    const over = (id: string, r: string, from: number, to: number) => moved({ id, rooms: [room({ id, room: r, type: r < 'r3' ? 'a' : 'b', from, to, status: 'out' })], paid: (to - from) * 100_00 })
    // It was set up here today.
    const young = tiny().with(tiny().all('rooms').map(r => ({ t: 'rooms' as const, id: r.id, was: r, now: { ...r, since: today } })))
    const { l, h } = after([over('1', 'r1', today - 40, today - 37), over('2', 'r3', today - 20, today - 18)], young)
    // The whole house stood there on the first of these nights.
    expect(new Set(l.h.all('rooms').map(r => r.since))).toEqual(new Set([today - 40]))
    const sum = totals(report(l, today - 40, today).days)
    expect([sum.sold, sum.room, sum.unused, sum.rooms]).toEqual([5, 500_00, 0, 4 * 40])
    // A later part of them can go back further, but never more than the year that comes over. Newer ones change nothing.
    const later = after([over('3', 'r2', today - 400, today - 360)], h)
    expect(new Set(later.l.h.all('rooms').map(r => r.since))).toEqual(new Set([today - 365]))
    expect(new Set(after([over('4', 'r2', today - 9, today - 8)], later.h).l.h.all('rooms').map(r => r.since))).toEqual(new Set([today - 365]))
    // Whoever only comes later says nothing about it.
    expect(after([moved()], young).l.h.all('rooms').map(r => r.since)).toEqual([today, today, today, today])
  })
  it('somebody who left early pays for all nights, as before', () => {
    const { l } = after([moved({ rooms: [room({ from: today - 2, to: today + 2, status: 'out' })], paid: 400_00 })])
    expect(of(l, '7001')).toMatchObject({ status: 'out', to: today, bookedTo: today + 2 })
    expect(l.bill(of(l, '7001'))).toMatchObject({ charged: 400_00, due: 0 })
    expect(l.freeRooms('a', today, today + 1)).toHaveLength(2)
  })
  it('a cancelled booking holds no room and leaves no debt, only what was kept', () => {
    const cancelled = [room({ status: 'cancelled' })]
    const { l } = after([moved({ rooms: cancelled, total: 200_00, paid: 0 }), moved({ id: '7002', rooms: [{ ...cancelled[0]!, id: '7002' }], total: 50_00, paid: 200_00 })])
    expect(l.freeRooms('a', today + 2, today + 4)).toHaveLength(2)
    expect(l.bill(of(l, '7001'))).toMatchObject({ charged: 0, paid: 0, due: 0 })
    // They still get something back.
    expect(l.bill(of(l, '7002'))).toMatchObject({ charged: 50_00, paid: 200_00, due: -150_00 })
  })
  it('a room that was cancelled in a booking with others is left out', () => {
    const { l } = after([moved({ rooms: [room({ status: 'cancelled' }), room({ id: '7001-2', room: 'r2' })], total: 200_00 })])
    expect(l.h.all('bookings').map(b => [b.outside, b.status, l.roomOf(b)?.number])).toEqual([['Cloudbeds 7001', 'booked', '2']])
  })
  it('old debts can stay behind, those of people who are here cannot', () => {
    const [over, here] = [moved({ rooms: [room({ from: today - 9, to: today - 7, status: 'out' })], paid: 50_00 }), moved({ id: '7002', rooms: [room({ id: '7002', from: today - 1, to: today + 1, status: 'in' })] })]
    const kept = after([over, here]).l
    expect(kept.unsettled().map(x => x.due)).toEqual([150_00])
    const { l } = after([over, here], tiny(), true)
    expect(l.unsettled()).toEqual([])
    expect(l.bill(of(l, '7001')).rows.at(-1)!.line).toMatchObject({ kind: 'discount', text: 'Settled in Cloudbeds', cents: -150_00 })
    expect(l.bill(of(l, '7002')).due).toBe(200_00)
    // More was paid than it cost.
    const { l: more } = after([moved({ rooms: [room({ from: today - 9, to: today - 7, status: 'out' })], paid: 250_00 })], tiny(), true)
    expect(more.unsettled()).toEqual([])
  })
})

describe('what does not fit', () => {
  it('is refused with the name of the guest', () => {
    const no = (r: Partial<MovedRoom>, x: Partial<Moved> = {}) => refusal(bring([moved({ rooms: [room(r)], ...x })]))
    expect(no({ type: 'z' })).toBe('Ann Lee has a room type that is not here.')
    expect(no({ room: 'r9' })).toBe('Ann Lee has a room that is not here.')
    expect(no({ from: today + 2, to: today + 2 })).toBe('Ann Lee has a booking without a night.')
    expect(no({ from: today + 800, to: today + 801 })).toMatch(/^Ann Lee stays until .+\. Rooms are sold up to .+\.$/)
  })
  it('two guests in one room, or more guests than rooms', () => {
    const two = [moved(), moved({ id: '7002', name: 'Bo Ek', rooms: [room({ id: '7002' })] })]
    expect(refusal(bring(two))).toBe('Room 1 would be booked twice on Sat 26 Dec.')
    const three = [1, 2, 3].map(n => moved({ id: `700${n}`, rooms: [room({ id: `700${n}`, room: null })] }))
    expect(refusal(bring(three))).toMatch(/^No room of the type Small would be left for Ann Lee/)
  })
  it('names, addresses and numbers that nobody could type here still come', () => {
    const { l } = after([
      moved({ name: 'Group 4711 <b>TUI</b> 0171 4443322', email: 'none', phone: 'see email' }),
      moved({ id: '7002', name: '', email: '', phone: '', rooms: [room({ id: '7002', room: 'r2', people: 0, prices: [] })], total: 180_00 }),
      moved({ id: '7003', name: 'ann@example.com', email: '', phone: '4111 1111 1111 1111', rooms: [room({ id: '7003', type: 'b', room: 'r3', people: 400 })] }),
    ])
    expect(l.name(of(l, '7001'))).toBe('Group 4711 b TUI /b')
    expect(l.h.by('notes', 'booking', of(l, '7001').id).map(n => n.text)).toEqual(['Email: none', 'Phone: see email'])
    expect(l.name(of(l, '7002'))).toBe('Guest without a name')
    expect(of(l, '7002')).toMatchObject({ people: 1, prices: [0, 0] })
    expect(l.bill(of(l, '7002')).charged).toBe(180_00)
    expect(l.name(of(l, '7003'))).toBe('Guest without a name')
    expect(of(l, '7003').people).toBe(99)
    // The number of a card is nowhere.
    expect(JSON.stringify(l.h.data())).not.toContain('4111')
  })
})

it('where a booking came from gets the name it has here', () => {
  expect(['Booking.com (Channel Collect Booking)', 'Expedia Affiliate', 'Walk-In', 'Website/Booking Engine', 'Phone call', 'Tour Operator Müller', ''].map(sourceOf)).toEqual(['Booking.com', 'Expedia', 'Walk-in', 'Hotel website', 'Phone', 'Tour Operator Müller', 'Phone'])
})

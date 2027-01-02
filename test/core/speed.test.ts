// A click has to show at once, also in the largest hotel. The limits are far above what it takes, because other computers are slower.
import { expect, it } from 'vitest'
import { buildingFrom, numberOf, placesOf } from '@/core/building'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { pack, unpack } from '@/core/pack'
import { report } from '@/core/report'
import { run, undo } from '@/core/run'
import { newHotel } from '@/core/setup'
import { HotelState } from '@/core/state'
import type { Booking, Guest, HotelData, Line, Message, Stay, Thread } from '@/core/types'
import { waysFor } from '@/core/ways'
import { NOW, worked } from './kit'
import { dice } from './play'

const LIMIT = 100

/** 300 rooms, two years of bookings behind it that are still loaded in part, and most nights sold for a year ahead. */
function large(): HotelState {
  const building = buildingFrom({ form: 'corner', floors: 5, roomsPerFloor: 60, roof: 'flat', shared: ['reception', 'restaurant'] })
  const places = placesOf(building)
  const made = newHotel('h-large', {
    name: 'Large', timezone: 'America/New_York', currency: 'USD', checkInFrom: 900, checkOutBy: 660, building, owner: 'Lena Ortiz', email: 'lena@example.com',
    types: [{ name: 'Small', beds: '1 bed', sleeps: 2, price: 10_000, cleanMinutes: 25 }, { name: 'Big', beds: '2 beds', sleeps: 4, price: 15_000, cleanMinutes: 40 }],
    rooms: places.map((p, i) => ({ number: numberOf(p), type: i % 3 ? 0 : 1, wing: p.wing, floor: p.floor, side: p.side, slot: p.slot })),
  }, NOW)
  if (!made.ok) throw new Error(made.error)
  const { data } = made.value
  const today = data.hotel[0]!.openDay
  const [guests, bookings, stays, lines, threads, messages]: [Guest[], Booking[], Stay[], Line[], Thread[], Message[]] = [[], [], [], [], [], []]
  let n = 0
  const d = dice(5)
  const rooms = data.rooms.map((r, i) => ({ ...r, since: today - 400, clean: 'checked' as const, number: r.number, i }))
  for (const r of rooms)
    for (let from = today - 62 - (r.i % 4); from < today + 120; n++) {
      const to = from + d.int(1, 6)
      const status = to < today || (to === today && n % 2) ? 'out' : from < today ? 'in' : 'booked'
      const [id, at] = [`b${n}`, NOW - 86_400_000 * 30]
      guests.push({ id: `g${n}`, name: `Guest${n % 900} Family${n}`, email: `g${n}@example.com`, phone: '', home: '', forgotten: false })
      const prices = Array.from({ length: to - from }, () => 12_000)
      bookings.push({ id, ref: 5000 + n, guestId: `g${n}`, status, typeId: r.typeId, from, to, people: 2, eta: 960, source: 'Phone', prices, idSeen: status !== 'booked', madeAt: at, inAt: status === 'booked' ? null : at, outAt: status === 'out' ? at : null, endedAt: null, bookedTo: null, letOff: false, waitingSince: null, leaveBy: null, outside: null, leadId: null, taxedNights: 0, taxFree: '' })
      stays.push({ id: `s${n}`, roomId: r.id, bookingId: id, from, to, reason: '' })
      if (status === 'out') lines.push({ id: `l${n}`, bookingId: id, kind: 'payment', text: 'Card', cents: -12_000 * (to - from), at, by: 'Lena', voids: null, of: null, taxed: false })
      if (n % 9 === 0) {
        threads.push({ id: `t${n}`, guestId: `g${n}`, name: `Guest${n % 900} Family${n}`, via: 'Email', open: n % 90 === 0, enquiry: null, at, forgotten: false })
        messages.push({ id: `m${n}`, threadId: `t${n}`, from: 'guest', text: 'When is breakfast?', at, by: 'Guest' })
      }
      from = to + (n % 5 === 0 ? 1 : 0)
    }
  const all: HotelData = { ...data, rooms: rooms.map(({ i: _, ...r }) => r), guests, bookings, stays, lines, threads, messages }
  return HotelState.from(all, 1)
}

it('everything a person can click shows within a tenth of a second in a hotel with 300 rooms', async () => {
  const h = large()
  const by = { id: h.all('staff')[0]!.id, name: 'Lena Ortiz', role: 'manager' } as const
  const l = Look.at(h, NOW)
  expect(l.rooms).toHaveLength(300)
  expect(h.all('bookings').length).toBeGreaterThan(12_000)
  const times: [string, number][] = []
  const time = <T,>(what: string, f: () => T): T => {
    // The middle of five, so that one pause to clean up does not count.
    const all = Array.from({ length: 5 }, () => {
      const from = worked()
      const x = f()
      return [worked() - from, x] as const
    }).sort((a, b) => a[0] - b[0])
    times.push([what, all[2]![0]])
    return all[2]![1]
  }
  const text = time('sending the hotel', () => pack(h.data()))
  time('loading the hotel', () => HotelState.from(unpack(text), 1))
  const day = () => Look.at(h.fork(), NOW)
  time('today', () => {
    const x = day()
    return [x.counts(), x.arriving(), x.leaving(), x.missed(), x.atTheDesk(), x.unplaced(), x.unsettled(), x.plan, x.rooms.map(r => x.stateOf(r))]
  })
  time('the next 60 nights', () => {
    const x = day()
    return Array.from({ length: 60 }, (_, i) => [x.night(x.today + i), ...x.types.map(t => x.priceIdea(t.id, x.today + i))])
  })
  time('searching', () => day().find('family77'))
  time('searching with a slip', () => day().find('fmaily'))
  time('a report of a month', () => report(day(), l.today - 30, l.today))
  const guest = l.staying().find(b => b.to > l.today)!
  const leaving = l.leaving()[0]!
  const comes = l.arriving()[0]!
  const free = l.rooms.find(r => !l.conflict(r.id, l.today + 2, l.today + 3))!
  const steps: Record<string, Step[]> = {
    note: [step('note', { booking: guest.id, text: 'Quiet room' })],
    charge: [step('charge', { booking: guest.id, text: 'Minibar', cents: 900 })],
    'pay and leave': [step('pay', { booking: leaving.id, cents: l.bill(leaving).due, how: 'card' }), step('checkOut', { booking: leaving.id })],
    'new booking': [step('newBooking', { name: 'Ann Lee', type: free.typeId, from: l.today + 2, to: l.today + 3, people: 1 })],
    prices: [step('setPrice', { cells: Array.from({ length: 60 }, (_, i) => ({ type: guest.typeId, day: l.today + i, cents: 11_100 + i })) })],
    cancel: [step('cancel', { booking: comes.id })],
    'every room': l.rooms.slice(0, 60).map(r => step('clean', { room: r.id, to: 'dirty' })),
  }
  let done = 0
  for (const [name, s] of Object.entries(steps)) {
    const o = time(name, () => {
      const x = run(h, s, { now: NOW, by, seed: 'speed' })
      if (x.ok) Look.at(x.state, NOW).counts()
      return x
    })
    if (!o.ok) continue
    done++
    time(`undo of ${name}`, () => undo(o.state, { changes: o.changes, jobs: s.map(x => x.job), at: NOW }, { now: NOW, by, seed: 'back' }))
  }
  expect(done).toBeGreaterThan(4)
  const full = l.rooms.find(r => r.typeId === guest.typeId && l.guestIn(r.id) && l.roomOf(guest)?.id !== r.id)!
  time('ways out', () => waysFor(h, step('moveGuest', { booking: guest.id, room: full.id }), { now: NOW, by }))
  time('ways to stay longer', () => waysFor(h, step('changeDates', { booking: guest.id, to: guest.to + 3 }), { now: NOW, by }))
  if (process.env['OUT']) (await import('node:fs')).writeFileSync(process.env['OUT'], `${h.all('bookings').length} bookings\n` + times.map(([a, b]) => `${b.toFixed(1).padStart(7)} ms  ${a}`).join('\n'))
  expect(times.filter(([what, ms]) => ms > (what === 'loading the hotel' || what === 'sending the hotel' ? 400 : LIMIT))).toEqual([])
})

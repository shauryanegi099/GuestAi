// Nights from long ago, put together with the hotel that the browser has already.
import { describe, expect, it } from 'vitest'
import { dayOf } from '@/core/days'
import { Look } from '@/core/look'
import { pack, unpack } from '@/core/pack'
import type { Booking, HotelData, Id } from '@/core/types'
import { joined, monthsOf } from '@/hotel/parts/past'
import { demo, NOW } from '../core/kit'

const h = demo()
const l = Look.at(h, NOW)
/** Everything that belongs to these bookings, as the server sends it. */
function sent(which: (b: Booking) => boolean): HotelData {
  const all = h.data()
  const ids = new Set<Id>(all.bookings.filter(which).map(b => b.id))
  const guests = new Set<Id>(all.bookings.filter(which).map(b => b.guestId))
  const part = { ...all, hotel: [], types: [], rooms: [], staff: [], notes: [], notices: [], threads: [], messages: [], rates: [], guests: all.guests.filter(g => guests.has(g.id)), bookings: all.bookings.filter(b => ids.has(b.id)), stays: all.stays.filter(s => ids.has(s.bookingId!)), lines: all.lines.filter(x => ids.has(x.bookingId)) }
  return unpack(pack(part))
}
const edge = l.today - 30
const old = (b: Booking) => b.to <= edge
/** The hotel without what is older than 30 days, as a browser would have it. */
const young = (() => {
  const gone = h.data()
  const ids = new Set<Id>(gone.bookings.filter(old).map(b => b.id))
  return h.with([
    ...gone.stays.filter(s => ids.has(s.bookingId!)).map(s => ({ t: 'stays' as const, id: s.id, was: s, now: null })),
    ...gone.lines.filter(x => ids.has(x.bookingId)).map(x => ({ t: 'lines' as const, id: x.id, was: x, now: null })),
    ...gone.bookings.filter(b => ids.has(b.id)).map(b => ({ t: 'bookings' as const, id: b.id, was: b, now: null })),
  ])
})()

describe('older months', () => {
  it('are all that these nights touch', () => {
    const [oct, nov, dec, jan] = ([[2026, 10], [2026, 11], [2026, 12], [2027, 1]] as const).map(([y, m]) => dayOf(y, m, 1)!) as [number, number, number, number]
    expect(monthsOf(oct, oct)).toEqual([])
    expect(monthsOf(oct, nov)).toEqual([oct])
    expect(monthsOf(nov - 1, nov + 1)).toEqual([oct, nov])
    expect(monthsOf(oct + 5, jan + 1)).toEqual([oct, nov, dec, jan])
  })
  it('make the hotel whole again, night for night', () => {
    const now = Look.at(joined(young, [sent(b => old(b) && b.from < edge - 15), sent(b => old(b) && b.to > edge - 20)]), NOW)
    for (let day = l.today - 60; day < l.today + 5; day++) expect([day, now.night(day)]).toEqual([day, l.night(day)])
    const some = l.h.all('bookings').filter(old).filter((_, i) => i % 40 === 0)
    expect(some.length).toBeGreaterThan(5)
    for (const b of some) expect([now.name(now.booking(b.id)!), now.bill(now.booking(b.id)!).due, now.roomOf(b)?.number]).toEqual([l.name(b), l.bill(b).due, l.roomOf(b)?.number])
  })
  it('change nothing that the browser knows better', () => {
    const b = l.h.all('bookings').find(x => x.status === 'in')!
    const stay = l.h.by('stays', 'booking', b.id)[0]!
    // Since the month was read, this guest has another name, another room and one more night.
    const other = l.rooms.find(r => r.id !== stay.roomId)!
    const live = h.with([
      { t: 'bookings', id: b.id, was: b, now: { ...b, to: b.to + 1 } },
      { t: 'stays', id: stay.id, was: stay, now: null },
      { t: 'stays', id: 'new', was: null, now: { ...stay, id: 'new', roomId: other.id } },
      { t: 'guests', id: b.guestId, was: h.get('guests', b.guestId)!, now: { ...h.get('guests', b.guestId)!, name: 'Ana Bell' } },
    ])
    const now = joined(live, [sent(x => x.id === b.id)])
    expect(now.get('bookings', b.id)!.to).toBe(b.to + 1)
    expect(now.by('stays', 'booking', b.id).map(s => s.id)).toEqual(['new'])
    expect(now.get('guests', b.guestId)!.name).toBe('Ana Bell')
    expect(now.all('lines').length).toBe(live.all('lines').length)
  })
})

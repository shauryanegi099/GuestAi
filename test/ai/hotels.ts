// Two more hotels for the reader: other money, other room names, other room types, another time zone. Made as a new customer makes one.
import { buildingFrom, numberOf, placesOf } from '@/core/building'
import { step, type Step } from '@/core/jobs'
import { Look } from '@/core/look'
import { run } from '@/core/run'
import { newHotel } from '@/core/setup'
import { HotelState } from '@/core/state'
import type { Actor, Booking, Guest, Line, Stay } from '@/core/types'
import { NOW } from '../core/kit'
import { dice } from '../core/play'

interface Plan {
  name: string
  timezone: string
  currency: string
  owner: Actor
  types: { name: string; beds: string; sleeps: number; price: number; cleanMinutes: number }[]
  /** Number and place in the list of types. */
  rooms: [number: string, type: number][]
  cleaners: string[]
  facts: Record<string, string>
  /** Name, room, first and last day counted from today, people, email. Whoever begins before or on "here" days is checked in. */
  guests: [name: string, room: string, from: number, to: number, people: number, email: string, here?: boolean][]
}

function make(id: string, plan: Plan, now: number): HotelState {
  const { owner, types, rooms } = plan
  const building = buildingFrom({ form: 'straight', floors: 2, roomsPerFloor: rooms.length / 2, roof: 'pitched', shared: ['reception'] })
  const places = placesOf(building)
  const made = newHotel(id, {
    name: plan.name, timezone: plan.timezone, currency: plan.currency, checkInFrom: 15 * 60, checkOutBy: 11 * 60, building, types, owner: owner.name, email: 'owner@example.com',
    rooms: rooms.map(([number, type], i) => ({ number, type, wing: places[i]!.wing, floor: places[i]!.floor, side: places[i]!.side, slot: places[i]!.slot })),
  }, now)
  if (!made.ok) throw new Error(made.error)
  let h = HotelState.from(made.value.data, 1)
  const go = (steps: Step[]) => {
    const o = run(h, steps, { now, by: owner, seed: `m${h.version}`, via: 'hand' })
    if (!o.ok) throw new Error(o.error)
    h = o.state.fork(h.version + 1)
  }
  go([step('setHotel', { facts: plan.facts }), ...plan.cleaners.map(name => step('addStaff', { name, role: 'cleaner', email: '' }))])
  const { today } = Look.at(h, now)
  for (const [name, number, from, to, people, email, here] of plan.guests) {
    const room = h.all('rooms').find(r => r.number === number)!
    go([step('newBooking', { name, email, type: room.typeId, room: room.id, from: today + from, to: today + to, people })])
    const b = h.all('bookings').at(-1)!
    if (here) go([step('seeId', { booking: b.id, seen: true }), step('checkIn', { booking: b.id })])
  }
  return HotelState.from(h.data(), 1)
}

export const HARUKA: Actor = { id: 'n-1', name: 'Haruka Sato', role: 'manager' }
export const KENJI: Actor = { id: 'm1-1', name: 'Kenji', role: 'cleaner' }
/** By the sea in Japan: yen have no smaller unit, rooms are called "12a" and "Villa 3", and at this moment it is already the next morning there. */
export const seaside = (now = NOW) => make('seaside', {
  name: 'Umi House', timezone: 'Asia/Tokyo', currency: 'JPY', owner: HARUKA,
  types: [
    { name: 'Sea view suite', beds: 'One king bed', sleeps: 3, price: 32_000, cleanMinutes: 60 },
    { name: 'Garden', beds: 'Two futons', sleeps: 2, price: 18_000, cleanMinutes: 40 },
    { name: 'Single', beds: 'One futon', sleeps: 1, price: 9_000, cleanMinutes: 25 },
  ],
  rooms: [['12a', 1], ['12b', 1], ['1204', 2], ['Villa 3', 0], ['Villa 12', 0], ['S-1', 2]],
  cleaners: ['Kenji', 'Yumi'],
  facts: { breakfast: 'Breakfast is from 7 to 9 am in the garden house.', wifi: 'The wifi is called Umi. The password is on the desk in your room.' },
  guests: [
    ['Hana Mori', '12a', 0, 2, 2, 'hana@example.com', true],
    ['Tom Baker', 'Villa 3', 0, 4, 2, 'tom@example.com', true],
    ['Aiko Ito', '1204', 0, 1, 1, 'aiko@example.com'],
    ['Lucy Baker', '12b', 1, 3, 2, 'lucy@example.com'],
  ],
}, now)

export const SALMA: Actor = { id: 'n-1', name: 'Salma Nasser', role: 'manager' }
export const RAMI: Actor = { id: 'm1-1', name: 'Rami', role: 'cleaner' }
/** In Kuwait: a dinar has a thousand parts, rooms are called "G1" and "7", and one type has the name of another one inside. */
export const dune = (now = NOW) => make('dune', {
  name: 'Dune Inn', timezone: 'Asia/Kuwait', currency: 'KWD', owner: SALMA,
  types: [
    { name: 'Deluxe', beds: 'One large bed', sleeps: 2, price: 24_500, cleanMinutes: 40 },
    { name: 'Deluxe twin', beds: 'Two single beds', sleeps: 2, price: 26_750, cleanMinutes: 45 },
    { name: 'Family', beds: 'One large bed and two small ones', sleeps: 5, price: 41_000, cleanMinutes: 60 },
  ],
  rooms: [['G1', 0], ['G2', 0], ['7', 1], ['8', 1], ['PH', 2], ['PH 2', 2]],
  cleaners: ['Rami'],
  facts: { way: 'Take exit 7 and follow the sign to the beach.' },
  guests: [
    ['Omar Said', 'G1', 0, 3, 1, 'omar@example.com', true],
    ['Layla Haddad', '7', 0, 1, 2, 'layla@example.com', true],
    ['Noor Aziz', 'PH', 0, 2, 4, ''],
  ],
}, now)

/** 300 rooms with 14,000 bookings, two months behind and four ahead. */
export function large(now = NOW): HotelState {
  const building = buildingFrom({ form: 'corner', floors: 5, roomsPerFloor: 60, roof: 'flat', shared: ['reception', 'restaurant'] })
  const made = newHotel('large', {
    name: 'Grand House', timezone: 'America/New_York', currency: 'USD', checkInFrom: 900, checkOutBy: 660, building, owner: 'Lena Ortiz', email: 'lena@example.com',
    types: [{ name: 'Small', beds: '1 bed', sleeps: 2, price: 10_000, cleanMinutes: 25 }, { name: 'Big', beds: '2 beds', sleeps: 4, price: 15_000, cleanMinutes: 40 }],
    rooms: placesOf(building).map((p, i) => ({ number: numberOf(p), type: i % 3 ? 0 : 1, wing: p.wing, floor: p.floor, side: p.side, slot: p.slot })),
  }, now)
  if (!made.ok) throw new Error(made.error)
  const { data } = made.value
  const today = data.hotel[0]!.openDay
  const [guests, bookings, stays, lines]: [Guest[], Booking[], Stay[], Line[]] = [[], [], [], []]
  const d = dice(5)
  data.rooms.forEach((r, i) => {
    for (let from = today - 62 - (i % 4); from < today + 140; ) {
      const [n, to] = [bookings.length, from + d.int(1, 6)]
      const id = `b${n}`
      const status = to < today || (to === today && n % 2) ? 'out' : from < today ? 'in' : 'booked'
      const at = now - 30 * 86_400_000
      const prices = Array.from({ length: to - from }, () => 12_000)
      guests.push({ id: `g${n}`, name: nameOf(n), email: `g${n}@example.com`, phone: '', home: '', forgotten: false })
      bookings.push({ id, ref: 5000 + n, guestId: `g${n}`, status, typeId: r.typeId, from, to, people: 2, eta: 960, source: 'Phone', prices, idSeen: status !== 'booked', madeAt: at, inAt: status === 'booked' ? null : at, outAt: status === 'out' ? at : null, endedAt: null, bookedTo: null, letOff: false, waitingSince: null, leaveBy: null, outside: null, leadId: null, taxedNights: 0, taxFree: '' })
      stays.push({ id: `s${n}`, roomId: r.id, bookingId: id, from, to, reason: '' })
      if (status === 'out') lines.push({ id: `l${n}`, bookingId: id, kind: 'payment', text: 'Card', cents: -12_000 * (to - from), at, by: 'Lena', voids: null, of: null, taxed: false })
      from = to + (n % 5 ? 0 : 2)
    }
  })
  return HotelState.from({ ...data, rooms: data.rooms.map(r => ({ ...r, since: today - 400, clean: 'clean' as const })), guests, bookings, stays, lines }, 1)
}
const nameOf = (n: number) => `${FIRST[n % 20]} ${LAST[Math.floor(n / 20) % 20]}${ENDS[Math.floor(n / 400) % 40]}`
const ENDS = ' son mann berg feld stein bach thal holm lund gren strom dal ric win ley ton ham ford well wood man er ing ski ova ez ini ard ette ault oux eau ier ens ink stra ma'.split(' ')
const FIRST = 'Ada Ben Cleo Dan Eva Finn Gia Hal Ina Jon Kim Lea Max Nia Oto Pia Rex Sia Tom Una'.split(' ')
const LAST = 'Abel Boyd Cole Dorn Eck Frey Gant Holm Ivey Jost Kern Lund Moss Nash Orr Pell Quin Roth Seld Tate'.split(' ')

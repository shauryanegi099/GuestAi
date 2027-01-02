// A booking as another program had it, in our words. The readers in src/move make these out of what Cloudbeds answers or out of a table, and the job "bring" puts them into the hotel.
import { z } from 'zod'
import type { Cents } from './money'
import { SOURCES, type Booking, type BookingStatus } from './types'

const zText = z.string().max(5000)
const zDay = z.number().int().min(0).max(100_000)
const zCents = z.number().int().min(0).max(2_000_000_000)
/** One room of a booking. type and room: their names over there, and their ids here once somebody has said which is which. */
const zMovedRoom = z.strictObject({
  /** Its number over there. The first room usually has the number of the whole booking. */
  id: z.string().min(1).max(60),
  type: z.string().max(200),
  /** null: no room was chosen yet. */
  room: z.string().max(200).nullable(),
  from: zDay,
  to: zDay,
  status: z.enum(['booked', 'in', 'out', 'cancelled', 'noshow']),
  people: z.number().int().min(0).max(10_000),
  /** One for each night, without the taxes that come on top. */
  prices: z.array(zCents).max(3700),
  /** Whoever sleeps there, if it is somebody else. */
  guest: zText,
})
export const zMoved = z.strictObject({
  /** The number people know the booking by over there. */
  id: z.string().min(1).max(60),
  name: zText,
  email: zText,
  phone: zText,
  /** Where they live, as in places.ts. */
  home: zText.default(''),
  source: zText,
  /** When it was booked. */
  made: z.number().int().min(0).max(1e14),
  /** When it was cancelled. null: it was not, or nobody has said when. */
  ended: z.number().int().min(0).max(1e14).nullable(),
  eta: z.number().int().min(0).max(1679).nullable(),
  rooms: z.array(zMovedRoom).min(1).max(80),
  /** Everything on the bill: nights, taxes, extras. */
  total: zCents,
  paid: zCents,
  notes: z.array(zText).max(20),
})
export type Moved = z.output<typeof zMoved>
export type MovedRoom = Moved['rooms'][number]
/** So many bookings travel at a time. */
export const AT_ONCE = 200

/** Another program only says the day on which somebody came or left. Then the minute is the usual one of the house, and nobody should read it. */
export const onlyDay = (b: Pick<Booking, 'outside'>, when: number) => b.outside !== null && when % 60_000 === 0
/** How a booking of another program is called here: "Cloudbeds 8837261512". */
export const outsideOf = (program: string, id: string) => `${program} ${id}`

const KNOWN: [RegExp, (typeof SOURCES)[number]][] = [
  [/booking\.?com/i, 'Booking.com'], [/expedia|hotels\.com|orbitz|travelocity/i, 'Expedia'], [/airbnb/i, 'Airbnb'], [/agoda/i, 'Agoda'], [/walk.?in/i, 'Walk-in'], [/phone|telephone|call/i, 'Phone'], [/e-?mail/i, 'Email'],
  [/website|booking engine|direct|online/i, 'Hotel website'], [/travel agen/i, 'Travel agent'],
]
/** Where a booking came from, in the words used here. A name that is not known stays as it is. */
export const sourceOf = (said: string): string => KNOWN.find(([like]) => like.test(said))?.[1] ?? (said.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Phone')

/** Statuses for which somebody still needs a room. */
const isOpen = (s: BookingStatus) => s === 'booked' || s === 'in'
/** Whoever changed rooms has one booking with one room after the other. Rooms at the same time are several bookings. The first one is about whoever booked. */
export function bookingsIn(m: Moved): MovedRoom[][] {
  const rows = [...m.rooms].sort((a, b) => a.from - b.from || a.to - b.to)
  const live = rows.filter(r => r.status !== 'cancelled' && r.status !== 'noshow')
  // A room that was cancelled is only worth a line when nothing else is left of the booking.
  const used = live.length ? live : rows
  const names = new Set(used.map(r => r.guest).filter(Boolean))
  const chain = used.length > 1 && names.size < 2 && used.every((r, i) => !i || r.from === used[i - 1]!.to)
  if (!chain) return used.map(r => [r])
  return [used]
}
/** What a booking with one room after the other is as a whole. */
export function statusOf(rows: readonly MovedRoom[]): BookingStatus {
  const all = rows.map(r => r.status)
  if (all.includes('in')) return 'in'
  return all.every(s => s === all[0]) ? all[0]! : all.some(isOpen) ? 'booked' : 'out'
}
export const roomTotal = (m: Moved): Cents => bookingsIn(m).flat().reduce((sum, r) => sum + r.prices.reduce((a, b) => a + b, 0), 0)

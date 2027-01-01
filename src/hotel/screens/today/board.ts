// The numbers and the lines of the dashboard for one day, as plain data. Today it says what is done and what is still to do, on other days what was or will be.
import { shortDate, type Day } from '@/core/days'
import type { Step } from '@/core/jobs'
import { isLive, type Look } from '@/core/look'
import { STATUS, type Booking, type Id } from '@/core/types'
import { natural } from '@/core/words'
import { scaleEnd } from '../../parts/day'
import { canCheckIn, checkIn } from '../../parts/guest'
import { begins, guestsIn, rowOf } from './lists'

export type Tile = 'arriving' | 'leaving' | 'house' | 'staying' | 'new' | 'cancelled' | 'unplaced' | 'missed'
export type Order = 'time' | 'name' | 'room'
export const TILES: readonly { key: Tile; text: string; empty: string; only?: 'today' }[] = [
  { key: 'arriving', text: 'Arrivals', empty: 'Nobody arrives on this day.' },
  { key: 'leaving', text: 'Departures', empty: 'Nobody leaves on this day.' },
  { key: 'house', text: 'In-house', empty: 'Nobody is in the hotel.' },
  { key: 'staying', text: 'Stayovers', empty: 'Nobody stays over this day.' },
  { key: 'new', text: 'Bookings', empty: 'No bookings were made on this day.' },
  { key: 'cancelled', text: 'Cancellations', empty: 'No cancellations on this day.' },
  { key: 'unplaced', text: 'No room yet', empty: 'Every booking has a room.' },
  { key: 'missed', text: 'Did not come', empty: 'Everybody who was expected has come.', only: 'today' },
]

export type Lists = Record<Tile, readonly Booking[]>
/** Who belongs to which number on that day. Every booking is looked at once. */
export function listsOn(l: Look, day: Day): Lists {
  const now = day === l.today
  const [since, until] = [begins(l, day), begins(l, day + 1)]
  const on = (at: number | null) => at !== null && at >= since && at < until
  const lists: Record<Tile, Booking[]> = { arriving: [], leaving: [], house: [], staying: [], new: [], cancelled: [], unplaced: [], missed: [] }
  for (const b of l.h.all('bookings')) {
    if (on(b.madeAt)) lists.new.push(b)
    if (b.status === 'cancelled' && on(b.endedAt)) lists.cancelled.push(b)
    // Whoever was expected earlier and never came is not in the hotel on any other day.
    if (!isLive(b) || (b.status === 'booked' && b.from < l.today)) continue
    if (b.from === day) lists.arriving.push(b)
    if (!now && b.to === day) lists.leaving.push(b)
    if (!now && b.from <= day && b.to > day) lists.house.push(b)
    if (b.from < day && b.to > day && (!now || b.status === 'in')) lists.staying.push(b)
  }
  const byRoom = (a: Booking, b: Booking) => natural(l.roomOf(a)?.number ?? '', l.roomOf(b)?.number ?? '')
  if (now) {
    // The order of the front desk: whoever waits at the desk first, then by the hour. Whoever is done comes last.
    const first = [...guestsIn(l, 'arriving')]
    const known = new Set(first.map(b => b.id))
    lists.arriving = [...first, ...lists.arriving.filter(b => !known.has(b.id)).sort(byRoom)]
    lists.leaving = [...guestsIn(l, 'leaving'), ...l.h.by('bookings', 'status', 'out').filter(b => on(b.outAt)).sort(byRoom)]
    lists.house = [...l.h.by('bookings', 'status', 'in')].sort(byRoom)
    lists.missed = [...guestsIn(l, 'missed')]
  } else for (const key of ['arriving', 'leaving', 'house'] as const) lists[key].sort(byRoom)
  lists.staying.sort(byRoom)
  lists.new.sort((a, b) => b.madeAt - a.madeAt)
  lists.cancelled.sort((a, b) => b.endedAt! - a.endedAt!)
  lists.unplaced = l.unplaced().filter(b => now || b.from === day)
  return lists
}
/** Arrivals that have arrived and departures that have left. */
export const isDone = (tile: Tile, b: Booking) => (tile === 'arriving' ? b.status !== 'booked' : tile === 'leaving' && b.status === 'out')
/** So many are still to do. Only the day itself has any. */
export const leftOf = (tile: Tile, list: readonly Booking[]) => (tile === 'arriving' || tile === 'leaving' ? list.filter(b => !isDone(tile, b)).length : 0)
export const guestsOf = (list: readonly Booking[]) => list.reduce((n, b) => n + b.people, 0)

export function ordered(l: Look, list: readonly Booking[], by: Order): readonly Booking[] {
  if (by === 'time') return list
  const room = (b: Booking) => l.roomOf(b)?.number ?? ''
  return [...list].sort((a, b) => (by === 'name' ? natural(l.name(a), l.name(b)) : (room(a) ? 0 : 1) - (room(b) ? 0 : 1) || natural(room(a), room(b))))
}

export interface Line {
  id: Id
  ref: number
  name: string
  source: string
  room: string
  type: string
  /** What the room is like for somebody who is about to go into it. */
  clean: { text: string; good: boolean } | null
  dates: string
  nights: number
  people: number
  /** steps: one press does it. Without them the button opens the booking, where the reason stands. */
  act: { text: string; steps: readonly Step[] | null } | null
  /** In the place of a button. */
  status: string
  notes: number
  due: number
  waits: boolean
}
function roomFor(l: Look, b: Booking): Line['clean'] {
  const room = l.roomOf(b)
  if (!room || b.status !== 'booked' || b.from > l.today) return null
  if (l.stateOf(room) === 'closed') return { text: 'Closed', good: false }
  if (l.guestIn(room.id)) return { text: 'Guest still inside', good: false }
  if (l.isReady(room)) return { text: 'Clean', good: true }
  return { text: room.clean === 'dirty' ? 'Dirty' : room.clean === 'cleaning' ? 'Being cleaned' : 'To be checked', good: false }
}
function actOf(l: Look, tile: Tile, b: Booking): Line['act'] {
  if (tile === 'missed' || tile === 'unplaced' || (b.status === 'in' && b.to <= l.today)) {
    const act = rowOf(l, b.status === 'in' ? 'leaving' : tile === 'missed' ? 'missed' : 'unplaced', b, scaleEnd(l)).act
    if (act) return act
    return { text: b.status === 'in' ? 'Check out' : 'Open', steps: null }
  }
  if (b.status !== 'booked' || b.from !== l.today) return null
  return canCheckIn(l, b) ? checkIn(l, b) : { text: 'Check in', steps: null }
}
export function lineOf(l: Look, tile: Tile, b: Booking): Line {
  const room = l.roomOf(b)
  return {
    id: b.id, ref: b.ref, name: l.name(b), source: b.source,
    room: room?.number ?? '', type: l.type(room?.typeId ?? b.typeId).name, clean: roomFor(l, b),
    dates: `${shortDate(b.from, l.today)} to ${shortDate(b.to, l.today)}`, nights: b.to - b.from, people: b.people,
    act: actOf(l, tile, b), status: b.status === 'in' ? 'Checked in' : b.status === 'out' ? 'Checked out' : STATUS[b.status],
    notes: l.h.by('notes', 'booking', b.id).length, due: l.bill(b).due, waits: l.h.by('threads', 'guest', b.guestId).some(t => t.open),
  }
}

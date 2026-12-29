// The lists of Today, as plain data: which guests are in them, in which order, and what each line says.
import { epochAt, sayTime, type Day, type Minutes } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { billed, type Look } from '@/core/look'
import type { Booking, Id, RoomState } from '@/core/types'
import { natural, people } from '@/core/words'
import type { TubePart } from '@/ui/tube'
import { roomDay } from '../../parts/day'
import { canCheckIn, checkIn, missing, money, readyText } from '../../parts/guest'

export type Tab = 'arriving' | 'missed' | 'leaving' | 'staying' | 'new' | 'unplaced' | 'cancelled' | 'nights'
export type Sort = 'time' | 'name' | 'room'

export interface Row {
  id: Id
  ref: number
  name: string
  /** When it happens: a time, or a day. */
  at: string
  /** It should have happened by now, or somebody is waiting. */
  now: boolean
  room: string
  roomId: Id | null
  /** Who and how long, small beside the name. */
  more: string
  /** The day of the room, or words in its place. */
  tube: { parts: TubePart[]; comes: Minutes | null } | null
  words: string
  /** When the room is ready. */
  ready: string
  /** What is still missing, or to pay. */
  open: string
  /** What finishes it with one press. always: the button is why somebody looks at this list. */
  act: { text: string; steps: Step[]; always?: boolean } | null
}

const who = (l: Look, b: Booking) => `${people(b.people)}, ${l.nights(b)}`
const row = (l: Look, b: Booking, more: Partial<Row>): Row => {
  const room = l.roomOf(b)
  return { id: b.id, ref: b.ref, name: l.name(b), at: '', now: false, room: room?.number ?? '', roomId: room?.id ?? null, more: who(l, b), tube: null, words: '', ready: '', open: '', act: null, ...more }
}

interface List {
  /** Who is in it, in this order. */
  of(l: Look): readonly Booking[]
  /** What their line says. Only the lines that somebody sees are written. */
  row(l: Look, b: Booking, to: Minutes): Partial<Row>
}
/** The moment a day begins. It is asked once, because a large hotel has thousands of bookings and asking the clock about each of them takes long. */
const begins = (l: Look, day: Day) => epochAt(l.hotel.timezone, day, 0) - l.hotel.clockShift
/** Booked today or yesterday. */
const newOnes = (l: Look) => {
  const since = begins(l, l.today - 1)
  return l.h.all('bookings').filter(b => b.madeAt >= since && b.status !== 'cancelled' && b.status !== 'noshow')
}
const cancelledToday = (l: Look) => {
  const [since, until] = [begins(l, l.today), begins(l, l.today + 1)]
  return l.h.by('bookings', 'status', 'cancelled').filter(b => b.endedAt !== null && b.endedAt >= since && b.endedAt < until)
}

const LISTS: Record<Exclude<Tab, 'nights'>, List> = {
  arriving: {
    of(l) {
      const here = (b: Booking) => (b.waitingSince === null ? 1 : 0)
      return [...l.arriving()].sort((a, b) => here(a) - here(b) || (here(a) ? 0 : a.waitingSince! - b.waitingSince!))
    },
    row(l, b, to) {
      const room = l.roomOf(b)
      return {
        at: b.waitingSince !== null ? 'Here' : b.eta === null ? 'Today' : sayTime(b.eta),
        now: b.waitingSince !== null,
        more: b.waitingSince !== null ? `here since ${sayTime(l.clock(b.waitingSince).minutes)}` : `${who(l, b)}, ${b.source}`,
        tube: room && roomDay(l, room.id, to),
        words: room ? '' : 'No room chosen yet',
        ready: readyText(l, room), open: missing(l, b) || 'nothing',
        act: canCheckIn(l, b) ? checkIn(l, b) : null,
      }
    },
  },
  missed: {
    of: l => l.missed(),
    row: (l, b) => ({ at: l.day(b.from), now: true, words: `${b.source}, they were expected on ${l.day(b.from)}`, open: money(l, b), act: { text: 'They did not come', steps: [step('noShow', { booking: b.id })], always: true } }),
  },
  leaving: {
    of: l => l.leaving(),
    row(l, b, to) {
      const late = b.to < l.today || l.time > l.leavesBy(b)
      const { due } = l.bill(b)
      return {
        at: b.to < l.today ? 'Late' : sayTime(l.leavesBy(b)), now: late,
        more: b.to < l.today ? `should have left on ${l.day(b.to)}` : who(l, b),
        tube: roomDay(l, l.roomOf(b)?.id ?? '', to), open: money(l, b),
        act: due === 0 && b.to === l.today ? { text: 'Check out', steps: [step('checkOut', { booking: b.id })] } : null,
      }
    },
  },
  staying: {
    of: l => l.staying(),
    row: (l, b) => ({ at: l.day(b.to), more: people(b.people), words: `Night ${l.today - b.from + 1} of ${b.to - b.from}`, open: money(l, b) }),
  },
  /** The newest first. */
  new: {
    of: l => newOnes(l).sort((a, b) => b.madeAt - a.madeAt),
    row(l, b) {
      const made = l.clock(b.madeAt)
      return { at: b.from === l.today ? 'Today' : l.day(b.from), more: `${who(l, b)}, ${b.source}`, words: `Booked ${made.day >= l.today ? 'today' : 'yesterday'} at ${sayTime(made.minutes)}`, open: l.money(billed(b).reduce((n, c) => n + c, 0), true) }
    },
  },
  unplaced: {
    of: l => l.unplaced(),
    row(l, b) {
      const best = l.roomsFor(b)[0]
      const type = l.type(b.typeId).name
      return { at: b.from === l.today ? 'Today' : l.day(b.from), now: b.from <= l.today, more: `${who(l, b)}, ${b.source}`, words: best ? type : `${type}, and no single room is free for all nights`, act: best ? { text: `Give them ${best.number}`, steps: [step('moveGuest', { booking: b.id, room: best.id })], always: true } : null }
    },
  },
  cancelled: {
    of: l => cancelledToday(l).sort((a, b) => b.endedAt! - a.endedAt!),
    row: (l, b) => ({ at: l.day(b.from), room: '', roomId: null, more: `${who(l, b)}, ${b.source}`, words: `Cancelled at ${sayTime(l.clock(b.endedAt!).minutes)}`, open: l.bill(b).due ? money(l, b) : '' }),
  },
}
export const guestsIn = (l: Look, tab: Exclude<Tab, 'nights'>) => LISTS[tab].of(l)
export const rowOf = (l: Look, tab: Exclude<Tab, 'nights'>, b: Booking, to: Minutes): Row => row(l, b, LISTS[tab].row(l, b, to))
export const listOf = (l: Look, tab: Exclude<Tab, 'nights'>, to: Minutes): Row[] => guestsIn(l, tab).map(b => rowOf(l, tab, b, to))

const EMPTY: Record<Exclude<Tab, 'nights'>, string> = {
  arriving: 'Everyone expected today has arrived.',
  missed: 'Everybody who was expected has come.',
  leaving: 'Everyone leaving today has checked out.',
  staying: 'Nobody is staying past today.',
  new: 'No new bookings since yesterday.',
  unplaced: 'Every booking has a room.',
  cancelled: 'No cancellations today.',
}
/** What an empty list says. That everybody has come is only true when somebody was expected. */
export function emptyText(l: Look, tab: Exclude<Tab, 'nights'>): string {
  const gone = (is: (b: Booking) => boolean) => l.h.by('bookings', 'status', 'out').some(is)
  if (tab === 'arriving') {
    const came = (b: Booking) => b.from === l.today
    if (!l.h.by('bookings', 'status', 'in').some(came) && !gone(came)) return 'Nobody is expected today.'
  }
  if (tab === 'leaving') {
    const since = begins(l, l.today)
    if (!gone(b => (b.outAt ?? 0) >= since)) return 'Nobody leaves today.'
  }
  return EMPTY[tab]
}
/** How many are in each list, without writing them all. */
export const sizes = (l: Look): Record<Tab, number> => ({
  arriving: l.arriving().length, missed: l.missed().length, leaving: l.leaving().length, staying: l.staying().length,
  new: newOnes(l).length, unplaced: l.unplaced().length, cancelled: cancelledToday(l).length, nights: 0,
})

export function sorted(rows: Row[], by: Sort): Row[] {
  if (by === 'time') return rows
  const first = (r: Row) => (r.at === 'Here' ? 0 : 1)
  return [...rows].sort((a, b) => first(a) - first(b) || (by === 'name' ? natural(a.name, b.name) : (a.room ? 0 : 1) - (b.room ? 0 : 1) || natural(a.room, b.room)))
}

export interface NightRow {
  id: string
  day: Day
  at: string
  sold: number
  closed: number
  free: number
  total: number
  arriving: number
}
/** So many nights stand in the list of the next ones. */
export const NIGHTS = 14
export const nights = (l: Look, many = NIGHTS): NightRow[] =>
  Array.from({ length: many }, (_, i) => {
    const day = l.today + i
    const n = l.night(day)
    return { id: `n${day}`, day, at: i === 0 ? 'Tonight' : l.day(day), sold: n.sold, closed: n.closed, free: n.free, total: n.total, arriving: l.h.by('bookings', 'status', 'booked').filter(b => b.from === day).length }
  })
/** What the hotel looks like on that night. */
export const roomsOn = (l: Look, day: Day): Record<Id, RoomState> => Object.fromEntries(l.rooms.map(r => [r.id, l.stateOn(r, day)]))

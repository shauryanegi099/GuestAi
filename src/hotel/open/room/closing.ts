// Closing a room that somebody has: who needs another one, where they can go, and what is written to them. Pure.
import { firstName } from '@/ai/button'
import { weekday, type Day } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { run } from '@/core/run'
import { HORIZON, type Actor, type Booking, type Id, type Room } from '@/core/types'
import { count } from '@/core/words'
import { canWrite } from '../booking/letters'
import { after } from '../booking/next'

/** What breaks most often. Anything else is written down. */
export const REASONS = ['Air conditioning', 'Water', 'Electricity', 'Furniture'] as const

export interface Wish {
  why: string
  from: Day
  /** The day on which it opens again. */
  to: Day
  /** Rooms that somebody chose instead of the best one, by booking. */
  rooms?: Record<Id, Id>
  /** Words that somebody changed, by booking. null: nothing is written. */
  words?: Record<Id, string | null>
}
export interface Move {
  b: Booking
  /** Where they can go, the best room first. */
  rooms: Room[]
  /** null: no other room fits. */
  to: Room | null
  /** They are in the room now, so somebody has to help them. */
  inside: boolean
  /** What is written to them. null: nothing. undefined: there is no reason to write, or no way. */
  words?: string | null
}
export interface Closing {
  moves: Move[]
  /** Everything that one press does. null: it does not work like this. */
  steps: Step[] | null
  error: string
  /** It works, but somebody should know this before. */
  unusual: string
}
/** Nobody compares more rooms than this. */
const MOST = 8

/** Everybody who has this room in those nights, whoever is in it first. */
function inTheWay(l: Look, room: Room, from: Day, to: Day): Booking[] {
  const all = l.h.by('stays', 'room', room.id).filter(s => s.bookingId !== null && s.from < s.to && s.from < to && from < s.to).sort((a, b) => a.from - b.from)
  return [...new Set(all.map(s => l.booking(s.bookingId)))].filter(b => !!b && (b.status === 'in' || b.status === 'booked')) as Booking[]
}
const sorry = (l: Look, b: Booking, to: Room) => `Hello ${firstName(l.name(b))}, I am sorry about that. Room ${to.number} is clean and ready for you now${to.typeId === b.typeId ? ', at the same price' : ', and you pay what you booked'}. We will help you move your things.`

export function closing(l: Look, by: Actor, room: Room, w: Wish): Closing {
  let now = l
  const steps: Step[] = []
  const letters: Step[] = []
  const moves = inTheWay(l, room, w.from, w.to).map((b): Move => {
    // Every guest who moves takes a room away from the next one.
    const rooms = now.roomsFor(now.booking(b.id) ?? b, { not: [room.id] }).slice(0, MOST)
    const to = rooms.find(r => r.id === w.rooms?.[b.id]) ?? rooms[0] ?? null
    const inside = b.status === 'in'
    if (!to) return { b, rooms, to, inside }
    const go = step('moveGuest', { booking: b.id, room: to.id })
    const o = after(now, [go], by)
    if (o.ok) now = o.look
    steps.push(go)
    // Nobody was ever promised the number of a room. Only whoever has unpacked already needs to know.
    if (!inside || !canWrite(l, b)) return { b, rooms, to, inside }
    const words = w.words?.[b.id] === undefined ? sorry(l, b, to) : w.words[b.id]!
    if (words?.trim()) letters.push(step('message', { booking: b.id, text: words }))
    return { b, rooms, to, inside, words }
  })
  const stuck = moves.find(m => !m.to)
  if (stuck) return { moves, steps: null, error: `${l.person(stuck.b, true)} has ${room.number} then, and no other room fits. ${room.number} is still open.`, unusual: '' }
  const all = [...steps, step('block', { room: room.id, from: w.from, to: w.to, why: w.why }), ...letters]
  const o = run(l.h, all, { now: l.now, by, seed: 'closing', via: 'hand' })
  return o.ok ? { moves, steps: all, error: '', unusual: o.done.map(d => d.unusual).filter(Boolean).join(' ') } : { moves, steps: null, error: o.error, unusual: '' }
}
/** "2 bookings have 109 in those days. There is a room for each." */
export function movesText(l: Look, room: Room, c: Closing): string {
  if (!c.moves.length) return ''
  if (c.moves.length === 1) {
    const [m] = c.moves
    return m!.inside ? `${l.person(m!.b)} is in ${room.number} until ${l.day(m!.b.to)}.` : `${l.person(m!.b)} has ${room.number} from ${l.day(m!.b.from)}.`
  }
  const each = c.moves.every(m => m.to) ? ' There is a room for each.' : ''
  return `${count(c.moves.length, 'booking')} have ${room.number} in those days.${each}`
}

/** "Move Elena, close 109 and send" */
export function closeText(l: Look, room: Room, w: Wish, c: Closing): string {
  const n = c.moves.length
  if (!n) return `Close ${room.number} ${w.from > l.today ? `from ${l.day(w.from)} ` : ''}until ${l.day(w.to)}`
  const send = c.moves.some(m => m.words?.trim())
  const who = n === 1 ? firstName(l.name(c.moves[0]!.b)) : `${n} guests`
  return send ? `Move ${who}, close ${room.number} and send` : `Move ${who} and close ${room.number}`
}

/** Other days on which it can be closed, when it cannot be then: it opens before the guest comes who has nowhere to go, or it closes after they have left. */
export function otherDays(l: Look, by: Actor, room: Room, w: Wish): { text: string; from: Day; to: Day }[] {
  const works = (from: Day, to: Day) => to > from && to <= l.today + HORIZON && closing(l, by, room, { ...w, from, to }).steps !== null
  const found: { text: string; from: Day; to: Day }[] = []
  // Only where somebody comes or goes does it become possible.
  const ahead = l.ahead(room.id)
  const until = ahead.map(s => s.from).sort((a, b) => b - a).find(to => to < w.to && works(w.from, to))
  if (until !== undefined) found.push({ text: `Until ${l.day(until)}`, from: w.from, to: until })
  const long = w.to - w.from
  const from = ahead.map(s => s.to).sort((a, b) => a - b).find(from => from > w.from && works(from, from + long))
  if (from !== undefined) found.push({ text: `From ${l.day(from)} until ${l.day(from + long)}`, from, to: from + long })
  return found
}

/** The days that somebody means most often: "Tomorrow", "Monday", "In a week". */
export function usualEnds(l: Look, from: Day): { text: string; to: Day }[] {
  const start = Math.max(from, l.today)
  const monday = start + ((8 - weekday(start)) % 7 || 7)
  const near = start === l.today
  return [
    { text: near ? 'Tomorrow' : 'The next day', to: start + 1 },
    ...(monday > start + 1 ? [{ text: 'Monday', to: monday }] : []),
    { text: near ? 'In a week' : 'A week later', to: start + 7 },
  ].filter((x, i, all) => all.findIndex(y => y.to === x.to) === i)
}

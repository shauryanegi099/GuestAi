// What a room is right now, what its lines say, and which step comes next. Pure, so that every situation can be tested without a screen.
import { firstName } from '@/ai/button'
import { sayTime, type Day } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { CLEAN, type Actor, type Booking, type Id, type Room, type Stay } from '@/core/types'
import { list } from '@/core/words'
import { expected } from '../../parts/guest'
import { span, type LineText } from '../booking/lines'
import { after, giveRoom, type Foot, type Press } from '../booking/next'

/** The lines of an open room, in the order in which they stand. */
export const LINES = ['guests', 'cleaning', 'problems', 'closing', 'changes'] as const
export type RoomLine = (typeof LINES)[number]
export const TITLES: Record<RoomLine, string> = { guests: 'Guests', cleaning: 'Cleaning', problems: 'Problems', closing: 'Closing', changes: 'Changes' }
/** Housekeeping sees no names, and closes no rooms. */
export const linesFor = (by: Actor): readonly RoomLine[] => (by.role === 'cleaner' ? ['cleaning', 'problems'] : LINES)

const isDesk = (by: Actor) => by.role !== 'cleaner'
/** The room itself tells which of two guests of the same name is meant, unless one follows the other in it. */
const nameOf = (l: Look, by: Actor, b: Booking, beside: Booking | null = null) =>
  !isDesk(by) ? (beside ? 'The next guest' : 'The guest') : beside && beside !== b && l.name(beside) === l.name(b) ? l.person(b) : l.name(b)

/** Whoever gets this room next, and is not in it yet. */
export function nextIn(l: Look, room: Room): Booking | null {
  const all = l.ahead(room.id).map(s => l.booking(s.bookingId)).filter(b => b?.status === 'booked') as Booking[]
  return all.sort((a, b) => a.from - b.from)[0] ?? null
}
/** Works in this room ended today, by the calendar or by hand, and nobody has begun to clean it. */
export function opened(l: Look, room: Room): Stay | null {
  if (room.clean !== 'dirty' || l.guestIn(room.id) || l.stateOf(room) === 'closed') return null
  return l.h.by('stays', 'room', room.id).find(s => s.bookingId === null && s.from < s.to && s.to === l.today) ?? null
}
/** The nights and the reason: "until Mon 28 Dec: Air conditioning", "Thu 7 to Fri 8 Jan: Water" */
export const closedText = (l: Look, s: Stay) => `${s.from > l.today ? span(l, s.from, s.to) : `until ${l.day(s.to)}`}: ${s.reason}`

/** Who comes into it today, and when. */
function comesToday(l: Look, by: Actor, room: Room): string {
  const b = nextIn(l, room)
  if (!b || b.from > l.today) return ''
  const who = nameOf(l, by, b, l.guestIn(room.id) ?? b)
  if (b.waitingSince !== null) return `${who} is waiting for it.`
  if (b.from < l.today) return `${who} was expected on ${l.day(b.from)}.`
  const at = expected(l, b)
  return at > l.time ? `${who} comes today, about ${sayTime(at)}.` : `${who} comes today.`
}

export interface Situation {
  says: string
  /** In smaller letters below it. */
  more: string
}
export function situation(l: Look, room: Room, by: Actor): Situation {
  const inside = l.guestIn(room.id)
  const more = comesToday(l, by, room)
  if (inside) {
    const who = nameOf(l, by, inside)
    if (inside.waitingSince !== null) return { says: `${who} moves in as soon as it is clean.`, more: preparing(l, room) }
    if (l.overstays(room.id)) return { says: `${who} should have left on ${l.day(inside.to)}.`, more }
    if (inside.to > l.today) return { says: `${who} is here until ${l.day(inside.to)}.`, more: room.dnd ? 'They do not want to be disturbed.' : '' }
    const by11 = l.leavesBy(inside)
    return { says: l.time > by11 ? `${who} should have left by ${sayTime(by11)}.` : `${who} leaves today by ${sayTime(by11)}.`, more }
  }
  const closed = l.closure(room.id)
  if (closed && l.stateOf(room) === 'closed') return { says: `Closed ${closedText(l, closed)}.`, more: closed.from < l.today ? `Closed since ${l.day(closed.from)}.` : '' }
  const works = opened(l, room)
  if (works && isDesk(by)) return { says: `Open again since today. ${preparing(l, room)}`, more: [`It was closed since ${l.day(works.from)}: ${works.reason}.`, more].filter(Boolean).join(' ') }
  if (l.stateOf(room) === 'service') return { says: preparing(l, room), more }
  if (!l.isReady(room)) return { says: 'It is clean, and somebody has to check it.', more }
  if (more) return { says: 'It is clean and ready.', more }
  // It is free tonight, and somebody else may come tomorrow.
  const s = l.stayOn(room.id, l.today)
  return { says: s ? 'It is clean and ready.' : 'It is free tonight, and ready.', more: '' }
}
/** The room under the pointer in one line: "118: Priya Nair is here until Sat 26 Dec". night: as it is in another night. */
export function brief(l: Look, room: Room, by: Actor, night: Day | null = null): string {
  if (night === null || night === l.today) return `${room.number}: ${situation(l, room, by).says.replace(/\.$/, '')}`
  const b = l.hadOn(room.id, night)
  return `${room.number}: ${b ? nameOf(l, by, b) : b === null ? 'closed' : 'free'}`
}
/** Who has it, and when it is ready. */
function preparing(l: Look, room: Room): string {
  const who = l.cleanerOf(room)?.name
  const at = l.readyAt(room)
  const ready = at === null ? '' : `, ready about ${sayTime(at)}`
  if (room.clean === 'cleaning') return `${who ?? 'Somebody'} is cleaning it now${ready}.`
  if (room.clean !== 'dirty') return 'It is clean, and somebody has to check it.'
  if (!who) return l.cleaners.length && l.cleaningHours ? 'It needs cleaning, and nobody has it yet.' : 'It needs cleaning, and nobody cleans any more today.'
  const over = l.plan(room.cleanerId!).find(j => j.room.id === room.id)?.over
  return over ? `${who} has it, but cleaning ends at ${sayTime(l.hotel.cleanUntil)} today.` : `${who} cleans it${ready}.`
}

// ---- what the lines say while they are closed
export function textOf(l: Look, room: Room, line: RoomLine): LineText {
  switch (line) {
    case 'guests': {
      const inside = l.guestIn(room.id)
      const next = nextIn(l, room)
      const then = next && `${l.name(next)} from ${next.from === l.today ? 'today' : l.day(next.from)}`
      // Until when they stay is said above.
      if (inside) return { text: `${l.name(inside)}${then ? `, then ${then}` : ` until ${l.day(inside.to)}`}` }
      return then ? { text: then } : { text: 'Nobody booked', quiet: true }
    }
    case 'cleaning': {
      const who = l.cleanerOf(room)?.name
      const by = l.h.get('staff', room.cleanedBy)?.name
      const closed = l.stateOf(room) === 'closed'
      const text = room.clean === 'dirty' ? (who ? `${CLEAN.dirty}, ${who} has it` : closed ? 'After it opens again' : l.guestIn(room.id) ? 'When they leave' : `${CLEAN.dirty}, nobody has it yet`) : `${CLEAN[room.clean]}${who ? `, by ${who}` : by ? `, by ${by}` : ''}`
      return { text: room.dnd ? `${text}. Do not disturb` : text, quiet: closed && room.clean === 'dirty' }
    }
    case 'problems': {
      const [last, ...more] = l.notices(room.id)
      return last ? { text: `${noticeText(last)}${more.length ? `, and ${more.length} more` : ''}`, strong: true } : { text: 'Nothing reported', quiet: true }
    }
    case 'closing': {
      const s = l.closure(room.id)
      return s ? { text: s.from > l.today ? closedText(l, s) : `Closed ${closedText(l, s)}` } : { text: 'Not planned', quiet: true }
    }
    case 'changes': return { text: 'Who did what, and when', quiet: true }
  }
}
const SEEN = { broken: 'Something is broken', inside: 'Somebody is still inside', empty: 'It looks empty', other: 'A message' } as const
export const noticeText = (n: { kind: keyof typeof SEEN; text: string }) => n.text || SEEN[n.kind]

// ---- what can be done
const line = (text: string, to: RoomLine): Press<RoomLine> => ({ text, line: to })
const CLOSE = line('Close the room', 'closing')

export function footOf(l: Look, room: Room, by: Actor): Foot<RoomLine> {
  /** Only what the hotel says yes to. */
  const can = (text: string, ...steps: Step[]): Press<RoomLine> | null => (after(l, steps, by).ok ? { text, steps } : null)
  const mark = (text: string, to: 'dirty' | 'cleaning' | 'clean' | 'checked') => can(text, step('clean', { room: room.id, to }))
  const foot = (go: Press<RoomLine> | null, ...quiet: (Press<RoomLine> | null)[]): Foot<RoomLine> => ({ says: '', go, quiet: quiet.filter(p => p !== null).slice(0, 3) })
  const inside = l.guestIn(room.id)
  if (!isDesk(by)) {
    const report = line('Report something', 'problems')
    if (l.stateOf(room) === 'closed' && !inside) return foot(null, report)
    if (room.clean === 'cleaning') return foot(mark('It is clean', 'clean'), report)
    if (room.clean === 'dirty') return foot(mark('Start cleaning', 'cleaning') ?? mark('It is clean', 'clean'), report)
    return foot(room.clean === 'clean' && l.hotel.secondLook ? mark('It is checked', 'checked') : null, report, inside ? null : mark('It needs cleaning again', 'dirty'))
  }
  if (inside) {
    const open: Press<RoomLine> = { text: `Open ${l.person(inside)}`, booking: inside.ref }
    return foot(null, open, inside.to > l.today ? { text: 'Change room', booking: inside.ref, part: 'room' } : null, l.closure(room.id) ? null : CLOSE)
  }
  if (l.stateOf(room) === 'closed') return foot(null, can('Open it and have it cleaned', step('unblock', { room: room.id })), line('Change the end', 'closing'))
  const works = opened(l, room)
  const first = can('Clean it next', step('cleanFirst', { room: room.id }))
  // It may not be fixed yet, whatever the calendar says.
  if (works) return foot(first, line('Close it again', 'closing'), mark('It is clean', 'clean'))
  const next = nextIn(l, room)
  const comes = next && next.from <= l.today ? next : null
  const open: Press<RoomLine> | null = comes && { text: `Open ${l.person(comes)}`, booking: comes.ref }
  const shut = l.closure(room.id) ? null : CLOSE
  if (l.stateOf(room) === 'service') {
    const clean = mark('It is clean', 'clean')
    if (room.clean === 'cleaning') return foot(clean, open, shut)
    if (!room.cleanerId) return foot(giveRoom(l, room, by) ?? clean, giveRoom(l, room, by) ? clean : null, open, shut)
    // Nobody waits for it, so it can keep its place on the list.
    return comes && first ? foot(first, clean, open, shut) : foot(null, clean, first, open, shut)
  }
  if (!l.isReady(room)) return foot(mark('It is checked', 'checked'), open, shut)
  if (comes) return foot(null, open, shut)
  const free = !l.stayOn(room.id, l.today) && l.canSell(room.typeId, l.today, l.today + 1) > 0
  return foot(free ? { text: `Book it for tonight, ${l.money(l.price(room.typeId, l.today))}`, again: `r${room.number}` } : null, shut)
}

/** What has to be done by hand after a guest got another room because this one was closed. */
export function keysText(l: Look, room: Room, steps: readonly Step[]): string {
  if (!steps.some(s => s.job === 'block' && (s.args as { room: Id }).room === room.id)) return ''
  const moved = steps.flatMap(s => {
    const a = s.args as { booking?: Id; room?: Id }
    const b = s.job === 'moveGuest' ? l.booking(a.booking) : null
    const to = b?.status === 'in' ? l.roomOf(b) : null
    return b && to && to.id === a.room ? [`${firstName(l.name(b))} the key to ${to.number}`] : []
  })
  return moved.length ? `Now give ${list(moved)}, and take back the one to ${room.number}.` : ''
}
/** Who had it before, the last one first: for whatever somebody left behind. */
export function before(l: Look, room: Room, most = 6): { b: Booking; from: number; to: number }[] {
  const all = l.h.by('stays', 'room', room.id).flatMap(s => {
    const b = l.booking(s.bookingId)
    return b && s.from < s.to && s.from < l.today && b.status === 'out' ? [{ b, from: s.from, to: s.to }] : []
  })
  return all.sort((a, b) => b.to - a.to).slice(0, most)
}

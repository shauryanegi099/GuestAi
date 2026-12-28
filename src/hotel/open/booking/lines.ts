// What each line of an open booking says while it is closed: the one thing somebody would have opened it for. Pure.
import { partsOf, sayTime, shortDate, weekdayName, type Day } from '@/core/days'
import { isOpen, type Look } from '@/core/look'
import type { Booking, Message, Note, Thread } from '@/core/types'
import type { LineName } from './next'

export const TITLES: Record<LineName, string> = { dates: 'Dates', bill: 'Bill', room: 'Room', notes: 'Notes', messages: 'Messages', guest: 'Guest', changes: 'Changes' }

/** "Thu 24 to Mon 28 Dec". The month stands only once where that is clear. */
export function span(l: Look, from: Day, to: Day): string {
  const [a, b] = [partsOf(from), partsOf(to)]
  return a.month === b.month && a.year === b.year ? `${weekdayName(from, true)} ${a.date} to ${weekdayName(to, true)} ${shortDate(to, l.today)}` : l.span(from, to)
}

/** How the booking came, behind its number: "from Booking.com", "by phone". */
export function cameBy(source: string): string {
  switch (source) {
    case '': return ''
    case 'Phone':
    case 'Email': return ` by ${source.toLowerCase()}`
    case 'Walk-in': return ', a walk-in'
    case 'Hotel website': return ' from the hotel website'
    case 'Travel agent': return ' through a travel agent'
    default: return ` from ${source}`
  }
}

export const notesOf = (l: Look, b: Booking): Note[] => [...l.h.by('notes', 'booking', b.id)].sort((x, y) => y.at - x.at)
/** The conversations with this guest, the newest first. */
export const threadsOf = (l: Look, b: Booking): Thread[] => [...l.h.by('threads', 'guest', b.guestId)].sort((x, y) => y.at - x.at)
export const messagesOf = (l: Look, t: Thread): Message[] => [...l.h.by('messages', 'thread', t.id)].sort((x, y) => x.at - y.at)

export interface LineText {
  text: string
  /** Nothing there yet, so it stands back. */
  quiet?: boolean
  /** Somebody waits for an answer. */
  strong?: boolean
}
const one = (text: string) => text.replace(/\s+/g, ' ').trim()

export function textOf(l: Look, b: Booking, line: LineName): LineText {
  switch (line) {
    case 'dates': {
      const at = b.status === 'booked' && b.eta !== null ? `, about ${sayTime(b.eta)}` : b.status === 'in' && b.leaveBy !== null ? `, until ${sayTime(b.leaveBy)}` : ''
      return { text: span(l, b.from, b.to) + at }
    }
    case 'bill': {
      const { due, charged, rows } = l.bill(b)
      if (due > 0) return { text: due === charged ? `${l.money(due)} to pay` : `${l.money(due)} to pay of ${l.money(charged)}` }
      if (due < 0) return { text: `The hotel has ${l.money(-due)} to give back` }
      return charged || rows.length ? { text: charged ? `${l.money(charged)}, paid in full` : 'Nothing to pay' } : { text: 'Nothing to pay', quiet: true }
    }
    case 'room': {
      const room = l.roomOf(b)
      if (!room) return { text: `${l.type(b.typeId).name}${isOpen(b) ? ', no room chosen yet' : ''}`, quiet: true }
      return { text: `${room.number}, ${l.type(room.typeId).name}, floor ${room.floor}` }
    }
    case 'notes': {
      const [last] = notesOf(l, b)
      return last ? { text: one(last.text) } : { text: 'No notes', quiet: true }
    }
    case 'messages': {
      const thread = threadsOf(l, b)[0]
      const last = thread && messagesOf(l, thread).at(-1)
      return last ? { text: one(last.text), strong: thread.open && last.from === 'guest' } : { text: 'No messages', quiet: true }
    }
    case 'guest': {
      const g = l.guest(b)
      const text = [g.email, g.phone].filter(Boolean).join(', ')
      return text ? { text } : { text: g.forgotten ? 'Personal details were removed' : 'No email or phone', quiet: true }
    }
    case 'changes': {
      const made = l.clock(b.madeAt).day
      return { text: `Booked ${made === l.today ? 'today' : l.day(made)}${cameBy(b.source)}` }
    }
  }
}

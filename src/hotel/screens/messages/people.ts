// Who has written, in the order in which they are answered, and what the hotel shows for each of them. Pure.
import type { Step } from '@/core/jobs'
import { sayTime } from '@/core/days'
import { nightsOf, type Look } from '@/core/look'
import type { Booking, Id, Message, Thread } from '@/core/types'
import { count, people } from '@/core/words'
import { messagesOf, span } from '../../open/booking/lines'
import { situation } from '../../open/booking/next'
import { stageOf } from '../../scene'
import type { Scene } from '../../theatre/theatre'
import { roomsOn } from '../today/lists'

export interface Person {
  id: Id
  thread: Thread
  /** The last words, of either side. */
  last: Message | null
  /** Since then they wait. Of a conversation that is done: when somebody wrote last. */
  at: number
}
/** Messages that nobody has answered yet. */
export const unanswered = (all: readonly Message[]): Message[] => all.slice(all.findLastIndex(m => m.from === 'hotel') + 1)

/** Whoever has waited longest comes first, and below them what is done, the newest first. */
export function peopleOf(l: Look): { waiting: Person[]; done: Person[] } {
  const [waiting, done]: [Person[], Person[]] = [[], []]
  for (const thread of l.h.all('threads')) {
    if (thread.forgotten) continue
    const all = messagesOf(l, thread)
    const last = all.at(-1) ?? null
    if (thread.open) waiting.push({ id: thread.id, thread, last, at: unanswered(all)[0]?.at ?? last?.at ?? thread.at })
    else done.push({ id: thread.id, thread, last, at: last?.at ?? thread.at })
  }
  const byId = (a: Person, b: Person) => (a.id < b.id ? -1 : 1)
  return { waiting: waiting.sort((a, b) => a.at - b.at || byId(a, b)), done: done.sort((a, b) => b.at - a.at || byId(a, b)) }
}
/** Whoever comes up when this one is answered: the next one below, and after the last one again the first. */
export function nextOf(waiting: readonly Person[], id: Id): Person | null {
  const i = waiting.findIndex(p => p.id === id)
  return waiting[i + 1] ?? waiting.find(p => p.id !== id) ?? null
}

/** "9:06 am", or the day when it was not today. */
export function shortly(l: Look, at: number): string {
  const { day, minutes } = l.clock(at)
  return day === l.today ? sayTime(minutes) : l.day(day)
}
/** What stands in the list below the name. */
export function wordsOf(p: Person): string {
  const text = (p.last?.text ?? '').replace(/\s+/g, ' ').trim()
  return p.last?.from === 'hotel' ? `${p.last.by.split(' ')[0]}: ${text}` : text
}

/** The booking that a guest writes about: they are here, they come next, or they were here last. */
export function bookingOf(l: Look, t: Thread): Booking | null {
  const all = t.guestId ? l.h.by('bookings', 'guest', t.guestId) : []
  const rank = (b: Booking) => ['in', 'booked', 'out', 'noshow', 'cancelled'].indexOf(b.status)
  return [...all].sort((a, b) => rank(a) - rank(b) || (rank(a) < 2 ? a.from - b.from : b.to - a.to))[0] ?? null
}
/** The words on the button that opens it. */
export function placeOf(l: Look, b: Booking): string {
  const room = l.roomOf(b)
  if (b.status !== 'in' && b.status !== 'booked') return `Booking ${b.ref}`
  return room ? `Room ${room.number}` : 'Room not chosen'
}
/** One line about who they are. */
export function aboutOf(l: Look, t: Thread, b: Booking | null): string {
  if (b) return situation(l, b)
  const e = t.enquiry
  if (e) return `Asks for ${count(nightsOf(e), 'night')}, ${span(l, e.from, e.to)}, for ${people(e.people)}.`
  return 'No booking in this name.'
}

/** The hotel turns to the room of the guest. For somebody who asks for a room it shows the ones they could have, on their first night. */
export function sceneOf(l: Look, t: Thread | null, b: Booking | null, steps: readonly Step[]): { scene: Scene; label: string; moment: string | null; room: string | null } {
  const room = b && (b.status === 'in' || b.status === 'booked') ? l.roomOf(b) : null
  if (room) {
    const { move } = stageOf(l, steps)
    return { scene: { shot: { kind: 'room', id: room.id }, lamp: t?.open ? room.id : null, move }, label: `Room ${room.number}`, moment: null, room: room.number }
  }
  const e = !b && t?.open ? t.enquiry : null
  if (!e || e.from < l.today) return { scene: { shot: { kind: 'building' } }, label: 'The hotel now', moment: null, room: null }
  const free = l.types.filter(x => x.sleeps >= e.people).flatMap(x => l.freeRooms(x.id, e.from, e.to))
  const night = `Night of ${l.day(e.from)}`
  return { scene: { shot: { kind: 'building' }, rooms: roomsOn(l, e.from), only: free.map(r => r.id) }, label: `${count(free.length, 'room')} for ${people(e.people)} free. ${night}`, moment: `${free.length || 'No'} ${free.length === 1 ? 'room' : 'rooms'} for ${e.people} free, ${l.day(e.from)}`, room: null }
}

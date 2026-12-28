// What the desk wants to know about a guest at one glance, and what can be done with one press. Pure, for the lists and for the open booking.
import { sayTime, type Minutes } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { tooLate } from '@/core/jobs/guests'
import type { Look } from '@/core/look'
import type { Booking, Room } from '@/core/types'
import { count } from '@/core/words'

/** ID and money: what the desk still needs from a guest who arrives. */
export function missing(l: Look, b: Booking): string {
  const seen = l.checklist(b).find(c => c.key === 'id')?.ok
  const { due } = l.bill(b)
  return [seen ? '' : 'ID', due > 0 ? l.money(due, true) : ''].filter(Boolean).join(', ')
}
/** "1:30 pm", "ready" */
export function readyText(l: Look, room: Room | null): string {
  if (!room) return ''
  if (isFree(l, room)) return 'ready'
  const at = l.readyAt(room)
  return at === null || at <= l.time ? 'not yet' : sayTime(at)
}
/** Somebody could walk into it right now. */
export const isFree = (l: Look, room: Room) => l.isReady(room) && !l.guestIn(room.id) && l.stateOf(room) !== 'closed'
/** Everything is there for this guest to go into their room. A person looks at the ID at the moment of the press. */
export const canCheckIn = (l: Look, b: Booking) => b.status === 'booked' && b.from <= l.today && !tooLate(l, b) && l.checklist(b).every(c => c.ok || c.soft || c.key === 'id')
/** The ID is seen by the person who presses the button, and it is written down in the same moment. */
export function checkIn(l: Look, b: Booking): { text: string; steps: Step[] } {
  const seen = l.checklist(b).find(c => c.key === 'id')?.ok
  const last = step('checkIn', { booking: b.id })
  return seen ? { text: 'Check in', steps: [last] } : { text: 'ID seen, check in', steps: [step('seeId', { booking: b.id, seen: true }), last] }
}
/** "$18.00 to pay", "$20.00 to give back", "paid" */
export const money = (l: Look, b: Booking) => {
  const { due } = l.bill(b)
  return due > 0 ? `${l.money(due, true)} to pay` : due < 0 ? `${l.money(-due, true)} to give back` : 'paid'
}

/** "30 minutes", "1 hour and 20 minutes" */
export function duration(minutes: Minutes): string {
  const [h, m] = [Math.floor(minutes / 60), Math.round(minutes % 60)]
  return [h ? count(h, 'hour') : '', m || !h ? count(m, 'minute') : ''].filter(Boolean).join(' and ')
}
/** When they are expected. After check-in time everybody is. */
export const expected = (l: Look, b: Booking): Minutes => b.eta ?? l.hotel.checkInFrom
/** Whoever opens this booking has probably got the guest in front of them. */
export const maybeHere = (l: Look, b: Booking) => b.waitingSince !== null || b.from < l.today || l.time >= expected(l, b) - 30
/** Why somebody has to look at this guest now, or that all is well. */
export function sentence(l: Look, b: Booking): string {
  const room = l.roomOf(b)
  if (!room) return 'No room chosen yet.'
  const late = l.lateFor(b)
  const clean = l.checklist(b).find(c => c.key === 'clean')
  if (late?.at && b.waitingSince === null) return `Ready ${duration(late.at - Math.max(expected(l, b), l.time))} after they arrive.`
  return clean ? `${clean.text}.` : ''
}
/** "floor 1, north side" */
export const wayTo = (room: Room) => `floor ${room.floor}, ${room.side} side`

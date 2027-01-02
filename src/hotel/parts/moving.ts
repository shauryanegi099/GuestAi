// A guest gets another room: which rooms take them, what a room says about it, and what works instead. Pure, and the same in the calendar and in the 3D hotel.
import { sayTime, type Day } from '@/core/days'
import { JOBS, step, type Step } from '@/core/jobs'
import { newNights } from '@/core/jobs/guests'
import type { Look } from '@/core/look'
import { run, type Outcome } from '@/core/run'
import type { Actor, Booking, Id, Room } from '@/core/types'
import { upperFirst } from '@/core/words'

/** It did not work, and this was wanted. */
export interface Wanted {
  step: Step
  error: string
  /** The guest who should have moved to this room. */
  guest?: { b: Id; room: Id }
}
/** Why there is no night left to move. '': there is one. */
export function noNight(l: Look, b: Booking): string {
  if (b.to > l.today) return ''
  return b.status === 'in' ? `${l.person(b)} leaves today, so there is no night to move.` : `${l.whose(b)} booking ended on ${l.day(b.to)}. Change the dates first.`
}
export const moveTo = (b: Booking, room: Id): Step => step('moveGuest', { booking: b.id, room, price: 'keep' })
/** Rooms that take this guest for all nights that are left. */
export function fitting(l: Look, b: Booking): Set<Id> {
  const own = l.roomOf(b)?.id
  return new Set(l.rooms.filter(r => r.id !== own && !JOBS.moveGuest.check(l, { booking: b.id, room: r.id, price: 'keep' })).map(r => r.id))
}
/** The same guest so many nights later, or earlier. room null: the one they have, or still none. */
export const shiftTo = (b: Booking, by: number, room: Id | null): Step => step('changeDates', { booking: b.id, from: b.from + by, to: b.to + by, ...(room && { room }) })
/** Rooms that take this guest so many nights later, or earlier. Their own can be one of them. */
export const fittingThen = (l: Look, b: Booking, by: number): Set<Id> =>
  new Set(l.rooms.filter(r => !JOBS.changeDates.check(l, { booking: b.id, from: b.from + by, to: b.to + by, room: r.id, unused: 'off' })).map(r => r.id))
/** So far a stay can go when somebody pulls it by so many nights: never into a night that has passed, and not beyond the last day. Whoever is here already has come, so that day stays. */
export function shiftOf(l: Look, b: Booking, by: number, end: Day): number {
  if (!by || b.status !== 'booked') return 0
  const least = l.today - b.from
  const far = by < 0 ? Math.max(by, Math.min(0, least)) : Math.max(by, least)
  return Math.min(far, Math.max(0, end - b.to))
}
/** Two guests who could simply change rooms. null: there is not exactly one other guest, or it does not work. */
export function swapWith(l: Look, b: Booking, room: Room, by: Actor): Step | null {
  const from = Math.max(b.from, l.today)
  const there = new Set(l.h.by('stays', 'room', room.id).filter(s => s.from < s.to && s.from < b.to && from < s.to && s.bookingId !== b.id).map(s => s.bookingId))
  const [other] = there
  if (there.size !== 1 || !other || !l.roomOf(b)) return null
  const swap = step('swapRooms', { a: b.id, b: other })
  return run(l.h, [swap], { now: l.now, by, seed: 'try' }).ok ? swap : null
}

/** What a room says to a guest who is held over it: that it is free, and what is different there. */
export function saidBy(l: Look, b: Booking, room: Room, o: Outcome): string {
  if (!o.ok) return o.error
  const from = Math.max(b.from, l.today)
  const nights = b.to - from
  const free = `${room.number} is free ${nights === 1 ? (from === l.today ? 'tonight' : 'that night') : `for ${nights === 2 ? 'both' : `all ${nights}`} nights`}.`
  const price = room.typeId === b.typeId ? 'Same type, same price.' : `${l.type(room.typeId).name} instead of ${l.type(b.typeId).name}, same price.`
  return [free, price, soon(l, b, room), ...o.done.map(d => d.unusual)].filter(Boolean).join(' ')
}
/** What other nights mean for a guest who is held over them: when, where, and what changes on the bill. */
export function saidThen(l: Look, b: Booking, by: number, room: Room | null, o: Outcome): string {
  if (!o.ok) return o.error
  const [from, to] = [b.from + by, b.to + by]
  const { diff } = newNights(l, b, from, to, 'off')
  const type = room && room.typeId !== b.typeId ? `${l.type(room.typeId).name} instead of ${l.type(b.typeId).name}.` : ''
  const price = diff ? `${diff > 0 ? 'Adds' : 'Takes off'} ${l.money(Math.abs(diff))}.` : 'Same price.'
  return [`${upperFirst(l.span(from, to))}${room ? `, in ${room.number}` : ''}.`, type, price, room && soon(l, { ...b, from }, room), ...o.done.map(d => d.unusual)].filter(Boolean).join(' ')
}
/** They come today, and the room is not ready yet. */
function soon(l: Look, b: Booking, room: Room): string {
  if (b.status !== 'booked' || b.from > l.today || (l.isReady(room) && !l.guestIn(room.id))) return ''
  const at = l.readyAt(room)
  return at === null || at <= l.time ? 'It is not ready yet.' : `It is ready at about ${sayTime(at)}.`
}

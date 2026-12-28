// Trouble with rooms that can be repaired: closing a room with guests in it, a room that breaks, a room that is not ready in time.
import { step, type Step } from '@/core/jobs'
import type { Day } from '@/core/days'
import { Look } from '@/core/look'
import type { Actor, Booking, Id, Room } from '@/core/types'
import { count } from '@/core/words'
import { wantedAt } from './about-rooms'
import { tryOut } from './help'

/** Where work is prepared: a hotel, and who it is for. */
export interface Desk {
  look: Look
  by: Actor
}
/** Builds a plan step by step, each on the hotel as the steps before it leave it. */
export class Chain {
  readonly steps: Step[] = []
  look: Look
  constructor(private t: Desk) {
    this.look = t.look
  }
  /** Adds steps if they work. Otherwise nothing changes and the reason comes back. */
  add(...steps: Step[]): string {
    const r = tryOut({ look: this.look, by: this.t.by }, steps)
    if (!r.ok) return r.error
    this.steps.push(...steps)
    this.look = new Look(r.state, this.look)
    return ''
  }
  works(...steps: Step[]) {
    return tryOut({ look: this.look, by: this.t.by }, steps).ok
  }
}

/** Everybody who has the room in that time, the guest who is in it first. */
function inTheWay(l: Look, room: Room, from: Day, to: Day): Booking[] {
  const inside = from <= l.today ? l.guestIn(room.id) : null
  const booked = l.h.by('stays', 'room', room.id).filter(s => s.bookingId && s.from < to && from < s.to).flatMap(s => l.booking(s.bookingId) ?? [])
  return [...new Set([...(inside && inside.to > l.today ? [inside] : []), ...booked.filter(b => b.status === 'in' || b.status === 'booked')])]
}
/**
 * Closes one room and first gives everybody in it another one.
 * A closed room is one less of its type. On nights when all of that type are sold, somebody has to take another type.
 */
export const closeOne = (chain: Chain, room: Room, from: Day, to: Day, why: string, closing: ReadonlySet<Id> = new Set([room.id])) => empties(chain, room, from, to, step('block', { room: room.id, from, to, why }), closing)
/** A room that is closed stays closed for longer. Whoever would come in that time gets another one. */
export const closeLonger = (chain: Chain, room: Room, to: Day) => empties(chain, room, chain.look.closure(room.id)?.to ?? to, to, step('openOn', { room: room.id, to }))
interface Emptied {
  error: string
  /** The booking that no other room was found for. */
  stuck?: Booking
}
function empties(chain: Chain, room: Room, from: Day, to: Day, last: Step, closing: ReadonlySet<Id> = new Set([room.id])): Emptied {
  const l = chain.look
  const guests = inTheWay(l, room, from, to)
  if (guests.length > 6) return { error: `${count(guests.length, 'booking is', 'bookings are')} in ${room.number} until ${l.day(to)}. Choose a shorter time, or move them first.`, stuck: guests[6] }
  const nights = Array.from({ length: to - from }, (_, i) => from + i).filter(d => l.left(room.typeId, d) < 1)
  const covers = (b: Booking) => (d: Day) => b.from <= d && d < b.to
  const steps: Step[] = []
  const place = (b: Booking): boolean => {
    const other = nights.some(covers(b))
    const r = l.roomsFor(b).filter(r => !closing.has(r.id) && !(other && r.typeId === room.typeId)).slice(0, 8).find(r => chain.works(...steps, step('moveGuest', { booking: b.id, room: r.id })))
    if (r) steps.push(step('moveGuest', { booking: b.id, room: r.id }))
    return !!r
  }
  for (const b of guests) if (!place(b)) return { error: b.status === 'in' ? `${l.person(b)} is in ${room.number} until ${l.day(b.to)}, and no other room is ready for them.` : `There is no other room for ${l.person(b)}${b.from > l.today ? `, who comes on ${l.day(b.from)}` : ''}.`, stuck: b }
  // Nobody is in the room on such a night, but a booking without a room counts on it.
  for (const d of nights.filter(d => !guests.some(b => covers(b)(d)))) {
    const waiting = l.unplaced().filter(b => b.typeId === room.typeId && covers(b)(d))
    if (!waiting.some(b => steps.some(s => s.job === 'moveGuest' && s.args.booking === b.id))) waiting.some(place)
  }
  return { error: chain.add(...steps, last) }
}

/** Gives a guest who is here, or comes today, another room and closes the old one for a night, so that somebody can look at it. null: there is no other room. */
export function awayFromTrouble(t: Desk, b: Booking, why: string): { steps: Step[]; room: Room } | null {
  const l = t.look
  const old = l.roomOf(b)
  if (!old || b.from > l.today || b.to <= l.today) return null
  const chain = new Chain(t)
  const { error } = closeOne(chain, old, l.today, l.today + 1, why)
  if (error) {
    // The room cannot be closed tonight, but the guest can still leave it.
    const other = l.roomsFor(b).slice(0, 8).find(r => chain.works(step('moveGuest', { booking: b.id, room: r.id })))
    if (!other) return null
    chain.add(step('moveGuest', { booking: b.id, room: other.id }))
  }
  const room = chain.look.roomOf(chain.look.booking(b.id)!)
  return room && room.id !== old.id ? { steps: chain.steps, room } : null
}

// ---- a room that is not ready in time
const WHOLE_DAY = 1440
/** How long every guest of today would wait for a room, in minutes. */
function waits(l: Look): Map<Id, number> {
  return new Map([...l.arriving(), ...l.atTheDesk()].map(b => {
    const late = l.lateFor(b)
    return [b.id, !l.roomOf(b) ? WHOLE_DAY : !late ? 0 : late.at === null ? WHOLE_DAY : late.at - Math.max(wantedAt(l, b), l.time)]
  }))
}
export interface Sooner {
  steps: Step[]
  /** The hotel after the steps. */
  after: Look
  /** Minutes this guest still waits. */
  wait: number
  how: 'order' | 'cleaner' | 'room'
}
type Try = Pick<Sooner, 'how' | 'steps'>
/** The smallest change that gets this guest into a room sooner and lets nobody else wait longer. */
export function sooner(t: Desk, b: Booking): Sooner | null {
  const l = t.look
  const room = l.roomOf(b)
  const before = waits(l)
  const now = before.get(b.id)
  if (!room || !now) return null
  const first = step('cleanFirst', { room: room.id })
  const busy = room.clean === 'cleaning'
  const next: Try[] = busy ? [] : [{ how: 'order', steps: [first] }]
  const others: Try[] = busy ? [] : l.cleaners.filter(s => s.id !== room.cleanerId).flatMap(s => [[], [first]].map(more => ({ how: 'cleaner', steps: [step('cleaner', { room: room.id, staff: s.id }), ...more] })))
  const move = (same: boolean): Try[] => l.roomsFor(b).filter(r => (r.typeId === b.typeId) === same).slice(0, 6).map(r => ({ how: 'room', steps: [step('moveGuest', { booking: b.id, room: r.id })] }))
  // Whoever stands at the desk wants a key, and not a promise.
  const ways = b.waitingSince !== null ? [...move(true), ...next, ...others, ...move(false)] : [...next, ...move(true), ...others, ...move(false)]
  let best: Sooner | null = null
  for (const w of ways) {
    const r = tryOut(t, w.steps)
    if (!r.ok) continue
    const after = new Look(r.state, l)
    const then = waits(after)
    if ([...then].some(([id, m]) => id !== b.id && m > (before.get(id) ?? 0))) continue
    const wait = then.get(b.id) ?? 0
    if (wait < (best?.wait ?? now)) best = { ...w, after, wait }
    if (!wait) break
  }
  // Ten minutes are not worth a change.
  return best && now - best.wait >= Math.min(now, 15) ? best : null
}

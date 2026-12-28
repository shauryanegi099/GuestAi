// How rooms are described in answers: the state of one, a line in a list, their numbers. Whoever cleans sees no names of guests.
import { sayTime, type Day } from '@/core/days'
import type { CleaningJob, Look } from '@/core/look'
import type { Booking, Notice, Room, RoomType } from '@/core/types'
import { an, list, lowerFirst } from '@/core/words'
import type { Row } from '../types'
import type { Fit } from './grammar'
import { inTime, onDay, typeIn } from './help'
import type { Talk } from './talk'

/** The room types that were named, or all of them. "King" can be several types here, and then each one counts. */
export const kinds = (t: Talk, f: Fit): readonly RoomType[] => {
  const k = f.get('TYPE')
  return k ? (k.types.length < 4 ? k.types : [typeIn(t, k)]) : t.look.types
}
/** What is said about a type that the hotel has written down, but gave to no room yet. */
export const isNew = (l: Look, types: readonly RoomType[]) => (types.length && !l.rooms.some(r => types.some(x => x.id === r.typeId)) ? `No room is ${an(types[0]!.name)} yet.` : '')
export const typeWords = (x: RoomType) => `${x.name}: ${x.beds}, sleeps ${x.sleeps}`

// ---- several rooms
/** How far two rooms are from each other. Another wing is further than another floor. */
export const apart = (a: Room, b: Room) => (a.wing === b.wing ? 0 : 1000) + Math.abs(a.floor - b.floor) * 100 + (a.side === b.side ? 0 : 10) + Math.abs(a.slot - b.slot)
export const howNear = (a: Room, b: Room) => (apart(a, b) === 1 ? 'next door to' : a.wing === b.wing && a.floor === b.floor ? 'on the same floor as' : 'not on the same floor as')
export const roomRow = (t: Talk, r: Room, sub = ''): Row => ({ text: `Room ${r.number}`, sub: sub || t.look.type(r.typeId).name, room: r.id })
export const shown = (rooms: readonly Room[]) => ({ show: { rooms: rooms.slice(0, 200).map(r => r.id) } })
/** "104, 105 and 110", or the first eleven and how many more. */
export const numbers = (rooms: readonly Room[]) => (rooms.length > 12 ? `${rooms.slice(0, 11).map(r => r.number).join(', ')} and ${rooms.length - 11} more` : list(rooms.map(r => r.number)))

// ---- who has a room
export const guestName = (t: Talk, b: Booking) => (t.by.role === 'cleaner' ? 'A guest' : t.look.person(b, true))
/** Whoever comes into this room after the guest who is in it now. */
export function nextGuest(l: Look, r: Room): Booking | null {
  const inside = l.guestIn(r.id)
  return l.ahead(r.id).filter(s => s.bookingId !== inside?.id).map(s => l.booking(s.bookingId)).find(b => b?.status === 'booked') ?? null
}
/** Whoever should go into this room today. */
export const neededBy = (l: Look, r: Room): Booking | null => {
  const b = nextGuest(l, r)
  return b && b.from <= l.today ? b : null
}
/** When somebody wants to go into their room today. Whoever is here already wants it now. */
export const wantedAt = (l: Look, b: Booking) => (b.waitingSince !== null || b.from < l.today ? l.time : (b.eta ?? l.hotel.checkInFrom))
/** Somebody else begins or a closure begins: the first one from this day on. */
export const takenFrom = (l: Look, r: Room, from: Day) => l.ahead(r.id).find(s => s.from >= from) ?? null

// ---- how clean it is
/** When the cleaner of a room gets to it today. null: nobody does. */
export const jobFor = (l: Look, r: Room): CleaningJob | null => (r.cleanerId ? (l.plan(r.cleanerId).find(j => j.room.id === r.id && !j.over) ?? null) : null)
/** Somebody has to clean it, or is doing it. */
export const isOpen = (r: Room) => r.clean === 'dirty' || r.clean === 'cleaning'
/** The guest who is in it leaves today, or should have left. */
export const isLeft = (l: Look, r: Room) => (l.guestIn(r.id)?.to ?? Infinity) <= l.today
/** Every room that has to be cleaned today, on a list or on none yet, also those that somebody still has to leave. */
export function toClean(l: Look): Room[] {
  const free = new Set(l.withoutCleaner())
  return l.rooms.filter(r => (!!r.cleanerId || r.clean === 'cleaning' || free.has(r)) && l.stateOf(r) !== 'closed')
}
/** Why nobody can say when a room will be ready. */
export function noTime(t: Talk, r: Room): string {
  const l = t.look
  if (!l.cleaningHours) return 'nobody cleans at this hour'
  if (!r.cleanerId) return 'nobody is on it yet'
  const end = l.hotel.cleanUntil
  const job = l.plan(r.cleanerId).find(j => j.room.id === r.id)
  // Somebody can still begin it. Whether they stay longer is for people to say.
  if (job?.over && job.from < end) return `it would only be ${l.hotel.secondLook ? 'clean' : 'ready'} at ${sayTime(job.to)}, after cleaning ends at ${sayTime(end)}`
  return `nobody gets to it before cleaning ends at ${sayTime(end)}`
}

/** The state of a room, without a full stop. */
export function stateWords(t: Talk, r: Room): string {
  const l = t.look
  const b = l.guestIn(r.id)
  if (b?.waitingSince != null) return `${guestName(t, b)} waits for ${r.number}. ${cleanWords(t, r)}`
  if (b) return l.tooLate(b) ? `${guestName(t, b)} is still in ${r.number} and should have left ${b.to < l.today ? onDay(t, b.to) : `by ${sayTime(l.leavesBy(b))}`}` : `${guestName(t, b)} is in ${r.number} until ${l.day(b.to)}`
  const closed = l.stateOf(r) === 'closed' && l.closure(r.id)
  if (closed) return `${r.number} is closed until ${l.day(closed.to)}: ${lowerFirst(closed.reason)}`
  return cleanWords(t, r)
}
/** The same for a room that nobody lives in. */
function cleanWords(t: Talk, r: Room): string {
  const l = t.look
  const cleaner = l.cleanerOf(r)
  const at = l.readyAt(r)
  if (r.clean === 'cleaning') return `${cleaner?.name ?? 'Somebody'} is cleaning ${r.number}${at === null ? '' : `, ready at ${sayTime(at)}`}`
  if (r.clean === 'dirty') return `${r.number} is dirty${cleaner ? `, on the list of ${cleaner.name}` : ''}, ${at === null ? `and ${noTime(t, r)}` : `ready at ${sayTime(at)}`}`
  if (!l.isReady(r)) return `${r.number} is free and clean, but nobody has checked it yet`
  return `${r.number} is free and ${r.clean === 'checked' ? 'checked' : 'clean'}`
}
/** When the next guest can go in, without a full stop. howLong: also how much time that is from now. */
export function readyWords(t: Talk, r: Room, howLong = false): string {
  const l = t.look
  const b = l.guestIn(r.id)
  const lives = b && b.waitingSince === null
  if (lives && b.to > l.today) return serviceWords(t, r, b)
  const at = l.readyAt(r)
  // Nobody has to clean it, or nobody knows how long it takes.
  if (at === null || at <= l.time) return lives && !l.tooLate(b) ? `${stateWords(t, r)}, and then ${noTime(t, r)}` : stateWords(t, r)
  const wait = howLong ? `, ${inTime(t, at)}` : ''
  if (r.clean === 'cleaning' && !lives) return `${cleanWords(t, r)}${wait}`
  return `${r.number} should be ready at ${sayTime(at)}${wait}${lives ? `, after ${t.by.role === 'cleaner' ? 'the guest' : l.person(b, true)} leaves` : ''}`
}
/** While somebody lives in it, a room is only cleaned now and then. */
function serviceWords(t: Talk, r: Room, b: Booking): string {
  const l = t.look
  const job = isOpen(r) ? jobFor(l, r) : null
  const day = nextService(l, b)
  const when = r.dnd ? 'and nobody goes in, because do not disturb is on'
    : r.clean === 'cleaning' ? 'and it is being cleaned now'
    : job ? `and it is cleaned at about ${sayTime(job.from)}`
    : isOpen(r) ? `and ${noTime(t, r)}`
    : day !== null ? `and the next cleaning is ${onDay(t, day)}` : ''
  return `${stateWords(t, r)}${when && `, ${when}`}`
}
/** The next day on which the room of somebody who stays is cleaned. */
function nextService(l: Look, b: Booking): Day | null {
  const every = l.hotel.serviceEvery
  if (!every) return null
  const day = l.today + every - ((l.today - b.from) % every)
  return day < b.to ? day : null
}

// ---- what somebody saw in it
/** What was reported, in a few words. */
export function reportWords(n: Notice): string {
  const what = n.kind === 'inside' ? 'Somebody is inside' : n.kind === 'empty' ? 'It looks empty' : ''
  return [what, n.text].filter(Boolean).join(': ')
}
/** "Amira reported at 10:12 am: The lamp is broken." */
export const reported = (l: Look, n: Notice) => `${n.by} reported ${l.when(n.at)}: ${reportWords(n).replace(/\.$/, '')}.`

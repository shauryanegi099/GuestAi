// What needs somebody now, in the order in which it matters. The front desk works from here from morning to night.
import type { Prepared, Screen } from '@/ai/types'
import { sayTime, type Day } from '@/core/days'
import { step } from '@/core/jobs'
import type { Look } from '@/core/look'
import type { Actor, Id } from '@/core/types'
import type { Params } from './place'

export interface Card extends Prepared {
  /** A person does this with their own eyes and hands, so it counts as theirs and not as work of Guest AI. */
  own?: boolean
  /** Its button leads there, and nothing changes before somebody has filled something in. */
  way?: { open: Params } | { to: Screen; params: Params }
}
/** Nobody works through more than this at once. The next ones follow when these are done. */
const MOST = 8


/** Guests who stand at the desk while their room is not ready, or has just become ready. */
export function atTheDesk(l: Look): Card[] {
  return l.atTheDesk().flatMap((b): Card[] => {
    const room = l.roomOf(b)
    if (!room || b.status !== 'booked') return []
    const list = l.checklist(b)
    const ready = list.find(c => c.key === 'clean')?.ok
    const seen = list.find(c => c.key === 'id')?.ok
    const since = l.clock(b.waitingSince!).minutes
    const card = { id: `desk:${b.id}`, when: 'now' as const, screens: ['today', 'housekeeping'] as Prepared['screens'], show: { booking: b.id, part: 'stay' as const, rooms: [room.id] }, own: true }
    if (!ready) return []
    return [{ ...card, title: `${l.person(b)} is waiting, and ${room.number} is ready`, why: `Here since ${sayTime(since)}.`, steps: [...(seen ? [] : [step('seeId', { booking: b.id, seen: true })]), step('checkIn', { booking: b.id })], button: seen ? `Check in to ${room.number}` : `ID seen, check in to ${room.number}` }]
  })
}

/** By then a hotel runs, and whoever works alone has seen often enough that there could be colleagues. */
const [ALONE, UNTOLD] = [10, 40]
/** What a new hotel is still missing. Each of these goes for good as soon as it is there. */
export function firstSteps(l: Look, by: Actor): Card[] {
  const { h } = l
  const bookings = h.all('bookings').length
  const card = { when: 'soon' as const, screens: ['today'] as Prepared['screens'], show: {}, own: true }
  const free = l.rooms.filter(r => l.freeNow(r))
  // The lowest rooms stand nearest to the words, and one in the middle has light on both sides.
  const low = free.filter(r => r.floor === free[0]?.floor && r.side === free[0].side)
  const room = low[low.length >> 1]
  const out: Card[] = []
  if (!bookings)
    out.push({
      ...card,
      id: 'first:booking',
      title: 'Make your first booking',
      why: room ? `Press a free room in the hotel, or write it below: "Ana Lopez, tonight, room ${room.number}".` : 'For any night from today on.',
      show: room ? { rooms: [room.id] } : {},
      way: { open: { new: true } },
      button: 'New booking',
    })
  if (by.role !== 'manager') return out
  if (bookings < ALONE && h.all('staff').filter(s => s.active).length < 2)
    out.push({ ...card, id: 'first:people', title: 'Add the people who work here', why: 'Everyone signs in with a password of their own and sees what their work needs. Whoever cleans gets a list on their phone.', way: { to: 'settings', params: { part: 'people', at: 'new' } }, button: 'Add a colleague' })
  if (bookings < UNTOLD && !Object.values(l.hotel.facts).some(Boolean))
    out.push({ ...card, id: 'first:facts', title: 'Tell Guest AI about the house', why: 'When is breakfast, where can a car stay, what is the wifi called? With that it writes answers to your guests.', way: { to: 'settings', params: { part: 'ai' } }, button: 'Answer for your house' })
  return out
}

/** What somebody put away with "Not now". It comes back once when it becomes urgent. */
export type Later = Readonly<Record<string, Prepared['when']>>

export function arrange(cards: readonly Card[], later: Later): Card[] {
  const away = (c: Card) => c.id in later && !(c.when === 'now' && later[c.id] !== 'now')
  return [...cards.filter(c => !away(c)), ...cards.filter(away)].slice(0, MOST)
}

const key = (hotel: Id, day: Day) => `guest-ai:later:${hotel}:${day}`
export function readLater(hotel: Id, day: Day): Later {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(key(hotel, day)) ?? '{}')
    return all && typeof all === 'object' ? (all as Later) : {}
  } catch {
    return {}
  }
}
export function keepLater(hotel: Id, day: Day, later: Later) {
  try {
    // Yesterday's are of no use to anybody.
    for (const k of Object.keys(localStorage)) if (k.startsWith(`guest-ai:later:${hotel}:`) && k !== key(hotel, day)) localStorage.removeItem(k)
    localStorage.setItem(key(hotel, day), JSON.stringify(later))
  } catch {
    // A private window may not keep anything. Then it is only remembered while the page is open.
  }
}

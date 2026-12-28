// What the cards of prepared work have in common.
import type { Look } from '@/core/look'
import type { Booking } from '@/core/types'
import { sayTime } from '@/core/days'
import type { Prepared } from '../types'

/** No more steps than this in one card, so that a person can check it at a glance. */
export const FEW = 6
/** No more cards than this about the same thing. The next ones follow when these are done. */
export const MOST = 4
/** The button follows from the steps. Words of its own are for a card that opens something, or that can say it better. Every card says in one sentence what its button offers. */
export type Card = Omit<Prepared, 'button' | 'offer'> & { button?: string; offer: string }

export const showStay = (l: Look, b: Booking): Prepared['show'] => ({ booking: b.id, part: 'stay', ...(l.roomOf(b) && { rooms: [l.roomOf(b)!.id] }) })
/** The last message between the hotel and this guest. */
const lastWords = (l: Look, b: Booking) => l.h.by('threads', 'guest', b.guestId).flatMap(x => (x.forgotten ? [] : l.h.by('messages', 'thread', x.id))).sort((x, y) => y.at - x.at)[0]
/** They wrote, and nobody has answered yet. */
export const waitsForAnswer = (l: Look, b: Booking) => l.h.by('threads', 'guest', b.guestId).some(x => x.open) && lastWords(l, b)?.from === 'guest'
/** The hotel wrote to them today, or somebody is about to answer them. Nobody gets two messages from different people. */
export const inTouch = (l: Look, b: Booking) => {
  const m = lastWords(l, b)
  return !!m && (waitsForAnswer(l, b) || (m.from === 'hotel' && l.clock(m.at).day === l.today))
}
/** Nobody gets a message at night. */
export const isDaytime = (l: Look) => l.time >= 7 * 60 && l.time <= 21 * 60
/** When somebody comes today: "they come at 1:00 pm" */
export function comes(l: Look, b: Booking, who = 'they'): string {
  const one = who !== 'they'
  if (b.waitingSince !== null) return `${who} ${one ? 'has' : 'have'} been here since ${sayTime(l.clock(b.waitingSince).minutes)}`
  if (b.eta === null) return l.time < l.hotel.checkInFrom ? `check-in starts at ${sayTime(l.hotel.checkInFrom)}` : `${who} can come at any moment`
  return b.eta < l.time ? `${who} ${one ? 'was' : 'were'} expected at ${sayTime(b.eta)}` : `${who} ${one ? 'comes' : 'come'} at ${sayTime(b.eta)}`
}

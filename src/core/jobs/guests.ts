import { z } from 'zod'
import { HORIZON, SOURCES, STATUS, type Booking, type Guest, type Id, type Room } from '../types'
import { sayTime, type Day } from '../days'
import { isOpen, Look, momentAt, nightsOf, standing } from '../look'
import type { Cents } from '../money'
import { selling } from '../place'
import { homeName, readHome } from '../places'
import { readEmail, readName, readPhone, readReason, readText, tidyLines } from '../read'
import { an, count, list, people as sayPeople, sameName } from '../words'
import { FORGOTTEN, REMOVED } from './forget'
import { DESK, giveToCleaner, job, onNights, sentences, serveWaiting, turnLine, Work, zDay, zId, zText } from './kit'

export const NO_BOOKING = 'I cannot find that booking.'
const NO_ROOM = 'I cannot find that room.'
/** How the note begins that a check-out writes when there is still something to pay. */
const UNPAID = 'Left without paying'
const marked = (l: Look, b: Booking) => `${l.person(b)} is marked "${STATUS[b.status].toLowerCase()}".`
const one = z.object({ booking: zId })
const zFee = z.number().int().min(0).max(2_000_000_000)
const sum = (l: readonly number[]) => l.reduce((n, c) => n + c, 0)
const days = (from: Day, to: Day): Day[] => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i)

export function datesError(l: Look, from: Day, to: Day): string {
  if (to <= from) return 'Leaving must be after arriving.'
  if (to > l.today + HORIZON) return `Rooms are sold up to ${l.day(l.today + HORIZON)}.`
  return to - from > 365 ? 'One booking can be up to 365 nights.' : ''
}
const fewNights = (l: Look, typeId: Id, from: Day, to: Day) => {
  const least = l.minStay(typeId, from)
  return to - from < least ? `${l.type(typeId).name} needs at least ${count(least, 'night')} from ${l.day(from)}.` : ''
}
/** Between midnight and the new hotel day, the hotel and the calendar do not agree on what today is. */
const stillNight = (l: Look, from: Day) => l.time >= 1440 && from === l.today + 1
/** Why a booking that begins later is not for now. */
const notYet = (l: Look, b: Booking) =>
  stillNight(l, b.from) ? `It is still the night of ${l.day(l.today)} here. ${l.whose(b)} booking begins on ${l.day(b.from)}, so a bed now is one more night.` : `${l.person(b)} arrives on ${l.day(b.from)}, not today.`

/** The price of each night for new dates. A night that was already agreed keeps its price. */
export function pricesFor(l: Look, b: Booking, from: Day, to: Day): Cents[] {
  return days(from, to).map(d => b.prices[d - b.from] ?? l.price(b.typeId, d))
}
/** What new dates do to the price. off: nights that fall away at the end leave the bill, and the ones that were given up earlier with them. Kept nights that are used after all are not paid twice. */
export function newNights(l: Look, b: Booking, from: Day, to: Day, unused: 'keep' | 'off') {
  const until = to < b.to && unused === 'off' ? to : Math.max(to, b.from + b.prices.length)
  const prices = pricesFor(l, b, from, until)
  return { prices, diff: moreOn(l, b, { from, to, prices }) }
}
/** What a change of the nights adds to the bill, with the taxes. */
export const moreOn = (l: Look, b: Booking, change: Partial<Booking>): Cents => l.bill({ ...b, ...change }).charged - l.bill(b).charged
const changes = (l: Look, diff: Cents) => `${diff > 0 ? 'adds' : 'takes off'} ${l.money(Math.abs(diff))}`
/** A room of another type than the booking: which one, and what that does to the price. */
const asBooked = (l: Look, b: Booking, r: Room, more = 0) => (r.typeId === b.typeId ? '' : ` (${l.type(r.typeId).name}, ${more ? changes(l, more) : 'same price as booked'})`)
/** What there is to pay after something that changes it. */
const toPay = (l: Look, was: Cents, due: Cents) => (was === due ? '' : due > 0 ? `, with ${l.money(due)} to pay` : due < 0 ? `, and the hotel owes them ${l.money(-due)}` : ', with nothing left to pay')

// ---- rooms
/** Why somebody cannot have a room for these nights. now: they want to go in at this moment. */
function noEntry(l: Look, r: Room, from: Day, to: Day, { except, now = false }: { except?: Id; now?: boolean } = {}): string {
  const s = l.conflict(r.id, from, to, except)
  if (s) return s.bookingId === null ? `${r.number} is closed from ${l.day(s.from)}.` : `${r.number} is taken by ${l.person(l.booking(s.bookingId)!, true)} from ${l.day(s.from)}.`
  const inside = from <= l.today ? l.guestIn(r.id) : null
  // Whoever has the room tonight already keeps it, also while the guest before is still in there.
  const theirs = except !== undefined && l.stayOn(r.id, l.today)?.bookingId === except
  if (inside && inside.id !== except && (now || (l.overstays(r.id) && !theirs))) return `${l.person(inside, true)} is still in ${r.number}.`
  return now ? notReady(l, r) : ''
}
const notReady = (l: Look, r: Room) => (l.isReady(r) ? '' : r.clean === 'clean' ? `Somebody has to check ${r.number} first.` : `${r.number} is not clean yet.`)
const tooSmall = (l: Look, r: Room, b: Booking) => {
  const { sleeps } = l.type(r.typeId)
  return sleeps < b.people ? `${r.number} sleeps ${sleeps}. ${l.person(b)} booked for ${sayPeople(b.people)}.` : ''
}
const open = (l: Look, id: Id | null | undefined) => {
  const r = l.room(id)
  return r && !r.retired ? r : null
}
/** Why no room of a type can be sold for these nights. The next question on the phone is always which night it is. */
function full(l: Look, typeId: Id, from: Day, to: Day): string {
  const { name } = l.type(typeId)
  if (!l.rooms.some(r => r.typeId === typeId)) return `No room is ${an(name)} yet.`
  const nights = days(from, to).filter(d => l.left(typeId, d) < 1)
  if (nights.length) return `${name} is full ${onNights(l, nights)}.`
  const stay = { from, to }
  const waiting = l.freeRooms(typeId, from, to).length ? l.unplaced().filter(b => b.typeId === typeId && b.from < to && b.to > from) : []
  // Without them this stay would fit, so it is their room.
  const theirs = waiting.slice(0, 12).find(b => selling(l, typeId, stay, b.id)(1)) ?? waiting[0]
  return theirs ? `The last room of the type ${name} is needed for ${l.who(theirs)}.` : `No room of the type ${name} is free for all those nights.`
}
/** What somebody saw in a room that a guest is about to get. */
const seenIn = (l: Look, room: Id | null | undefined, from: Day) => (room && from <= l.today + 1 ? l.troubleText(room) : '')
/** The guest did not come, and since then their room was taken out of the hotel. */
const lost = (l: Look, b: Booking) => {
  const room = l.roomOf(b)
  return room?.retired ? `. ${room.number} is no longer part of the hotel, so they need another room` : ''
}
/** Nights that are over, in which somebody who stayed too long was in this guest's room. They are on the bill of this guest all the same. */
export function keptOut(l: Look, b: Booking): { by: Booking; room: Room; nights: Day[]; cents: Cents } | null {
  if (b.status !== 'booked') return null
  const had = (d: Day) => {
    // An empty stay is a room that was theirs from that day on, and that they did not get.
    for (const s of l.stays(b)) {
      const by = s.from <= d && (d < s.to || s.from === s.to) ? l.hadOn(s.roomId, d) : null
      if (by && by.guestId !== b.guestId) return { by, room: l.room(s.roomId)! }
    }
    return null
  }
  const nights = days(b.from, Math.min(l.today, b.to)).filter(had)
  const each = l.bill(b).nights
  const cents = sum(nights.map(d => (n => (n ? n.cents + n.onTop : 0))(each[d - b.from])))
  return cents ? { ...had(nights[0]!)!, nights, cents } : null
}
/** Somebody stayed longer than planned, so whoever should have had the room on those nights did not. */
function neverUsed(w: Work, l: Look, roomId: Id, from: Day, except: Id) {
  for (const s of l.h.by('stays', 'room', roomId)) {
    if (s.bookingId === except || s.from === s.to || s.from >= l.today || s.to <= from) continue
    // Nobody forgets that this room was promised to somebody else for those nights.
    if (s.bookingId !== null && s.to > l.today) w.add('stays', { ...s, id: w.id(), to: s.from })
    if (s.to > l.today) w.set('stays', s.id, { from: l.today })
    else if (s.bookingId !== null) w.set('stays', s.id, { to: s.from })
    else w.drop('stays', s.id)
  }
}
/** Moves a booking into a room until its last night. The nights already spent stay with the old room. */
function moveInto(w: Work, l: Look, b: Booking, roomId: Id, to = b.to) {
  const start = Math.max(b.from, l.today)
  const current = l.stayNow(b)
  if (current && current.from < start) {
    w.set('stays', current.id, { to: start })
    w.add('stays', { id: w.id(), roomId, bookingId: b.id, from: start, to, reason: '' })
  } else if (current) w.set('stays', current.id, { roomId, to })
  else w.add('stays', { id: w.id(), roomId, bookingId: b.id, from: start, to, reason: '' })
}
/** A guest has left this room, for good or for another one. */
function toClean(w: Work, l: Look, room: Room) {
  // Works begin tonight, so it is cleaned when it opens again.
  const closes = l.closedOn(room.id)
  w.set('rooms', room.id, { clean: 'dirty', cleanSince: null, cleanedBy: null, dnd: false, dndSince: null, ...(closes && { cleanerId: null, cleanOrder: 0 }) })
  if (!closes) giveToCleaner(w, l, room)
}
/** A guest in the house goes to another room, and their wish not to be disturbed goes with them. */
function changeRoom(w: Work, l: Look, old: Room, next: Id) {
  if (old.dnd) w.set('rooms', next, { dnd: true, dndSince: old.dndSince, cleanerId: null, cleanOrder: 0 })
  toClean(w, l, old)
}
/** Somebody who should leave today stays. Their room needs a fresh up instead of being made ready for the next guest. Nobody can be cleaning it yet: nobody goes in before they have left. */
function staysLonger(w: Work, l: Look, b: Booking, room: Room) {
  if (l.serviceDue(b)) {
    w.set('rooms', room.id, { clean: 'dirty', cleanedBy: null })
    if (!room.dnd) return giveToCleaner(w, l, room)
  }
  if (room.cleanerId) w.set('rooms', room.id, { cleanerId: null, cleanOrder: 0 })
}

// ---- bookings that end without a stay
/** What is on the bill besides the nights. The hotel has given it already, or has paid for it. */
const extrasOf = (l: Look, b: Booking) => {
  const { charged, stay } = l.bill(b)
  return Math.max(0, charged - stay)
}
/** What the guest has to pay in the end, if nobody says anything else: what they have paid already, never less than their extras, and never more than what stood on the bill. What they paid above that, the hotel still owes them. */
const feeOf = (l: Look, b: Booking, fee: number | undefined) => fee ?? Math.max(Math.min(l.bill(b).paid, l.bill(b).charged), extrasOf(l, b))
const feeError = (l: Look, b: Booking, fee: number | undefined) => {
  const most = Math.max(l.bill(b).charged, 0)
  return fee !== undefined && fee > most ? `The whole booking is only ${l.money(most)}.` : ''
}
/** Every sum that changes when a booking ends without a stay. */
const settled = (l: Look, b: Booking, fee: number | undefined) => {
  const [{ paid }, f, extras] = [l.bill(b), feeOf(l, b, fee), extrasOf(l, b)]
  const parts = [
    f < extras ? `${l.money(extras - f)} for extras is let go` : '',
    f > paid ? `They still owe ${l.money(f - paid)}${fee === undefined || f === extras ? ' for extras' : ''}` : '',
    f < paid ? `${l.money(paid - f)} goes back to them${f ? `, ${l.money(f)} is kept` : ''}` : '',
    f === paid && paid > 0 ? `${l.money(paid)} already paid is kept, unless you refund it` : '',
  ].filter(Boolean)
  return parts.map(p => `. ${p}`).join('')
}
/** Ends a booking that will not happen. The room is free again, and the bill becomes exactly the fee. */
function letGo(w: Work, l: Look, b: Booking, status: 'cancelled' | 'noshow', fee: number | undefined) {
  // The empty stay remembers the room, for somebody who calls again.
  for (const s of l.stays(b)) if (s.to > l.today) w.set('stays', s.id, { to: Math.max(s.from, Math.min(s.to, l.today)) })
  const { charged, stay } = l.bill(b)
  const rest = feeOf(l, b, fee) - (charged - stay)
  w.set('bookings', b.id, { status, endedAt: w.now, waitingSince: null })
  // The guest reads this too, so it stays true whatever is paid later.
  const text = status === 'cancelled' ? (rest > 0 ? 'Cancellation fee' : 'Let go after the cancellation') : rest > 0 ? 'Fee for not coming' : 'Let go after they did not come'
  if (rest) w.add('lines', { id: w.id(), bookingId: b.id, kind: 'fee', text, cents: rest, at: w.now, by: w.by.name, voids: null, of: null, taxed: false })
}
/** What was asked or let go because a booking had ended. */
export const feesOf = (w: { by: Look['h']['by'] }, booking: Id) => standing(w.by('lines', 'booking', booking)).filter(r => r.line.kind === 'fee' && !r.gone).map(r => r.line)
/** What somebody wrote on the bill after the booking had ended. It is no fee, so it stays when the booking comes back. */
function stayingLines(l: Look, b: Booking): string {
  const all = l.bill(b).rows.filter(r => !r.gone && !r.line.of && (r.line.kind === 'extra' || r.line.kind === 'discount') && b.endedAt !== null && r.line.at >= b.endedAt)
  if (all.length > 2) return `${all.length} entries that were written since then stay on the bill.`
  return all.length ? `${all.map(r => `${r.line.text}, ${l.money(Math.abs(r.line.cents))}`).join(', and ')}, ${all.length > 1 ? 'stay' : 'stays'} on the bill.` : ''
}
/** Takes back everything that was asked or let go because the booking had ended. */
export function dropFees(w: Work, booking: Id) {
  for (const x of feesOf(w.state, booking)) turnLine(w, x.id)
}
/** The room somebody had before their booking ended. */
export const oldRoom = (l: Look, b: Booking) => l.room([...l.stays(b)].sort((x, y) => y.from - x.from || y.to - x.to)[0]?.roomId)
/** The nights of a cancelled booking that comes back, and the first one it needs a room for: tonight, or last night when somebody arrives in the morning. */
const nightsBack = (l: Look, b: Booking, first: Day | undefined) => {
  const from = first ?? b.from
  const to = from + nightsOf(b)
  return { from, to, start: to <= l.today ? to - 1 : Math.max(from, l.today) }
}
/** Which room a cancelled booking gets back: the one that is wanted, or the old one if it is still free. */
function roomBack(l: Look, b: Booking, room: Id | null | undefined, start: Day, to: Day): Room | null {
  if (room !== undefined) return open(l, room)
  const r = oldRoom(l, b)
  return r && !r.retired && !tooSmall(l, r, b) && !noEntry(l, r, start, to, { except: b.id }) && l.spare(r, start, to, b.id) ? r : null
}
/** Somebody was checked out by mistake and goes on staying. from: since when they have the room they get now. */
function comesBack(l: Look, b: Booking, room: Id | null | undefined) {
  const old = oldRoom(l, b)
  const room2 = room ? open(l, room) : old
  // Where they were in the nights since then: in their old room, unless somebody else had it.
  const from = b.to >= l.today || (old && !l.conflict(old.id, b.to, l.today, b.id)) ? l.today : b.to
  return { old, room: room2, from, to: b.bookedTo ?? b.to }
}

/** The stay of the same guest that ended with this check-in, because the next booking went on in the same room. */
const stayBefore = (l: Look, b: Booking) => l.h.by('bookings', 'guest', b.guestId).find(x => x.status === 'out' && x.outAt === b.inAt && x.to === b.from && x.bookedTo === null)
/** When the check-in was a mistake, that stay goes on, if it is still its last day and nobody else has the room by now. */
const goesOn = (l: Look, b: Booking, old: Booking) => {
  const inside = l.guestIn(oldRoom(l, old)!.id)
  return old.to === l.today && !oldRoom(l, old)!.retired && (!inside || inside.id === b.id)
}
/** Why a booking that is over cannot come back. */
function notBack(l: Look, a: { booking: Id; room?: Id | null; from?: Day }): string {
  const b = l.booking(a.booking)
  if (!b) return NO_BOOKING
  const n = l.person(b)
  if (isOpen(b)) return `${n} is already marked "${STATUS[b.status].toLowerCase()}".`
  if (l.guest(b).forgotten) return `${REMOVED} Make a new booking instead.`
  if (b.status === 'out') {
    const left = b.outAt === null ? b.to : momentAt(l.hotel, b.outAt).today
    if (left < l.today - 1) return `${n} left on ${l.day(left)}. Make a new booking instead.`
    if (a.from !== undefined) return 'Their first night is over, so it cannot change.'
    const { old, room, from, to } = comesBack(l, b, a.room)
    // Another program does not always say where somebody slept.
    if (!old) return `Nobody knows which room ${n} had. Make a new booking instead.`
    if (!room) return a.room ? NO_ROOM : 'Their room is no longer part of the hotel.'
    if (room.id !== old?.id) return to <= l.today ? `${n} was booked until ${l.day(to)}, so there is no night left for another room.` : tooSmall(l, room, b) || noEntry(l, room, from, to, { except: b.id, now: true })
    if (room.retired) return `Their room is no longer part of the hotel. ${to > l.today ? 'Choose another room.' : 'Make a new booking instead.'}`
    const inside = l.guestIn(room.id)
    return inside ? `${l.person(inside, true)} is in ${room.number} now.` : noEntry(l, room, Math.min(b.to, l.today), to, { except: b.id })
  }
  const { from, to, start } = nightsBack(l, b, a.from)
  if (a.from !== undefined) {
    const e = a.from < l.today ? 'That arrival date has passed.' : datesError(l, from, to)
    if (e) return e
  } else if (tooLate(l, b)) return `${l.whose(b, true)} nights are over. Let them begin today, or make a new booking.`
  if (a.room) {
    const r = open(l, a.room)
    return !r ? NO_ROOM : tooSmall(l, r, b) || noEntry(l, r, start, to, { except: b.id })
  }
  if (roomBack(l, b, a.room, start, to)) return ''
  // Nobody can choose a room later when the last night is over.
  if (to <= l.today) return `${l.whose(b, true)} nights end today, and their room is not free any more.`
  return l.canSell(b.typeId, start, to) < 1 ? full(l, b.typeId, start, to) : ''
}

// ---- people
const GUEST = 'The guest name'
/** What is new about a guest who has stayed before. */
function newDetails(old: Guest, a: { email: string; phone: string }): Partial<Guest> {
  const [email, phone] = [readEmail(a.email), readPhone(a.phone)]
  return { ...(email.ok && email.value && email.value !== old.email && { email: email.value }), ...(phone.ok && phone.value && phone.value !== old.phone && { phone: phone.value }) }
}
/** The details of a guest with what somebody typed in their place. What was left out, or cannot be read, stays as it is. */
function details(g: Guest, a: { name?: string; email?: string; phone?: string; home?: string }) {
  const value = (text: string | undefined, read: (t: string) => { ok: true; value: string } | { ok: false }, old: string) => {
    const r = text === undefined ? null : read(text)
    return r?.ok ? r.value : old
  }
  return { name: value(a.name, readName, g.name), email: value(a.email, readEmail, g.email), phone: value(a.phone, readPhone, g.phone), home: value(a.home, readHome, g.home || '') }
}
/** A guest who has stayed before, or whose first booking was made a moment ago. */
const known = (l: Look, id: Id | null) => l.h.get('guests', id) ?? l.h.get('guests', l.booking(id)?.guestId) ?? null
/** A name for a person. The name that stays after somebody was forgotten is nobody's. */
const guestName = (text: string) => {
  const r = readName(text, GUEST)
  return r.ok && sameName(r.value, FORGOTTEN) ? { ok: false as const, error: 'Write the name of the guest.' } : r
}

export const guestJobs = {
  checkIn: job({
    name: 'Check a guest in', group: 'Guests', rule: 'do', who: DESK, needs: 'a booking',
    help: 'Checks a guest in to their room. Works only on the day of arrival or later, when the room is chosen, clean and empty, and a person has seen the ID.',
    args: one,
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (b.status !== 'booked') return sentences(`${l.person(b)} is already marked "${STATUS[b.status].toLowerCase()}".`, isOpen(b) ? '' : notBack(l, { booking: b.id }))
      if (b.from > l.today) return notYet(l, b)
      // Whoever comes at five in the morning still has their bed until check-out time.
      if (tooLate(l, b)) return `${l.whose(b)} booking ended on ${l.day(b.to)}. Change the dates first.`
      const c = l.checklist(b).find(c => !c.ok && !c.soft)
      return c ? `${c.text}.` : ''
    },
    unusual(l, a) {
      const b = l.booking(a.booking)!
      const before = l.staysOn(b)
      const rest = before ? l.bill(before).due : 0
      const lost = keptOut(l, b)
      const many = lost && lost.nights.length > 1
      return sentences(
        before ? '' : seenIn(l, l.roomOf(b)?.id, l.today),
        lost ? `${l.person(lost.by, true)} was still in ${lost.room.number} ${onNights(l, lost.nights)}. ${many ? 'Those nights' : 'That night'}, ${l.money(lost.cents)}, ${many ? 'are' : 'is'} on the bill of ${l.person(b)}.` : '',
        b.to === l.today ? `The booking ends today at ${sayTime(l.leavesBy(b))}.` : '',
        rest < 0 ? `The hotel still has ${l.money(-rest)} to give back to ${l.person(b)}.` : '',
      )
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const t = `${l.person(b, true)} to ${l.roomOf(b)!.number}`
      return [`Check in ${t}`, `Checked in ${t}`]
    },
    run(w, a, l) {
      const b = l.booking(a.booking)!
      const before = l.staysOn(b)
      if (before) {
        w.set('bookings', before.id, { status: 'out', outAt: w.now, waitingSince: null })
        staysLonger(w, l, before, l.roomOf(b)!)
      }
      w.set('bookings', b.id, { status: 'in', inAt: w.now, waitingSince: null, idSeen: true })
    },
  }),

  notHere: job({
    name: 'Take back a check-in', group: 'Guests', rule: 'ask', who: DESK, needs: 'a guest who is marked as staying',
    help: 'For somebody who was checked in by mistake and never had the room, also when it is found on a later day. The booking goes back to booked, as if they had not arrived, and the room is cleaned. A guest who was really here is checked out instead.',
    args: one,
    check(l, a) {
      const b = l.booking(a.booking)
      return !b ? NO_BOOKING : b.status !== 'in' ? `${l.person(b)} is not staying right now.` : ''
    },
    unusual(l, a) {
      const b = l.booking(a.booking)!
      const day = b.inAt === null ? b.from : momentAt(l.hotel, b.inAt).today
      const old = stayBefore(l, b)
      return sentences(
        day < l.today ? `${l.person(b, true)} was checked in on ${l.day(day)}. If they were really here, check them out instead.` : '',
        old && !goesOn(l, b, old) ? `Their stay until ${l.day(old.to)} ended with this check-in and stays closed${day < l.today ? '' : `, because ${oldRoom(l, old)!.number} is not theirs any more. If they are still here, bring that booking back in another room`}.` : '',
      )
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const old = stayBefore(l, b)
      const room = l.roomOf(b)!
      const t = `the check-in of ${l.person(b, true)} to ${room.number}. ${old && goesOn(l, b, old) ? `They are still in ${oldRoom(l, old)!.number} with their booking until ${l.day(old.to)}${oldRoom(l, old)!.id === room.id ? '' : `, and ${room.number} has to be cleaned`}` : 'The room has to be cleaned'}`
      return [`Take back ${t}`, `Took back ${t}`]
    },
    run(w, a, l) {
      const b = l.booking(a.booking)!
      const room = l.roomOf(b)!
      const old = stayBefore(l, b)
      w.set('bookings', b.id, { status: 'booked', inAt: null, idSeen: false, waitingSince: null })
      if (!old || !goesOn(l, b, old)) return toClean(w, l, room)
      const theirs = oldRoom(l, old)!
      w.set('bookings', old.id, { status: 'in', outAt: null })
      if (theirs.id !== room.id) toClean(w, l, room)
      // They leave today, so somebody cleans it after them.
      giveToCleaner(w, l, theirs)
    },
  }),

  checkOut: job({
    name: 'Check a guest out', group: 'Guests', rule: 'do', who: DESK, needs: 'a booking',
    help: 'Checks a guest out. The bill has to be paid first, or owes says why they may leave without paying. When they leave before the booked date, unused says what happens to the nights that are left: keep them on the bill (keep) or take them off (off). The room goes on a cleaning list.',
    args: z.object({ booking: zId, unused: z.enum(['keep', 'off']).default('keep'), owes: zText.optional() }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (b.status !== 'in') return `${l.person(b)} is not staying right now.`
      const { due, off, charged } = leaving(l, b, a.unused)
      if (charged < 0) return `Without those nights, more was taken off the bill of ${l.person(b)} than is on it. Take back ${l.money(-charged)} of that first.`
      if (due <= 0) return a.owes === undefined ? '' : `${l.person(b)} has nothing to pay.`
      if (a.owes === undefined) return off ? `Without those nights, ${l.person(b)} still has ${l.money(due)} to pay.` : `${l.person(b)} still has ${l.money(due)} to pay.`
      const why = readReason(a.owes, 120)
      return why.ok ? '' : why.error
    },
    asks(l, a) {
      const b = l.booking(a.booking)!
      const { to, off } = leaving(l, b, a.unused)
      return b.to > to || off > 0 || a.owes !== undefined
    },
    unusual(l, a) {
      const b = l.booking(a.booking)!
      const { due } = leaving(l, b, a.unused)
      const extra = l.leaveDay - b.to
      return sentences(
        extra > 0 ? `${l.person(b, true)} was booked until ${l.day(b.to)}. ${extra === 1 ? 'The extra night is' : `The ${extra} extra nights are`} not on the bill.` : '',
        due < 0 ? `The hotel still has ${l.money(-due)} to give back to ${l.person(b)}.` : '',
      )
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const { to, off, due } = leaving(l, b, a.unused)
      const early = b.to > to ? `, ${count(b.to - to, 'night')} early` : ''
      const bill = off ? `. The bill gets ${l.money(off)} smaller` : early ? '. The bill stays the same' : ''
      const why = a.owes === undefined ? null : readReason(a.owes, 120)
      const t = `${l.person(b, true)} from ${l.roomOf(b)!.number}${early}${bill}${why?.ok ? `${bill ? '. They leave' : ', leaving'} without paying ${l.money(due)}: ${why.value}` : ''}`
      return [`Check out ${t}`, `Checked out ${t}`]
    },
    run(w, a, l) {
      const b = l.booking(a.booking)!
      const room = l.roomOf(b)!
      const { to, due } = leaving(l, b, a.unused)
      if (b.to < to) neverUsed(w, l, room.id, b.to, b.id)
      // The agreed nights stay in the record as they were, so a check-out by mistake can be put right.
      w.set('bookings', b.id, { status: 'out', outAt: w.now, to, bookedTo: b.to === to ? null : b.to, letOff: a.unused === 'off' && b.prices.length > to - b.from, waitingSince: null })
      const last = l.stayNow(b)!
      for (const s of l.stays(b)) {
        if (s.id === last.id) w.set('stays', s.id, { to: Math.max(s.from, to) })
        else if (s.from > last.from) w.drop('stays', s.id)
      }
      const why = a.owes === undefined ? null : readReason(a.owes, 120)
      if (why?.ok) w.add('notes', { id: w.id(), bookingId: b.id, text: `${UNPAID} ${l.money(due)}: ${why.value}`, at: w.now, by: w.by.name })
      toClean(w, l, room)
    },
  }),

  moveGuest: job({
    name: 'Give or change a room', group: 'Guests', rule: 'do', who: DESK, needs: 'a booking and a room',
    help: 'Gives a booking a room, or moves a guest to another room from today on. price keep: they pay what they booked, also when the new room is of another type. price new: from tonight on they pay the price of the new room, and the booking changes to its type.',
    args: z.object({ booking: zId, room: zId, price: z.enum(['keep', 'new']).default('keep') }),
    check(l, a) {
      const b = l.booking(a.booking)
      const r = open(l, a.room)
      if (!b) return NO_BOOKING
      if (!r) return NO_ROOM
      if (!isOpen(b)) return marked(l, b)
      const n = l.person(b)
      if (l.roomOf(b)?.id === r.id) return `${n} ${b.status === 'in' ? 'is already in' : 'already has'} ${r.number}.`
      const small = tooSmall(l, r, b)
      if (small) return small
      if (b.to <= l.today) return b.status === 'in' ? `${n} leaves today, so there is no night to move.` : `${l.whose(b)} booking ended on ${l.day(b.to)}. Change the dates first.`
      return noEntry(l, r, Math.max(b.from, l.today), b.to, { except: b.id, now: b.status === 'in' })
    },
    asks: (l, a) => a.price === 'new' && l.room(a.room)!.typeId !== l.booking(a.booking)!.typeId,
    unusual: (l, a) => seenIn(l, a.room, l.booking(a.booking)!.from),
    say(l, a) {
      const b = l.booking(a.booking)!
      const r = l.room(a.room)!
      const old = l.roomOf(b)
      const more = a.price === 'new' ? moreOn(l, b, { prices: repriced(l, b, r) }) : 0
      const t = asBooked(l, b, r, more)
      return old ? [`Move ${l.who(b, true)} from ${old.number} to ${r.number}${t}`, `Moved ${l.who(b, true)} from ${old.number} to ${r.number}${t}`] : [`Give ${l.who(b)} room ${r.number}${t}`, `Gave ${l.who(b)} room ${r.number}${t}`]
    },
    run(w, a, l) {
      const b = l.booking(a.booking)!
      const old = l.roomOf(b)
      const r = l.room(a.room)!
      moveInto(w, l, b, r.id)
      if (a.price === 'new' && r.typeId !== b.typeId) w.set('bookings', b.id, { typeId: r.typeId, prices: repriced(l, b, r) })
      if (b.status !== 'in' || !old) return
      changeRoom(w, l, old, r.id)
      // The new room is ready, so nobody waits outside any more.
      if (b.waitingSince !== null) w.set('bookings', b.id, { waitingSince: null })
    },
  }),

  swapRooms: job({
    name: 'Swap two rooms', group: 'Guests', rule: 'do', who: DESK, needs: 'two bookings',
    help: 'Two guests change rooms with each other, from tonight on. When one of them is in the house, the other room has to be ready. When both are, both rooms are cleaned in between, before all others, and the guests wait until then.',
    args: z.object({ a: zId, b: zId }),
    check(l, x) {
      const a = l.booking(x.a)
      const b = l.booking(x.b)
      if (!a || !b) return NO_BOOKING
      if (a.id === b.id) return 'Choose two different bookings.'
      for (const g of [a, b]) {
        if (!isOpen(g)) return marked(l, g)
        if (!l.roomOf(g)) return `${l.who(g)} has no room yet.`
        if (g.to <= l.today) return g.status === 'in' ? `${l.who(g)} leaves today, so there is no night to move.` : `${l.whose(g)} booking ended on ${l.day(g.to)}. Change the dates first.`
      }
      const ra = l.roomOf(a)!
      const rb = l.roomOf(b)!
      if (ra.id === rb.id) return `They both have ${ra.number}, one after the other.`
      for (const [g, r, other] of [[a, rb, b], [b, ra, a]] as const) {
        const small = r.retired ? `${r.number} is no longer part of the hotel.` : tooSmall(l, r, g)
        if (small) return small
        const [from, to] = [Math.max(g.from, l.today), g.to]
        const s = l.h.by('stays', 'room', r.id).find(s => s.bookingId !== other.id && s.bookingId !== g.id && s.from < s.to && s.from < to && from < s.to)
        if (s) return s.bookingId === null ? `${r.number} is closed from ${l.day(s.from)}.` : `${r.number} is taken by ${l.person(l.booking(s.bookingId)!, true)} from ${l.day(s.from)}.`
        const inside = from <= l.today ? l.guestIn(r.id) : null
        if (inside && inside.id !== other.id && inside.id !== g.id && (g.status === 'in' || l.overstays(r.id))) return `${l.person(inside, true)} is still in ${r.number}.`
        if (g.status === 'in' && other.status !== 'in' && !l.isReady(r)) return notReady(l, r)
      }
      return ''
    },
    unusual(l, x) {
      const [a, b] = [l.booking(x.a)!, l.booking(x.b)!]
      return a.status === 'in' && b.status === 'in' ? 'Both rooms need cleaning before the other guest goes in.' : sentences(seenIn(l, l.roomOf(b)!.id, a.from), seenIn(l, l.roomOf(a)!.id, b.from))
    },
    say(l, x) {
      const a = l.booking(x.a)!
      const b = l.booking(x.b)!
      const t = `${l.who(a)} to ${l.roomOf(b)!.number} and ${l.who(b)} to ${l.roomOf(a)!.number}`
      return [`Swap ${t}`, `Swapped ${t}`]
    },
    run(w, x, l) {
      const [a, b] = [l.booking(x.a)!, l.booking(x.b)!]
      const [ra, rb] = [l.roomOf(a)!, l.roomOf(b)!]
      moveInto(w, l, a, rb.id)
      moveInto(w, l, b, ra.id)
      if (a.status === 'in' && b.status === 'in') {
        // Somebody has to go into both rooms before the guests do. The signs come off the doors, and both guests wait.
        for (const g of [a, b]) w.set('bookings', g.id, { waitingSince: w.now })
        for (const r of [ra, rb]) toClean(w, l, r)
        return
      }
      for (const [g, from, to] of [[a, ra, rb], [b, rb, ra]] as const) {
        if (g.status !== 'in') continue
        changeRoom(w, l, from, to.id)
        if (g.waitingSince !== null) w.set('bookings', g.id, { waitingSince: null })
      }
    },
  }),

  newBooking: job({
    name: 'Make a booking', group: 'Guests', rule: 'ask', who: DESK, needs: 'a name, room type, dates and people',
    help: 'Makes a new booking. room is optional: leave it null and the booking waits for a room. guest is somebody who stayed before, named by one of their bookings, or null for a new guest. thread: the conversation this booking comes from, or null.',
    args: z.object({
      guest: zId.nullable().default(null), name: zText, email: zText.default(''), phone: zText.default(''),
      type: zId, from: zDay, to: zDay, people: z.number().int(), room: zId.nullable().default(null),
      source: zText.default('Phone'), eta: z.number().int().min(0).max(1679).nullable().default(null), note: zText.default(''),
      thread: zId.nullable().default(null),
    }),
    check(l, a) {
      const old = known(l, a.guest)
      if (a.guest && !old) return 'I cannot find that guest.'
      if (old?.forgotten) return `${REMOVED} Book them as a new guest.`
      const name = guestName(old && !tidyLines(a.name) ? old.name : a.name)
      for (const r of [name, readEmail(a.email), readPhone(a.phone)]) if (!r.ok) return r.error
      if (old && name.ok && !sameName(old.name, name.value)) return `You chose ${old.name}, but the name says ${name.value}. Is this a new guest?`
      // A booking for last night is possible until check-out time, for somebody who arrives before the sun does.
      const e = a.to > a.from && (a.from < l.today - (l.time < l.hotel.checkOutBy ? 1 : 0) || a.to < l.today) ? 'That arrival date has passed.' : datesError(l, a.from, a.to)
      if (e) return e
      const t = l.h.get('types', a.type)
      if (!t) return 'Choose a room type.'
      if (!Number.isInteger(a.people) || a.people < 1) return 'How many people are coming?'
      if (a.people > t.sleeps) return a.people > Math.max(...l.types.map(x => x.sleeps)) ? `No room sleeps ${a.people}. Make two bookings.` : `${t.name} sleeps ${t.sleeps}.`
      if (!(SOURCES as readonly string[]).includes(a.source)) return 'Choose where the booking came from.'
      const thread = a.thread === null ? null : l.h.get('threads', a.thread)
      if (thread === undefined) return 'I cannot find that conversation.'
      if (thread?.forgotten) return REMOVED
      if (thread?.guestId && thread.guestId !== old?.id) return `That conversation is with ${l.whoIs(l.h.get('guests', thread.guestId)!)}.`
      if (a.room) {
        const r = open(l, a.room)
        if (!r) return NO_ROOM
        if (r.typeId !== t.id) return `${r.number} is of the type ${l.type(r.typeId).name}, not ${t.name}.`
        const taken = noEntry(l, r, a.from, a.to)
        if (taken) return taken
      }
      if (l.canSell(t.id, a.from, a.to) < 1) return full(l, t.id, a.from, a.to)
      const few = fewNights(l, t.id, a.from, a.to)
      if (few) return few
      const note = readText(a.note, 500, 'The note')
      return note.ok || !tidyLines(a.note) ? '' : note.error
    },
    unusual(l, a) {
      const old = known(l, a.guest)
      const typed = readName(a.name)
      // As it will be written down, whatever stood around it when it was pasted.
      const called = old ? [old] : l.guestsNamed(typed.ok ? typed.value : a.name)
      // Two rooms for the same people, booked in one go, are no mistake.
      const twin = called.flatMap(g => l.h.by('bookings', 'guest', g.id)).find(b => isOpen(b) && b.madeAt !== l.now && b.from < a.to && a.from < b.to)
      const debt = called.map(g => l.owed(g, old ? undefined : `Somebody called ${g.name}`)).find(Boolean)
      return sentences(
        twin ? `${l.name(twin)} already has a booking for ${l.span(twin.from, twin.to)}.` : '',
        debt ? `${debt}.` : '',
        a.from < l.today ? `That is a booking for last night, ${l.day(a.from)}.` : '',
        stillNight(l, a.from) ? `It is still the night of ${l.day(l.today)} here. This booking begins on ${l.day(a.from)}, so a bed now is one more night.` : '',
        seenIn(l, a.room, a.from),
        a.to - a.from > 30 ? `That is a long stay: ${count(a.to - a.from, 'night')}.` : '',
      )
    },
    say(l, a) {
      const t = l.type(a.type)
      const old = known(l, a.guest)
      const name = readName(a.name)
      const fresh = old ? Object.keys(newDetails(old, a)).map(k => (k === 'email' ? 'a new email address' : 'a new phone number')) : []
      const s = `${old ? l.whoIs(old) : name.ok ? name.value : a.name}, ${t.name}${a.room ? ' ' + l.room(a.room)!.number : ''}, ${l.span(a.from, a.to)}, ${sayPeople(a.people)}, ${l.costs(t.id, a.from, a.to, a.people)}${fresh.length ? `, with ${list(fresh)}` : ''}`
      return [`Book ${s}`, `Booked ${s}`]
    },
    run(w, a, l) {
      const text = (r: { ok: boolean; value?: string }) => (r.ok ? r.value! : '')
      const old = known(l, a.guest)
      const guestId = old?.id ?? w.id()
      if (!old) w.add('guests', { id: guestId, name: text(readName(a.name)), email: text(readEmail(a.email)), phone: text(readPhone(a.phone)), home: '', forgotten: false })
      else {
        const fresh = newDetails(old, a)
        if (Object.keys(fresh).length) w.set('guests', old.id, fresh)
      }
      const id = w.id()
      const ref = l.hotel.nextRef
      w.set('hotel', l.hotel.id, { nextRef: ref + 1 })
      // Somebody who is in the house has shown their ID already.
      const idSeen = !!old && l.h.by('bookings', 'guest', old.id).some(b => b.status === 'in' && b.idSeen)
      w.add('bookings', { id, ref, guestId, status: 'booked', typeId: a.type, from: a.from, to: a.to, people: a.people, eta: a.eta, source: a.source, prices: l.prices(a.type, a.from, a.to), idSeen, madeAt: w.now, inAt: null, outAt: null, endedAt: null, bookedTo: null, letOff: false, waitingSince: null, leaveBy: null, outside: null, leadId: null, taxedNights: 0, taxFree: '' })
      if (a.room) w.add('stays', { id: w.id(), roomId: a.room, bookingId: id, from: a.from, to: a.to, reason: '' })
      const note = readText(a.note, 500, 'The note')
      if (note.ok) w.add('notes', { id: w.id(), bookingId: id, text: note.value, at: w.now, by: w.by.name })
      // From now on everybody knows who wrote that, also when their details have to be removed one day.
      if (a.thread && !l.h.get('threads', a.thread)!.guestId) w.set('threads', a.thread, { guestId })
      return id
    },
  }),

  changeDates: job({
    name: 'Change dates', group: 'Guests', rule: 'ask', who: DESK, needs: 'a booking and new dates',
    help: 'Changes when a guest arrives or leaves. Nights that were already booked keep their price, new nights cost the price of that night. For a guest who is already here only the leaving date can change: leave from out. room: another room for all nights that are left, when theirs is not free. unused keep: nights that fall away at the end stay on the bill, and are used first when the stay gets longer again.',
    args: z.object({ booking: zId, from: zDay.optional(), to: zDay, room: zId.optional(), unused: z.enum(['off', 'keep']).default('off') }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (!isOpen(b)) return marked(l, b)
      const from = a.from ?? b.from
      const e = datesError(l, from, a.to)
      if (e) return e
      const own = l.roomOf(b)
      const r = a.room === undefined ? null : open(l, a.room)
      if (a.room !== undefined && !r) return NO_ROOM
      const moves = r && r.id !== own?.id ? r : null
      if (from === b.from && a.to === b.to) return moves ? 'Those are already the dates. Move them instead.' : 'Those are already the dates.'
      const here = b.status === 'in'
      if (here) {
        if (from !== b.from) return `${l.person(b)} is already here, so only the leaving date can change.`
        // Somebody who should have left can still get the nights they slept on their bill.
        if (a.to < l.today || (a.to === l.today && b.to >= l.today)) return 'They are still here today. Check them out instead.'
        if (moves && a.to === l.today) return `${l.person(b)} leaves today, so there is no night to move.`
      } else {
        if (from !== b.from && from < l.today) return 'That arrival date has passed.'
        if (a.to <= l.today) return a.to < l.today ? 'That leaving date has passed.' : `Leaving today is a check-out, and ${l.person(b)} has not been checked in.`
        if (a.unused === 'keep' && (from >= b.to || a.to <= b.from)) return 'Those are completely different nights. To keep the money for the old ones, cancel this booking with a fee and make a new one.'
        if (a.unused === 'keep' && from > b.from) return `To keep the first ${from - b.from === 1 ? 'night' : `${from - b.from} nights`} on the bill, leave the dates as they are. They can check in on any day until ${l.day(b.to - 1)}.`
        const few = from !== b.from || a.to - from < nightsOf(b) ? fewNights(l, b.typeId, from, a.to) : ''
        if (few) return few
      }
      const start = Math.max(from, l.today)
      if (moves) return tooSmall(l, moves, b) || noEntry(l, moves, start, a.to, { except: b.id, now: here })
      if (!own || own.retired || a.to === l.today) return ''
      const taken = noEntry(l, own, start, a.to, { except: b.id })
      return taken && `${taken} ${l.conflict(own.id, start, a.to, b.id)?.bookingId ? 'Move one of them first.' : 'Choose another room.'}`
    },
    unusual(l, a) {
      const b = l.booking(a.booking)!
      const from = a.from ?? b.from
      return sentences(
        a.to - from > 30 && nightsOf(b) <= 30 ? `That is a long stay: ${count(a.to - from, 'night')}.` : '',
        a.room === l.roomOf(b)?.id ? '' : seenIn(l, a.room, from),
      )
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const from = a.from ?? b.from
      const { diff } = newNights(l, b, from, a.to, a.unused)
      const r = a.room !== undefined && a.room !== l.roomOf(b)?.id ? l.room(a.room)! : null
      const room = r ? `, in ${r.number}${r.typeId === b.typeId ? '' : ` (${l.type(r.typeId).name}, at the price of ${l.type(b.typeId).name})`}` : ''
      const price = diff ? changes(l, diff) : a.to - from !== nightsOf(b) ? 'the bill stays the same' : 'same price'
      const late = a.to !== b.to && b.leaveBy !== null ? `. Leaving by ${sayTime(b.leaveBy)} was agreed for ${l.day(b.to)} only` : ''
      const t = `${l.whose(b)} dates: ${l.span(from, a.to)}${room}, ${price}${late}${room ? '' : lost(l, b)}`
      return [`Change ${t}`, `Changed ${t}`]
    },
    run(w, a, l) {
      const b = l.booking(a.booking)!
      const from = a.from ?? b.from
      // Whoever comes on a later day after all does not wait at the desk.
      w.set('bookings', b.id, { from, to: a.to, prices: newNights(l, b, from, a.to, a.unused).prices, ...(a.to !== b.to && { leaveBy: null }), ...(from > l.today && { waitingSince: null }) })
      const own = l.roomOf(b)
      const last = l.stayNow(b)
      const moves = a.room !== undefined && a.room !== own?.id ? a.room : null
      if (b.status === 'in') {
        if (b.to < l.today) neverUsed(w, l, own!.id, b.to, b.id)
        if (moves) {
          moveInto(w, l, b, moves, a.to)
          if (b.waitingSince !== null) w.set('bookings', b.id, { waitingSince: null })
          return changeRoom(w, l, own!, moves)
        }
        w.set('stays', last!.id, { to: a.to })
        if (b.to <= l.today && a.to > l.today) staysLonger(w, l, b, own!)
        return
      }
      const start = !last || last.from === b.from ? from : Math.max(last.from, from)
      // Their nights were over, and somebody else slept in their room since. It is theirs again from today on.
      const next = moves ?? (own && !own.retired && l.conflict(own.id, start, a.to, b.id) ? own.id : null)
      if (next || (last && lost(l, b))) {
        for (const s of l.stays(b)) if (s.from < s.to || s.from < from) w.drop('stays', s.id)
        if (next) w.add('stays', { id: w.id(), roomId: next, bookingId: b.id, from: Math.max(from, l.today), to: a.to, reason: '' })
        return
      }
      if (!last) return
      // Nobody has slept there yet, so rooms held before the new arrival are simply let go.
      for (const s of l.stays(b)) if (s.id !== last.id && s.to <= from && s.from < from) w.drop('stays', s.id)
      w.set('stays', last.id, { from: start, to: a.to })
    },
  }),

  cancel: job({
    name: 'Cancel a booking', group: 'Guests', rule: 'ask', locked: true, who: DESK, needs: 'a booking',
    help: 'Cancels a booking that has not started. fee: what the guest has to pay in the end, 0 for nothing. Leave it out to keep what they have paid, and the extras they had. It moves no money: a refund has to be recorded on its own.',
    args: z.object({ booking: zId, fee: zFee.optional() }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (b.status === 'in') return `${l.person(b)} is staying. If they never came, take back the check-in first.`
      return b.status !== 'booked' ? `${l.person(b)} is marked "${STATUS[b.status].toLowerCase()}", so there is nothing to cancel.` : feeError(l, b, a.fee)
    },
    unusual: (l, a) => (l.booking(a.booking)!.waitingSince !== null ? `${l.person(l.booking(a.booking)!)} is here and waits for a room.` : ''),
    say(l, a) {
      const b = l.booking(a.booking)!
      const t = `${l.whose(b)} booking, ${l.span(b.from, b.to)}${settled(l, b, a.fee)}`
      return [`Cancel ${t}`, `Cancelled ${t}`]
    },
    run(w, a, l) {
      letGo(w, l, l.booking(a.booking)!, 'cancelled', a.fee)
    },
  }),

  noShow: job({
    name: 'Mark as did not come', group: 'Guests', rule: 'ask', locked: true, who: DESK, needs: 'a booking',
    help: 'For a guest who never arrived. Frees the room from today on. fee: what they have to pay in the end, 0 for nothing. Leave it out to keep what they have paid, and the extras they had.',
    args: z.object({ booking: zId, fee: zFee.optional() }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (b.status === 'in') return `${l.person(b)} is staying. If they never came, take back the check-in first.`
      return b.status !== 'booked' ? marked(l, b) : b.from > l.today ? `${l.person(b)} arrives on ${l.day(b.from)}.` : feeError(l, b, a.fee)
    },
    unusual(l, a) {
      const b = l.booking(a.booking)!
      if (b.waitingSince !== null) return `${l.person(b)} is here and waits for a room.`
      return b.from !== l.today ? '' : b.eta !== null && b.eta > l.time ? `They said they come at ${sayTime(b.eta)}.` : `${l.person(b)} could still arrive tonight.`
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const t = `${l.who(b)} as did not come${settled(l, b, a.fee)}`
      return [`Mark ${t}`, `Marked ${t}`]
    },
    run(w, a, l) {
      letGo(w, l, l.booking(a.booking)!, 'noshow', a.fee)
    },
  }),

  bringBack: job({
    name: 'Bring a booking back', group: 'Guests', rule: 'ask', who: DESK, needs: 'a booking that is over',
    help: 'For a booking that was cancelled or marked as did not come: it is booked again, at the old price and in the old room if that is still free. from: when their nights begin now, if those they had booked are over. For a guest who was checked out by mistake today or yesterday: they are staying again, with the nights they had. room: another room, or null to choose one later.',
    args: z.object({ booking: zId, room: zId.nullable().optional(), from: zDay.optional() }),
    check: notBack,
    unusual(l, a) {
      const b = l.booking(a.booking)!
      if (b.status === 'out') {
        const { room, to } = comesBack(l, b, a.room)
        return sentences(to < l.today && l.left(room!.typeId, l.today) < 1 ? `${l.type(room!.typeId).name} is full tonight, so they cannot stay another night.` : '', a.room ? seenIn(l, a.room, l.today) : '')
      }
      const { to, start } = nightsBack(l, b, a.from)
      return sentences(stayingLines(l, b), seenIn(l, roomBack(l, b, a.room, start, to)?.id, start))
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const { due } = l.bill(b)
      if (b.status === 'out') {
        const { old, room, to } = comesBack(l, b, a.room)
        const pay = toPay(l, due, l.bill({ ...b, status: 'in', to, letOff: false }).due)
        const t = `${l.whose(b, true)} check-out from ${old?.number ?? 'their room'}`
        const then = `${to > l.today ? `They stay until ${l.day(to)}` : 'They leave today'}${pay}`
        const next = `${room!.number}${asBooked(l, b, room!)}`
        return room!.id === old?.id ? [`Take back ${t}. ${then}`, `Took back ${t}. ${then}`] : [`Take back ${t}, and give them ${next}. ${then}`, `Took back ${t}, and gave them ${next}. ${then}`]
      }
      const { from, to, start } = nightsBack(l, b, a.from)
      const r = roomBack(l, b, a.room, start, to)
      const was = oldRoom(l, b)
      const pay = toPay(l, due, l.bill({ ...b, status: 'booked' }).due - sum(feesOf(l.h, b.id).map(x => x.cents)))
      const t = `${l.whose(b, true)} booking, ${l.span(from, to)}${r ? `, in ${r.number}${asBooked(l, b, r)}${pay}` : a.room === undefined && was ? `${pay}. ${was.number} is not free any more, so they need another room` : `, without a room${pay}`}`
      return [`Bring back ${t}`, `Brought back ${t}`]
    },
    run(w, a, l) {
      const b = l.booking(a.booking)!
      if (b.status === 'out') {
        const { old, room, from, to } = comesBack(l, b, a.room)
        const last = l.stayNow(b)!
        w.set('bookings', b.id, { status: 'in', outAt: null, to, bookedTo: null, letOff: false })
        // They have not left without paying after all.
        for (const n of l.h.by('notes', 'booking', b.id)) if (n.at === b.outAt && n.text.startsWith(UNPAID)) w.drop('notes', n.id)
        if (room!.id !== old?.id) {
          if (last.from < from) {
            w.set('stays', last.id, { to: from })
            w.add('stays', { id: w.id(), roomId: room!.id, bookingId: b.id, from, to, reason: '' })
          } else w.set('stays', last.id, { roomId: room!.id, to })
          return
        }
        w.set('stays', last.id, { to })
        // Whoever was cleaning has to come back when they have really left.
        if (room!.clean === 'cleaning') w.set('rooms', room!.id, { clean: 'dirty', cleanSince: null })
        return
      }
      const { from, to, start } = nightsBack(l, b, a.from)
      const r = roomBack(l, b, a.room, start, to)
      w.set('bookings', b.id, { status: 'booked', endedAt: null, from, to, ...(to !== b.to && { leaveBy: null }) })
      for (const s of l.stays(b)) w.drop('stays', s.id)
      if (r) w.add('stays', { id: w.id(), roomId: r.id, bookingId: b.id, from: start, to, reason: '' })
      dropFees(w, b.id)
    },
  }),

  waits: job({
    name: 'Guest is here and waiting', group: 'Guests', rule: 'do', who: DESK, needs: 'a booking',
    help: 'on true: the guest is at the hotel and waits for their room, which is then cleaned first. It ends by itself when they are checked in. on false: they are not waiting any more.',
    args: z.object({ booking: zId, on: z.boolean() }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (b.status !== 'booked' && !(b.status === 'in' && b.waitingSince !== null)) return marked(l, b)
      if (a.on && b.from > l.today) return notYet(l, b)
      if (a.on && tooLate(l, b)) return `${l.whose(b)} booking ended on ${l.day(b.to)}. Change the dates first.`
      return (b.waitingSince !== null) === a.on ? (a.on ? `${l.person(b)} is already waiting.` : `${l.person(b)} is not waiting.`) : ''
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const [n, r] = [l.who(b), l.theirs(b)]
      if (!a.on) return [`Mark ${n} as not waiting`, `Marked ${n} as not waiting`]
      const turn = r ? ownTurn(l, b, r) : ''
      return [`Let ${n} wait for ${r ? r.number : 'a room'}${turn && `, and clean it ${turn}`}`, `${n} waits for ${r ? r.number : 'a room'}${turn && `, which is cleaned ${turn}`}`]
    },
    run(w, a, l) {
      if (a.on) beginToWait(w, l, a.booking)
      else w.set('bookings', a.booking, { waitingSince: null })
    },
  }),

  seeId: job({
    name: "Confirm a guest's ID", group: 'Guests', rule: 'ask', locked: true, who: DESK, needs: 'a booking, and somebody who looked at the ID',
    help: 'Writes down that somebody at the desk looked at the ID of a guest. Only after the person has said that they did.',
    args: z.object({ booking: zId, seen: z.boolean() }),
    check(l, a) {
      const b = l.booking(a.booking)
      return !b ? NO_BOOKING : !isOpen(b) ? marked(l, b) : b.idSeen === a.seen ? (a.seen ? 'The ID is already marked as seen.' : 'The ID is not marked as seen.') : ''
    },
    say(l, a) {
      const n = l.who(l.booking(a.booking)!)
      return a.seen ? [`Mark the ID of ${n} as seen`, `Saw the ID of ${n}`] : [`Mark the ID of ${n} as not seen`, `Marked the ID of ${n} as not seen`]
    },
    run(w, a) {
      w.set('bookings', a.booking, { idSeen: a.seen })
    },
  }),

  note: job({
    name: 'Add a note', group: 'Guests', rule: 'do', who: DESK, needs: 'a booking and the text',
    help: 'Adds a note that only staff can see.',
    args: z.object({ booking: zId, text: zText }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (l.guest(b).forgotten) return REMOVED
      const r = readText(a.text, 500, 'The note')
      return r.ok ? '' : r.error
    },
    say(l, a) {
      const r = readText(a.text, 500, 'The note')
      const n = l.who(l.booking(a.booking)!)
      return [`Add a note to ${n}: "${r.ok ? r.value : ''}"`, `Added a note to ${n}`]
    },
    run(w, a) {
      const r = readText(a.text, 500, 'The note')
      const id = w.id()
      if (r.ok) w.add('notes', { id, bookingId: a.booking, text: r.value, at: w.now, by: w.by.name })
      return id
    },
  }),

  editBooking: job({
    name: 'Change people or arrival time', group: 'Guests', rule: 'do', who: DESK, needs: 'a booking and what changes',
    help: 'Changes how many people come, about when they arrive (eta, or null if unknown), an agreed time for leaving on the last day (leaveBy, or null for the usual one), or where the booking came from.',
    args: z.object({ booking: zId, people: z.number().int().optional(), eta: z.number().int().min(0).max(1679).nullable().optional(), leaveBy: z.number().int().min(0).max(1439).nullable().optional(), source: zText.optional() }),
    check(l, a) {
      const b = l.booking(a.booking)
      if (!b) return NO_BOOKING
      if (!isOpen(b)) return marked(l, b)
      if (a.people !== undefined) {
        if (a.people < 1) return 'How many people are coming?'
        const room = l.roomOf(b)
        const sleeps = room ? l.type(room.typeId).sleeps : l.type(b.typeId).sleeps
        if (a.people > sleeps) return `${room ? room.number : l.type(b.typeId).name} sleeps ${sleeps}.`
      }
      if (a.source !== undefined && !(SOURCES as readonly string[]).includes(a.source)) return 'Choose where the booking came from.'
      const same = (a.people ?? b.people) === b.people && (a.eta === undefined ? b.eta : a.eta) === b.eta && (a.source ?? b.source) === b.source && leaveBy(l, a.leaveBy, b) === b.leaveBy
      return same ? 'Nothing changed.' : ''
    },
    unusual(l, a) {
      const b = l.booking(a.booking)!
      const room = l.roomOf(b)
      const by = leaveBy(l, a.leaveBy, b)
      const next = by === null || !room ? null : l.h.by('stays', 'room', room.id).map(s => (s.from === b.to ? l.booking(s.bookingId) : null)).find(x => x?.status === 'booked')
      if (!next || by === b.leaveBy) return ''
      const comes = next.eta ?? l.hotel.checkInFrom
      return by! + l.type(room!.typeId).cleanMinutes > comes ? `${l.person(next, true)} gets ${room!.number} that day at about ${sayTime(comes)}.` : ''
    },
    say(l, a) {
      const b = l.booking(a.booking)!
      const by = leaveBy(l, a.leaveBy, b)
      const parts = [
        a.people !== undefined && a.people !== b.people ? sayPeople(a.people) : '',
        a.eta !== undefined && a.eta !== b.eta ? (a.eta === null ? 'arrival time unknown' : `arriving about ${sayTime(a.eta)}`) : '',
        by !== b.leaveBy ? `leaving by ${sayTime(by ?? l.hotel.checkOutBy)}` : '',
        a.source !== undefined && a.source !== b.source ? `booked through ${a.source}` : '',
      ].filter(Boolean)
      const t = `${l.whose(b)} booking: ${parts.join(', ')}`
      return [`Change ${t}`, `Changed ${t}`]
    },
    run(w, a, l) {
      w.set('bookings', a.booking, { people: a.people, eta: a.eta, source: a.source, leaveBy: leaveBy(l, a.leaveBy, l.booking(a.booking)!) })
    },
  }),

  editGuest: job({
    name: 'Change guest details', group: 'Guests', rule: 'do', who: DESK, needs: 'a guest and the new details',
    help: "Corrects a guest's name, email or phone number, or writes down where they live. home: a state of the US or a country, such as Maine or Canada.",
    args: z.object({ guest: zId, name: zText.optional(), email: zText.optional(), phone: zText.optional(), home: zText.optional() }),
    check(l, a) {
      const g = l.h.get('guests', a.guest)
      if (!g) return 'I cannot find that guest.'
      if (g.forgotten) return REMOVED
      const name = a.name === undefined ? { ok: true as const, value: g.name } : guestName(a.name)
      const email = a.email === undefined ? { ok: true as const, value: g.email } : readEmail(a.email)
      const phone = a.phone === undefined ? { ok: true as const, value: g.phone } : readPhone(a.phone)
      const home = a.home === undefined ? { ok: true as const, value: g.home || '' } : readHome(a.home)
      for (const r of [name, email, phone, home]) if (!r.ok) return r.error
      return name.ok && email.ok && phone.ok && home.ok && home.value === (g.home || '') && name.value === g.name && email.value === g.email && phone.value === g.phone ? 'Nothing changed.' : ''
    },
    // Everybody sees what they agree to. The record only says what changed, so that an address stands in one place.
    say(l, a) {
      const g = l.h.get('guests', a.guest)!
      const n = details(g, a)
      const [who, email, phone, home] = [l.whoIs(g), n.email !== g.email, n.phone !== g.phone, n.home !== (g.home || '')]
      if (home && !email && !phone && n.name === g.name) return n.home ? [`Write down that ${who} lives in ${homeName(n.home)}`, `Wrote down that ${who} lives in ${homeName(n.home)}`] : [`Remove where ${who} lives`, `Removed where ${who} lives`]
      const now = list([email ? (n.email ? `email ${n.email}` : 'no email address') : '', phone ? (n.phone ? `phone ${n.phone}` : 'no phone number') : '', home ? (n.home ? `home ${homeName(n.home)}` : 'no home') : ''].filter(Boolean))
      const past = list([email ? 'email address' : '', phone ? 'phone number' : '', home ? 'home' : ''].filter(Boolean))
      if (n.name === g.name) return [`Change the contact details of ${who}: ${now}`, `Changed the ${past} of ${who}`]
      return [`Change ${who} to ${n.name}${now ? `, ${now}` : ''}`, `Changed ${who} to ${n.name}${past ? `, and the ${past}` : ''}`]
    },
    run(w, a, l) {
      w.set('guests', a.guest, details(l.h.get('guests', a.guest)!, a))
    },
  }),
}

// ---- helpers of single jobs
/** What it means when a guest leaves now. to: the day after their last night. off: what the nights they do not use take off the bill. */
export function leaving(l: Look, b: Booking, unused: 'keep' | 'off') {
  const { due, charged } = l.bill(b)
  // Whoever leaves after midnight has slept the night, booked or not. Only when the room was somebody else's tonight, the night stays with them.
  const others = b.to <= l.today && !!l.conflict(l.roomOf(b)?.id ?? '', l.today, l.today + 1, b.id)
  const to = Math.max(b.from, others ? l.today : l.leaveDay)
  // The bill as it is once they are gone. Nights they do not use have the taxes of their last day here.
  const then = l.bill({ ...b, status: 'out', to, letOff: unused === 'off' && b.prices.length > to - b.from })
  return { to, off: unused === 'off' ? charged - then.charged : 0, due: due - charged + then.charged, charged: then.charged }
}
/** The price of every night when the nights from tonight on cost what the new room costs. */
export const repriced = (l: Look, b: Booking, r: Room) => b.prices.map((p, i) => (b.from + i >= l.today && b.from + i < b.to && r.typeId !== b.typeId ? l.price(r.typeId, b.from + i) : p))
/** The last night of a booking is over, and so is the morning after it. */
export const tooLate = (l: Look, b: Booking) => l.tooLate(b)
/** Whoever begins to wait is the last one, also when two begin in one order. */
const beginToWait = (w: Work, l: Look, booking: Id) => w.set('bookings', booking, { waitingSince: Math.max(w.now, ...l.atTheDesk().map(b => b.waitingSince! + 1)) })
/** When a room is cleaned that somebody begins to wait for: "first", or "right after 2". Tried on a copy, so that it is what the list does. Empty when that says nothing new, or when nobody gets to it before cleaning ends. */
function ownTurn(l: Look, b: Booking, r: Room) {
  const w = new Work(l.h.fork(), l.now, { id: '', name: '', role: 'desk' }, '')
  beginToWait(w, l, b.id)
  serveWaiting(w, l)
  const is = Look.at(w.state, l.now)
  const list = (l: Look) => l.order(l.room(r.id)!.cleanerId ?? '').filter(x => x.clean !== 'cleaning')
  const at = list(is).findIndex(x => x.id === r.id)
  const job = is.plan(is.room(r.id)!.cleanerId ?? '').find(j => j.room.id === r.id)
  if (at < 0 || !job || job.from >= l.hotel.cleanUntil) return ''
  return at ? `right after ${list(is)[at - 1]!.number}` : list(l)[0]?.id === r.id ? '' : 'first'
}
/** The usual time is not worth remembering. */
const leaveBy = (l: Look, want: number | null | undefined, b: Booking) => (want === undefined ? b.leaveBy : want === l.hotel.checkOutBy ? null : want)

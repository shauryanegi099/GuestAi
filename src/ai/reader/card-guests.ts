// Prepared work about guests: who would wait for a room, who has none, who did not come, who should have left, who still has to pay.
import { step } from '@/core/jobs'
import { sayTime } from '@/core/days'
import type { Look } from '@/core/look'
import type { Booking, Room } from '@/core/types'
import { list, upperFirst } from '@/core/words'
import type { Prepared } from '../types'
import { type Card, comes, FEW, inTouch, isDaytime, MOST, showStay, waitsForAnswer } from './card'
import { onDay, works } from './help'
import { hello } from './letters'
import { firstName } from './names'
import { Chain, sooner, type Desk, type Sooner } from './repairs'

// ---- a room that is not ready
/** A quarter of an hour is no wait. */
const SHORT = 15
/** Why nobody can go into a room yet, without a full stop. */
function whyNot(l: Look, b: Booking, r: Room, by: Desk['by']): string {
  const inside = l.guestIn(r.id)
  if (inside && inside.id !== b.id && l.tooLate(inside)) return `${by.role === 'cleaner' ? 'the guest before' : l.person(inside)} should have left ${inside.to < l.today ? onDay({ look: l }, inside.to) : `by ${sayTime(l.leavesBy(inside))}`} and is still in ${r.number}`
  const at = l.readyAt(r)
  return at === null ? l.checklist(b).find(c => c.key === 'clean')!.text : `${r.number} is ready at ${sayTime(at)}`
}
/** What a change would bring. */
function gain(l: Look, b: Booking, help: Sooner): string {
  const { after, how, wait } = help
  const room = after.roomOf(after.booking(b.id)!)!
  const at = after.readyAt(room)!
  const ready = `ready at ${sayTime(at)}${wait || b.waitingSince !== null ? '' : ', in time'}`
  if (how === 'order') return `Cleaned next, ${room.number} is ${ready}. Nobody else waits longer for it.`
  if (how === 'cleaner') return `${after.cleanerOf(room)!.name} could have ${room.number} ${ready}. Nobody else waits longer for it.`
  return `${room.number} is ${at <= l.time ? 'clean and free now' : `free and ${ready}`}${room.typeId === b.typeId ? '' : `. It is a ${l.type(room.typeId).name}, at the price they booked`}.`
}
/** Guests who stand at the desk, or will today, before anybody can go into their room. */
export function roomsNotReady(t: Desk): Card[] {
  const l = t.look
  // Somebody has said that they wait. After a quarter of an hour without a start on the room it is time to look again.
  const stuck = l.atTheDesk().filter(b => {
    const room = l.roomOf(b)
    return room && room.clean !== 'cleaning' && (l.readyAt(room) === null || l.now - b.waitingSince! >= SHORT * 60_000)
  })
  const coming = l.arriving().filter(b => b.waitingSince === null && !l.staysOn(b))
  return [...stuck, ...coming].filter(b => l.lateFor(b)).slice(0, MOST).flatMap(b => notReady(t, b) ?? [])
}
function notReady(t: Desk, b: Booking): Card | null {
  const l = t.look
  const cleaner = t.by.role === 'cleaner'
  const room = l.roomOf(b)!
  const here = b.waitingSince !== null
  const at = l.readyAt(room)
  const inside = l.guestIn(room.id)
  const shut = !!inside && inside.id !== b.id && l.tooLate(inside)
  const [reason, coming] = [upperFirst(whyNot(l, b, room, t.by)), comes(l, b, cleaner ? 'the guest' : 'they')]
  const card = {
    id: `late:${b.id}`, when: 'now' as const, screens: ['today', 'housekeeping', 'rooms'] as Prepared['screens'], show: showStay(l, b),
    title: cleaner ? (here ? `A guest is waiting for ${room.number}` : `${room.number} is needed soon`) : here ? `${l.person(b)} is waiting for ${room.number}` : shut ? `${l.person(b)} cannot go into ${room.number} yet` : `${l.person(b)} may have to wait`,
    why: reason.includes(' and ') ? `${reason}. ${upperFirst(coming)}.` : `${reason}, and ${coming}.`,
  }
  const help = sooner(t, b)
  if (help) {
    const offer = gain(l, b, help)
    return { ...card, why: `${card.why} ${offer}`, offer, steps: help.steps }
  }
  if (cleaner) return null
  const open = { ...card, offer: 'I found nothing that helps without making somebody else wait.', button: `Open the booking` }
  if (at === null) return shut ? { ...open, show: { booking: inside.id, part: 'stay' }, button: `Open the booking of ${firstName(l.name(inside))}` } : open
  // Nothing makes it quicker. Then the guest should at least know.
  if (here || at - Math.max(b.eta ?? l.hotel.checkInFrom, l.time) < SHORT || inTouch(l, b) || !isDaytime(l)) return null
  const luggage = l.hotel.facts.luggage?.trim()
  const offer = 'Nothing makes it quicker, so a short message is written for them.'
  return { ...card, why: `${card.why} ${offer}`, offer, steps: [step('message', { booking: b.id, text: hello(firstName(l.name(b)), `Your room will be ready at ${sayTime(at)}.${luggage ? ` ${luggage}` : ''}`) })] }
}

// ---- no room at all
/** Bookings that still need a room, the next arrivals first. */
export function withoutRoom(t: Desk): Card[] {
  const l = t.look
  const all = l.unplaced().filter(b => b.from >= l.today)
  if (!all.length) return []
  const chain = new Chain(t)
  const placed = all.slice(0, FEW).filter(b => {
    const room = chain.look.roomsFor(b).slice(0, 20).find(r => chain.works(step('moveGuest', { booking: b.id, room: r.id })))
    return room && !chain.add(step('moveGuest', { booking: b.id, room: room.id }))
  })
  const first = placed[0] ?? all[0]!
  const alone = all.length === 1
  const [name, when] = [l.person(first), onDay(t, first.from)]
  const come = alone ? 'They come' : `${name} comes`
  const card = {
    id: `unplaced:${Math.max(...all.map(b => b.ref))}`, when: first.from === l.today ? 'now' as const : first.from === l.today + 1 ? 'today' as const : 'soon' as const, screens: ['today', 'calendar', 'bookings'] as Prepared['screens'],
    title: alone ? `${name} has no room yet` : `${all.length} bookings have no room yet`,
  }
  const nights = first.to - first.from
  const none = `no single room is free for ${nights === 1 ? 'that night' : `all ${nights} nights`}.`
  if (!placed.length) return [{ ...card, why: `${come} ${when}, and ${none}`, offer: upperFirst(none), show: { booking: first.id }, button: `Open the booking of ${firstName(l.name(first))}` }]
  const same = placed.every(b => chain.look.roomOf(chain.look.booking(b.id)!)!.typeId === b.typeId)
  const offer = `${placed.length === 1 ? 'A room that fits is' : 'Rooms that fit are'} free${placed.length < all.length ? ` for ${placed.length} of them` : ''}${same ? ', of the type they booked' : ', at the price they booked'}.`
  return [{ ...card, why: `${come} ${placed.length > 1 ? 'first, ' : ''}${when}. ${offer}`, offer, steps: chain.steps, show: alone ? showStay(chain.look, chain.look.booking(first.id)!) : { rooms: chain.steps.flatMap(s => (s.job === 'moveGuest' ? [s.args.room] : [])) } }]
}

// ---- who did not come, and who did not leave
/** Expected on an earlier day. Whoever wrote is answered first. */
export function didNotCome(t: Desk): Card[] {
  const l = t.look
  return l.missed().filter(b => b.waitingSince === null && !waitsForAnswer(l, b)).slice(0, MOST).map(b => ({
    id: `missed:${b.id}`, when: 'today', screens: ['today', 'bookings'], title: `${l.person(b)} did not come ${onDay(t, b.from)}`,
    why: `They booked ${l.nights(b)}${l.roomOf(b) ? `, and ${l.roomOf(b)!.number} is still kept for them` : ''}.`,
    offer: l.roomOf(b) ? `Nobody expects them any more, and ${l.roomOf(b)!.number} is free again.` : 'Nobody expects them any more.',
    steps: [step('noShow', { booking: b.id })], show: showStay(l, b),
  }))
}
const PAID = 'Everything is paid, so they can be checked out.'
/** They should have left on an earlier day, or half an hour ago. */
export function didNotLeave(t: Desk): Card[] {
  const l = t.look
  const over = l.leaving().filter(b => l.tooLate(b) && (b.to < l.today || l.time >= l.leavesBy(b) + 30))
  const owes = (b: Booking) => l.bill(b).due > 0
  const old = over.filter(b => b.to < l.today).slice(0, MOST).map((b): Card => {
    const card = { id: `overdue:${b.id}`, when: 'today' as const, screens: ['today', 'bookings'] as Prepared['screens'], title: `${l.person(b)} should have left ${onDay(t, b.to)}` }
    const debt = `${l.money(l.bill(b).due)} is still to pay.`
    return owes(b) ? { ...card, why: debt, offer: debt, show: { booking: b.id, part: 'bill' }, button: 'Open the bill' } : { ...card, why: `Everything is paid. ${l.roomOf(b)!.number} stays taken until they are checked out.`, offer: PAID, steps: [step('checkOut', { booking: b.id })], show: showStay(l, b) }
  })
  const today = over.filter(b => b.to === l.today)
  const title = (some: readonly Booking[]) => (some.length === 1 ? `${l.person(some[0]!)} should have left by ${sayTime(l.leavesBy(some[0]!))}` : `${some.length} guests should have left by now`)
  const names = (some: readonly Booking[]) => (some.length === 1 ? '' : `${list(some.map(b => l.person(b)))}. `)
  const [debts, paid] = [today.filter(owes), today.filter(b => !owes(b)).slice(0, FEW)]
  return [
    ...old,
    ...(paid.length ? [{ id: `left:${l.today}`, when: 'today' as const, screens: ['today'] as Prepared['screens'], title: title(paid), why: `${names(paid)}Everything is paid. ${paid.length === 1 ? 'The room stays' : 'The rooms stay'} taken until they are checked out.`, offer: PAID, steps: paid.map(b => step('checkOut', { booking: b.id })), show: { rooms: paid.flatMap(b => l.roomOf(b)?.id ?? []) } }] : []),
    ...(debts.length ? [{ id: `left-owes:${l.today}`, when: 'today' as const, screens: ['today'] as Prepared['screens'], title: title(debts), why: `${debts.length === 1 ? `${l.money(l.bill(debts[0]!).due)} is` : `${list(debts.slice(0, FEW).map(b => `${l.person(b)} ${l.money(l.bill(b).due)}`))}${debts.length > FEW ? ' and more' : ''} are`} still to pay.`, offer: `${l.money(debts.reduce((sum, b) => sum + l.bill(b).due, 0))} is still to pay.`, show: { booking: debts[0]!.id, part: 'bill' as const }, button: debts.length === 1 ? 'Open the bill' : `Open the bill of ${firstName(l.name(debts[0]!))}` }] : []),
  ]
}

// ---- money
/** People who leave today and still have something to pay. Nobody gets a second message on the same day. */
export function leavingWithDebts(t: Desk): Card[] {
  const l = t.look
  if (!isDaytime(l)) return []
  const reminder = (b: Booking) => step('message', { booking: b.id, text: hello(firstName(l.name(b)), `There is still ${l.money(l.bill(b).due)} to pay on your bill. Please pay at the front desk before you leave.`) })
  const some = l.leaving().filter(b => b.to === l.today && !l.tooLate(b) && l.bill(b).due > 0 && !inTouch(l, b) && works(t, [reminder(b)])).sort((a, b) => l.bill(b).due - l.bill(a).due).slice(0, FEW)
  const [first] = some
  if (!first) return []
  const one = some.length === 1
  const offer = one ? 'A short reminder is written.' : 'A short reminder is written for each.'
  return [{
    id: `owes:${l.today}`, when: 'today', screens: ['today', 'bookings'], title: one ? `${l.person(first)} leaves today and has ${l.money(l.bill(first).due)} to pay` : `${some.length} guests leave today and still have to pay`,
    why: one ? offer : `${list(some.map(b => `${l.person(b)} ${l.money(l.bill(b).due)}`))}. ${offer}`, offer,
    // With several of them, it does not belong into the booking of one.
    steps: some.map(reminder), show: one ? { booking: first.id, part: 'bill' } : { rooms: some.flatMap(b => l.roomOf(b)?.id ?? []) }, button: one ? 'Send the reminder' : `Send the ${some.length} reminders`,
  }]
}

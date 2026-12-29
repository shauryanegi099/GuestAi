// Something was refused, or somebody should look twice. What would work instead? Every way here was tried on a copy of the hotel first, so it really does.
import type { Day } from './days'
import { step, type ArgsOf, type Step } from './jobs'
import { datesError, keptOut, leaving, moreOn, newNights, oldRoom, repriced, tooLate } from './jobs/guests'
import { isOpen, Look, nightsOf } from './look'
import type { Cents } from './money'
import { promise, promiseHolds } from './place'
import { run, sentences, type Context } from './run'
import { makeRoom } from './shuffle'
import type { HotelState } from './state'
import { HORIZON, type Booking, type Change, type Id, type Room } from './types'
import { count, people, upperFirst } from './words'

export interface Way {
  steps: Step[]
  /** For a button: "Give them 118 and check in" */
  text: string
  /** What will happen, sentence by sentence, for whoever wants to read it first. */
  says: string[]
}
/** kind: ideas of the same kind are the same way with another room. soon: a room that has to be cleaned before it helps, and the steps that work then. */
type Idea = Omit<Way, 'says'> & { kind: string; soon?: { room: Id; then: Step[] } }
type Ideas = Generator<Idea, void>

/** Up to three ways to get what was wanted, the ones that disturb the fewest people first, and different ones before the same one with another room. Nobody who has gone to bed is moved for somebody else. via ai: only what Guest AI may do. */
export function waysFor(state: HotelState, wanted: Step, { now, by, via }: Pick<Context, 'now' | 'by' | 'via'>, most = 3): Way[] {
  const found: (Way & { place: number; ends: string })[] = []
  const alike: (Idea & { place: number })[] = []
  let tries = 40
  /** Somebody gets to this room today, and then it leads somewhere. */
  const comes = (h: HotelState, { room, then }: NonNullable<Idea['soon']>) => {
    const l = Look.at(h, now)
    const r = l.room(room)!
    return l.readyAt(r) !== null && (!then.length || run(h, [...madeReady(l, r), ...then], { now, by, seed: 'then' }).ok)
  }
  const works = ({ steps, text, place, soon }: Idea & { place: number }) => {
    // Whether somebody looked at an ID is said by the person, and never assumed.
    if (via === 'ai' && wanted.job !== 'seeId' && steps.some(s => s.job === 'seeId')) return false
    if (tries-- <= 0 || found.length >= most || found.some(w => w.text === text)) return false
    const o = run(state, steps, { now, by, seed: 'try', via })
    if (!o.ok || (soon && !comes(o.state, soon))) return false
    // Two ways that end in the same hotel are one way.
    const ends = result(o.changes)
    return !found.some(w => w.ends === ends) && found.push({ steps, text, says: sentences(o.done), place, ends }) > 0
  }
  const kinds = new Set<string>()
  let place = 0
  for (const idea of ideas(Look.at(state, now), wanted)) {
    if (tries <= 0 || found.length >= most) break
    const next = { ...idea, place: place++ }
    if (kinds.has(idea.kind)) alike.push(next)
    else if (works(next)) kinds.add(idea.kind)
  }
  alike.forEach(works)
  return found.sort((a, b) => a.place - b.place).map(({ steps, text, says }) => ({ steps, text, says }))
}

/** What is different afterwards. What is new has another name in every try. */
const result = (changes: readonly Change[]) => changes.map(c => JSON.stringify([c.t, c.was && c.id, c.now]).replace(/"try-\w+"/g, '""')).sort().join('\n')

function* ideas(l: Look, s: Step): Ideas {
  yield* help(l, s)
  for (const room of roomsIn(l, s)) yield* hasLeft(l, room, s)
}
/** The rooms a step is about: the one it names, or those that its guests have. */
function roomsIn(l: Look, s: Step): (Room | null)[] {
  const own = (id: Id) => { const b = l.booking(id); return b && l.roomOf(b) }
  if (s.job === 'swapRooms') return [own(s.args.a), own(s.args.b)]
  if (s.job === 'changeDates' && s.args.room === undefined) return [own(s.args.booking)]
  return 'room' in s.args ? [l.room(s.args.room)] : []
}
function* help(l: Look, s: Step): Ideas {
  switch (s.job) {
    case 'checkIn': return yield* arrive(l, s.args.booking)
    case 'waits': return s.args.on ? yield* arrive(l, s.args.booking) : undefined
    case 'checkOut': return yield* leave(l, s.args)
    case 'moveGuest': return yield* move(l, s.args)
    case 'swapRooms': return yield* swap(l, s.args)
    case 'changeDates': return yield* dates(l, s.args)
    case 'newBooking': return yield* book(l, s.args)
    case 'editBooking': return yield* larger(l, s.args)
    case 'cancel':
    case 'noShow': return yield* never(l, s)
    case 'block': return yield* close(l, s.args)
    case 'openOn': return yield* reopen(l, s.args)
    case 'cleaner': return yield* hands(l, s.args)
    case 'dropRoom':
    case 'setRoom': return yield* without(l, s.args.room, s)
    case 'bringBack': return yield* back(l, s.args.booking)
    case 'forget': return yield* goes(l, s)
    default:
  }
}

const together = (steps: Step[], text: string, kind = text): Idea => ({ steps, text, kind })
/** This room is cleaned before all others, and then it works. Only when somebody still gets to it today. */
const cleanFirst = (r: Room, then: Step[], text = `Clean ${r.number} first`, kind = text): Idea => ({ ...together([step('cleanFirst', { room: r.id })], text, kind), soon: { room: r.id, then } })
/** Somebody who is in the house goes there at once, so it has to be ready. */
function* readyFirst(l: Look, r: Room, then: Step, what: string): Ideas {
  if (l.guestIn(r.id) || l.isReady(r)) return
  yield together([...madeReady(l, r), then], `${r.number} is ready now, ${what}`)
  yield cleanFirst(r, [then])
}
const sum = (l: readonly number[]) => l.reduce((n, c) => n + c, 0)
/** ", $100.00 more" */
const priced = (l: Look, diff: Cents) => (diff ? `, ${l.money(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'}` : '')
const sleeps = (l: Look, r: { typeId: Id }) => l.type(r.typeId).sleeps
/** Two ways to pay, for a button that does the next thing too. */
const PAID = [['card', 'by card'], ['cash', 'in cash']] as const

// ---- rooms
/** Somebody is still in this room. */
const whenLeft = (l: Look, r: Room) => {
  const guest = l.guestIn(r.id)
  return guest ? `, when ${l.person(guest, true)} has left` : ''
}
/** What whoever stands at the desk has to wait for. */
const whenFree = (l: Look, r: Room) => whenLeft(l, r) || (l.isReady(r) ? '' : ', when it is clean')
/** Somebody says that a room can be used now. */
const madeReady = (l: Look, r: Room): Step[] => [
  ...(r.clean === 'dirty' || r.clean === 'cleaning' ? [step('clean', { room: r.id, to: 'clean' })] : []),
  ...(l.hotel.secondLook && r.clean !== 'checked' ? [step('clean', { room: r.id, to: 'checked' })] : []),
]
/** Guests who are not here yet get other rooms. */
interface Moves {
  steps: Step[]
  text: string
}
const NONE: Moves = { steps: [], text: '' }
/** More people than this never get another room for one wish. */
const MOST = 6
/** Nobody needs this room in these nights any more: whoever has it gets another one, and so does somebody who waits, when there are too few rooms like it then. by: who has it instead, or nobody when it is closed. Nothing, when somebody lives there or it is closed already. */
function* emptied(l: Look, room: Room, from: Day, to: Day, by: Booking | null = null): Generator<Moves, void> {
  const inTheWay = new Map<Id, Booking>()
  for (const s of l.h.by('stays', 'room', room.id)) {
    if (s.from >= s.to || s.from >= to || s.to <= from || (by && s.bookingId === by.id)) continue
    const b = l.booking(s.bookingId)
    if (b?.status !== 'booked') return
    inTheWay.set(b.id, b)
  }
  // The room that is given up is free only after all the others have moved.
  yield* others(l, l.ifTaken(room, from, to, by), room, from, to, [...inTheWay.values()], by && l.roomOf(by))
}
/** These guests get other rooms, one after the other. Then, as long as there are too few rooms like this one, somebody who waits for one gets another type. was: the hotel as it is. l: the hotel in which it is taken already. */
function* others(was: Look, l: Look, room: Room, from: Day, to: Day, guests: Booking[] = [], not: Room | null = null): Generator<Moves, void> {
  let most = MOST
  if (guests.length > most) return
  const nights = { from, to }
  // Somebody who finds no room already does not lose one now.
  const held = promise(was, room.typeId, { nights }) === 'yes'
  /** A night with too few rooms like this one, or the last day, when somebody who waits finds none that is free for all of their nights. */
  const lacking = (now: Look): Day | null => {
    for (let d = from; d < to; d++) if (now.left(room.typeId, d) < Math.min(0, was.left(room.typeId, d))) return d
    return held && !promiseHolds(now, room.typeId, { nights }) ? to : null
  }
  for (let i = 0; i < 4; i++) {
    let now = l
    const steps: Step[] = []
    let last = ''
    const give = (b: Booking, fits: (r: Room) => boolean): boolean => {
      const r = now.roomsFor(b).filter(fits)[steps.length ? 0 : i]
      if (!r) return false
      now = now.ifTaken(r, Math.max(b.from, l.today), b.to, b)
      steps.push(step('moveGuest', { booking: b.id, room: r.id }))
      last = `${l.who(b)} gets room ${r.number}`
      return true
    }
    if (!guests.every(b => give(b, r => r.id !== not?.id))) return
    for (let night = lacking(now); night !== null; night = lacking(now)) {
      const day = night
      const waiting = now.unplaced().filter(b => b.typeId === room.typeId && (day === to || (b.from <= day && day < b.to))).reverse()
      if (steps.length === most || !waiting.some(b => give(b, r => r.typeId !== room.typeId))) return
    }
    if (!steps.length) return
    yield { steps, text: steps.length === 1 ? last : `${count(steps.length, 'guest')} get other rooms` }
    // Nobody else moves only so that there is something to choose from.
    most = steps.length
  }
}
/** Somebody whose nights are over is still in this room. Perhaps they have left, and nobody wrote it down. */
function* hasLeft(l: Look, room: Room | null, then: Step): Ideas {
  const inside = room && l.guestIn(room.id)
  if (!inside || inside.to > l.today) return
  const [out, text] = [step('checkOut', { booking: inside.id }), `${l.person(inside, true)} has left`]
  yield together([out, then], text)
  // Whoever is in the house already waits until it is clean.
  yield { ...together([out], text), soon: { room: room.id, then: [then] } }
}

// ---- guests who are at the desk
/** Do their nights begin today? They have to when the old ones are over. On the last morning they can: a bed until check-out time is not always free. */
const begins = (l: Look, b: Booking) => (tooLate(l, b) ? [true] : b.to <= l.today ? [false, true] : [false])
function* arrive(l: Look, booking: Id): Ideas {
  const b = l.booking(booking)
  if (!b || b.status === 'in') return
  if (b.status !== 'booked') return yield* returns(l, b)
  if (b.from > l.today) return yield* early(l, b)
  // Without a room, nobody has a bed for the morning after their last night.
  if (tooLate(l, b) || (b.to <= l.today && !l.theirs(b))) return yield* today(l, b, l.today + nightsOf(b), LATE)
  const enter = [...(b.idSeen ? [] : [step('seeId', { booking, seen: true })]), step('checkIn', { booking })]
  const missing = l.checklist(b).filter(c => !c.ok && !c.soft).map(c => c.key)
  if (keptOut(l, b)) yield together([step('changeDates', { booking, from: l.today, to: b.to }), ...enter], `Take ${l.money(-newNights(l, b, l.today, b.to, 'off').diff)} off and check in`)
  const room = l.roomOf(b)
  if (room && !missing.some(k => k !== 'id')) return missing.length ? yield together(enter, `ID seen, check in to ${room.number}`) : undefined
  const inside = room && l.guestIn(room.id)
  // The guest lives in this room already, with the booking before this one.
  if (room && inside && inside.guestId === b.guestId && b.from === l.today) {
    const { due } = l.bill(inside)
    if (inside.to < l.today) return yield together([step('changeDates', { booking: inside.id, to: l.today })], `Add ${l.today - inside.to === 1 ? `the night of ${l.day(inside.to)}` : `the ${l.today - inside.to} nights since ${l.day(inside.to)}`}, ${l.money(newNights(l, inside, inside.from, l.today, 'off').diff)}`)
    for (const [how, said] of due > 0 ? PAID : []) yield together([step('pay', { booking: inside.id, cents: due, how }), ...enter], `Record ${l.money(due)} ${said} and check in`)
    return
  }
  if (room && !inside && l.stateOf(room) !== 'closed' && room.clean === 'clean' && !l.isReady(room)) yield together([...madeReady(l, room), ...enter], `${room.number} is checked, ${b.idSeen ? '' : 'ID seen, '}check in`)
  for (const r of l.roomsFor(b).filter(r => l.freeNow(r)).slice(0, 2)) {
    const give = step('moveGuest', { booking, room: r.id })
    yield b.idSeen ? together([give, ...enter], `Give them ${r.number} and check in`, 'another') : together([give], `Give them ${r.number}`, 'another')
  }
  if (room) {
    const late = inside && tooLate(l, inside)
    // Whoever should have left can leave at any moment. Without somebody who cleans it afterwards, nobody waits for that.
    if (b.waitingSince === null && (!late || l.cleaningHours)) yield { ...together([step('waits', { booking, on: true })], `They wait for ${room.number}`), ...(!late && { soon: { room: room.id, then: [] } }) }
    // Perhaps they have left, and nobody wrote it down.
    if (late) yield together([step('checkOut', { booking: inside.id })], `${l.person(inside, true)} has left`)
    // No cleaner gets to it any more, so somebody else has to look after it.
    if (!inside && room.clean === 'dirty' && l.stateOf(room) !== 'closed' && l.readyAt(room) === null) yield together([...madeReady(l, room), ...enter], `${room.number} is ready now, ${b.idSeen ? '' : 'ID seen, '}check in`)
    return b.to <= l.today ? yield* today(l, b, l.today + nightsOf(b), LATE) : undefined
  }
  for (const r of l.roomsFor(b).slice(0, 3)) yield together([step('moveGuest', { booking, room: r.id })], `Give them ${r.number}${whenLeft(l, r)}`, 'another')
  // Every room has somebody inside who should have left. Perhaps they have, and nobody wrote it down.
  if (l.noRoomNow(b)) for (const { id } of l.leaving().filter(x => tooLate(l, x))) {
    const [guest, r] = [l.booking(id)!, l.roomOf(l.booking(id)!)!]
    if (sleeps(l, r) >= b.people) yield together([step('checkOut', { booking: id }), step('moveGuest', { booking, room: r.id })], `${l.person(guest, true)} has left, give them ${r.number}`, 'has left')
  }
}
const LATE = 'Let their nights begin today'
/** They come before their first night. They stay as long as they planned to, or until the day on which they wanted to leave. */
function* early(l: Look, b: Booking): Ideas {
  const [same, nights] = [l.today + nightsOf(b), (to: Day) => count(to - l.today, 'night')]
  // Between midnight and the new day, a bed now is one more night.
  if (l.time >= 1440 && b.from === l.today + 1) {
    yield* today(l, b, b.to, `Add the night of ${l.day(l.today)}`)
    return yield* today(l, b, same, `Arrive now, ${nights(same)} until ${l.day(same)}`)
  }
  yield* today(l, b, same, `Arrive today, ${nights(same)}`)
  if (b.from - l.today <= 3) yield* today(l, b, b.to, `Arrive today, ${nights(b.to)}`)
}
/** They are here, but their nights are not now. The nights begin today, in the room that is wanted or in another one that is ready. When none is, in one that will be. */
function* today(l: Look, b: Booking, to: Day, text: string, wanted = l.theirs(b)): Ideas {
  const own = l.roomOf(b)
  const more = priced(l, newNights(l, b, l.today, to, 'off').diff)
  const begin = (r: Room | null, kind: string) => together([step('changeDates', { booking: b.id, from: l.today, to, ...(r && r.id !== own?.id && { room: r.id }) })], `${text}${r ? `, in ${r.number}${whenFree(l, r)}` : ''}${more}`, `${kind} ${to}`)
  const all = l.roomsThen(b, l.today, to)
  const ready = all.filter(r => l.freeNow(r))
  const now = !!wanted && ready.some(r => r.id === wanted.id)
  if (now) yield begin(wanted, 'this one')
  for (const r of ready.filter(r => r.id !== wanted?.id).slice(0, 3)) yield begin(r, 'another')
  if (!now) yield begin(wanted, 'this one')
  if (!ready.length) for (const r of all.filter(r => r.id !== wanted?.id).slice(0, 3)) yield begin(r, 'another')
}
/** Marked as over, and here they are. */
function* returns(l: Look, b: Booking): Ideas {
  if (b.status === 'out') return yield* back(l, b.id)
  if (b.from > l.today) return yield together([step('bringBack', { booking: b.id })], 'Bring the booking back')
  const old = oldRoom(l, b)
  for (const late of begins(l, b)) {
    const to = late ? l.today + nightsOf(b) : b.to
    const text = late ? LATE : 'Bring the booking back'
    const all = l.roomsThen(b, to <= l.today ? to - 1 : l.today, to).sort((x, y) => Number(y.id === old?.id) - Number(x.id === old?.id))
    const rooms = all.filter(r => l.freeNow(r)).slice(0, 3)
    const again = (r: Room) => step('bringBack', { booking: b.id, room: r.id, ...(late && { from: l.today }) })
    for (const r of rooms) yield together([again(r), ...(b.idSeen ? [] : [step('seeId', { booking: b.id, seen: true })]), step('checkIn', { booking: b.id })], `${b.idSeen ? text : `ID seen, ${text.charAt(0).toLowerCase()}${text.slice(1)}`} and check in to ${r.number}`, `${text}, enter`)
    for (const r of rooms.length ? rooms : all.slice(0, 3)) yield together([again(r)], `${text}, in ${r.number}${whenFree(l, r)}`, `${text}, again`)
    yield together([step('bringBack', { booking: b.id, ...(late && { from: l.today }) })], text)
  }
}
/** Only the money is missing. */
function* leave(l: Look, a: ArgsOf<'checkOut'>): Ideas {
  const b = l.booking(a.booking)
  if (b && b.status !== 'in' && b.from <= l.today) return yield* arrive(l, b.id)
  if (b?.status !== 'in' || a.owes !== undefined) return
  const { due, charged } = leaving(l, b, a.unused ?? 'keep')
  if (charged < 0) return yield* lessOff(l, b, -charged, step('checkOut', a), 'check out')
  if (due > 0) for (const [how, said] of PAID) yield together([step('pay', { booking: b.id, cents: due, how }), step('checkOut', a)], `Record ${l.money(due)} ${said} and check out`)
}
/** More was taken off the bill than what is left on it now. So less of the largest sum is taken off. */
function* lessOff(l: Look, b: Booking, over: Cents, then: Step, text: string): Ideas {
  const line = l.bill(b).rows.filter(r => !r.gone && r.line.kind === 'discount' && !r.line.of).map(r => r.line).sort((x, y) => x.cents - y.cents)[0]
  if (!line || -line.cents < over) return
  const [was, now] = [-line.cents, -line.cents - over]
  const again = now ? [step('discount', { booking: b.id, cents: now, why: line.text.replace(/^Taken off: /, '') })] : []
  yield together([step('voidLine', { line: line.id }), ...again, then], now ? `Take off ${l.money(now)} instead of ${l.money(was)}, and ${text}` : `Take back the ${l.money(was)} that was taken off, and ${text}`)
}
/** Marked as staying, but they never came. Or nobody can know yet whether they come. */
function* never(l: Look, s: Step<'cancel'> | Step<'noShow'>): Ideas {
  const b = l.booking(s.args.booking)
  if (b?.status === 'in') yield together([step('notHere', { booking: b.id }), s], `Take back the check-in, then ${s.job === 'cancel' ? 'cancel the booking' : 'mark them as did not come'}`)
  if (b?.status === 'booked' && s.job === 'noShow') yield together([step('cancel', s.args)], 'Cancel the booking')
}
/** Their details can go when nothing is open any more. */
function* goes(l: Look, s: Step<'forget'>): Ideas {
  const g = l.h.get('guests', s.args.guest)
  const all = g && !g.forgotten ? l.h.by('bookings', 'guest', g.id) : []
  if (!all.length || all.some(b => b.status === 'in')) return
  const ahead = all.filter(isOpen)
  // What was paid for nights ahead is kept, never more than they cost.
  const left = all.map(b => ({ booking: b.id, due: isOpen(b) ? Math.min(0, Math.max(0, l.bill(b).charged) - l.bill(b).paid) : l.bill(b).due }))
  const [unpaid, owed] = [left.filter(x => x.due > 0), left.filter(x => x.due < 0)]
  const text = [
    ahead.length ? `cancel ${ahead.length > 1 ? count(ahead.length, 'booking') : `the booking for ${l.span(ahead[0]!.from, ahead[0]!.to)}`}` : '',
    unpaid.length ? `write off ${l.money(sum(unpaid.map(x => x.due)))}` : '',
    owed.length ? `refund ${l.money(-sum(owed.map(x => x.due)))}` : '',
  ].filter(Boolean).join(', ')
  if (!text) return
  yield together([
    ...ahead.map(b => step('cancel', { booking: b.id, fee: Math.min(l.bill(b).paid, Math.max(0, l.bill(b).charged)) })),
    ...unpaid.map(({ booking, due }) => step('discount', { booking, cents: due, why: 'Written off' })),
    ...owed.map(({ booking, due }) => step('refund', { booking, cents: -due, why: 'Paid too much' })),
    s,
  ], `${upperFirst(text)}, then remove the details`)
}

// ---- other rooms, other nights
function* move(l: Look, a: ArgsOf<'moveGuest'>): Ideas {
  const b = l.booking(a.booking)
  const room = l.room(a.room)
  if (!b || !room || room.retired) return
  if (b.status === 'out') return yield* back(l, b.id)
  if (!isOpen(b)) return yield together([step('bringBack', { booking: b.id, room: room.id })], `Bring the booking back, in ${room.number}`)
  const tomorrow = l.today + 1
  if (b.to <= l.today) return b.status === 'in' ? yield together([step('changeDates', { booking: b.id, to: tomorrow, room: room.id })], `They stay until ${l.day(tomorrow)}, in ${room.number}${priced(l, newNights(l, b, b.from, tomorrow, 'off').diff)}`) : yield* today(l, b, l.today + nightsOf(b), LATE, room)
  if (b.status === 'in') yield* readyFirst(l, room, step('moveGuest', a), 'move them there')
  for (const x of emptied(l, room, Math.max(b.from, l.today), b.to, b)) yield together([...x.steps, step('moveGuest', a)], `${x.text}, ${l.who(b)} gets room ${room.number}`, 'the other guest')
  for (const r of l.roomsFor(b, { not: [room.id] }).slice(0, 6)) yield together([step('moveGuest', { ...a, room: r.id })], `${r.number} instead`, 'another')
}
function* swap(l: Look, x: ArgsOf<'swapRooms'>): Ideas {
  const [a, b] = [l.booking(x.a), l.booking(x.b)]
  if (!a || !b) return
  for (const [g, other] of [[a, b], [b, a]] as const) {
    const r = l.roomOf(other)
    if (r && g.status === 'in' && other.status !== 'in') yield* readyFirst(l, r, step('swapRooms', x), 'swap them')
  }
}

function* dates(l: Look, a: ArgsOf<'changeDates'>): Ideas {
  const b = l.booking(a.booking)
  if (!b) return
  const from = a.from ?? b.from
  // Marked as over, and it goes on. When it has the right nights as soon as it is back, nothing else has to change.
  const again = (first: Day | undefined, to: Day) =>
    (first ?? b.from) === from && to === a.to ? [step('bringBack', { booking: b.id, from: first, room: a.room })] : [step('bringBack', { booking: b.id, from: first }), step('changeDates', a)]
  if (b.status === 'out') return yield together(again(undefined, b.bookedTo ?? b.to), `They are still here, until ${l.day(a.to)}`)
  if (!isOpen(b)) {
    yield together(again(undefined, b.to), from === b.from && a.to === b.to ? 'Bring the booking back' : 'Bring the booking back with the new dates')
    return yield together(again(from, from + nightsOf(b)), 'Bring the booking back with the new dates')
  }
  const here = b.status === 'in'
  const start = Math.max(from, l.today)
  // Whoever is still here cannot have left on a day that is over, so they leave now.
  if (here && a.to !== b.to && (a.to < l.today || (a.to === l.today && b.to > l.today))) {
    const nights = b.to - Math.max(b.from, l.leaveDay)
    for (const [unused, text] of [...(nights > 0 ? [['off', `and take off ${count(nights, 'night')}`] as const] : []), ['keep', 'the bill stays the same'] as const]) {
      const [out, { due }] = [step('checkOut', { booking: b.id, unused }), leaving(l, b, unused)]
      if (due <= 0) yield together([out], `Check out, ${text}`)
      else for (const [how, said] of PAID) yield together([step('pay', { booking: b.id, cents: due, how }), out], `Record ${l.money(due)} ${said}, check out, ${text}`, unused)
    }
    return
  }
  if (!here && a.to === l.today && from < l.today) {
    yield together([step('noShow', { booking: b.id })], 'They did not come')
    return yield together([step('cancel', { booking: b.id })], 'Cancel the booking')
  }
  if (a.to <= start) return
  const over = -l.bill(b).charged - newNights(l, b, from, a.to, a.unused ?? 'off').diff
  if (over > 0) return yield* lessOff(l, b, over, step('changeDates', a), 'change the dates')
  if (!here && a.unused === 'keep' && (from > b.from || a.to <= b.from)) return yield together([step('changeDates', { ...a, unused: 'off' })], `Change the dates${priced(l, newNights(l, b, from, a.to, 'off').diff) || ', same price'}`)
  const least = l.minStay(b.typeId, from)
  if (!here && a.to - from < least) yield together([step('changeDates', { ...a, to: from + least })], `Until ${l.day(from + least)}, ${count(least, 'night')}`)
  const now = l.roomOf(b)
  const own = l.room(a.room) ?? now
  const block = own && l.conflict(own.id, start, a.to, b.id)
  if (here && own && own.id !== now?.id) yield* readyFirst(l, own, step('changeDates', a), 'move them there')
  // Another guest who is not here yet gets another room.
  if (own) for (const x of emptied(l, own, start, a.to, b)) yield together([...x.steps, step('changeDates', a)], `${x.text}, ${l.who(b)} ${own.id === now?.id ? 'stays in' : 'gets room'} ${own.number}`, 'the other guest')
  const free = (first: Day) => l.roomsThen(b, first, a.to).filter(r => r.id !== own?.id && r.id !== now?.id)
  const all = free(start).filter(r => !here || l.freeNow(r))
  // Whoever is here already can stay where they are for as long as possible.
  if (own && block && block.from > start && (here || !all.length)) {
    const until = block.from
    const guest = l.guest(b)
    for (const r of free(until).slice(0, 3)) {
      const next = step('newBooking', { guest: guest.id, name: guest.name, type: r.typeId, from: until, to: a.to, people: b.people, room: r.id, source: b.source })
      yield together([...(until === b.to && from === b.from ? [] : [step('changeDates', { booking: b.id, from: here ? undefined : from, to: until })]), next], `${own.number} until ${l.day(until)}, then ${r.number}`, 'later')
    }
  }
  for (const r of all.slice(0, 5)) yield together([step('changeDates', { ...a, room: r.id })], here ? `Move them to ${r.number} now` : `${r.number} for all nights${start === l.today ? whenLeft(l, r) : ''}`, 'another')
  if (block && block.from > Math.max(start, b.to)) yield together([step('changeDates', { ...a, to: block.from })], `Only until ${l.day(block.from)}`)
}

function* book(l: Look, a: ArgsOf<'newBooking'>): Ideas {
  const type = l.h.get('types', a.type)
  const nights = a.to - a.from
  if (!type || nights < 1) return
  if (a.from < l.today) return yield together([step('newBooking', { ...a, from: l.today, to: l.today + nights })], 'From today')
  // After midnight, "today" is tomorrow for the hotel.
  if (l.time >= 1440 && a.from === l.today + 1) yield together([step('newBooking', { ...a, from: l.today })], `From now, with the night of ${l.day(l.today)}`)
  const { room: _, ...any } = a
  const whole = l.pickRoom(type.id, a.from, a.to)
  const cost = (t: Id, n = a.people) => l.quote(t, a.from, a.to, n).total
  const wanted = l.room(a.room)
  const other = wanted && !wanted.retired && wanted.typeId !== type.id && sleeps(l, wanted) >= a.people ? wanted : null
  if (a.people <= type.sleeps) {
    const least = l.minStay(type.id, a.from)
    if (nights < least) yield together([step('newBooking', { ...a, to: a.from + least })], `${count(least, 'night')}, until ${l.day(a.from + least)}`)
    // The number of the room that was wanted belongs to another type.
    if (other) yield together([step('newBooking', { ...a, type: other.typeId })], `${other.number}, ${l.type(other.typeId).name}, ${l.money(cost(other.typeId), true)}`)
    // The room that was wanted is taken, but there are others like it.
    if (a.room && whole && whole.id !== a.room) yield together([step('newBooking', { ...a, room: whole.id })], `${whole.number} instead`)
    // No room is free on all of these nights. It is as soon as guests who are not here yet get other rooms of the same type.
    const made = nights < least || datesError(l, a.from, a.to) ? null : makeRoom(l, type.id, a.from, a.to)
    if (made) {
      const [one, ...others] = made.moves
      const who = others.length ? `${count(made.moves.length, 'guest')} get other rooms` : `${l.who(l.booking(one!.booking)!)} gets room ${l.room(one!.room)!.number}`
      yield together([...made.steps, step('newBooking', { ...a, room: made.room.id })], `${made.room.number} for all nights, ${who}`)
    }
  }
  for (const t of l.types.filter(t => t.id !== type.id && t.id !== other?.typeId && t.sleeps >= a.people && l.canSell(t.id, a.from, a.to) > 0).sort((x, y) => Math.abs(cost(x.id) - cost(type.id)) - Math.abs(cost(y.id) - cost(type.id))).slice(0, 4))
    yield together([step('newBooking', { ...any, type: t.id })], `${t.name}, ${l.money(cost(t.id), true)}`, 'another')
  const more = { ...any, guest: '#1', email: '', phone: '', note: '', thread: null }
  if (a.people > type.sleeps) {
    if (a.people <= 2 * type.sleeps) yield together([step('newBooking', { ...any, people: type.sleeps }), step('newBooking', { ...more, people: a.people - type.sleeps })], `2 × ${type.name}, ${l.money(cost(type.id, type.sleeps) + cost(type.id, a.people - type.sleeps), true)}`)
    return
  }
  if (whole) return
  // One change of rooms on the way, as late as possible.
  for (let day = a.to - 1; day > a.from; day--) {
    const [first, second] = [l.pickRoom(type.id, a.from, day), l.pickRoom(type.id, day, a.to)]
    if (!first || !second || first.id === second.id) continue
    yield together([step('newBooking', { ...any, to: day, room: first.id }), step('newBooking', { ...more, from: day, room: second.id })], `${first.number} until ${l.day(day)}, then ${second.number}`)
    break
  }
  for (let day = a.to - 1; day > a.from; day--)
    if (l.canSell(type.id, a.from, day) > 0) {
      yield together([step('newBooking', { ...any, to: day })], `Only until ${l.day(day)}`)
      break
    }
  for (let day = a.from + 1; day < a.to; day++) if (l.canSell(type.id, day, a.to) > 0) return yield together([step('newBooking', { ...any, from: day })], `From ${l.day(day)}`)
}

/** More people than the room has beds for. */
function* larger(l: Look, a: ArgsOf<'editBooking'>): Ideas {
  const b = l.booking(a.booking)
  const want = a.people
  if (!b || !isOpen(b) || want === undefined || want <= b.people) return
  const from = Math.max(b.from, l.today)
  if (b.to <= from) return
  const own = l.roomOf(b)
  const now = own ? sleeps(l, own) : sleeps(l, b)
  const change = step('editBooking', a)
  const rooms = l.roomsFor({ ...b, people: want }).slice(0, 2)
  for (const price of ['new', 'keep'] as const)
    for (const r of rooms) {
      const more = moreOn(l, b, { prices: repriced(l, b, r), people: want })
      if (price === 'keep' && (r.typeId === b.typeId || !more)) continue
      yield together([step('moveGuest', { booking: b.id, room: r.id, price }), change], `Room ${r.number}${r.typeId === b.typeId || !more ? '' : price === 'keep' ? ' at the old price' : `, ${l.money(Math.abs(more))} ${more > 0 ? 'more' : 'less'}`}`, price)
    }
  const rest = want - now
  const second = l.types.filter(t => t.sleeps >= rest && l.canSell(t.id, from, b.to) > 0).sort((x, y) => Number(y.id === b.typeId) - Number(x.id === b.typeId) || l.cost(x.id, from, b.to) - l.cost(y.id, from, b.to))[0]
  if (rest < 1 || !second) return
  const book = step('newBooking', { guest: b.id, name: '', type: second.id, from, to: b.to, people: rest, room: l.pickRoom(second.id, from, b.to)?.id ?? null, source: b.source })
  yield together([...(b.people === now ? [] : [step('editBooking', { ...a, people: now })]), book], `A second room for ${people(rest)}, ${l.costs(second.id, from, b.to, rest)}`)
}

function* close(l: Look, a: ArgsOf<'block'>): Ideas {
  const room = l.room(a.room)
  if (!room || room.retired || a.to <= Math.max(a.from, l.today)) return
  if (a.from < l.today) {
    const now = { ...a, from: l.today }
    yield together([step('block', now)], 'From today')
    return yield* close(l, now)
  }
  const shut = step('block', a)
  const closed = l.closure(room.id)
  if (closed && a.to > closed.to && a.from <= closed.to) {
    const longer = { room: room.id, to: a.to }
    yield together([step('openOn', longer)], `Keep it closed until ${l.day(a.to)}`)
    return yield* reopen(l, longer)
  }
  const inside = l.guestIn(room.id)
  if (!inside || (a.from > l.today && a.from >= inside.to)) {
    for (const x of emptied(l, room, a.from, a.to)) yield together([...x.steps, shut], `${x.text}, then close ${room.number}`, 'the other guest')
    return
  }
  const [name, number] = [l.person(inside, true), room.number]
  const late = inside.to <= l.today
  // Whoever should have left already stays until tomorrow, wherever they sleep.
  const to = late ? l.today + 1 : inside.to
  const more = late ? priced(l, newNights(l, inside, inside.from, to, 'off').diff) : ''
  /** They go to this room, whoever comes after them gets another one too, and then it is closed. */
  const go = (r: Room) => {
    const [x = NONE] = emptied(l.ifTaken(r, l.today, to, inside), room, a.from, a.to)
    return {
      steps: [late ? step('changeDates', { booking: inside.id, to, room: r.id }) : step('moveGuest', { booking: inside.id, room: r.id }), ...x.steps, shut],
      then: `${x.text && `, ${x.text}`}, then close ${number}`,
    }
  }
  const rooms = l.ifTaken(room, a.from, a.to).roomsThen(inside, l.today, to)
  for (const r of rooms.filter(r => l.freeNow(r)).slice(0, 4)) {
    const { steps, then } = go(r)
    yield together(steps, `${late ? `${name} stays until ${l.day(to)} in ${r.number}${more}` : `Move ${name} to ${r.number} now`}${then}`, 'another')
  }
  // Nobody is in them, so they only have to be cleaned first.
  for (const r of rooms.filter(r => !l.isReady(r) && !l.guestIn(r.id)).slice(0, 2)) {
    const { steps, then } = go(r)
    yield together([...madeReady(l, r), ...steps], `${r.number} is ready now: ${name} ${late ? `stays there until ${l.day(to)}${more}` : 'moves there'}${then}`, 'made ready')
    yield cleanFirst(r, steps, `Clean ${r.number} first, for ${name}`, 'clean first')
  }
  const free = Math.max(inside.to, l.today + 1)
  if (inside.to < l.today || free >= a.to) return
  const [x = NONE] = emptied(l, room, free, a.to)
  yield together([...x.steps, step('block', { ...a, from: free })], `${x.text ? `${x.text}, then close it` : 'Close it'} from ${l.day(free)}, when ${name} has left`)
}
/** A closed room opens on another day: later, when somebody has it then, or so early that it can open now. */
function* reopen(l: Look, a: ArgsOf<'openOn'>): Ideas {
  const room = l.room(a.room)
  const s = room && !room.retired ? l.closure(room.id) : null
  if (!room || !s) return
  if (a.to <= Math.max(s.from, l.today)) return yield together([step('unblock', { room: room.id })], s.from > l.today ? `Keep ${room.number} open after all` : `Open ${room.number} now`)
  const text = `${room.number} stays closed until ${l.day(a.to)}`
  for (const x of emptied(l, room, s.to, a.to)) yield together([...x.steps, step('openOn', a)], `${x.text}, ${text}`, 'the other guest')
  const next = l.conflict(room.id, s.to, a.to)
  if (next && next.from > s.to) yield together([step('openOn', { room: room.id, to: next.from })], `Only until ${l.day(next.from)}`)
}
/** Somebody waits for a room, so it cannot leave the lists. Somebody else can clean it. */
function* hands(l: Look, a: ArgsOf<'cleaner'>): Ideas {
  const room = l.room(a.room)
  if (a.staff === null && room?.cleanerId && room.clean === 'dirty') for (const s of l.cleaners) if (s.id !== room.cleanerId) yield together([step('cleaner', { room: room.id, staff: s.id })], `Give ${room.number} to ${s.name}`, 'somebody else')
}
/** A room leaves the hotel, or becomes one of another type. Whoever needs it gets another one first. */
function* without(l: Look, id: Id, s: Step<'dropRoom'> | Step<'setRoom'>): Ideas {
  const room = l.room(id)
  if (!room || room.retired) return
  const [from, to] = [l.today, l.today + 2 * HORIZON]
  // Whoever has a room keeps it when it only gets another type.
  const moves = s.job === 'dropRoom' ? emptied(l, room, from, to) : others(l, l.ifTaken(room, from, to), room, from, to)
  for (const x of moves) yield together([...x.steps, s], `${x.text}, then ${s.job === 'dropRoom' ? 'remove' : 'change'} ${room.number}`, 'the other guest')
}

function* back(l: Look, booking: Id): Ideas {
  const b = l.booking(booking)
  if (!b || isOpen(b)) return
  if (b.status === 'out') {
    const [to, old] = [b.bookedTo ?? b.to, oldRoom(l, b)]
    if (old) yield together([step('bringBack', { booking })], `They are still here, in ${old.number}`)
    for (const r of l.roomsThen(b, l.today, to).filter(r => r.id !== old?.id && l.freeNow(r)).slice(0, 4)) yield together([step('bringBack', { booking, room: r.id })], `They are still here, in ${r.number}`, 'another')
    return
  }
  for (const late of begins(l, b)) {
    const to = late ? l.today + nightsOf(b) : b.to
    for (const r of l.roomsThen(b, late ? l.today : to <= l.today ? to - 1 : Math.max(b.from, l.today), to).slice(0, 6))
      yield together([step('bringBack', { booking, room: r.id, ...(late && { from: l.today }) })], late ? `${LATE}, in ${r.number}` : `Bring it back, in ${r.number}`, late ? LATE : 'another')
  }
}

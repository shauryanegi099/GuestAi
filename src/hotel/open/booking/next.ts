// What can be done with this booking now, and which of it is the next step. Pure, so that every situation can be tested without a screen.
import { firstName } from '@/ai/button'
import { sayTime } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { leaving, tooLate } from '@/core/jobs/guests'
import { Look } from '@/core/look'
import { onlyDay } from '@/core/moved'
import { run } from '@/core/run'
import type { Actor, Booking, Entry, Id, Room } from '@/core/types'
import { count, list, upperFirst } from '@/core/words'
import { canCheckIn, checkIn, isFree, maybeHere, wayTo } from '../../parts/guest'
import { canWrite, confirmation } from './letters'
import { messagesOf, threadsOf } from './lines'

/** The lines of an open booking, in the order in which they stand. */
export const LINES = ['dates', 'bill', 'room', 'notes', 'messages', 'guest', 'changes'] as const
export type LineName = (typeof LINES)[number]
/** What one press cannot answer. It unfolds above the buttons. */
export type Question = 'pay' | 'leave' | 'cancel' | 'noshow' | 'add' | 'less' | 'price' | 'free' | 'print'

/** L: the lines of what is open. */
export type Press<L extends string = LineName> = { text: string } & (
  /** Does it at once. */
  | { steps: Step[] }
  | { ask: Question }
  | { line: L }
  /** Another booking, by its number, with one of its lines open. */
  | { booking: number; part?: LineName }
  /** A new booking: "b4795" for the guest of booking 4795, "r109" for room 109 tonight. */
  | { again: string }
  | { close: true }
  /** Puts these words into the message to the guest, so that they can be changed. */
  | { tell: string }
  /** Not now. What comes after it is the next step. */
  | { later: true }
  /** The letter in the words of Guest AI, as the booking is now. */
  | { anew: true }
)
export interface Foot<L extends string = LineName> {
  /** Has to be read before the press. */
  says: string
  /** The next step. null: there is none, and nothing pretends to be one. */
  go: Press<L> | null
  quiet: Press<L>[]
}
const foot = (go: Press | null, quiet: (Press | null)[] = [], says = ''): Foot => ({ says, go, quiet: quiet.filter(p => p !== null) })

/** The hotel as it would be after these steps, or why they are not possible. */
export function after(l: Look, steps: readonly Step[], by: Actor): { ok: true; look: Look } | { ok: false; error: string } {
  const o = run(l.h, steps, { now: l.now, by, seed: 'after', via: 'hand' })
  return o.ok ? { ok: true, look: Look.at(o.state, l.now) } : { ok: false, error: o.error }
}
/** What steps add to the bill of a booking. null: they are not possible. */
export function adds(l: Look, b: Booking, steps: readonly Step[], by: Actor): number | null {
  const o = after(l, steps, by)
  return o.ok ? o.look.bill(o.look.booking(b.id)!).due - l.bill(b).due : null
}

const OTHERS: Press = { text: 'Other rooms', line: 'room' }
const again = (b: Booking): Press => ({ text: 'Book again', again: `b${b.ref}` })
/** Rooms they could walk into right now, the best one first. */
export const readyRooms = (l: Look, b: Booking): Room[] => l.roomsFor(b).filter(r => isFree(l, r))
/** "207 is free for both nights. Same type, same price." */
export function compared(l: Look, b: Booking, r: Room): string {
  const first = Math.max(b.from, l.today)
  const nights = b.to - first
  const when = nights > 2 ? `for all ${nights} nights` : nights === 2 ? 'for both nights' : first === l.today ? 'tonight' : 'that night'
  return `${r.number} is free ${when}. ${r.typeId === b.typeId ? 'Same type, same price.' : `${l.type(r.typeId).name}, at the price they booked.`}`
}
/** now: they could walk into it this minute. */
const give = (b: Booking, r: Room, now: boolean): Press => ({ text: `Give them ${r.number}${now ? ' now' : ''}`, steps: [step('moveGuest', { booking: b.id, room: r.id })] })
const take = (l: Look, cents: number): Press => ({ text: `Take ${l.money(cents)}`, ask: 'pay' })

export function footOf(l: Look, b: Booking, by: Actor): Foot {
  if (b.status === 'in') return b.to < l.today ? overdue(l, b, by) : b.to === l.today ? leaves(l, b, by) : stays(l, b, by)
  if (b.status !== 'booked') return over(l, b, by)
  return b.from > l.today ? later(l, b) : b.from < l.today || tooLate(l, b) ? missed(l, b) : arrives(l, b)
}

// ---- before they have their room
function arrives(l: Look, b: Booking): Foot {
  const room = l.roomOf(b)
  if (room && canCheckIn(l, b)) {
    const { text, steps } = checkIn(l, b)
    return foot({ text: `${text} to ${room.number}`, steps })
  }
  const all = l.roomsFor(b)
  const ready = all.find(r => isFree(l, r))
  const here = maybeHere(l, b)
  const best = ready ?? all[0]
  if (!room) return best ? foot(give(b, best, !!ready && here), [all.length > 1 ? OTHERS : null], compared(l, b, best)) : foot(null)
  const other = ready && give(b, ready, true)
  const about = ready ? compared(l, b, ready) : ''
  if (b.waitingSince !== null) return foot(null, [other ?? null, { text: 'They come back later', steps: [step('waits', { booking: b.id, on: false })] }], about)
  const wait: Press = { text: 'They will wait', steps: [step('waits', { booking: b.id, on: true })] }
  // Nobody can say when a closed room opens, so there is nothing to wait for.
  if (l.stateOf(room) === 'closed' && !l.guestIn(room.id)) return best ? foot(give(b, best, best === ready), [all.length > 1 ? OTHERS : null], compared(l, b, best)) : foot(null)
  return !here ? foot(null, [other ?? null, wait], about) : other ? foot(other, [wait], about) : foot(wait)
}
/** The nights have begun, and they are not here. */
function missed(l: Look, b: Booking): Foot {
  const { paid, charged, room } = l.bill(b)
  const gone: Press = { text: 'They did not come', ...(paid > 0 || charged > room ? { ask: 'noshow' as const } : { steps: [step('noShow', { booking: b.id })] }) }
  const come: Press = { text: 'They come later', line: 'dates' }
  if (canCheckIn(l, b)) {
    const { text, steps } = checkIn(l, b)
    return foot(gone, [{ text: `${text} to ${l.roomOf(b)!.number}`, steps }, come])
  }
  const best = !l.roomOf(b) && !tooLate(l, b) ? l.roomsFor(b)[0] : undefined
  return foot(gone, [best ? give(b, best, isFree(l, best)) : null, come], best && compared(l, b, best))
}
function later(l: Look, b: Booking): Foot {
  const dates: Press = { text: 'Change dates', line: 'dates' }
  if (l.roomOf(b)) return foot(null, [dates, { text: 'Cancel booking', ask: 'cancel' }])
  const [best, ...more] = l.roomsFor(b)
  return best ? foot(give(b, best, false), [more.length ? OTHERS : null, dates], compared(l, b, best)) : foot(null, [dates, { text: 'Cancel booking', ask: 'cancel' }])
}

// ---- in the house
/** One more night in the same room, with its price. If that is not possible, the days show why and what is. */
function longer(l: Look, b: Booking, by: Actor): Press {
  const steps = [step('changeDates', { booking: b.id, to: Math.max(b.to, l.today) + 1 })]
  const more = adds(l, b, steps, by)
  return more === null ? { text: 'Stay longer', line: 'dates' } : { text: `One more night, ${l.money(more)}`, steps }
}
function leaves(l: Look, b: Booking, by: Actor): Foot {
  const { due } = l.bill(b)
  if (due > 0) return foot({ text: `Take ${l.money(due)} and check out`, ask: 'leave' }, [longer(l, b, by)])
  if (due < 0) return foot({ text: `Give back ${l.money(-due)} and check out`, steps: [...giveBack(l, b), step('checkOut', { booking: b.id })] }, [longer(l, b, by)], howBack(l, b))
  return foot({ text: 'Check out', steps: [step('checkOut', { booking: b.id })] }, [longer(l, b, by)])
}
/** They should have left on an earlier day, and the nights since then are not on their bill. */
function overdue(l: Look, b: Booking, by: Actor): Foot {
  const steps = [step('changeDates', { booking: b.id, to: l.today })]
  const more = adds(l, b, steps, by)
  const { due } = leaving(l, b, 'keep')
  const out: Press = { text: 'Check out without it', ...(due ? { ask: 'leave' as const } : { steps: [step('checkOut', { booking: b.id })] }) }
  return more === null ? foot({ ...out, text: 'Check out' }) : foot({ text: `Add ${count(l.today - b.to, 'night')}, ${l.money(more)}`, steps }, [out])
}
function stays(l: Look, b: Booking, by: Actor): Foot {
  return foot(null, [longer(l, b, by), { text: 'Change room', line: 'room' }, { text: 'Check out', ask: 'leave' }])
}

// ---- afterwards
function over(l: Look, b: Booking, by: Actor): Foot {
  const { due } = l.bill(b)
  const back = [step('bringBack', { booking: b.id })]
  // Nobody can be booked again whose name is not there any more.
  const more = l.guest(b).forgotten ? [] : [after(l, back, by).ok ? { text: b.status === 'out' ? 'They are still here' : 'Bring it back', steps: back } : null, again(b)]
  if (due > 0) return foot(take(l, due), more)
  if (due < 0) return foot({ text: `Give back ${l.money(-due)}`, steps: giveBack(l, b) }, more, howBack(l, b))
  return foot(null, more)
}

/** The hotel has more than the bill says. unused: what happens to the nights they do not use, when they leave now. */
export function giveBack(l: Look, b: Booking, unused: 'keep' | 'off' = 'keep'): Step[] {
  const due = b.status === 'in' ? leaving(l, b, unused).due : l.bill(b).due
  return due < 0 ? [step('refund', { booking: b.id, cents: -due, why: 'More was paid than the bill' })] : []
}
const WAYS: [text: string, how: string][] = [['Paid by card', 'by card'], ['Paid in cash', 'in cash'], ['Paid by bank transfer', 'by bank transfer']]
/** Money never moves by itself here, so the hand that gives it back comes first. */
export function howBack(l: Look, b: Booking): string {
  const last = l.bill(b).rows.filter(r => r.line.kind === 'payment' && !r.gone).at(-1)?.line.text
  const how = WAYS.find(([text]) => text === last)?.[1]
  return `Give the money back first${how ? `, the way they paid: ${how}` : ''}. This only writes it down.`
}

// ---- what makes a step true
/** One small button at the end of the line that says why the room is not ready. */
export function fixRoom(l: Look, b: Booking, by: Actor): Press | null {
  const room = l.roomOf(b)
  if (!room || l.isReady(room)) return inside(l, b, room)
  const other = inside(l, b, room)
  if (other || l.stateOf(room) === 'closed') return other
  if (room.clean === 'clean') return { text: `${room.number} is checked`, steps: [step('clean', { room: room.id, to: 'checked' })] }
  return room.cleanerId ? null : giveRoom(l, room, by)
}
/** To the cleaner who has it ready first. */
export function giveRoom(l: Look, room: Room, by: Actor): { text: string; steps: Step[] } | null {
  if (!l.cleaningHours) return null
  const found = l.cleaners.flatMap(s => {
    const steps = [step('cleaner', { room: room.id, staff: s.id })]
    const o = after(l, steps, by)
    const at = o.ok ? o.look.readyAt(o.look.room(room.id)!) : null
    return at === null ? [] : [{ text: `Give it to ${firstName(s.name)}, ready about ${sayTime(at)}`, steps, at }]
  }).sort((x, y) => x.at - y.at)[0]
  return found ? { text: found.text, steps: found.steps } : null
}
/** Whoever is still in the room has to leave it first. */
function inside(l: Look, b: Booking, room: Room | null): Press | null {
  const guest = room && l.guestIn(room.id)
  return guest && guest.id !== b.id ? { text: `Open ${l.person(guest)}`, booking: guest.ref } : null
}

// ---- a moment ago
/** So long the panel remembers what was just done in it. */
const MOMENT = 10 * 60_000
export interface Just {
  kind: 'booked' | 'in' | 'moved' | 'out'
  says: string
  /** Small under it. */
  more: string
  /** What goes to the guest, word by word. None when there is no way to write to them. */
  letter?: string
  /** It still says what was right before the booking changed. */
  old?: boolean
}
/** What this screen did last. */
export interface Did {
  /** Whatever it made has an id that begins with this. */
  seed: string
  steps: readonly Step[]
  undoes: Id | null
  state: 'saving' | 'saved' | 'refused'
  at: number
}
/** What was just done with this booking, and what the hands at the desk have to do now. before: the room they had until then. */
export function justNow(l: Look, b: Booking, did: Did | null, before: string | null): Just | null {
  if (!did || did.undoes || did.state === 'refused' || l.now - did.at > MOMENT) return null
  const room = l.roomOf(b)
  if (!did.steps.some(s => Object.values(s.args).includes(b.id))) return null
  const recent = (at: number | null) => at !== null && l.now - at < MOMENT
  if (b.status === 'booked' && recent(b.madeAt) && did.steps.some(s => s.job === 'message')) return { kind: 'booked', says: 'The confirmation is written down.', more: '' }
  if (!room) return null
  const place = upperFirst(`${wayTo(room)}.`)
  if (b.status === 'out') return recent(b.outAt) ? { kind: 'out', says: `Checked out. Ask for the key to ${room.number}.`, more: '' } : null
  if (b.status !== 'in') return null
  if (before && before !== room.number && did.steps.some(s => s.job === 'moveGuest')) return { kind: 'moved', says: `Now give them the key to ${room.number} and take back ${before}.`, more: place }
  return recent(b.inAt) ? { kind: 'in', says: `Checked in. Now give them the key to ${room.number}.`, more: place } : null
}
/** What one press has made begins with the same letters. */
const seedOf = (b: Booking) => b.id.slice(0, Math.max(0, b.id.lastIndexOf('-'))) || null
/** This person has booked it a moment ago, and nobody has written its number to the guest yet. */
export function isNew(l: Look, b: Booking, entries: readonly Pick<Entry, 'id' | 'by' | 'undo'>[], me: string): boolean {
  const seed = seedOf(b)
  if (!seed || l.now - b.madeAt >= MOMENT || !entries.some(e => (e.id === seed || e.id.startsWith(`${seed}+`)) && e.by === me && e.undo !== 'undone')) return false
  return !threadsOf(l, b).some(t => messagesOf(l, t).some(m => m.from === 'hotel' && m.at >= b.madeAt && m.text.includes(String(b.ref))))
}
/** The booking is only just there. Whoever stands at the desk wants the key, and everybody else wants the number. */
export function justBooked(l: Look, b: Booking): Just | null {
  if (b.status !== 'booked' || (b.source === 'Walk-in' && b.from <= l.today)) return null
  const all = [...l.h.by('bookings', 'guest', b.guestId)].filter(x => x.status === 'booked' && seedOf(x) === seedOf(b)).sort((x, y) => x.ref - y.ref)
  const says = all.length > 1 ? `Booked. The numbers are ${list(all.map(x => String(x.ref)))}.` : `Booked. The number is ${b.ref}.`
  return canWrite(l, b) ? { kind: 'booked', says, more: '', letter: confirmation(l, all) } : { kind: 'booked', says, more: `Read ${all.length > 1 ? 'them' : 'it'} to the guest. There is no email address or phone number for a confirmation.` }
}
/** What comes after that. later: they do not pay now. */
export function footAfter(l: Look, b: Booking, just: Just, later: boolean, by: Actor): Foot {
  if (just.kind === 'booked') {
    const done: Press = { text: 'Done', close: true }
    if (just.letter === undefined) return foot(done)
    const steps = [step('message', { booking: b.id, text: just.letter })]
    return just.old ? foot({ text: 'Write it again', anew: true }, [{ text: 'Send it as it is', steps }, done], 'The booking has changed since you wrote the confirmation.') : foot({ text: 'Send the confirmation', steps }, [done])
  }
  if (just.kind === 'moved') return foot({ text: 'Done', close: true })
  const { due, paid } = l.bill(b)
  if (just.kind === 'out' && due < 0) return over(l, b, by)
  const next = nextGuest(l, b, just.kind === 'out')
  if (due <= 0) return foot(next)
  return just.kind === 'in' && paid === 0 && !later ? foot(take(l, due), [{ text: 'Later', later: true }]) : foot(next, [take(l, due)])
}

/** The guest who is next at the desk. */
export function nextGuest(l: Look, b: Booking, leavingNow: boolean): Press {
  const list = (leavingNow ? l.leaving() : [...l.arriving()].sort((x, y) => Number(y.waitingSince !== null) - Number(x.waitingSince !== null))).filter(x => x.id !== b.id)
  const next = list[0]
  if (!next) return { text: 'Done', close: true }
  const when = leavingNow ? 'leaving' : next.waitingSince !== null ? 'is waiting' : next.eta === null ? 'arriving' : `about ${sayTime(next.eta)}`
  return { text: `Next: ${l.person(next)}, ${when}`, booking: next.ref }
}

// ---- in words
/** What is the case with this booking, in one or two sentences. Whoever arrives today has a list of steps instead. */
export function situation(l: Look, b: Booking): string {
  const at = (when: number | null) => {
    if (when === null) return ''
    const { day, minutes } = l.clock(when)
    const time = onlyDay(b, when) ? '' : ` at ${sayTime(minutes)}`
    return day === l.today ? ` today${time}` : ` on ${l.day(day)}${time}`
  }
  if (b.status === 'cancelled') return `Cancelled${at(b.endedAt)}.`
  if (b.status === 'noshow') return `Expected on ${l.day(b.from)}, and did not come.`
  if (b.status === 'out') return `Left${at(b.outAt)}.`
  if (b.status === 'booked') {
    if (b.from < l.today) return `Expected on ${l.day(b.from)}, and not here yet.`
    const day = b.from === l.today ? 'today' : b.from === l.today + 1 ? 'tomorrow' : `on ${l.day(b.from)}`
    return `Arrives ${day}${b.eta === null ? '' : `, about ${sayTime(b.eta)}`}.`
  }
  const room = l.roomOf(b)
  if (b.waitingSince !== null && room) return `Waits for ${room.number} since ${sayTime(l.clock(b.waitingSince).minutes)}.`
  const came = b.inAt === null ? null : l.clock(b.inAt)
  const here = `Here since ${came?.day !== l.today ? l.day(came?.day ?? b.from) : onlyDay(b, b.inAt!) ? 'today' : sayTime(came.minutes)}.`
  if (b.to < l.today) return `Booked until ${l.day(b.to)}, and still here.`
  if (b.to > l.today) return `${here} Leaves ${b.to === l.today + 1 ? 'tomorrow' : `on ${l.day(b.to)}`}.`
  const by = sayTime(l.leavesBy(b))
  return `${here} ${l.time > l.leavesBy(b) ? `Should have left by ${by}.` : `Leaves today by ${by}.`}`
}

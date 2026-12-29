// Questions about all guests: who comes, who leaves, who is here, who is late, who waits, and who has to pay.
import { sayTime, type Day } from '@/core/days'
import type { Booking } from '@/core/types'
import { count, lowerFirst, people, upperFirst } from '@/core/words'
import type { Reply, Row } from '../types'
import type { Fit } from './grammar'
import { bookingRow, now, onDay, onlyDesk, open, rows, say, stop } from './help'
import { inTheDay, nights } from './period'
import { question, type Rule } from './rule'
import { catchers } from './slots'
import type { Talk } from './talk'
import { nightList, type Nights, type OneDay, type Span } from './when'

// ---- which days
interface Days {
  from: Day
  to: Day
  words: string
}
/** One day or several. Without any, today. last: the second one of "Friday and Saturday". */
export function daysOf(t: Talk, day?: OneDay, span?: Span, last?: OneDay): Days {
  const l = t.look
  const wrong = day?.wrong ?? span?.wrong ?? last?.wrong
  if (wrong) return stop(wrong)
  const from = day?.day ?? span?.from ?? l.today
  if (last && last.day !== from && last.day !== from + 1) return stop('Say one day, or a first and a last one.', { lost: true })
  const to = span?.to ?? (last?.day ?? from) + 1
  return { from, to, words: to - from === 1 ? onDay(t, from) : `from ${l.day(from)} to ${l.day(to - 1)}` }
}
/** "Who arrived on Monday" is about the Monday that is over, and "who left this week" about the days of it until today. */
export function inThePast(t: Talk, f: Fit): Fit {
  const over = f.said(t, 'arrived', 'came', 'left', 'moved', 'stayed', 'was', 'were', 'did', 'gone') || (f.said(t, 'checked') && f.said(t, 'in', 'out'))
  if (!over) return f
  return f.with(f.caught.map(c => {
    // "on Monday" is caught with its first word, and a day begins with the second one.
    if (c.slot !== 'DAY' && c.slot !== 'STAY') return c
    const over = <T>(kind: 'PASTDAY' | 'PASTNIGHTS') => [c.from, c.from + 1].map(i => catchers[kind](t, i, c.to)[0]).find(h => h?.to === c.to)?.value as T | undefined
    const day = over<OneDay>('PASTDAY')
    if (day) return { ...c, slot: 'DAY', value: day }
    const { today } = t.look
    const days = nightList([over<Nights>('PASTNIGHTS')].filter(x => x !== undefined), today, -Infinity).days.filter(d => d <= today)
    return days.length && days.length < 367 && c.slot === 'STAY' ? { ...c, value: { from: days[0]!, to: days.at(-1)! + 1, named: false } satisfies Span } : c
  }))
}

// ---- lists
/** A guest in a list. Whoever cleans sees the room and no name. */
export function entry(t: Talk, b: Booking, ...more: (string | false)[]): Row {
  const room = t.look.roomOf(b)
  const sub = more.filter(Boolean).join(', ')
  if (t.by.role === 'cleaner') return { text: room ? `Room ${room.number}` : 'No room yet', sub: upperFirst(sub), ...(room && { room: room.id }) }
  return { text: t.look.name(b), sub: [room?.number ?? 'No room yet', sub].filter(Boolean).join(', '), booking: b.id }
}
const eta = (t: Talk, b: Booking) => b.eta ?? t.look.hotel.checkInFrom
/** When somebody comes, or that they are here already. */
const comesAt = (t: Talk, b: Booking) => (b.waitingSince === null ? sayTime(eta(t, b)) : 'here and waiting')
/** Until when somebody has the room on their last day, when it is worth saying. */
function goesAt(t: Talk, b: Booking): string {
  const by = sayTime(t.look.leavesBy(b))
  if (t.look.tooLate(b)) return `should have left ${b.to < t.look.today ? onDay(t, b.to) : `by ${by}`}`
  return b.to === t.look.today && (b.leaveBy !== null || t.by.role === 'cleaner') ? `until ${by}` : ''
}
export const sumOfPeople = (all: readonly Booking[]) => people(all.reduce((n, b) => n + b.people, 0))
const has = (n: number) => (n === 1 ? 'has' : 'have')
const is = (n: number) => (n === 1 ? 'is' : 'are')

const PARTS = [{ word: 'morning', from: 0, to: 720 }, { word: 'afternoon', from: 720, to: 1080 }, { word: 'evening', from: 1080, to: 1680 }]
function arrivals(t: Talk, f: Fit): Reply {
  const l = t.look
  const d = daysOf(t, f.get('DAY'), f.get('STAY'), f.all('DAY')[1])
  const one = d.to - d.from === 1
  const [at, end] = f.all('TIME').map(inTheDay)
  const [until, about] = [f.said(t, 'before', 'until', 'by'), f.said(t, 'at', 'around')]
  const part = PARTS.find(p => f.said(t, p.word))
  const inTime = (b: Booking) => (part ? eta(t, b) >= part.from && eta(t, b) < part.to : at === undefined || (about ? Math.abs(eta(t, b) - at) <= 60 : until ? eta(t, b) <= at : eta(t, b) >= at && eta(t, b) <= (end ?? 1680)))
  const all = Array.from({ length: Math.min(d.to - d.from, 366) }, (_, i) => l.arriving(d.from + i)).flat().filter(inTime)
  const over = f.said(t, 'arrived', 'came', 'checked', 'moved')
  // On past days, everybody who came is no longer waiting to arrive.
  const came = d.from < l.today || (d.from === l.today && over) ? l.h.all('bookings').filter(b => (b.status === 'in' || b.status === 'out') && b.from >= d.from && b.from < d.to) : []
  const row = (b: Booking) => entry(t, b, !one && l.day(b.from), b.status === 'booked' ? comesAt(t, b) : sayTime(eta(t, b)), people(b.people))
  const looked = ['Arrivals']
  if (d.to > l.today && over && !came.length) return say(`Nobody has arrived ${d.words} yet.${all.length ? ` ${count(all.length, 'booking')} ${is(all.length)} still to come.` : ''}`, { ...rows(all, row), looked })
  if (came.length || d.to <= l.today) {
    const coming = all.filter(b => b.from >= l.today).length
    const rest = [all.length > coming && `${all.length - coming} did not come`, coming && `${coming} ${is(coming)} still to come`].filter(Boolean)
    return say(`${count(came.length, 'guest')} arrived ${d.words}${rest.map(x => `, and ${x}`).join('')}.`, { ...rows(came, row), looked })
  }
  const when = part ? `${d.words} in the ${part.word}` : `${at === undefined ? '' : `${about ? 'around' : until ? 'before' : 'from'} ${sayTime(at)}${end === undefined ? '' : ` to ${sayTime(end)}`} `}${d.words}`
  const today = one && d.from === l.today && !part
  if (!all.length) return say(`Nobody ${today && at === undefined && l.h.by('bookings', 'status', 'in').some(b => b.from === l.today) ? 'else ' : ''}arrives ${when}.`, { looked })
  const missed = today && at === undefined ? l.missed().length : 0
  return say(`${count(all.length, 'booking')} ${all.length === 1 ? 'arrives' : 'arrive'} ${when}, ${sumOfPeople(all)}.${missed ? ` ${count(missed, 'guest')} from before ${has(missed)} not come yet.` : ''}`, { ...rows(all, row), looked, show: { rooms: all.flatMap(b => l.roomOf(b)?.id ?? []) } })
}
function nextArrival(t: Talk, last: boolean): Reply {
  const l = t.look
  const cleaner = t.by.role === 'cleaner'
  const all = l.arriving().filter(b => b.waitingSince === null && (l.roomOf(b) || !cleaner)).sort((a, b) => eta(t, a) - eta(t, b))
  const b = last ? all.at(-1) : all[0]
  if (!b) return say('Nobody else arrives today.', { looked: ['Arrivals'] })
  const room = l.roomOf(b)?.number
  return say(`${cleaner ? `The guest for ${room}` : l.person(b, true)} arrives at ${sayTime(eta(t, b))}${cleaner ? '' : `, ${room ? `room ${room}` : 'no room yet'}`}.`, { ...rows(all.filter(x => x !== b), x => entry(t, x, sayTime(eta(t, x)))), looked: ['Arrivals'], ...now(t, b) })
}
function departures(t: Talk, f: Fit): Reply {
  const l = t.look
  const d = daysOf(t, f.get('DAY'), f.get('STAY'), f.all('DAY')[1])
  const today = d.from === l.today && d.to === l.today + 1
  const gone = l.h.by('bookings', 'status', 'out').filter(b => b.to >= d.from && b.to < d.to)
  const left = (b: Booking) => entry(t, b, d.to - d.from > 1 && l.day(b.to))
  const looked = ['Departures']
  if (d.to <= l.today) return say(`${count(gone.length, 'guest')} left ${d.words}.`, { ...rows(gone, left), looked })
  if (today && f.said(t, 'left', 'gone', 'checked', 'moved')) {
    const still = l.leaving().length
    return say(`${gone.length ? `${count(gone.length, 'guest')} ${has(gone.length)} left today` : 'Nobody has left today yet'}.${still ? ` ${count(still, 'booking')} ${is(still)} still to leave.` : ''}`, { ...rows(gone, left), looked })
  }
  const all = today ? l.leaving() : [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].filter(b => b.to >= d.from && b.to < d.to).sort((a, b) => a.to - b.to)
  if (d.from < l.today) return say(`${count(gone.length, 'guest')} left ${d.words}${all.length ? `, and ${all.length} ${is(all.length)} still to leave` : ''}.`, { ...rows([...gone, ...all], left), looked })
  if (!all.length) return say(`Nobody ${today && gone.length ? 'else ' : ''}leaves ${d.words}.`, { looked })
  const due = (b: Booking) => (t.by.role === 'cleaner' ? 0 : l.bill(b).due)
  const owing = today ? all.filter(b => due(b) > 0).length : 0
  const row = (b: Booking) => entry(t, b, today ? goesAt(t, b) : l.day(b.to), due(b) > 0 && `${l.money(due(b))} to pay`)
  return say(`${count(all.length, 'booking')} ${all.length === 1 ? 'leaves' : 'leave'} ${d.words}.${owing ? ` ${owing} still ${has(owing)} to pay.` : ''}`, { ...rows(all, row), looked, show: { rooms: all.flatMap(b => l.roomOf(b)?.id ?? []) } })
}
/** Everybody of today who still has to arrive or to leave. */
function outstanding(t: Talk, what: 'arrive' | 'leave'): Reply {
  const l = t.look
  const all = what === 'arrive' ? l.arriving() : l.leaving()
  const words = all.length ? `${count(all.length, 'booking')} still ${has(all.length)} to ${what} today.` : `Everybody who had to ${what} today ${what === 'arrive' ? 'is here' : 'has left'}.`
  return say(words, { ...rows(all, b => entry(t, b, what === 'arrive' ? comesAt(t, b) : goesAt(t, b))), looked: [what === 'arrive' ? 'Arrivals' : 'Departures'] })
}

// ---- who is not where they should be
/** Guests who should have come, and guests who should have left. */
function late(t: Talk, asked: 'come' | 'leave' | 'both'): Reply {
  const l = t.look
  const missed = asked === 'leave' ? [] : l.missed()
  const due = asked === 'leave' ? [] : l.arriving().filter(b => b.waitingSince === null && b.eta !== null && b.eta < l.time)
  const over = asked === 'come' ? [] : l.leaving().filter(b => t.look.tooLate(b))
  const looked = asked === 'come' ? ['Arrivals'] : asked === 'leave' ? ['Departures'] : ['Arrivals', 'Departures']
  const words = [
    missed.length && `${count(missed.length, 'guest')} should have come before today.`,
    due.length && `${count(due.length, 'guest')} should be here by now.`,
    over.length && `${count(over.length, 'guest')} should have left.`,
  ].filter(Boolean)
  if (!words.length) {
    const later = asked === 'leave' ? l.leaving() : asked === 'come' ? l.arriving() : []
    const rest = !later.length ? '' : asked === 'leave' ? ` ${count(later.length, 'booking')} still ${has(later.length)} time to leave today.` : ` ${count(later.length, 'booking')} ${is(later.length)} still to come today.`
    return say(asked === 'both' ? 'Nobody is late.' : `Nobody yet.${rest}`, { ...rows(later, b => entry(t, b, asked === 'leave' ? `until ${sayTime(l.leavesBy(b))}` : comesAt(t, b))), looked })
  }
  const next = new Map(l.shutOut().map(x => [x.inside.id, x.booking]))
  const row = (b: Booking) => {
    const after = next.get(b.id)
    if (b.status === 'in') return entry(t, b, goesAt(t, b), !!after && t.by.role !== 'cleaner' && `${l.person(after)} gets the room today`)
    return entry(t, b, `expected ${b.from < l.today ? onDay(t, b.from) : `at ${sayTime(b.eta!)}`}`)
  }
  return say(words.join(' '), { ...rows([...missed, ...due, ...over], row), looked })
}
/** Guests who may keep the room longer on their last day. */
function lateOuts(t: Talk): Reply {
  const l = t.look
  const usual = sayTime(l.hotel.checkOutBy)
  const all = [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].filter(b => b.leaveBy !== null && b.leaveBy > l.hotel.checkOutBy).sort((a, b) => a.to - b.to)
  return say(all.length ? `${count(all.length, 'booking')} ${all.length === 1 ? 'has' : 'have'} the room longer than ${usual} on the last day.` : `Nobody has a room longer than ${usual} on the last day.`, { ...rows(all, b => entry(t, b, `${onDay(t, b.to)} until ${sayTime(b.leaveBy!)}`)), looked: ['Departures'] })
}
/** Guests who are here and cannot go into their room yet, and guests whose room will not be ready when they come. asksNow: who stands there at this moment. */
function waiting(t: Talk, asksNow = false): Reply {
  const l = t.look
  const here = l.atTheDesk()
  const later = l.arriving().filter(b => b.waitingSince === null && (!l.roomOf(b) || l.lateFor(b)))
  const looked = ['Arrivals', 'Cleaning lists']
  if (!here.length && !later.length) return say(`${asksNow ? 'Nobody is waiting' : 'No'}. Every room will be ready before its guest comes.`, { looked })
  const why = (b: Booking) => {
    const room = l.roomOf(b)
    const inside = room && l.guestIn(room.id)
    const at = l.lateFor(b)?.at
    if (!room) return ''
    if (at) return `ready at ${sayTime(at)}`
    if (inside && inside.id !== b.id) return t.by.role === 'cleaner' ? 'the guest before is still inside' : `${l.person(inside, true)} is still inside`
    return l.isReady(room) ? 'the room is ready' : 'nobody is cleaning it yet'
  }
  const since = (b: Booking) => (b.waitingSince === null ? `here at ${sayTime(eta(t, b))}` : `here since ${sayTime(l.clock(b.waitingSince).minutes)}`)
  const words = [here.length ? `${count(here.length, 'guest')} ${is(here.length)} here and ${here.length === 1 ? 'waits' : 'wait'} for the room.` : asksNow ? 'Nobody is waiting now.' : '', later.length && `${count(later.length, 'guest')} would have to wait.`]
  return say(words.filter(Boolean).join(' '), { ...rows([...here, ...later], b => entry(t, b, since(b), why(b))), looked })
}

/** Arrivals of today whose room is ready, so that they could have their key at once. */
function canCheckIn(t: Talk): Reply {
  const l = t.look
  const all = l.arriving()
  const ready = all.filter(b => l.checklist(b).find(c => c.key === 'clean')?.ok)
  const words = !all.length ? 'Nobody else arrives today.' : !ready.length ? `No room is ready yet for the ${count(all.length, 'booking')} of today.` : `${ready.length} of ${count(all.length, 'arrival')} can have ${ready.length === 1 ? 'the room' : 'their rooms'} now.`
  const at = (b: Booking) => l.lateFor(b)?.at ?? (l.roomOf(b) ? l.readyAt(l.roomOf(b)!) : null)
  return say(words, { ...rows([...ready, ...all.filter(b => !ready.includes(b))], b => entry(t, b, ready.includes(b) ? 'ready' : at(b) !== null && `ready at ${sayTime(at(b)!)}`, comesAt(t, b))), looked: ['Arrivals', 'Cleaning lists'] })
}

// ---- money
/** What is still open: with guests who are here, with guests who are not here any more, and what the hotel owes. */
function owing(t: Talk, f: Fit, everybody = false): Reply {
  onlyDesk(t)
  const l = t.look
  const gone = f.said(t, 'left', 'gone')
  const today = !gone && (f.said(t, 'today', 'leaves', 'leaving', 'leave') || f.get('DAY')?.day === l.today)
  const here = gone ? [] : l.h.by('bookings', 'status', 'in').map(booking => ({ booking, due: l.bill(booking).due })).filter(x => x.due > 0 && (!today || x.booking.to <= l.today)).sort((a, b) => (f.said(t, 'most') ? 0 : a.booking.to - b.booking.to) || b.due - a.due)
  const over = today ? [] : l.unsettled().filter(x => !gone || x.booking.status === 'out')
  const [open, back] = [over.filter(x => x.due > 0), over.filter(x => x.due < 0)]
  const sum = (all: typeof over) => `${l.money(Math.abs(all.reduce((n, x) => n + x.due, 0)))}${all.length > 1 ? ' together' : ''}`
  const owe = (n: number) => (n === 1 ? 'owes' : 'owe')
  const paid = gone ? 'Everybody who has left has paid.' : today ? 'Everybody who leaves today has paid.' : 'Everybody who is here has paid.'
  const words = [
    here.length ? `${count(here.length, 'guest')}${today ? ' leaving today' : ''} ${owe(here.length)} ${sum(here)}.` : gone && open.length ? '' : paid,
    open.length ? `${count(open.length, 'guest')} who ${is(open.length)} not here any more still ${owe(open.length)} ${sum(open)}.` : '',
    back.length ? `The hotel owes ${count(back.length, 'guest')} ${sum(back)}.` : '',
  ].filter(Boolean).join(' ')
  const row = ({ booking: b, due }: (typeof over)[number]) => bookingRow(t, b, [b.status === 'in' ? l.roomOf(b)?.number : b.status === 'out' ? `Left on ${l.day(b.to)}` : b.status === 'cancelled' ? 'Cancelled' : 'Did not come', due < 0 ? `the hotel owes ${l.money(-due)}` : l.money(due), b.status === 'in' ? `leaves ${onDay(t, b.to)}` : ''].filter(Boolean).join(', '))
  return say(`${everybody ? (here.length || open.length ? 'Not yet. ' : 'Yes. ') : ''}${words}`, { ...rows([...open, ...here, ...back], row), looked: ['Bills'] })
}
/** Who leaves on this day and has not paid everything yet. */
function owingOn(t: Talk, day: Day): Reply {
  onlyDesk(t)
  const l = t.look
  const all = [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].filter(b => b.to === day).map(booking => ({ booking, due: l.bill(booking).due })).filter(x => x.due > 0)
  const sum = l.money(all.reduce((n, x) => n + x.due, 0))
  const words = all.length ? `${count(all.length, 'guest')} leaving ${onDay(t, day)} ${has(all.length)} ${sum} to pay${all.length > 1 ? ' together' : ''}.` : `Everybody who leaves ${onDay(t, day)} has paid.`
  return say(words, { ...rows(all, x => bookingRow(t, x.booking, `${l.roomOf(x.booking)?.number ?? 'No room yet'}, ${l.money(x.due)}`)), looked: ['Bills'] })
}
/** Guests who paid more than their bill. */
function hotelOwes(t: Talk): Reply {
  onlyDesk(t)
  const l = t.look
  const all = [...l.h.by('bookings', 'status', 'in').map(booking => ({ booking, due: l.bill(booking).due })), ...l.unsettled()].filter(x => x.due < 0)
  if (!all.length) return say('The hotel owes nobody anything.', { looked: ['Bills'] })
  const sum = l.money(-all.reduce((n, x) => n + x.due, 0))
  return say(`The hotel owes ${count(all.length, 'guest')} ${sum}${all.length > 1 ? ' together' : ''}.`, { ...rows(all, x => bookingRow(t, x.booking, `${l.money(-x.due)}, ${x.booking.status === 'in' ? `in ${l.roomOf(x.booking)?.number}` : `left on ${l.day(x.booking.to)}`}`)), looked: ['Bills'] })
}
/** The payments of a day, one by one, or only those in cash. */
function paidOn(t: Talk, f: Fit, day: Day): Reply {
  onlyDesk(t)
  const l = t.look
  const how = ['cash', 'card', 'bank'].find(w => f.said(t, w))
  const lines = l.h.all('lines').filter(x => x.kind === 'payment' && l.clock(x.at).day === day)
  const all = lines.filter(x => !x.voids && !lines.some(y => y.voids === x.id) && (!how || x.text.toLowerCase().includes(how)))
  const by = how === 'cash' ? ' in cash' : how ? ` by ${how}` : ''
  return say(all.length ? `${count(all.length, 'payment')}${by} ${onDay(t, day)}, ${l.money(all.reduce((n, x) => n + Math.abs(x.cents), 0))} together.` : `Nobody ${day === l.today ? 'has paid' : 'paid'} anything${by} ${onDay(t, day)}.`, { ...rows([...all].reverse(), x => ({ text: l.name(l.booking(x.bookingId)!), sub: `${l.money(Math.abs(x.cents))}, ${lowerFirst(x.text)}`, booking: x.bookingId })), looked: ['Bills'] })
}
/** How many guests have nothing left to pay. */
function paid(t: Talk): Reply {
  onlyDesk(t)
  const l = t.look
  const here = l.h.by('bookings', 'status', 'in')
  const done = here.filter(b => l.bill(b).due <= 0)
  const open = here.reduce((n, b) => n + Math.max(0, l.bill(b).due), 0)
  return say(`${done.length} of ${count(here.length, 'guest')} who ${is(here.length)} here ${has(done.length)} paid everything.${open ? ` ${l.money(open)} is still open.` : ''}`, { ...rows(done, b => bookingRow(t, b)), looked: ['Bills'] })
}

/** What was written down for the guests who come today. */
function wishes(t: Talk): Reply {
  onlyDesk(t)
  const l = t.look
  const all = l.arriving().flatMap(b => l.h.by('notes', 'booking', b.id).slice(-1).map(note => ({ b, note })))
  return say(all.length ? `${count(all.length, 'arrival')} of today ${has(all.length)} a note.` : 'No arrival of today has a note.', { ...rows(all, x => ({ text: l.name(x.b), sub: x.note.text, booking: x.b.id })), looked: ['Arrivals', 'Notes'] })
}

// ---- the sentences
const EVERYONE = '(everyone|everybody|all [guests|arrivals|departures])'
export const ANYONE = '(anyone|anybody|someone|somebody|any guest|any guests)'
export const WHO = '(who|which guests|what guests|which people|which arrivals|who else)'
const MANY = 'how many (guests|people|bookings|rooms|persons|arrivals|departures|check ins|check outs|)'
const ARRIVE = '(arrives|arrive|is arriving|are arriving|comes|come|is coming|are coming|checks in|check in|is checking in|are checking in|will arrive|will come|is expected|are expected|is due|are due|is still coming|are still coming|is still to come|arrived|came|has arrived|have arrived|checked in|move in|moves in|is moving in|are moving in|moved in|has moved in|have moved in)'
const LEAVE = '(leaves|leave|is leaving|are leaving|checks out|check out|is checking out|are checking out|departs|depart|will leave|goes|go|goes home|has to leave|have to leave|is still to leave|left|has left|have left|is gone|are gone|has gone|have gone|checked out|has checked out|have checked out|move out|moves out|is moving out|are moving out|moved out|has moved out|have moved out)'
const WHEN = '[([on] DAY and [on] DAY|DAY|STAY)] [(in|this|) (morning|afternoon|evening)] [((before|after|until|from|by|at|around) TIME|between TIME and TIME|from TIME to TIME)] [(DAY|STAY)]'
const BY = '(by|in|with|via) (cash|card|credit card|bank|bank transfer)'
export const SHOW = '[(show|list|give|tell|open) [me|us]]'

export const peopleQuestions: Rule[] = [
  question(`
    ${WHO} ${ARRIVE} ${WHEN}
    ${MANY} ${ARRIVE} ${WHEN}
    how many (arrivals|check ins) [are there|do we have|have we] ${WHEN}
    ${SHOW} [all] [(DAY|next)] (arrivals|check ins) ${WHEN}
    (any|are there [any]) [more|other] (arrivals|check ins) ${WHEN}
    (does anyone|does anybody|will anyone|is anyone|is anybody) [still] (arrive|come|coming|arriving|check in) ${WHEN}
  `, (f, t) => arrivals(t, inThePast(t, f))),
  question(`
    ${WHO} (arrives|comes|is coming|is arriving|is) (next|first|last) [today]
    (next|last) arrival [today]
    ${WHO} (is|are) still (missing|expected|to come|not here)
    when (does|is|will|comes) next (guest|arrival|booking) [(arrive|arriving|come|coming|here)]
  `, (f, t) => (f.said(t, 'still') ? arrivals(t, f) : nextArrival(t, f.said(t, 'last')))),
  question(`
    ${WHO} ${LEAVE} ${WHEN}
    ${MANY} ${LEAVE} ${WHEN}
    how many (departures|check outs) [are there|do we have|have we] ${WHEN}
    ${SHOW} [all] [DAY] (departures|check outs) ${WHEN}
    (any|are there [any]) [more|other] (departures|check outs) ${WHEN}
  `, (f, t) => departures(t, inThePast(t, f))),
  question(`
    ${WHO} (should be here|should have come|should have arrived|should have checked in|did not come|did not show up|did not arrive|has not shown up) [yet] [by now|already|today|now]
    ${WHO} (is|are) (late|overdue) [today]
    ${SHOW} [any] (no shows|missed arrivals|late guests|overdue guests|late arrivals)
    is ${ANYONE} (late|missing|overdue) [today]
    ${WHO} (should have left|should have checked out|should be gone|should be out|should have gone|did not leave|did not check out|has overstayed) [already|by now] [yet|today|now]
    ${WHO} (is|are) still (here|inside|in room|in their room|in the house) [and|who|that|but] should (have left|be gone|have checked out)
    ${SHOW} [any] (late departures|overstays|overdue departures)
  `, (f, t) => late(t, f.said(t, 'left', 'gone', 'out', 'outs', 'leave', 'overstayed', 'overstays', 'departures') ? 'leave' : f.said(t, 'late', 'overdue', 'missing') && !f.said(t, 'arrivals') ? 'both' : 'come')),
  question(`
    ${WHO} (has to wait|have to wait|will wait|would wait|waits|must wait|is waiting|are waiting) (for [(her|his|their|)] (room|rooms)|at desk|at the desk|in lobby|in the lobby|downstairs) [now|today]
    ${WHO} (has to wait|have to wait|will wait|will have to wait|would wait|would have to wait|must wait) [now|today]
    (will|does|do|would|must) ${ANYONE} [have to] wait [for (room|rooms)] [today]
    whose room is (not ready|late|not ready in time) [today]
    (which|what|how many) rooms (will|are) not [be] (ready|clean|done) (in time|on time) [today]
    (which|what|how many) rooms (will be|are) [too] late [today]
    (are|will) all rooms [be] ready in time [today]
    (will|does|do) (everybody|everyone|all guests|every guest) (get|have) room [in time|on time] [today]
    ${WHO} can not (go|get) (into|to|in) (her|his|their) room
    (which|what) rooms (have|has) (guests|guest|somebody|someone) waiting [for (it|them)]
  `, (_, t) => waiting(t)),
  question(`
    ${WHO} (waits|is waiting|are waiting) (for [(her|his|their|)] (room|rooms)|at desk|in lobby|downstairs) [now|today]
    (is|are) ${ANYONE} waiting (for [(her|his|their|)] (room|rooms)|at desk|in lobby|downstairs) [now|today]
    ${WHO} (is|are) (at desk|in lobby|here already|here too early)
    is ${ANYONE} [standing] (at desk|at front desk|at reception|in lobby|downstairs) [now]
  `, (_, t) => waiting(t, true)),
  question(`
    ${WHO} can [already] (check in|get (her|his|their) room) [already|now|today|right now]
    (${WHO}|how many arrivals|how many guests) (is|are) ready (for check in|to check in|) [now|already|today]
    (which|what|how many) rooms are ready for [today's] (arrivals|new guests|guests of today) [now|already]
  `, (_, t) => canCheckIn(t)),
  question(`
    ${WHO} (leaves|leave|is leaving|are leaving|checks out|check out) late [today|tomorrow|DAY]
    ${WHO} (has|have) [a] late (check out|departure) [today|tomorrow|DAY]
    ${SHOW} [any] late check outs
  `, (_, t) => lateOuts(t)),
  // Somebody at the desk comes before somebody who waits for an answer.
  question(`
    ${WHO} (waits|is waiting|are waiting) [now|today]
    is ${ANYONE} waiting [now|today]
  `, (_, t) => (t.by.role === 'cleaner' || t.look.atTheDesk().length ? waiting(t, true) : null)),
  question(`
    ${WHO} [still] (owes|owe) [us] [money|the most|most] [today]
    ${WHO} [still] (pays|must pay|has to pay|should pay) [today|now]
    ${WHO} (has|have|still has|still have|needs|need) to pay [today]
    ${WHO} (has|have) not paid [yet] [today]
    ${WHO} did not pay [yet] [today]
    ${WHO} (leaves|is leaving|leave|left|has left|have left) [today] (without paying|and has not paid|and did not pay|and owes money|and still owes [us] [money])
    ${SHOW} [all] (open|unpaid|outstanding|unsettled) (bills|balances|payments|money|bookings)
    how much (do guests owe|is [still] open|is [still] unpaid|money is [still] open|is outstanding|do people owe) [us] [today|altogether|in total]
    what is [still] (unpaid|not paid|outstanding|owed|to be paid|unsettled) [today]
    (which|what) (bills|bookings) (are|is) [still] (unpaid|not paid|open|outstanding|unsettled) [today]
    (is|are) [there] (anything|any bills|any bookings) [still] (unpaid|not paid|outstanding|unsettled)
    are there [any] (unpaid|open|unsettled) (bills|bookings|balances)
    (does anyone|does anybody) [still] owe [us] [money|anything] [today]
  `, (f, t) => owing(t, f)),
  question(`
    ${WHO} [still] (has to pay|have to pay|must pay|should pay|pays|owes [us] [money]) [on] DAY
    ${WHO} (leaves|leave|is leaving|are leaving) [on] DAY and [still] (has to pay|have to pay|has not paid|have not paid|owes [us] [money]|owe [us] [money])
    what is [still] (unpaid|not paid|outstanding|owed|to be paid|unsettled) [for|on] DAY
  `, (f, t) => (f.the('DAY').day > t.look.today ? owingOn(t, f.the('DAY').day) : f.the('DAY').day === t.look.today ? owing(t, f) : null)),
  question(`
    ${WHO} (do we|does hotel) [still] owe [money] [to]
    (do we|does hotel) [still] owe (${ANYONE}|guests) [money|anything]
    how much (do we|does hotel) [still] owe [guests|to guests]
    ${WHO} [has|have] paid too much
    ${WHO} (gets|must get|should get) money back
  `, (_, t) => hotelOwes(t)),
  question(`(has|have|did) ${EVERYONE} (paid|pay) [everything|their bills] [yet|already|today]`, (f, t) => owing(t, f, true)),
  question(`
    (is|are|has|have) ${EVERYONE} (here|there|arrived|checked in|come|moved in) [yet|already|now]
    ${WHO} (has|have) not (arrived|come|checked in) [yet] [today]
    ${WHO} [still] (has|have) [still] to (arrive|come|check in) [today]
    ${WHO} (is|are) still (to come|to arrive|expected) [today]
    ${WHO} (is|are) [still] missing [today]
    how many (arrivals|check ins) (are|do we have) [still] (left|open|to come) [today]
  `, (_, t) => outstanding(t, 'arrive')),
  question(`
    (is|are|has|have) ${EVERYONE} (left|gone|checked out|moved out) [yet|already|now]
    ${WHO} (has|have) not (left|checked out) [yet] [today]
    ${WHO} [still] (has|have) [still] to (leave|check out|go) [today]
    ${WHO} (is|are) still (here|inside|in hotel|in house|in (her|his|their) room)
    how many (departures|check outs) (are|do we have) [still] (left|open|to come) [today]
  `, (_, t) => outstanding(t, 'leave')),
  question(`
    ${WHO} [has|have] [already] paid [everything|something] [${BY}] PASTDAY [${BY}]
    ${SHOW} [all] [cash|card|bank] payments [(of|from|on)] PASTDAY
    ${SHOW} [all] PASTDAY [cash|card|bank] payments
    ${WHO} [has|have] paid ${BY}
  `, (f, t) => paidOn(t, f, daysOf(t, f.get('PASTDAY')).from)),
  question(`
    ${SHOW} [all|the|our] payments (of|from|in|for) (PASTNIGHTS|NIGHTS)
    ${SHOW} [all|the|our] PASTNIGHTS payments
  `, (f, t) => {
    onlyDesk(t)
    const { from, to, dates } = nights(t, f, true)
    return open(say(`The payments ${dates}.`, { show: { screen: 'payments', from, to: Math.min(to, Math.max(from, t.look.today) + 1) }, looked: ['Bills'] }))
  }),
  question(`${WHO} [has|have] [already] paid [everything|already]`, (_, t) => paid(t)),
  question(`
    [(what|which|any|are there [any]|do we have [any]|show|show me)] [special] (requests|wishes|notes) [are there] [(for|from|of) (arrivals|guests|DAY arrivals|DAY guests)] [(for|of|)] [today]
    ${WHO} (has|have) [special] (requests|wishes|notes) [today]
  `, (_, t) => wishes(t)),
  question(`
    (whose|which) (id|ids|passport|passports) (is|are) [still] (missing|not seen|not checked|open)
    ${WHO} [still] (has|have|needs|need) to show [(his|her|their|an|)] (id|passport)
  `, (_, t) => {
    onlyDesk(t)
    const all = t.look.arriving().filter(b => !b.idSeen)
    return say(all.length ? `Nobody has seen the ID of ${count(all.length, 'guest')} who ${all.length === 1 ? 'arrives' : 'arrive'} today.` : 'Every ID of today was seen.', { ...rows(all, b => bookingRow(t, b)), looked: ['Arrivals'] })
  }),
  question(`
    ${WHO} (booked|book|came|comes) (through|via|on|over|with|by|from) SOURCE
    ${WHO} (is|are) from SOURCE
    ${SHOW} [all] (bookings|guests) (through|via|from) SOURCE
  `, (f, t) => {
    onlyDesk(t)
    const l = t.look
    const source = f.the('SOURCE')
    const all = [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].filter(b => b.source === source).sort((a, b) => a.from - b.from)
    return say(all.length ? `${count(all.length, 'booking')} from ${source} ${is(all.length)} here or still to come.` : `No booking from ${source} is here or still to come.`, { ...rows(all, b => bookingRow(t, b)), looked: ['Bookings'] })
  }),
]

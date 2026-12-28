// When a guest arrives and leaves: other days, more nights, fewer nights, and the hour on the last day.
import { step } from '@/core/jobs'
import { sayTime, type Day, type Minutes } from '@/core/days'
import { nightsOf } from '@/core/look'
import type { Booking, Room } from '@/core/types'
import { count } from '@/core/words'
import type { Reply } from '../types'
import { checkOut, KEEP, OFF, unusedNights } from './arrivals'
import type { Fit } from './grammar'
import { already, bookingOf, first, isLiveNow, now, orWho, plan, roomIn, say, showing, stop, whose } from './help'
import { MOVE, WANTS } from './moves'
import { BOOKING, order, wish, type Rule } from './rule'
import type { Talk, Who } from './talk'
import type { Clock, OneDay, Span } from './when'

interface Change {
  from?: Day
  to: Day
  room?: Room
  /** What happens to nights that fall away at the end. */
  unused?: 'off' | 'keep'
}
function setDates(t: Talk, b: Booking, { from, to, room, unused }: Change, words = ''): Reply {
  const moves = room && room.id !== t.look.roomOf(b)?.id
  const change = step('changeDates', { booking: b.id, ...(from !== undefined && from !== b.from && { from }), to, ...(moves && { room: room.id }), ...(unused && { unused }) })
  return plan(t, [change], { say: words, show: { booking: b.id, part: 'stay', from: from ?? b.from, to }, ...now(t, b, room) })
}
/** The room and the wish about the bill, if somebody said them too. */
const also = (f: Fit, t: Talk): Pick<Change, 'room' | 'unused'> => ({ ...(f.get('ROOM') && { room: roomIn(t, f.the('ROOM')) }), unused: unusedNights(f, t) })
export const goodDay = (d: OneDay): Day => (d.wrong ? stop(d.wrong) : d.day)
export function goodSpan(t: Talk, s: Span): Span {
  if (s.wrong) return stop(s.wrong)
  if (s.guess) t.guessed = true
  return s
}

/** The guest leaves on another day than booked. */
function leaveOn(t: Talk, who: Who, day: Day, change: Pick<Change, 'room' | 'unused'> = {}): Reply {
  const l = t.look
  const b = bookingOf(t, who, isLiveNow)
  if (day === l.today && b.status === 'in') return checkOut(t, [{ ...who, bookings: [b] }], { unsure: true, unused: change.unused })
  if (day === b.to && !change.room) return already(`${l.person(b)} already leaves on ${l.day(day)}.`, showing(t, b))
  return setDates(t, b, { to: day, ...change })
}
/** "Extend Elena until Friday", while she stays until Saturday anyway: that would be shorter, so it is not what they mean. */
function staysUntil(t: Talk, f: Fit): Reply {
  const day = goodDay(f.the('DAY'))
  const b = bookingOf(t, whose(f), isLiveNow)
  if (f.said(t, 'extend', 'extends', 'prolong', 'lengthen') && day < b.to) {
    return say(`${t.look.person(b)} already stays until ${t.look.day(b.to)}.`, { choose: [{ text: `Leave on ${t.look.day(day)} instead`, ask: `booking ${b.ref} leaves on ${t.look.day(day)}` }], ...showing(t, b, 'stay') })
  }
  return leaveOn(t, { ...whose(f), bookings: [b] }, day, also(f, t))
}
/** Some nights more, or fewer. */
function longer(t: Talk, who: Who, nights: number, change: Pick<Change, 'room' | 'unused'> = {}): Reply {
  const b = bookingOf(t, who, isLiveNow)
  return leaveOn(t, { ...who, bookings: [b] }, b.to + nights, change)
}
/** The guest arrives on another day. The leaving day stays if it can. */
function arriveOn(t: Talk, who: Who, day: Day, keepNights = false): Reply {
  const l = t.look
  const b = bookingOf(t, who, b => b.status === 'booked')
  if (day === b.from) return already(`${l.person(b)} already arrives on ${l.day(day)}.`, showing(t, b))
  const to = keepNights || day >= b.to ? day + nightsOf(b) : b.to
  return setDates(t, b, { from: day, to }, to === b.to ? `${first(t, b)} still leaves on ${l.day(b.to)}.` : '')
}
const arriveIn = (t: Talk, who: Who, days: number, keepNights = false) => {
  const b = bookingOf(t, who, b => b.status === 'booked')
  return arriveOn(t, { ...who, bookings: [b] }, b.from + days, keepNights)
}

// ---- the hour on the last day
/** "Until 2" is the afternoon and "at 9" the morning. In between nobody can know. */
function leavingTime(t: Talk, f: Fit, clock: Clock): Minutes {
  if (clock.sure) return clock.at % 1440
  if (clock.at >= 5 * 60 && clock.at < 8 * 60) {
    const c = f.where('TIME')!
    return stop('In the morning or in the evening?', { choose: [clock.at, clock.at + 720].map(m => ({ text: sayTime(m), ask: t.swap(c.from, c.to, sayTime(m)) })) })
  }
  t.guessed = true
  return clock.at < 5 * 60 ? clock.at + 720 : clock.at
}
function leaveBy(f: Fit, t: Talk): Reply {
  const l = t.look
  orWho(t, [whose(f)], l.leaving())
  const b = bookingOf(t, whose(f), isLiveNow)
  const more = showing(t, b, 'stay')
  const clock = f.get('TIME')
  if (!clock) {
    if (f.said(t, 'usual', 'normal', 'regular', 'no', 'cancel', 'remove')) return plan(t, [step('editBooking', { booking: b.id, leaveBy: null })], more)
    return say(`Until when? The usual time is ${sayTime(l.hotel.checkOutBy)}.`, { choose: [60, 120, 240].map(m => ({ text: sayTime(l.hotel.checkOutBy + m), ask: `booking ${b.ref} leaves by ${sayTime(l.hotel.checkOutBy + m)}` })), ...more })
  }
  const at = leavingTime(t, f, clock)
  const said = f.get('DAY')
  const day = said ? goodDay(said) : b.to
  // Leaving later today, long before the booking ends, is nothing to write down now.
  if (day === l.today && b.to > l.today && b.status === 'in') return say(`${l.person(b)} is booked until ${l.day(b.to)}. Check them out when they leave.`, { choose: [{ text: 'Check them out now', ask: `check out booking ${b.ref}` }], ...more })
  // "She leaves at 2 pm" while she is booked for two more nights: on her last day, or today after all?
  const later = !said && b.to > l.today
  if (later) t.guessed = true
  return plan(t, [...(day === b.to ? [] : [step('changeDates', { booking: b.id, to: day })]), step('editBooking', { booking: b.id, leaveBy: at })], { ...more, say: later ? `${l.person(b)} leaves on ${l.day(b.to)}.` : '' })
}

/** How much longer: "one more night", "two extra nights", "a week longer". */
const MORE = '((one|another) (more|additional|extra) (night|day|week)|(another|extra|additional) (night|day|week)|another NUMBER (nights|days|weeks)|NUMBER (more|extra|additional) (night|nights|day|days|week|weeks)|LENGTH (longer|more|extra))'
const moreNights = (f: Fit, t: Talk) => f.get('LENGTH') ?? (f.get('NUMBER') ?? 1) * (f.said(t, 'week', 'weeks') ? 7 : 1)
const ONE = '(one day|day|one night|night|LENGTH)'
const BILL = `[${OFF}|${KEEP}]`
const IN = '[(in|into) ROOM]'
const COMES = '(comes|arrives|is coming|is arriving|will come|will arrive)'
const LEAVES = '(leaves|leave|is leaving|are leaving|will leave|checks out|check out|is checking out|will check out|departs|goes|goes home|go home|is going home|can leave|can check out|may leave|may check out|may go|is allowed to leave|is allowed to check out)'

const isSaid = (f: Fit) => f.where('GUEST')!.to > f.where('GUEST')!.from
export const dateRules: Rule[] = [
  // ---- the hour on the last day, before "leaves on Friday"
  order(`
    GUEST ${LEAVES} [[on] DAY] (at|around|about|by|before|only at|not before) TIME [[on] DAY]
    GUEST (stays|stay|can stay|may stay|will stay|is staying|is allowed to stay) [in room] [[on] DAY] until TIME [[on] DAY]
    GUEST (keeps|can keep|may keep) room [DAY] until TIME [[on] DAY]
    let GUEST (stay|sleep|keep room|leave) [DAY] (until|at|by) TIME [[on] DAY]
    (give|allow|offer) GUEST [late|early] check out [(until|at|by|of) TIME] [[on] DAY]
    GUEST (gets|has|can have) [late|early] check out [(until|at|by|of) TIME] [[on] DAY]
    (late|early) check out (for|of) GUEST [(until|at|by) TIME] [[on] DAY]
    (late|early) check out [until|at|by] TIME for GUEST
    late check out GUEST [until|at|by] TIME [[on] DAY]
    (set|change|move) OWNER (check out|check out time|leaving time|departure time) to TIME
    (set|change|move) (check out|check out time|leaving time|departure time) (of|for) GUEST to TIME
    GUEST ${LEAVES} at (usual|normal|regular) time
    (no|cancel|remove) late check out (for|of) GUEST
  `, leaveBy),
  wish(`
    GUEST ${WANTS} to (leave|check out|stay|keep room) [[on] DAY] (at|around|about|by|until|before) TIME [[on] DAY]
    GUEST ${WANTS} [her|his|their] room [[on] DAY] until TIME [[on] DAY]
    GUEST ${WANTS} [(for|to have|to get)] late check out [(until|at|by|of) TIME] [[on] DAY]
    GUEST ${WANTS} to (leave|check out) later [today|on last day]
    GUEST (leaves|is leaving|checks out|is checking out) later [today]
    is late check out (possible|ok|okay|allowed|fine) (for|with) GUEST [(until|at|by) TIME] [[on] DAY]
  `, leaveBy),

  // ---- more nights
  order(`
    GUEST (is|are) staying ${MORE} ${IN}
    GUEST (stays|stay|will stay|is going to stay|can stay|booked) ${MORE} ${IN}
    (extend|prolong|lengthen) GUEST [by] (${MORE}|LENGTH|one night|(NUMBER (night|nights))) ${IN}
    (extend|prolong|lengthen) OWNER ${BOOKING} [by] (${MORE}|LENGTH|one night)
    (extend|prolong|lengthen) ${BOOKING} (of|for) GUEST [by] (${MORE}|LENGTH|one night)
    (add|book) ${MORE} (to|for) GUEST
    (add|book) ${MORE} to OWNER ${BOOKING}
    (add|book) LENGTH (to|for) GUEST
    give GUEST ${MORE}
    let GUEST stay ${MORE}
    keep GUEST ${MORE}
    GUEST ${MORE}
    ${MORE} for GUEST
  `, (f, t) => longer(t, whose(f), moreNights(f, t), also(f, t))),
  // "Extend Elena 2" can only be nights. "Extend Elena 28" can also be the 28th.
  wish(`(extend|prolong|lengthen) (GUEST|OWNER ${BOOKING}) [by] NUMBER`, (f, t) => (f.the('NUMBER') > 14 ? null : longer(t, whose(f), f.the('NUMBER')))),
  wish(`
    GUEST ${WANTS} (to stay|to book|to add|) ${MORE}
    GUEST extends [by] (${MORE}|LENGTH)
    GUEST plus LENGTH
  `, (f, t) => longer(t, f.the('GUEST'), moreNights(f, t))),
  order(`
    (extend|prolong|lengthen) (GUEST|OWNER ${BOOKING}|${BOOKING} (of|for) GUEST)
    GUEST (${WANTS} to stay|stays|is staying|stay|will stay) longer
    GUEST ${WANTS} to extend [(his|her|their) ${BOOKING}]
    GUEST extends [(his|her|their) ${BOOKING}]
  `, (f, t) => {
    const b = bookingOf(t, whose(f), isLiveNow)
    const l = t.look
    return say(`How many nights longer? ${first(t, b)} leaves on ${l.day(b.to)} now.`, { choose: [1, 2, 3, 7].map(n => ({ text: count(n, 'more night', 'more nights'), sub: `Until ${l.day(b.to + n)}`, ask: `extend booking ${b.ref} by ${count(n, 'night')}` })), ...showing(t, b, 'stay') })
  }),

  // ---- another last day
  order(`
    GUEST (is|are) staying until DAY [instead [of (DAY|LENGTH)]] ${IN} ${BILL}
    GUEST (stays|stay|will stay|is going to stay) until DAY [instead [of DAY]] ${IN} ${BILL}
    GUEST ${LEAVES} [on] DAY [instead [of DAY]] ${BILL}
    change OWNER (departure|check out|leaving date|departure date|last day) to DAY ${BILL}
    ${MOVE} (departure|check out|leaving date) of GUEST to DAY
    let GUEST stay until DAY ${IN}
    keep GUEST until DAY ${IN}
  `, (f, t) => leaveOn(t, whose(f), goodDay(f.the('DAY')), also(f, t))),
  order(`
    (extend|prolong|lengthen|shorten) GUEST [to|until] DAY ${IN} ${BILL}
    (extend|prolong|lengthen|shorten) OWNER ${BOOKING} [to|until] DAY ${IN} ${BILL}
    GUEST extends [(his|her|their) ${BOOKING}] [to|until] DAY ${IN} ${BILL}
  `, (f, t) => staysUntil(t, f)),
  // "Remember that Elena leaves on Friday" is more than a note.
  wish(`
    GUEST ${WANTS} to (stay until|leave [on]|check out [on]) DAY [instead [of DAY]] ${BILL}
    GUEST (${WANTS} to stay|stays|is staying|stay|will stay) longer until DAY ${IN}
    GUEST ${WANTS} to extend [(his|her|their) ${BOOKING}] (to|until) DAY ${IN}
    change GUEST until DAY
    (remember|note|write down|note down) [that] GUEST (${LEAVES} [on]|(stays|is staying|will stay) until) DAY
  `, (f, t) => leaveOn(t, f.the('GUEST'), goodDay(f.the('DAY')), also(f, t))),
  order(`
    GUEST ${LEAVES} ${ONE} (early|earlier|sooner) ${BILL}
    (shorten|cut) GUEST by ${ONE} ${BILL}
    (shorten|cut) OWNER ${BOOKING} by ${ONE} ${BILL}
    GUEST (stays|is staying) ${ONE} (less|shorter) ${BILL}
  `, (f, t) => longer(t, whose(f), -(f.get('LENGTH') ?? 1), also(f, t))),
  wish(`GUEST ${WANTS} to (leave|check out|go|go home) ${ONE} (early|earlier|sooner) ${BILL}`, (f, t) => longer(t, whose(f), -(f.get('LENGTH') ?? 1), also(f, t))),
  order(`GUEST ${LEAVES} ${ONE} later`, (f, t) => longer(t, f.the('GUEST'), f.get('LENGTH') ?? 1)),

  // ---- another first day
  order(`
    GUEST (arrives|comes|is coming|is arriving|will arrive|will come|checks in) [on|already on] DAY [already] [instead [of DAY]]
    ${MOVE} OWNER (arrival|arrival date|arrival day) to DAY
    ${MOVE} (arrival|arrival date|arrival day) of GUEST to DAY
  `, (f, t) => arriveOn(t, whose(f), goodDay(f.the('DAY')))),
  wish(`GUEST ${WANTS} to (come|arrive|check in) [on] DAY [instead [of DAY]]`, (f, t) => arriveOn(t, f.the('GUEST'), goodDay(f.the('DAY')))),
  order(`
    (push|move|put) GUEST back [by] ${ONE}
    (postpone|delay) GUEST [by] ${ONE}
    (postpone|delay) OWNER (${BOOKING}|arrival) [by] ${ONE}
  `, (f, t) => arriveIn(t, whose(f), f.get('LENGTH') ?? 1, true)),
  order(`(bring|move) GUEST forward [by] ${ONE}`, (f, t) => arriveIn(t, whose(f), -(f.get('LENGTH') ?? 1), true)),
  // Somebody who only comes earlier or later still leaves as planned.
  order(`GUEST ${COMES} ${ONE} later`, (f, t) => arriveIn(t, f.the('GUEST'), f.get('LENGTH') ?? 1)),
  order(`GUEST ${COMES} ${ONE} (earlier|early|sooner)`, (f, t) => arriveIn(t, f.the('GUEST'), -(f.get('LENGTH') ?? 1))),
  wish(`
    GUEST ${WANTS} to (come|arrive|check in) ${ONE} later
    GUEST ${WANTS} to (come|arrive|check in) ${ONE} (earlier|early|sooner)
  `, (f, t) => arriveIn(t, f.the('GUEST'), (f.said(t, 'later') ? 1 : -1) * (f.get('LENGTH') ?? 1))),
  order('(postpone|push|delay) GUEST [back] (to|until) DAY', (f, t) => arriveOn(t, f.the('GUEST'), goodDay(f.the('DAY')), true)),
  // Without a verb: who is here can only leave on another day, and everybody else comes on another day.
  // "From tomorrow" alone may be the answer to a question.
  wish('GUEST from DAY', (f, t) => (isSaid(f) ? arriveOn(t, f.the('GUEST'), goodDay(f.the('DAY'))) : null)),
  wish(`GUEST ${ONE} (less|shorter)`, (f, t) => longer(t, f.the('GUEST'), -(f.get('LENGTH') ?? 1))),
  wish(`GUEST ${ONE} (later|earlier|sooner)`, (f, t) => {
    if (!isSaid(f)) return null
    const n = (f.said(t, 'later') ? 1 : -1) * (f.get('LENGTH') ?? 1)
    return bookingOf(t, f.the('GUEST'), isLiveNow).status === 'in' ? longer(t, f.the('GUEST'), n) : arriveIn(t, f.the('GUEST'), n)
  }),

  // ---- both
  order(`
    (${MOVE}|rebook|reschedule) GUEST (to|for) STAY ${IN} ${BILL}
    (${MOVE}|rebook|reschedule) (OWNER (dates|${BOOKING})|(dates|${BOOKING}) (of|for) GUEST) (to|for) STAY ${IN} ${BILL}
    GUEST (comes|is coming|stays|is staying|will come|will stay|arrives) STAY [instead] ${IN}
    set (OWNER dates|dates (of|for) GUEST) to STAY ${IN}
  `, (f, t) => {
    const s = goodSpan(t, f.the('STAY'))
    // One day alone is about arriving or leaving, and other shapes say which.
    if (s.to === null) return null
    const b = bookingOf(t, whose(f), isLiveNow)
    // "Until Sunday" said about somebody who is here already begins today.
    return setDates(t, b, { from: b.status === 'in' && s.from === t.look.today ? undefined : s.from, to: s.to, ...also(f, t) })
  }),
]

// Arriving and leaving: the key, guests who wait, mistakes at the desk, and bookings that do not happen.
import type { Day } from '@/core/days'
import { step, type Step } from '@/core/jobs'
import { leaving } from '@/core/jobs/guests'
import { sentences } from '@/core/jobs/kit'
import type { Booking } from '@/core/types'
import { count, list } from '@/core/words'
import type { Reply } from '../types'
import { daysOf } from './ask-people'
import type { Fit } from './grammar'
import { about, adding, already, bookingOf, bookingRow, isHere, isLiveNow, noted, now, orWho, plan, refusal, roomIn, say, showing, stop, unique } from './help'
import { WANTS } from './moves'
import { BOOKING, HER, order, SHE, wish, type Rule } from './rule'
import { onlyRoom, saysNothing } from './slots'
import type { Talk, Who } from './talk'

/** Who is named, or whoever was spoken of last. null: "undo the check-out" can only mean the last one in the record. */
const whom = (t: Talk, f: Fit, fits: (b: Booking) => boolean): Who | null => {
  const last = t.look.booking(t.context.booking)
  return f.get('GUEST') ?? f.get('OWNER') ?? (last && fits(last) ? { kind: 'pronoun', said: 'them', from: 0, to: 0, full: true, bookings: [last] } : null)
}
const here = (t: Talk) => (b: Booking) => b.status === 'booked' && b.from <= t.look.today
const expected = (t: Talk) => [...t.look.missed(), ...t.look.arriving()]

// ---- arriving
function checkIn(t: Talk, who: readonly Who[], f?: Fit): Reply {
  const l = t.look
  orWho(t, who, expected(t))
  const all = unique(who.map(w => bookingOf(t, w, here(t))))
  const [b] = all
  const more = showing(t, b!, 'stay')
  const place = f?.get('ROOM')
  const room = place && roomIn(t, place)
  // "Check in Hannah to 110": the room was chosen in the same breath.
  const give = room && all.length === 1 && l.roomOf(b!)?.id !== room.id ? [step('moveGuest', { booking: b!.id, room: room.id })] : []
  const r = plan(t, [...give, ...all.map(b => step('checkIn', { booking: b.id }))], more)
  if (r.steps || all.length > 1 || b!.status !== 'booked') return r
  const [open] = l.checklist(b!).filter(c => !c.ok && !c.soft)
  return open?.key === 'id' ? { ...r, say: `${r.say} Look at it, confirm it in the booking, and then check them in.` } : r
}
/** Somebody is at the desk and cannot go to their room yet. */
function waits(t: Talk, who: readonly Who[], on: boolean): Reply {
  orWho(t, who, expected(t).filter(b => (b.waitingSince === null) === on))
  const all = unique(who.map(w => bookingOf(t, w, b => (on ? here(t)(b) : b.waitingSince !== null))))
  const [b] = all
  const more = showing(t, b!, 'stay')
  if (!on && all.every(x => x.waitingSince === null)) return already(`${list(all.map(x => t.look.person(x)))} ${all.length === 1 ? 'is' : 'are'} not marked as waiting.`, more)
  return plan(t, all.map(x => step('waits', { booking: x.id, on })), more)
}

// ---- mistakes
/** The record can take it back completely, as long as it is one of the last changes. */
const inRecord = (t: Talk, f: Fit, b: Booking, job: Step['job']) => f.said(t, 'undo', 'revert', 'reverse', 'back') && t.entries.some(e => e.undo === 'yes' && e.jobs.includes(job) && e.lines.some(line => line.includes(t.look.name(b))))
function notHere(f: Fit, t: Talk): Reply | null {
  const who = whom(t, f, isHere)
  if (!who) return null
  const b = bookingOf(t, who, isHere)
  if (inRecord(t, f, b, 'checkIn')) return null
  return plan(t, [step('notHere', { booking: b.id })], showing(t, b, 'stay'))
}
/** Bookings that are over, but not so long that nobody would bring them back. */
const over = (t: Talk) => (b: Booking) => !isLiveNow(b) && b.to >= t.look.today - 1
const wasOut = (t: Talk) => (b: Booking) => b.status === 'out' && over(t)(b)
function bringBack(t: Talk, f: Fit, fits = over(t)): Reply | null {
  const who = whom(t, f, fits)
  // "Reopen 122" is about the room.
  if (!who || onlyRoom(t, who)) return null
  const b = bookingOf(t, who, fits)
  // "Bring Elena back" is about her last move.
  if (isLiveNow(b)) return null
  if (inRecord(t, f, b, b.status === 'out' ? 'checkOut' : b.status === 'noshow' ? 'noShow' : 'cancel')) return null
  const place = f.get('ROOM')
  const day = f.get('DAY')
  if (day?.wrong) return stop(day.wrong)
  const room = place ? roomIn(t, place).id : f.said(t, 'without') ? null : undefined
  return plan(t, [step('bringBack', { booking: b.id, ...(room !== undefined && { room }), ...(day && { from: day.day }) })], showing(t, b, 'stay'))
}
/** "Nora is still here" */
function stillHere(f: Fit, t: Talk): Reply | null {
  const l = t.look
  const b = bookingOf(t, f.the('GUEST'), b => isHere(b) || wasOut(t)(b))
  if (b.status !== 'in') return b.status === 'out' ? bringBack(t, f, wasOut(t)) : null
  const more = showing(t, b, 'stay')
  if (b.to > l.today) return say(`Yes, until ${l.day(b.to)}.`, more)
  return say(`${l.person(b)} ${b.to < l.today ? `should have left on ${l.day(b.to)}` : 'leaves today'}.`, { choose: [{ text: 'One more night', ask: `booking ${b.ref} stays until ${l.day(l.today + 1)}` }, { text: 'Check out', ask: `check out booking ${b.ref}` }], ...more })
}

// ---- leaving
/** What happens to nights that are paid for and not used. */
const NIGHTS = '((unused|other|remaining|missed|last) (nights|night)|nights that are left)'
const NOT_USED = `(it|that|them|that night|this night|those nights|the rest|rest|${NIGHTS}|nights ${SHE} (does|do) not (stay|use))`
export const OFF = `(without [paying [for]] ${NIGHTS}|[(and|but)] (take off|remove|refund|deduct|cancel) ${NIGHTS}|(and|but) (do|does|should|shall|will|must) not (pay|charge|want to pay|have to pay|be charged) [${HER}] [for] ${NOT_USED}|(and|but) not (pay|be charged) [for] ${NOT_USED}|without (paying|charging [${HER}]) [for] ${NOT_USED}|[(and|but)] ${SHE} (does|do|should|will|must) not (pay|want to pay|have to pay) [for] ${NOT_USED}|(and|but) [${SHE}] (only pays|only pay|pays only|pay only) [for] nights ${SHE} (stayed|slept here|slept|was here|were here|used)|(and|but) bill gets smaller)`
export const KEEP = `([(and|but)] bill (stays|is) (same|as it is)|[(and|but)] (keep|leave) bill [same|unchanged|as it is]|((and|but) [${SHE}]|${SHE}) [still] (pays|pay|has to pay|have to pay) [for] (everything|all nights|all of it|it anyway|them anyway|whole stay|full price|full amount|${NIGHTS})|(and|but) (keep|charge) ${NIGHTS} [on bill]|(and|but) charge [${HER}] [for] (everything|all nights|${NIGHTS})|without refund|no refund)`
/** off: the bill gets smaller. keep: they pay for all of it. undefined: nobody said. */
export function unusedNights(f: Fit, t: Talk): 'off' | 'keep' | undefined {
  const words = f.around(t).replace(/ (the|a|an|any) /g, ' ')
  const all = / (without|no) refund | bill (stays|is) (same|as it is) | (keep|leave) bill | (still )?(pays?|to pay|keep|charge)( her| him| them)?( for)? (everything|all|whole|full|unused|other|remaining|missed|last|nights that|(it|them) anyway) /
  if (all.test(words) && !/ not /.test(words)) return 'keep'
  if (/ (not|without|only|smaller|take off|remove|refund|deduct|cancel) /.test(words)) return 'off'
  // Something was said about the bill, and it is not clear what.
  if (/ (pays?|paying|bill|refund|charge|charging) /.test(words)) t.guessed = true
  return undefined
}
/** "The company pays": a reason to let somebody go with an open bill. */
const PAYERS = ['company', 'firm', 'agency', 'employer', 'office', 'boss', 'agent', 'family', 'husband', 'wife', 'father', 'mother', 'parents', 'friend', 'insurance']
const OWN = ['the', 'a', 'his', 'her', 'their', 'travel']
const PAYER = `[(his|her|their)] [travel] (${PAYERS.join('|')})`
const SOMEBODY_PAYS = `[(because|since|as)] (${PAYER} (pays|pay|will pay|is paying|are paying) [(it|bill|for it|rest|later)]|(bill|rest|invoice|everything) goes to ${PAYER})`
const PAYS_LATER = `(([${SHE}] [will|can|wants to] (pay|pays) [(bill|rest|it|for it)]|(bill|charge|invoice) (him|her|them)|[send] [(him|her|them)] (invoice|bill)) (later|next week|next month|[on] DAY)|[send] (invoice|bill) (follows|to follow))`
const PAID_BY = '[in|by|with|via|on] (cash|card|credit card|bank transfer|transfer)'
const nothingLeft = (t: Talk, all: readonly Booking[]) => `${list(all.map(b => t.look.person(b)))} ${all.length === 1 ? 'has' : 'have'} nothing left to pay.`
export function checkOut(t: Talk, who: readonly Who[], { unsure = false, unused, owes }: { unsure?: boolean; unused?: 'off' | 'keep'; owes?: string } = {}): Reply {
  orWho(t, who, t.look.leaving())
  const all = unique(who.map(w => bookingOf(t, w, isHere)))
  const more = { ...now(t, all[0]), show: { booking: all[0]!.id, part: 'bill' as const }, ...(unsure && { unsure }) }
  const steps = (why?: string) => all.map(b => step('checkOut', { booking: b.id, ...(unused && { unused }), ...(why !== undefined && { owes: why }) }))
  if (owes === undefined) return plan(t, steps(), more)
  // Somebody who owes nothing needs no reason for not paying. But then the person thought of something else.
  if (all.every(b => t.look.bill(b).due <= 0)) return adding(plan(t, steps(), more), nothingLeft(t, all), { unsure: true })
  return plan(t, refusal(t, steps(owes)) ? steps() : steps(owes), more)
}
/** Everybody who has to leave today and owes nothing. The others are named. */
function everyoneOut(t: Talk, words: string): Reply {
  const l = t.look
  const leaving = l.leaving()
  if (!leaving.length) return say('Nobody has to leave today.')
  const owing = leaving.filter(b => l.bill(b).due > 0)
  const debts = owing.length ? `${list(owing.slice(0, 4).map(b => l.person(b)))}${owing.length > 4 ? ` and ${owing.length - 4} more` : ''} still ${owing.length === 1 ? 'has' : 'have'} to pay.` : ''
  const paid = leaving.filter(b => !owing.includes(b)).slice(0, 40)
  if (!paid.length) return say(debts, { rows: owing.slice(0, 8).map(b => bookingRow(t, b, `${about(t, b)}, ${l.money(l.bill(b).due)}`)) })
  return plan(t, paid.map(b => step('checkOut', { booking: b.id })), { say: `${words} ${debts}`.trim(), show: { rooms: paid.flatMap(b => l.roomOf(b)?.id ?? []) } })
}

/** Everybody who is here leaves now, everything that is booked is cancelled, or both. A person always says yes first, and one press takes all of it back. */
function emptied(t: Talk, f: Fit, what: { here?: boolean; coming?: { from: Day; to: Day; words: string } | 'all' }): Reply {
  const l = t.look
  const off = f.said(t, 'off')
  const inside = what.here ? l.h.by('bookings', 'status', 'in') : []
  const days = what.coming === 'all' ? null : what.coming
  const booked = what.coming ? l.h.by('bookings', 'status', 'booked').filter(b => !days || (b.from >= days.from && b.from < days.to)) : []
  if (!inside.length && !booked.length) return say(what.coming ? `Nothing is booked${days ? ` ${days.words}` : ''}.` : 'Nobody is here now.', { looked: ['Bookings'] })
  if (booked.length > 1500) return say('That is too much at once. Say from which day to which day.')
  const debts = inside.map(b => leaving(l, b, off ? 'off' : 'keep').due)
  const owed = debts.filter(d => d > 0)
  const words = sentences(
    inside.length ? `${count(inside.reduce((n, b) => n + b.people, 0), 'person', 'people')} leave ${count(inside.length, 'room')} now.` : '',
    booked.length ? `${count(booked.length, 'booking')}${days ? ` that ${booked.length === 1 ? 'begins' : 'begin'} ${days.words}` : ''} ${booked.length === 1 ? 'is' : 'are'} cancelled. What was paid is kept.` : '',
    owed.length ? `${count(owed.length, 'guest')} still ${owed.length === 1 ? 'owes' : 'owe'} ${l.money(owed.reduce((n, d) => n + d, 0))}, and that stays open.` : '',
    !off && inside.some(b => b.to > l.leaveDay) ? 'Nights they do not use stay on their bills.' : '',
  )
  return plan(t, [
    ...inside.map((b, i) => step('checkOut', { booking: b.id, ...(off && { unused: 'off' as const }), ...(debts[i]! > 0 && { owes: 'The hotel was emptied' }) })),
    ...booked.map(b => step('cancel', { booking: b.id })),
  ], { say: words, unsure: true, show: { rooms: inside.flatMap(b => l.roomOf(b)?.id ?? []) } })
}
const EVERYBODY = '(everyone|everybody|all guests|all people|all of guests|guests)'

// ---- bookings that do not happen
const FEE = `(with (AMOUNT|PERCENT) fee|(with|for) fee of (AMOUNT|PERCENT|(one|first) night|half)|(and|but|) (keep|charge|retain|take) [${HER}] [for] (AMOUNT|PERCENT|(one|first) night|half|everything|full price|full amount|all nights) [as fee]|(and|but|) [${SHE}] (pays|pay|has to pay|have to pay) (AMOUNT|PERCENT|(one|first) night|half))`
const FREE = `(without (fee|costs|charge|charging [${HER}] [anything])|for free|free of charge|(and|but|) no fee|(and|but) (charge|keep) [${HER}] nothing|(and|but) do not charge [${HER}] [(anything|for it)]|(and|but|) [${SHE}] (pays|pay) nothing)`
const ALL = '(everything|all of it|all|full amount|money|deposit)'
const REFUND = `(and|but|) (refund|give back|pay back) [${HER}] ${ALL}|(and|but|) (give|pay) [${HER}] ${ALL} back`
/** What the guest still pays, or gets back. */
const COSTS = `[${FEE}|${FREE}|${REFUND}]`
/** What the guest pays in the end. undefined: nobody said, so what was paid is kept. */
function feeOf(t: Talk, f: Fit, b: Booking): number | undefined {
  const { charged } = t.look.bill(b)
  const amount = f.get('AMOUNT')
  const share = f.get('PERCENT')
  if (amount) return amount.wrong ? stop(amount.wrong) : amount.cents
  if (share) return share.wrong ? stop(share.wrong) : Math.round((charged * share.percent) / 100)
  if (f.said(t, 'free', 'nothing', 'without', 'no fee', 'do not charge', 'refund', 'back')) return 0
  if (f.said(t, 'half')) return Math.round(charged / 2)
  // "Keep everything" is what was paid. "Charge everything" is the whole price.
  if (f.said(t, 'everything', 'full', 'nights')) return f.said(t, 'keep', 'retain') ? undefined : charged
  return f.said(t, 'night') ? t.look.firstNight(b) : undefined
}
/** These bookings do not happen. If somebody said so, the money goes back at once. */
const without = (t: Talk, f: Fit, all: readonly Booking[], job: 'cancel' | 'noShow') => plan(t, all.flatMap(b => {
  const paid = f.said(t, 'refund', 'back') ? t.look.bill(b).paid : 0
  const fee = feeOf(t, f, b)
  return [step(job, { booking: b.id, ...(fee !== undefined && { fee }) }), ...(paid > 0 ? [step('refund', { booking: b.id, cents: paid, why: job === 'cancel' ? 'Cancelled booking' : 'Did not come' })] : [])]
}), showing(t, all[0]!))
function cancel(t: Talk, who: readonly Who[], f: Fit): Reply {
  const l = t.look
  const all = unique(who.map(w => bookingOf(t, w, b => b.status === 'booked')))
  const r = without(t, f, all, 'cancel')
  // Whoever lives here already is leaving, not cancelling.
  const inside = r.steps ? undefined : all.find(isHere)
  return inside ? { ...r, choose: [{ text: `Check out ${l.person(inside)}`, ask: `check out booking ${inside.ref}` }, ...(r.choose ?? [])] } : r
}
function noShow(t: Talk, who: readonly Who[], f: Fit): Reply {
  orWho(t, who, expected(t))
  return without(t, f, unique(who.map(w => bookingOf(t, w, here(t)))), 'noShow')
}

const EARLY = '[(early|too early|earlier|(day|one day|night|one night|LENGTH) (early|too early|earlier)|already|late)]'
const WHERE = '[(in|at|by) (lobby|reception|desk|front desk|bar|hall|entrance)] [for ([(her|his|their)] (room|key|keys)|ROOM)]'
export const arrivalRules: Rule[] = [
  order(`
    GUESTS (is|are) [already|still] (waiting|here and waits|here and wait|here and waiting|here and is waiting|here and has to wait|here and have to wait) ${WHERE}
    GUESTS (arrived|has arrived|have arrived|came) and (waits|is waiting|are waiting|has to wait|have to wait|wait) ${WHERE}
    GUESTS (waits|wait) ${WHERE}
    let GUESTS wait ${WHERE}
    (mark|set|put) GUESTS as waiting
  `, (f, t) => waits(t, f.the('GUESTS'), true)),
  wish(`GUESTS waiting ${WHERE}`, (f, t) => waits(t, f.the('GUESTS'), true)),
  order(`
    GUESTS (is|are) (not|no longer) waiting [anymore|any more|any longer]
    GUESTS (stopped waiting|does not wait any more|does not wait anymore|went away again|will come back later|comes back later|is coming back later|went for walk)
    (mark|set|put) GUESTS as not waiting
  `, (f, t) => waits(t, f.the('GUESTS'), false)),
  order(`
    check in GUESTS
    check GUESTS in
    check in GUEST (to|into|in) ROOM
    check GUEST (in|in to|into) ROOM
    (mark|set) GUESTS as (arrived|here|checked in)
  `, (f, t) => checkIn(t, f.get('GUESTS') ?? [f.the('GUEST')], f)),
  wish(`
    GUESTS ${WANTS} to check in [now|already|today|early|earlier]
    early (check in|arrival) (for|of) GUESTS
    GUESTS (here|there|arrived already) [now|already]
    GUESTS (checks in|check in|arrives|arrive|comes in|come in) [now]
    GUESTS (comes|come|is coming|are coming) now
    GUESTS (is|are) [too|very] early
    (someone|somebody|man|woman|lady|guest|couple|family) (called|named) GUESTS (is|are) [already] (here|at desk|at front desk|at reception|in lobby|standing here)
  `, (f, t) => checkIn(t, f.the('GUESTS'))),
  // "Mei wants her room now." Whoever has the key already wants something else.
  wish('GUEST (wants|want|needs|need|would like) (her|his|their) room [now|right now|at once|immediately|already|early|earlier]', (f, t) => {
    const b = bookingOf(t, f.the('GUEST'), here(t))
    return b.status === 'in' ? already(`${t.look.person(b)} is already in ${t.look.roomOf(b)?.number}.`, showing(t, b)) : checkIn(t, [f.the('GUEST')])
  }),
  // Without her there is nothing to decide here, only when she comes instead.
  wish(`
    GUEST (can|does|will) not (come|arrive|make it) today [anymore|any more|after all]
    GUEST (is|are) not (coming|arriving) today [anymore|any more|after all]
  `, (f, t) => {
    const b = bookingOf(t, f.the('GUEST'), here(t))
    const l = t.look
    if (b.status !== 'booked' || b.from > l.today) return null
    return say(`Does ${l.person(b)} come on another day?`, { choose: [{ text: 'They come tomorrow', sub: l.day(l.today + 1), ask: `booking ${b.ref} arrives on ${l.day(l.today + 1)} instead` }, { text: 'They do not come at all', sub: 'Cancels the booking', ask: `cancel booking ${b.ref}` }], ...showing(t, b, 'stay') })
  }),
  // Whoever has a room already only gets another key.
  order(`
    (give|hand) GUESTS [(his|her|their)] [room] (key|keys)
    (give|hand) (key|keys) to GUESTS
  `, (f, t) => (f.the('GUESTS').some(w => bookingOf(t, w, here(t)).status === 'in') ? null : checkIn(t, f.the('GUESTS'), f))),
  order(`
    GUESTS (is|are) [already] (here|there|checked in|checking in|at desk|at front desk|at reception|in lobby|standing here|at door)
    GUESTS (has|have) [already|finally] (arrived|checked in|come|shown up) ${EARLY}
    GUESTS [already|finally] (arrived|checked in|showed up|came) ${EARLY}
    GUESTS (is|are) here (after all|${EARLY})
  `, (f, t) => {
    const who = f.the('GUESTS')
    // "Elena is here" says nothing new when she already has her key.
    const known = who.length === 1 && who[0]!.bookings.length ? bookingOf(t, who[0]!, here(t)) : null
    if (known?.status === 'in') return already(`${t.look.person(known)} is already checked in, in ${t.look.roomOf(known)?.number}.`, showing(t, known))
    return checkIn(t, who)
  }),

  // ---- mistakes
  order(`
    (take back|undo|reverse|revert) (OWNER check in|check in (of|for) GUEST|check in)
    take (OWNER check in|check in of GUEST|check in) back
    (i|we) checked in GUEST (by mistake|by accident|accidentally|too early)
    (i|we) checked GUEST in (by mistake|by accident|accidentally|too early)
    GUEST (was|were|is|are|got) checked in (by mistake|by accident|accidentally|wrongly|too early)
    check in of GUEST (is|was) (mistake|wrong)
    OWNER check in (is|was) (mistake|wrong)
    GUEST (was|were) (never|not) (here|there) [and] [take [(his|her|their)] check in back]
    GUEST never (came|arrived|showed up) [and] (take [(his|her|their)] check in back|take back [(his|her|their)] check in)
    GUEST never (had|got) (room|key)
  `, notHere),
  wish(`
    GUEST (is|are) not here [yet|after all]
    GUEST (is|are) not checked in [yet]
  `, (f, t) => {
    const b = bookingOf(t, f.the('GUEST'), isHere)
    return b.status === 'in' ? notHere(f, t) : already(`${t.look.person(b)} is not checked in.`, showing(t, b))
  }),
  order(`
    (bring back|restore|reactivate|reinstate|revive|uncancel|recover|reopen) (GUEST|OWNER ${BOOKING}|${BOOKING} of GUEST) [(in|into|to) ROOM|without room] [from DAY]
    bring (GUEST|OWNER ${BOOKING}|${BOOKING} of GUEST) back [(in|into|to) ROOM|without room] [from DAY]
    (take back|undo|reverse|revert) (OWNER (cancellation|no show)|(cancellation|no show) (of|for) GUEST) [(in|into|to) ROOM]
    GUEST (comes|is coming|will come|wants to come|would like to come|can come) after all [(in|into|to) ROOM] [from DAY]
    GUEST (did not cancel|has not cancelled|has not canceled) [after all]
  `, (f, t) => bringBack(t, f)),
  order(`
    (take back|undo|reverse|revert) (OWNER check out|check out (of|for) GUEST|check out)
    take (OWNER check out|check out of GUEST|check out) back
    (i|we) checked out GUEST (by mistake|by accident|accidentally|too early)
    (i|we) checked GUEST out (by mistake|by accident|accidentally|too early)
    GUEST (was|were|is|are|got) checked out (by mistake|by accident|accidentally|wrongly|too early)
    check out of GUEST (is|was) (mistake|wrong)
    OWNER check out (is|was) (mistake|wrong)
  `, (f, t) => bringBack(t, f, wasOut(t))),
  wish(`
    GUEST (is|are) still (here|there|in house|in room|in ROOM)
    GUEST (has|have) not (left|checked out|gone) [yet]
    GUEST did not (leave|check out)
  `, stillHere),

  // ---- leaving
  order(`
    check out GUESTS
    check GUESTS out
    (mark|set) GUESTS as (left|gone|checked out|departed)
    GUESTS (has|have) [already] (left|gone|checked out|departed|moved out)
    GUESTS [already] (left|checked out|departed)
    GUESTS (is|are) [already] (gone|checked out)
    GUESTS (left|has left|have left|is gone|are gone) without (checking out|saying goodbye|saying anything)
  `, (f, t) => checkOut(t, f.the('GUESTS'))),
  wish('GUESTS [has|have] [already] (left|returned|gave back|handed in|dropped off|brought back|left behind) [her|his|their] [room] (key|keys) [here|with me|with us|at desk|at reception|at front desk|in room]', (f, t) => checkOut(t, f.the('GUESTS'))),
  wish(`
    GUEST ${WANTS} to pay [bill] and (leave|go|check out)
    GUEST (pays|is paying) [bill] and (leaves|goes|checks out)
  `, (f, t) => {
    const b = bookingOf(t, f.the('GUEST'), isHere)
    const { due } = t.look.bill(b)
    if (due <= 0 || !isHere(b)) return checkOut(t, [f.the('GUEST')])
    return say(`${t.look.person(b)} still has to pay ${t.look.money(due)}. How do they pay?`, { choose: [['By card', 'card'], ['In cash', 'cash'], ['By bank transfer', 'bank transfer']].map(([text, how]) => ({ text: text!, sub: 'And check out', ask: `check out booking ${b.ref} and they pay by ${how}` })), ...showing(t, b, 'bill') })
  }),
  order(`
    check out GUEST [early|today] (${OFF}|${KEEP})
    check GUEST out [early|today] (${OFF}|${KEEP})
    GUEST (left|has left|is gone|leaves|is leaving) (early|today) (${OFF}|${KEEP})
  `, (f, t) => checkOut(t, [f.the('GUEST')], { unused: unusedNights(f, t) })),
  order(`
    check out GUEST without (paying|payment) [bill] [(because|since|as) TEXT]
    check GUEST out without (paying|payment) [bill] [(because|since|as) TEXT]
    check out GUEST (although|even though|even if) ${SHE} (has|have|did) not (paid|pay) [(because|since|as) TEXT]
    let GUEST (go|leave) without paying [bill] [(because|since|as) TEXT]
    GUEST (left|has left|is gone|leaves|is leaving) [early|today|now] without paying [bill] [(because|since|as) TEXT]
    check out GUEST [without paying] ${SOMEBODY_PAYS}
    check GUEST out [without paying] ${SOMEBODY_PAYS}
    GUEST (left|has left|is gone|leaves|is leaving) [early|today|now] [without paying [bill]] ${SOMEBODY_PAYS}
    let GUEST (go|leave) [without paying [bill]] ${SOMEBODY_PAYS}
  `, (f, t) => {
    // "His company pays", "the bill goes to his company": in their own words.
    const at = (...words: string[]) => t.words.findIndex((x, i) => i >= f.where('GUEST')!.to && words.includes(x.w))
    const says = at('goes') > 0 ? at('goes') - 1 : at(...PAYERS)
    const why = !saysNothing(t, f.where('TEXT')) ? f.the('TEXT') : (says < 0 ? undefined : noted(t.raw(OWN.includes(t.words[says - 1]!.w) ? says - 1 : says, f.to)))
    const r = checkOut(t, [f.the('GUEST')], { owes: why ?? 'No reason was given' })
    return why || r.say ? r : adding(r, 'It would help to say why.')
  }),
  order(`
    check out GUEST [and|but] ${PAYS_LATER}
    check GUEST out [and|but] ${PAYS_LATER}
    GUEST (left|has left|is gone|leaves|is leaving) [today|now] [and|but] ${PAYS_LATER}
  `, (f, t) => {
    const says = t.words.findIndex((x, i) => i >= f.where('GUEST')!.to && ['she', 'he', 'they', 'will', 'can', 'wants', 'pay', 'pays', 'bill', 'charge', 'invoice', 'send'].includes(x.w))
    return checkOut(t, [f.the('GUEST')], { owes: noted(t.raw(says, f.to)) })
  }),
  order(`
    check out GUEST [and] ${SHE} [has|have] (paid|settled) [everything|bill|rest|all] [${PAID_BY}]
    check out GUEST [and] ${SHE} (pays|is paying|pay|are paying) ${PAID_BY}
    GUEST [has|have] paid [everything|bill|rest|all] [${PAID_BY}] and (left|leaves|has left|is leaving|checks out|is gone)
  `, (f, t) => {
    const b = bookingOf(t, f.the('GUEST'), isHere)
    const { due } = t.look.bill(b)
    const how = f.said(t, 'cash') ? 'cash' : f.said(t, 'transfer') ? 'bank' : 'card'
    if (due > 0 && !f.said(t, 'cash', 'card', 'transfer')) t.guessed = true
    if (due <= 0 && !f.said(t, 'paid', 'settled')) return adding(checkOut(t, [f.the('GUEST')]), nothingLeft(t, [b]), { unsure: true })
    return plan(t, [...(due > 0 ? [step('pay', { booking: b.id, cents: due, how })] : []), step('checkOut', { booking: b.id })], showing(t, b, 'bill'))
  }),
  wish(`
    (remove|clear out|send away|kick out|throw out|send home|get) ${EVERYBODY} (out of|from) (hotel|house|all rooms|every room) [now|today]
    (remove|clear out|send home|kick out|throw out) ${EVERYBODY} [now|today]
    (empty|clear|clear out|evacuate) (hotel|house|whole hotel|entire hotel|all rooms|every room) [now|today] [and take [unused] nights off [bills|their bills]]
    check out (everyone|everybody|all (guests|people)) (who (is|are) (here|in hotel|in house)|in hotel|in house|also those who stay longer|even those who stay longer)
    check out whole (hotel|house)
  `, (f, t) => {
    const r = emptied(t, f, { here: true })
    return r.steps && !f.said(t, 'off') ? { ...r, choose: [{ text: 'Take the unused nights off their bills', ask: 'empty the hotel and take the unused nights off their bills' }] } : r
  }),
  wish('(remove|delete|clear) (everything|all data|all of it|all guests and bookings) (from|in|out of) (hotel|house)', (f, t) =>
    f.said(t, 'guests') ? emptied(t, f, { here: true, coming: 'all' }) : say('What should go? The rooms, the prices and the bills of the past stay in any case.', { choose: [
      { text: 'Everybody who is here now', ask: 'empty the hotel' }, { text: 'All bookings still to come', ask: 'cancel all bookings' }, { text: 'Both', ask: 'remove all guests and bookings from the hotel' },
    ] })),
  order('(cancel|remove|delete) all [coming|future] (bookings|reservations|arrivals) [(for|of|on|from)] [(DAY|STAY)]', (f, t) => {
    const [day, stay] = [f.get('DAY'), f.get('STAY')]
    return { ...emptied(t, f, { coming: day || stay ? daysOf(t, day, stay) : 'all' }), unsure: true }
  }),
  wish(`
    check out (everyone|everybody|all (guests|people|departures)) [who (leaves|leave|is leaving|are leaving|checks out|check out) today] [[and] [who] (has|have) paid]
    check out all (departures|departing guests|leaving guests) [today]
    (everyone|everybody) who (leaves|is leaving) today (is gone|has left|left)
  `, (f, t) => everyoneOut(t, f.said(t, 'today') ? '' : 'Only the guests who leave today.')),
  order('GUESTS (is|are) (leaving|checking out)', (f, t) => checkOut(t, f.the('GUESTS'), { unsure: !/\bnow\b/i.test(t.raw(f.from, f.to)) })),
  wish(`
    GUESTS ${WANTS} to (leave|check out)
    GUESTS (gone|out)
    GUESTS (leaves|leave|goes|go|checks out|check out|departs|depart) [now]
  `, (f, t) => checkOut(t, f.the('GUESTS'))),

  // ---- bookings that do not happen
  order(`
    (cancel|scrap) GUESTS ${COSTS}
    (cancel|scrap|delete|remove) OWNER ${BOOKING} ${COSTS}
    (cancel|scrap|delete|remove) ${BOOKING} (of|for|from) GUESTS ${COSTS}
    GUESTS (is|are) cancelling [(her|his|their) ${BOOKING}] ${COSTS}
    GUESTS (cancelled|canceled|cancels) [(her|his|their) ${BOOKING}] ${COSTS}
    GUESTS (has|have) (cancelled|canceled) [(her|his|their) ${BOOKING}] ${COSTS}
    GUESTS (wants|want|would like) to cancel [(her|his|their) ${BOOKING}] ${COSTS}
    GUESTS (called|phoned|wrote|emailed) (to cancel|and cancelled|and canceled)
  `, (f, t) => cancel(t, f.get('GUESTS') ?? [f.the('OWNER')], f)),
  wish(`
    GUESTS (is|are) not coming [anymore|any more|after all] ${COSTS}
    GUESTS (will|can|does|do) not come [anymore|any more|after all] ${COSTS}
    GUESTS (does|do) not (want|need) [(his|her|their)] (room|${BOOKING}) [anymore|any more|after all] ${COSTS}
    GUESTS no longer (wants|want|needs|need) [(his|her|their)] (room|${BOOKING}) ${COSTS}
  `, (f, t) => cancel(t, f.the('GUESTS'), f)),
  // "cancel 4629": a number that is no room can only be a booking.
  wish('(cancel|scrap|check in|check out) NUMBER', (f, t) => {
    const ref = f.the('NUMBER')
    const b = t.look.bookingNumbered(ref)
    if (!b) return say(`There is no booking ${ref} here, and no room ${ref}.`)
    const { from, to } = f.where('NUMBER')!
    const who: Who[] = [{ kind: 'booking', said: `${ref}`, from, to, bookings: [b], full: true }]
    return f.said(t, 'in') ? checkIn(t, who) : f.said(t, 'out') ? checkOut(t, who) : cancel(t, who, f)
  }),
  order(`
    GUESTS (did not|never) (come|arrive|show up|show|turn up|appear|check in) ${COSTS}
    GUESTS never (came|arrived|showed up|showed|turned up|appeared|checked in) ${COSTS}
    GUESTS (has|have) not (come|arrived|shown up|turned up|checked in) ${COSTS}
    (mark|set) GUESTS as (no show|did not come|not arrived|not come|no shows) ${COSTS}
    GUESTS (is|are|was|were) no (show|shows) ${COSTS}
    no show [for|of] GUESTS ${COSTS}
    GUESTS no show
  `, (f, t) => noShow(t, f.the('GUESTS'), f)),
]

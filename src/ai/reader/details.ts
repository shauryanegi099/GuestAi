// Details of a booking and of its guest: how many people, when they arrive, how to reach them, and notes.
import { step, type Step } from '@/core/jobs'
import { sayTime, type Day, type Minutes } from '@/core/days'
import type { Booking } from '@/core/types'
import { homeName } from '@/core/places'
import { count, list, people as sayPeople, sameName, upperFirst } from '@/core/words'
import type { Reply } from '../types'
import type { Fit } from './grammar'
import { goodDay } from './dates'
import { already, bookingOf, first, isLiveNow, nameCase, now, plan, say, showing, stop, unique, whose, withText } from './help'
import { unquoted } from './letters'
import { WANTS } from './moves'
import { slip } from './names'
import { BOOKING, order, wish, type Rule } from './rule'
import { catchers, holdsOrder, isStrange, onlyRoom, saysNothing } from './slots'
import type { Talk, Who } from './talk'
import type { Clock } from './when'

/** "5" is the afternoon, "7" could be both. */
function arrivalTime(t: Talk, f: Fit, clock: Clock, day: Day): Minutes {
  const l = t.look
  const at = clock.at < l.hotel.dayStarts ? clock.at + 1440 : clock.at
  if (clock.sure) return at
  const evening = clock.at + 720
  if (clock.at < 7 * 60 || (day <= l.today && clock.at < l.time)) return evening
  const c = f.where('TIME')!
  return stop('In the morning or in the evening?', { choose: [clock.at, evening].map(m => ({ text: sayTime(m), ask: t.swap(c.from, c.to, sayTime(m)) })) })
}
const setTime = (f: Fit, t: Talk): Reply => {
  const l = t.look
  const b = bookingOf(t, whose(f), b => b.status === 'booked')
  if (b.status === 'in') return say(`${l.person(b)} is already here.`, showing(t, b))
  const day = f.get('DAY')
  const eta = arrivalTime(t, f, f.the('TIME'), day?.day ?? b.from)
  if (day && goodDay(day) !== b.from) return say(`${l.person(b)} arrives on ${l.day(b.from)}, not on ${l.day(day.day)}.`, { choose: [{ text: `Change the arrival to ${l.day(day.day)}`, sub: `About ${sayTime(eta)}`, ask: `booking ${b.ref} arrives on ${l.day(day.day)} instead and booking ${b.ref} arrives at ${sayTime(eta)}` }], ...now(t, b) })
  if (b.eta === eta) return already(`${l.person(b)} is already expected at ${sayTime(eta)}.`, { ...now(t, b) })
  return plan(t, [step('editBooking', { booking: b.id, eta })], showing(t, b, 'stay'))
}
/** "Priya arrives late": how late, nobody said. */
const howLate = (f: Fit, t: Talk): Reply | null => {
  const l = t.look
  const b = bookingOf(t, whose(f), b => b.status === 'booked')
  if (b.status !== 'booked') return null
  const since = Math.max(b.eta ?? l.hotel.checkInFrom, b.from === l.today ? l.time : 0)
  const times = [18, 20, 22, 24].map(hour => hour * 60).filter(m => m > since).slice(0, 3)
  return say(b.eta === null ? 'At about what time?' : `At about what time? So far it is ${sayTime(b.eta)}.`, { choose: times.map(m => ({ text: sayTime(m), ask: `booking ${b.ref} arrives at ${sayTime(m)}` })), ...showing(t, b, 'stay') })
}
const setPeople = (t: Talk, who: Who, people: (b: Booking) => number, unsure = false): Reply => {
  const b = bookingOf(t, who, isLiveNow)
  const more = showing(t, b, 'stay')
  if (people(b) === b.people) return already(`${t.look.person(b)} is already booked for ${count(b.people, 'person', 'people')}.`, more)
  return plan(t, [step('editBooking', { booking: b.id, people: people(b) })], { ...more, ...(unsure && { unsure }) })
}
/** "Priya comes with 2 children": whether they are in the booking already, only the person knows. */
function company(t: Talk, f: Fit): Reply {
  const l = t.look
  const b = bookingOf(t, whose(f), isLiveNow)
  const children = f.get('CHILDREN')
  const n = f.get('PEOPLE') ?? children ?? 1
  if (!children && n === b.people - 1) return already(`${l.person(b)} is already booked for ${sayPeople(b.people)}.`, now(t, b))
  const all = [...new Set([n, 1 + n, b.people + n])].filter(m => m > 1 && m !== b.people)
  return say(`${l.person(b)} is booked for ${sayPeople(b.people)}. How many are they together?`, { choose: all.map(m => ({ text: sayPeople(m), ask: `change booking ${b.ref} to ${sayPeople(m)}` })), ...showing(t, b, 'stay') })
}
function setDetail(t: Talk, who: Who, detail: { name?: string; email?: string; phone?: string; home?: string }): Reply {
  const b = bookingOf(t, who)
  return plan(t, [step('editGuest', { guest: b.guestId, ...detail })], showing(t, b))
}
function rename(f: Fit, t: Talk): Reply | null {
  const who = whose(f)
  // "Rename 109 to G3" is about the room.
  if (onlyRoom(t, who) || /\d/.test(f.the('NAME'))) return null
  const old = t.look.name(bookingOf(t, who, isLiveNow)).split(/\s+/)
  const said = nameCase(f.the('NAME'))
  const c = f.where('NAME')!
  // "Nora is called to the desk" is hardly a new name.
  if (t.words.slice(c.from, c.to).some(w => !isStrange(w.w))) t.guessed = true
  // "Reed, not Reid": what comes after "not" should be the name that stands here now.
  const wrong = f.all('NAME')[1]
  if (wrong && ![old.join(' '), ...old].some(x => sameName(x, wrong))) t.guessed = true
  const last = f.said(t, 'last', 'family', 'surname')
  if (old.length < 2 || said.includes(' ') || (!last && !f.said(t, 'first') && f.said(t, 'full'))) return setDetail(t, who, { name: said })
  // Only one part was said. The other one stays, and somebody looks at it first.
  t.guessed ||= !last && !f.said(t, 'first')
  const swapLast = last || slip(said.toLowerCase(), old[old.length - 1]!.toLowerCase())
  return setDetail(t, who, { name: swapLast ? [...old.slice(0, -1), said].join(' ') : [said, ...old.slice(1)].join(' ') })
}

// ---- notes
const liveOf = (t: Talk, who: readonly Who[]) => unique(who.map(w => bookingOf(t, w, isLiveNow)))
const writeNote = (t: Talk, bookings: readonly Booking[], text: string): Reply => plan(t, bookings.map(b => step('note', { booking: b.id, text: upperFirst(unquoted(text)) })), showing(t, bookings[0]!, 'notes'))
const askNote = (t: Talk, bookings: readonly Booking[]): Reply =>
  withText(t, `What should the note for ${list(bookings.map(b => first(t, b)))} say?`, `note for ${bookings.map(b => `booking ${b.ref}`).join(' and ')}:`, typed => writeNote(t, bookings, typed.text), showing(t, bookings[0]!, 'notes'))
function addNote(t: Talk, f: Fit, who: readonly Who[], text = f.the('TEXT')): Reply {
  const bookings = liveOf(t, who)
  return saysNothing(t, f.where('TEXT')) ? askNote(t, bookings) : writeNote(t, bookings, text)
}
/** Whether the sentence says where the note begins: "note for Elena that …". */
const saysWhere = (t: Talk, f: Fit): boolean => ['that', 'saying', 'says', 'text'].includes(t.words[f.where('TEXT')!.from - 1]!.w)
const DOES = /^(is|has|needs|wants|likes|loves|hates|prefers|speaks|comes|arrives|leaves|stays|asks|asked|will|can)$/
/** "Note for Elena Garcia", when only an Elena Ruiz is here: hardly the beginning of the note. */
function goesOnWithName(t: Talk, who: Who, { from, to }: { from: number; to: number }): boolean {
  const words = t.words.slice(from, to)
  if (who.kind !== 'name' || who.full || !isStrange(words[0]!.w) || DOES.test(words[0]!.w)) return false
  return /^\p{Lu}/u.test(words[0]!.raw) || (words.length < 3 && words.every(x => isStrange(x.w))) || DOES.test(words[1]?.w ?? '')
}
/** "Note for Nora Elena is allergic": whose note it is, only the person knows. */
function noteFor(t: Talk, f: Fit): Reply {
  const who = whose(f)
  const c = f.where('TEXT')!
  const start = t.words[c.from]!.w === 'for' ? c.from + 1 : c.from
  const other = catchers.GUEST(t, start, c.to).some(h => h.value.kind === 'name' && !h.value.bookings.some(b => who.bookings.includes(b)))
  // "Note for Elena vegan, for Tomas: early breakfast" looks like two of them.
  const two = t.words.slice(c.from + 1, c.to).some(w => w.after === ':')
  if (two || holdsOrder(t, c) || (!saysWhere(t, f) && (other || goesOnWithName(t, who, c)))) t.guessed = true
  return addNote(t, f, [who])
}
/** "Note 109 is dirty" is about the room, not about the guest in it. */
const ofTheRoom = (f: Fit): boolean => !!f.the('GUEST').room && /^(is|are|was|has|needs?|smells?|looks?|will|should|must|dirty|clean|empty|broken)\b/i.test(f.the('TEXT'))

/** A step about this guest, or why there is none. A person always says yes first. */
const forOne = (t: Talk, who: Who, what: (b: Booking) => string | Step, fits?: (b: Booking) => boolean): Reply => {
  const b = bookingOf(t, who, fits)
  const is = what(b)
  return typeof is === 'string' ? say(is, showing(t, b, 'stay')) : plan(t, [is], showing(t, b, 'stay'))
}
const FAMILY = '(friend|wife|husband|partner|girlfriend|boyfriend|mother|father|brother|sister|colleague)'
const DATA = '[all] [personal] (data|details|information|personal details|personal data)'
const PHONE = '(phone|phone number|number|mobile|mobile number|telephone)'
const EMAIL = '(email|email address|mail)'
const SAYS = '(that says|that|saying|with text)'

export const detailRules: Rule[] = [
  order(`
    GUEST (arrives|comes|is coming|is arriving|will arrive|will come|will be here|gets here|will be|checks in|is|expects to arrive) [[on] DAY] (at|around|about|by|after|not before) TIME [[on] DAY]
    GUEST (arrives|comes|is coming|is arriving|will arrive|will come|will be here|gets here) (late|later|early|earlier) [today|tonight] (at|around|about|by|after|) TIME
    GUEST (is|will be|is running) late [[and] [(she|he|they)] (comes|come|arrives|arrive|will be here|will arrive|will come)] (at|around|about|by|after|) TIME
    expect GUEST (at|around|about|by|after) TIME
    (set|change|move) OWNER (arrival|arrival time|check in|check in time) to [about|around] TIME
    (set|change|move) (arrival|arrival time|check in time) (of|for) GUEST to [about|around] TIME
  `, setTime),
  wish(`
    GUEST (arrives|comes|is coming|is arriving|will arrive|will come|will be here|will be|is|is running) [very|a bit|much|quite] (late|later) [than planned] [today|tonight]
    OWNER (flight|train|plane|bus|car) (is|was|has been|will be|got) (late|delayed)
    GUEST (is|are) (stuck in traffic|delayed|held up|stuck at airport|still at airport)
  `, howLate),
  order(`
    (remove|delete|forget|clear) (arrival time (of|for) GUEST|OWNER arrival time)
    (nobody knows|we do not know|i do not know) when GUEST (arrives|comes|will arrive|will come|is coming) [any more|anymore]
  `, (f, t) => {
    const b = bookingOf(t, whose(f), b => b.status === 'booked')
    return plan(t, [step('editBooking', { booking: b.id, eta: null })], showing(t, b, 'stay'))
  }),
  order(`
    (change|set) OWNER ${BOOKING} to PEOPLE
    (change|set) GUEST [to] PEOPLE
    (make|change|set) (it|booking) [to] PEOPLE for GUEST
    make GUEST PEOPLE
    there are PEOPLE in GUEST
    there are PEOPLE in OWNER room
    GUEST (is|are) [now|only] PEOPLE
    GUEST (comes|is coming|will come|arrives|will arrive|travels|is travelling) PEOPLE
    OWNER ${BOOKING} is [now|only] for PEOPLE
    GUEST (is|are) PEOPLE [now] [not (PEOPLE|NUMBER)]
    (set|change) [number of] (people|guests) (for|of|in) GUEST to (PEOPLE|NUMBER)
  `, (f, t) => setPeople(t, whose(f), () => f.get('PEOPLE') ?? f.get('NUMBER') ?? 0)),
  wish(`
    GUEST (has|have) PEOPLE [now]
    GUEST (booked|is booked|are booked|has booked) for PEOPLE
    PEOPLE for GUEST
  `, (f, t) => setPeople(t, f.the('GUEST'), () => f.the('PEOPLE'))),
  order(`
    GUEST (comes|is coming|will come|arrives|will arrive|came|arrived|is here) with (PEOPLE|[(her|his|their)] CHILDREN|[(her|his)] ${FAMILY})
    OWNER ${FAMILY} (is coming|comes|will come|arrives|will arrive|is here|came|stays|will stay) (too|also|as well)
    GUEST (has|have|brings|is bringing|will bring|is here with|travels with|is travelling with) [(her|his|their)] CHILDREN [with (her|him|them)]
    there (is|are) CHILDREN in GUEST
  `, (f, t) => company(t, f)),
  order(`
    GUEST (brings|is bringing|will bring|comes with|has) (one|another|one more|extra) (person|guest|friend|child|adult) [more|extra]
    add (one|another|one more|extra) (person|guest|child|adult) (to|for) GUEST
    add (one|another|one more|extra) (person|guest|child|adult) to OWNER ${BOOKING}
    (one|another|one more|extra) (person|guest|child|adult) (for|in|with) GUEST
    GUEST (brings|is bringing|will bring|comes with|is coming with|has) NUMBER (more|extra) (people|guests|persons|person|guest|children|child|adults|adult)
    add NUMBER [more] (people|guests|persons|children|adults) (to|for) GUEST
  `, (f, t) => setPeople(t, whose(f), b => b.people + (f.get('NUMBER') ?? 1), true)),
  order(`
    GUEST (booked|came|comes) [direct|directly] (through|via|on|over|with|by|from) SOURCE
    (set|change) (source|channel) of GUEST to SOURCE
    (set|change) OWNER (source|channel) to SOURCE
  `, (f, t) => {
    const b = bookingOf(t, whose(f), isLiveNow)
    const source = f.the('SOURCE')
    return b.source === source ? already(`That booking is already marked as ${source}.`, now(t, b)) : plan(t, [step('editBooking', { booking: b.id, source })], showing(t, b))
  }),
  order(`
    GUEST (is|comes|are|come) from HOME
    GUEST (lives|live) in HOME
    (set|change) OWNER (home|home state|state|country|home country) to HOME
    (set|change) (home|home state|state|country) of GUEST to HOME
    OWNER (home|home state|state|country) is HOME
  `, (f, t) => {
    const b = bookingOf(t, whose(f))
    const home = f.the('HOME')
    return t.look.guest(b).home === home ? already(`${t.look.person(b)} lives in ${homeName(home)}. That is written down already.`, now(t, b)) : setDetail(t, whose(f), { home: homeName(home) })
  }),
  order(`
    (change|correct|fix|set) OWNER [full|first|last|family] (name|surname) to NAME
    (change|correct|fix|set) [full|first|last|family] (name|surname) of GUEST to NAME
    rename GUEST to NAME
    OWNER [full|real|correct|first|last|family] (name|surname) is NAME [not NAME]
    GUEST is (called|named) NAME
  `, rename),
  order(`
    OWNER [new] ${EMAIL} is [now] EMAIL
    [new] ${EMAIL} (of|for) GUEST [is] [now] EMAIL
    (change|set|update|correct) OWNER ${EMAIL} to EMAIL
    (change|set|update|correct) ${EMAIL} (of|for) GUEST to EMAIL
    (add|save) [${EMAIL}] EMAIL (to|for|of) GUEST
    GUEST has [new] ${EMAIL} EMAIL
  `, (f, t) => setDetail(t, whose(f), { email: f.the('EMAIL') })),
  order(`
    OWNER [new] ${PHONE} is [now] PHONE
    [new] ${PHONE} (of|for) GUEST [is] [now] PHONE
    (change|set|update|correct) OWNER ${PHONE} to PHONE
    (change|set|update|correct) ${PHONE} (of|for) GUEST to PHONE
    (add|save) [${PHONE}] PHONE (to|for|of) GUEST
    GUEST has [new] ${PHONE} PHONE
  `, (f, t) => setDetail(t, whose(f), { phone: f.the('PHONE') })),
  // "Elena's phone 555 0147", without a word that says what to do with it.
  wish(`[new] (OWNER ${PHONE}|GUEST ${PHONE}) PHONE`, (f, t) => setDetail(t, whose(f), { phone: f.the('PHONE') })),
  wish(`[new] (OWNER ${EMAIL}|GUEST ${EMAIL}) EMAIL`, (f, t) => setDetail(t, whose(f), { email: f.the('EMAIL') })),

  // ---- notes. "Note for Elena and Nora: …" is one for each of them.
  order(`[add|write|make|leave|take|put] note (for|to|on|about) GUESTS [${SAYS}] TEXT`, (f, t) => {
    const who = f.the('GUESTS')
    const joined = who.length > 1 && t.words.slice(who[0]!.to, who.at(-1)!.from).some(w => w.w === 'and')
    // "Elena and her husband" is one guest.
    if (who.length < 2 || who.some(w => w.kind === 'pronoun') || !(joined || saysWhere(t, f))) return null
    if (!saysWhere(t, f)) t.guessed = true
    return addNote(t, f, who)
  }),
  order('[add|write|make|leave|take|put] note (for|to|on|about) GUESTS', (f, t) => {
    const who = f.the('GUESTS')
    return who.length < 2 || who.some(w => w.kind === 'pronoun') ? null : askNote(t, liveOf(t, who))
  }),
  // "Remember that Elena and Nora are sisters": both should know it, in full.
  order('(remember|note|write down|note down) [that] GUESTS TEXT', (f, t) => (f.the('GUESTS').length < 2 ? null : addNote(t, f, f.the('GUESTS'), t.raw(f.where('GUESTS')!.from, f.to)))),
  order(`
    [add|write|make|leave|take|put] note (for|to|on|about|with) GUEST [${SAYS}] TEXT
    [add|write|make|leave|take|put] note (for|to|on|in|about) OWNER (${BOOKING}|room) [${SAYS}] TEXT
    (add|write|put) (to|in|on) OWNER notes [that] TEXT
  `, (f, t) => noteFor(t, f)),
  order(`
    [add|write|make|leave|take|put] note (for|to|on|about) GUEST
    [add|write|make|leave|take|put] note (for|to|on|in|about) OWNER (${BOOKING}|room)
    (add|write|put) (to|in|on) OWNER notes
  `, (f, t) => askNote(t, liveOf(t, [whose(f)]))),
  // "Note 109" can be about the room.
  order('note GUEST', (f, t) => (f.the('GUEST').room ? null : askNote(t, liveOf(t, [f.the('GUEST')])))),
  // "Remember that Priya arrives at 6" is more than a note.
  wish(`
    (remember|note|write down|note down) [that] GUEST (arrives|comes|is coming|is arriving|will arrive|will come) [DAY] (at|around|about|by|after) TIME
    GUEST ${WANTS} to (arrive|come|check in) [DAY] (at|around|about|by|after) TIME [[on] DAY]
  `, setTime),
  order('note GUEST TEXT', (f, t) => (ofTheRoom(f) ? null : noteFor(t, f))),
  order('(remember|note|write down|note down) [that] GUEST TEXT', (f, t) => {
    // "Remember to clean" is work, and no news about the guest on the screen.
    if (ofTheRoom(f) || (t.implied && /^to\b/i.test(f.the('TEXT')))) return null
    const b = bookingOf(t, f.the('GUEST'), isLiveNow)
    return addNote(t, f, [f.the('GUEST')], `${first(t, b)} ${f.the('TEXT')}`)
  }),

  // ---- these always wait for a yes
  order(`
    (i|we) (saw|checked|have seen|have checked|verified) OWNER (id|passport|identity|ids)
    (i|we) (saw|checked|have seen|have checked|verified) (id|passport) of GUEST
    (check|confirm|verify|mark) OWNER (id|passport|identity) [as seen|as checked]
    (check|confirm|verify|mark) (id|passport) of GUEST [as seen|as checked]
    OWNER (id|passport) (is|was) (ok|fine|checked|seen|good)
    (id|passport) of GUEST (is|was) (ok|fine|checked|seen|good)
    GUEST showed [me|us] [his|her|their] (id|passport)
  `, (f, t) => forOne(t, whose(f), b => (b.idSeen ? `The ID of ${t.look.person(b)} is already marked as seen.` : step('seeId', { booking: b.id, seen: true })), b => b.status === 'booked')),
  order(`
    (delete|remove|erase|forget|clear) ${DATA} (of|for|about) GUEST
    (delete|remove|erase|forget|clear) OWNER ${DATA}
    (forget|erase|anonymise|anonymize) GUEST
    GUEST (wants to be forgotten|wants (his|her|their) data (deleted|removed|erased)|asks to be forgotten)
  `, (f, t) => forOne(t, whose(f), b => (t.look.guest(b).forgotten ? 'The personal details of this guest were already removed.' : step('forget', { guest: b.guestId, thread: null })))),
]

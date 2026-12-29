// Questions about one guest: where they are, when they come and go, what they pay, what is missing, what was written.
import { sayTime } from '@/core/days'
import { onlyDay } from '@/core/moved'
import { STATUS, type Booking, type Thread } from '@/core/types'
import { count, list, lowerFirst, people, upperFirst } from '@/core/words'
import type { Reply } from '../types'
import { guestName, readyWords } from './about-rooms'
import type { Fit } from './grammar'
import { bookingOf, bookingRow, cents, cut, first, isHere, isLiveNow, nameCase, now, onDay, onlyDesk, open, roomIn, rows, say, stop, unique, whose } from './help'
import { roomChoice, roomsThatWork } from './moves'
import { firstName } from './names'
import { question, SHE, type Rule } from './rule'
import { onlyRoom, roomsNamed } from './slots'
import type { Talk, Who, Writer } from './talk'

const live = (t: Talk, who: Who) => bookingOf(t, who, isLiveNow)
const any = (t: Talk, who: Who) => bookingOf(t, who)
const coming = (t: Talk, who: Who) => bookingOf(t, who, b => b.status === 'booked')
const staying = (t: Talk, who: Who) => bookingOf(t, who, isHere)

/** What is open on the bill. */
function toPay(t: Talk, b: Booking): string {
  const { due } = t.look.bill(b)
  return due > 0 ? `${t.look.money(due)} still to pay.` : due < 0 ? `The hotel owes them ${t.look.money(-due)}.` : 'Everything is paid.'
}
/** Where this booking stands, without a full stop: "Elena Ruiz is in 109 until Sat 26 Dec, 2 people" */
function stands(t: Talk, b: Booking): string {
  const l = t.look
  const [name, room] = [guestName(t, b), l.roomOf(b)?.number]
  const [size, all] = [people(b.people), `${l.nights(b)}, ${people(b.people)}`]
  if (b.status === 'in') {
    if (b.waitingSince !== null) return `${name} is here and waits for room ${room}, until ${l.day(b.to)}, ${size}`
    return b.to < l.today ? `${name} is still in ${room} and should have left ${onDay(t, b.to)}` : `${name} is in ${room} until ${l.day(b.to)}, ${size}`
  }
  if (b.status === 'booked') {
    if (b.waitingSince !== null) return `${name} is here and waits for ${room ? `room ${room}` : 'a room'}, ${all}`
    const when = b.from < l.today ? `was expected ${onDay(t, b.from)} and has not come` : `arrives ${onDay(t, b.from)}${b.eta === null ? '' : ` at ${sayTime(b.eta)}`}`
    return `${name} ${when}, ${all}, ${room ? `room ${room}` : `${l.type(b.typeId).name}, no room yet`}`
  }
  if (b.status === 'out') return `${name} left on ${l.day(b.to)}, room ${room ?? 'unknown'}${b.bookedTo !== null && b.bookedTo > b.to ? `, ${count(b.bookedTo - b.to, 'night')} early` : ''}`
  return `The booking of ${name} from ${l.span(b.from, b.to)}: ${STATUS[b.status].toLowerCase()}`
}
/** Everything that matters about a booking, in one or two sentences. Whoever cleans sees no bills, so nothing can be said about them. */
export function summary(t: Talk, b: Booking): string {
  const never = b.status === 'cancelled' || b.status === 'noshow'
  const pay = t.by.role === 'cleaner' || (never && !t.look.bill(b).due) ? '' : ` ${toPay(t, b)}`
  return `${stands(t, b)}.${pay}`
}
/** An answer about a booking, with the booking open next to it. Whoever cleans only sees the room. */
const tell = (t: Talk, b: Booking, text: string, part: 'stay' | 'bill' | 'notes' | 'messages' = 'stay', looked = 'The booking'): Reply => {
  const room = t.look.roomOf(b)
  const show = { ...(t.by.role !== 'cleaner' && { booking: b.id, part }), ...(room && { rooms: [room.id] }) }
  return say(text, { show, looked: [looked], ...now(t, b) })
}

// ---- the bill
function bill(t: Talk, who: Who, asked?: 'has paid' | 'has to pay'): Reply {
  onlyDesk(t)
  const l = t.look
  const b = any(t, who)
  const { due, charged, paid: got, rows: all } = l.bill(b)
  const yes = !asked ? '' : (due > 0) === (asked === 'has to pay') ? 'Yes. ' : asked === 'has paid' ? 'Not everything. ' : 'No. '
  const text = yes + (due > 0 ? `${l.person(b)} owes ${l.money(due)}. The bill is ${l.money(charged)}, and ${got ? `${l.money(got)} is paid` : 'nothing is paid yet'}.`
    : due < 0 ? `${l.person(b)} paid ${l.money(-due)} more than the bill.`
    : `${l.person(b)} has paid everything, ${l.money(got)}.`)
  return { ...tell(t, b, text, 'bill', 'The bill'), ...rows(all.filter(r => !r.gone).slice(-8), r => ({ text: r.line.text, sub: `${l.money(Math.abs(r.line.cents))}, ${l.day(l.clock(r.line.at).day)}`, booking: b.id })) }
}
/** "What is the 24 on Elena's bill?" */
function lineOn(t: Talk, who: Who, amount: number): Reply {
  onlyDesk(t)
  const l = t.look
  const b = any(t, who)
  const { rows: all, nights } = l.bill(b)
  const found = all.filter(r => !r.gone && Math.abs(r.line.cents) === amount).map(r => r.line)
  const text = found.length ? found.map(x => `${x.text}, ${onDay(t, l.clock(x.at).day)}${x.by && `, written down by ${x.by}`}.`).join(' ')
    : nights.some(n => n.cents === amount) ? `${l.money(amount)} is the price of one night.`
    : `There is no ${l.money(amount)} on the bill of ${l.person(b)}.`
  return tell(t, b, text, 'bill', 'The bill')
}
/** "When did Elena pay", "how did she pay" */
function payments(t: Talk, who: Who): Reply {
  onlyDesk(t)
  const l = t.look
  const b = any(t, who)
  const all = l.bill(b).rows.filter(r => !r.gone && r.line.kind === 'payment').map(r => r.line)
  const words = (x: (typeof all)[number]) => `${lowerFirst(x.text)}, ${l.money(Math.abs(x.cents))}, ${onDay(t, l.clock(x.at).day)}`
  if (!all.length) return tell(t, b, `${l.person(b)} has not paid anything yet.`, 'bill', 'The bill')
  const more = all.length > 1 && rows(all, x => ({ text: x.text, sub: `${l.money(Math.abs(x.cents))}, ${l.day(l.clock(x.at).day)}`, booking: b.id }))
  return { ...tell(t, b, `${l.person(b)} ${words(all.at(-1)!)}.${all.length > 1 ? ` There are ${all.length} payments.` : ''}`, 'bill', 'The bill'), ...more }
}
/** What a guest pays for a night. Every night can have its own price. */
function rate(t: Talk, f: Fit): Reply | null {
  onlyDesk(t)
  const l = t.look
  const who = whose(f)
  // "How much is 109 a night" is about the room.
  if (onlyRoom(t, who) && !f.said(t, 'pay', 'paying')) return null
  const night = f.get('DAY')
  if (night?.wrong) return stop(night.wrong)
  const b = live(t, who)
  const nights = l.bill(b).nights.filter(n => n.used && (!night || n.day === night.day))
  if (!nights.length) return tell(t, b, night ? `${l.person(b)} does not stay ${night.day === l.today ? 'tonight' : `on ${l.day(night.day)}`}.` : `${l.person(b)} has no nights booked.`, 'bill', 'The bill')
  const each = nights.map(n => n.cents)
  const [low, high] = [Math.min(...each), Math.max(...each)]
  const price = low === high ? l.money(low) : `${l.money(low)} to ${l.money(high)}`
  const rest = night ? ` for ${night.day === l.today ? 'tonight' : l.day(night.day)}` : ` a night${nights.length > 1 ? `, ${l.money(each.reduce((n, c) => n + c, 0))} for ${count(nights.length, 'night')}` : ''}`
  return { ...tell(t, b, `${l.person(b)} pays ${price}${rest}.`, 'bill', 'The bill'), ...(low !== high && rows(nights, n => ({ text: l.day(n.day), sub: l.money(n.cents), booking: b.id }))) }
}

// ---- where and when
function whereIs(t: Talk, who: Who): Reply {
  const l = t.look
  const b = live(t, who)
  const room = l.roomOf(b)
  if (!room) return tell(t, b, `${guestName(t, b)} has no room yet. They booked ${l.type(b.typeId).name} from ${l.day(b.from)}.`)
  const waits = b.waitingSince !== null
  const words = b.status === 'booked' || waits ? 'gets' : b.status === 'in' ? 'is in' : 'was in'
  return tell(t, b, `${guestName(t, b)} ${words} ${room.number}, ${l.type(room.typeId).name}, floor ${room.floor}${waits ? '. They are here and wait for it' : b.status === 'booked' ? `, from ${l.day(b.from)}` : ''}.`)
}
/** past: "when did Elena arrive" is about the stay that has begun, also when she comes again. */
function arrives(t: Talk, who: Who, past = false): Reply {
  const l = t.look
  const b = past ? staying(t, who) : coming(t, who)
  if (b.waitingSince !== null) return tell(t, b, `${guestName(t, b)} is here already, since ${sayTime(l.clock(b.waitingSince).minutes)}, and waits for ${l.roomOf(b)?.number ?? 'a room'}.`)
  if (b.status === 'in' || b.status === 'out') return tell(t, b, `${guestName(t, b)} arrived ${onDay(t, b.from)}${b.inAt === null || onlyDay(b, b.inAt) ? '' : ` at ${sayTime(l.clock(b.inAt).minutes)}`}.`)
  return tell(t, b, b.from < l.today ? summary(t, b) : `${guestName(t, b)} arrives ${onDay(t, b.from)}${b.eta === null ? '' : ` at ${sayTime(b.eta)}`} for ${l.nights(b)}.`)
}
function leaves(t: Talk, who: Who, time: boolean): Reply {
  const l = t.look
  const b = staying(t, who)
  if (isHere(b) && b.to < l.today) return tell(t, b, summary(t, b))
  const by = isLiveNow(b) && (time || b.leaveBy !== null || b.to === l.today) ? ` by ${sayTime(l.leavesBy(b))}` : ''
  return tell(t, b, `${guestName(t, b)} ${b.status === 'out' ? 'left' : 'leaves'} ${onDay(t, b.to)}${by}. The stay is ${l.nights(b)}, from ${l.span(b.from, b.to)}.`)
}
/** "Does Nora leave today", "is Priya coming on Friday": yes or no, and then when it really is. */
function onThatDay(t: Talk, f: Fit, asked: 'comes' | 'leaves' | 'stays'): Reply {
  const l = t.look
  const who = f.the('GUEST')
  const said = f.get('DAY')
  if (said?.wrong) return stop(said.wrong)
  const day = said?.day ?? f.get('STAY')?.from ?? l.today
  const b = asked === 'comes' ? coming(t, who) : staying(t, who)
  const r = asked === 'comes' ? arrives(t, who) : asked === 'leaves' ? leaves(t, who, false) : tell(t, b, `${stands(t, b)}.`)
  // "On Thursday", said on a Thursday, can be today as well.
  if (day === l.today + 7 && (asked === 'comes' ? b.from : b.to) === l.today) return r
  const yes = asked === 'comes' ? b.from === day : asked === 'leaves' ? b.to === day : b.from <= day && day < b.to
  return { ...r, say: `${yes && b.status !== 'cancelled' && b.status !== 'noshow' ? 'Yes' : 'No'}. ${r.say}` }
}
/** Yes or no: is this guest here, gone, late, or still to come? */
function whether(t: Talk, who: Who, asked: 'here' | 'gone' | 'late'): Reply {
  const l = t.look
  // Only somebody whose stay has begun can be here or late, and only somebody who was here can be gone.
  const b = bookingOf(t, who, b => (asked === 'gone' ? b.status === 'in' || b.status === 'out' : b.from <= l.today && b.status !== 'cancelled'))
  const waits = b.status === 'booked' && b.waitingSince !== null
  const late = b.status === 'booked' ? !waits && (b.from < l.today || (b.from === l.today && b.eta !== null && b.eta < l.time)) : isHere(b) && b.to < l.today
  const yes = asked === 'late' ? late : asked === 'gone' ? b.status === 'out' : isHere(b) || waits
  const text = b.status === 'booked' && !waits && b.from <= l.today ? `${guestName(t, b)} ${b.from < l.today ? 'was' : 'is'} expected ${onDay(t, b.from)}${b.eta === null ? '' : ` at ${sayTime(b.eta)}`}.` : summary(t, b)
  return tell(t, b, `${yes ? 'Yes' : 'No'}. ${text}`)
}

// ---- before they get the key
/** Can this guest go into the room, and if not, why not? */
function readiness(t: Talk, f: Fit): Reply {
  const l = t.look
  const who = whose(f)
  const b = coming(t, who)
  const room = l.roomOf(b)
  if (!isLiveNow(b)) return whereIs(t, who)
  if (!room) return tell(t, b, `${guestName(t, b)} has no room yet.`)
  if (b.from > l.today) return tell(t, b, `${guestName(t, b)} arrives ${onDay(t, b.from)}. ${room.number} is planned.`)
  const lives = b.status === 'in' && b.waitingSince === null
  const ready = !lives && l.checklist(b).find(c => c.key === 'clean')!.ok
  const howLong = f.said(t, 'long')
  // "When" and "how long" want a time, everything else a yes or a no.
  const no = lives || howLong || f.said(t, 'when', 'how') ? '' : 'Not yet. '
  return tell(t, b, ready ? `Yes, ${room.number} is ready.` : `${no}${readyWords(t, room, howLong)}.`, 'stay', 'Cleaning lists')
}
function missing(t: Talk, who: Who): Reply {
  const l = t.look
  const b = coming(t, who)
  if (b.status !== 'booked') return tell(t, b, summary(t, b))
  if (b.from > l.today) return tell(t, b, `${guestName(t, b)} arrives ${onDay(t, b.from)}. ${l.roomOf(b) ? 'Nothing is missing yet.' : 'Only the room is missing.'}`)
  const open = l.checklist(b).filter(c => !c.ok)
  const [must, soft] = [open.filter(c => !c.soft), open.filter(c => c.soft).map(c => ` ${upperFirst(c.text)}.`).join('')]
  return tell(t, b, must.length ? `Before check-in: ${list(must.map(c => lowerFirst(c.text)))}.${soft}` : `Nothing. ${guestName(t, b)} can be checked in.${soft}`)
}
function contact(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const b = live(t, whose(f))
  const g = t.look.guest(b)
  const phone = f.said(t, 'phone', 'number', 'mobile', 'telephone', 'call')
  const email = f.said(t, 'email', 'mail')
  const have = [!email || phone ? g.phone : '', !phone || email ? g.email : ''].filter(Boolean)
  return tell(t, b, have.length ? `${t.look.person(b)}: ${have.join(', ')}` : `${t.look.person(b)} left no ${phone && !email ? 'phone number' : email && !phone ? 'email address' : 'phone number or email address'}.`)
}

// ---- what was written
const quote = (text: string) => `"${cut(text, 220)}"`
/** Whoever wrote, by their name or as an owner: "Elena's problem". */
function writer(t: Talk, f: Fit): Writer {
  const o = f.get('OWNER')
  return f.get('WRITER') ?? { said: '', from: 0, to: 0, ...o, threads: unique(o!.bookings.flatMap(b => t.look.h.by('threads', 'guest', b.guestId))) }
}
/** The newest conversation with everybody who is called that. */
function chats(t: Talk, f: Fit): Thread[] {
  const all = [...writer(t, f).threads].sort((a, b) => b.at - a.at)
  const who = (x: Thread) => x.guestId ?? x.id
  return all.filter((x, i) => all.findIndex(y => who(y) === who(x)) === i)
}
const lastOf = (t: Talk, x: Thread, from: 'guest' | 'hotel') => t.look.h.by('messages', 'thread', x.id).filter(m => m.from === from).at(-1)
const inChat = (t: Talk, x: Thread): Partial<Reply> => ({ show: { thread: x.id }, looked: ['Messages'], context: { ...t.context, thread: x.id } })
/** Several people have this name, so there is one line for each. */
const everyChat = (t: Talk, f: Fit, all: readonly Thread[], from: 'guest' | 'hotel') =>
  say(`${count(all.length, 'person', 'people')} called ${nameCase(writer(t, f).said)} wrote.`, { ...rows(all, x => ({ text: t.look.writer(x), sub: cut(lastOf(t, x, from)?.text ?? 'Nothing yet', 220), thread: x.id })), looked: ['Messages'] })
function written(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const all = chats(t, f)
  const [x] = all
  if (!x) return say(`${nameCase(writer(t, f).said.replace(/'s?$/, ''))} has not written.`)
  if (all.length > 1) return everyChat(t, f, all, 'guest')
  const last = lastOf(t, x, 'guest')
  return say(last ? `${t.look.writer(x)} wrote: ${quote(last.text)}` : `${t.look.writer(x)} has not written.`, inChat(t, x))
}
/** "What did you write to Elena": the last words that went to her, and whether she has written since. */
function answered(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const all = chats(t, f)
  const [x] = all
  if (all.length > 1) return everyChat(t, f, all, 'hotel')
  const ours = x && lastOf(t, x, 'hotel')
  if (!x || !ours) return say(`Nobody has written to ${x?.name ?? nameCase(writer(t, f).said)} yet.`, x && inChat(t, x))
  const { day, minutes } = l.clock(ours.at)
  const when = `${sayTime(minutes)}${day === l.today ? '' : ` on ${l.day(day)}`}`
  const since = l.h.by('messages', 'thread', x.id).at(-1) !== ours
  return say(`${ours.by || 'The hotel'} wrote to ${l.writer(x)} at ${when}: ${quote(ours.text)}${since ? ` ${firstName(x.name)} has written since.` : ''}`, inChat(t, x))
}
/** Somebody who only wrote, and has no booking here. */
function onlyWrote(t: Talk, f: Fit): Reply | null {
  const all = chats(t, f)
  const [x] = all
  if (!x || all.some(y => y.guestId !== null)) return null
  onlyDesk(t)
  if (all.length > 1) return everyChat(t, f, all, 'guest')
  const l = t.look
  const last = lastOf(t, x, 'guest')
  const { enquiry: asks } = x
  const book = asks && asks.from >= l.today && l.writer(x) === x.name ? [{ text: 'Book what they ask for', sub: `${l.span(asks.from, asks.to)}, ${people(asks.people)}`, ask: `book for ${x.name}` }] : undefined
  return say(`${l.writer(x)} has no booking here, and wrote${last ? `: ${quote(last.text)}` : ' to us.'}`, { ...inChat(t, x), choose: book, looked: ['Bookings', 'Messages'] })
}
/** Rooms this guest could have, each tried on a copy. ready: without waiting for a cleaner. */
function roomsFor(t: Talk, who: Who, ready = false): Reply {
  onlyDesk(t)
  const l = t.look
  const b = live(t, who)
  const old = l.roomOf(b)
  const good = roomsThatWork(t, b, 4, r => !ready || (l.isReady(r) && !l.guestIn(r.id)))
  const from = Math.max(b.from, l.today)
  if (ready && b.status === 'booked' && old && l.checklist(b).find(c => c.key === 'clean')!.ok) return tell(t, b, `Yes, ${old.number} is ready.`)
  if (ready && !good.length) return tell(t, b, `No other room is ready for ${l.person(b)} now.${old ? ` ${readyWords(t, old, true)}.` : ''}`, 'stay', 'Free rooms')
  return { ...tell(t, b, good.length ? `${good.length === 1 ? 'This room is' : 'These rooms are'} free for ${l.person(b)} from ${l.span(from, Math.max(from + 1, b.to))}.${old ? ` ${old.number} is ${b.status === 'in' ? 'their room now' : 'planned'}.` : ''}` : `No other room is free for ${l.person(b)} from ${l.span(from, Math.max(from + 1, b.to))}.`, 'stay', 'Free rooms'), ...(good.length && { choose: good.map(roomChoice(t, b)) }) }
}
function notes(t: Talk, who: Who): Reply {
  onlyDesk(t)
  const l = t.look
  const b = live(t, who)
  const all = l.h.by('notes', 'booking', b.id)
  return { ...tell(t, b, all.length ? `${count(all.length, 'note')} for ${l.person(b)}.` : `There are no notes for ${l.person(b)}.`, 'notes', 'Notes'), ...rows([...all].reverse(), n => ({ text: n.text, sub: `${n.by}, ${l.day(l.clock(n.at).day)}`, booking: b.id })) }
}
function before(t: Talk, who: Who): Reply {
  onlyDesk(t)
  const l = t.look
  const b = live(t, who)
  const all = l.h.by('bookings', 'guest', b.guestId).filter(x => x.id !== b.id && x.status === 'out')
  return { ...tell(t, b, all.length ? `Yes, ${count(all.length, 'time')} before.` : 'I know of no stay before this one.'), ...rows(all, x => bookingRow(t, x)) }
}

/** Everything about a guest in a few words. A room number alone is a question about the room. */
function whole(t: Talk, f: Fit): Reply | null {
  const who = whose(f)
  if (onlyRoom(t, who) && !f.said(t, 'book', 'booked', 'booking', 'reservation', 'stay', 'dates', 'details', 'profile')) return null
  if (who.kind !== 'room') onlyDesk(t)
  const b = any(t, who)
  return tell(t, b, summary(t, b))
}
/** Whoever has this telephone number or address. A family can share one. */
function reachedBy(t: Talk, said: string): Reply {
  onlyDesk(t)
  const l = t.look
  const all = l.find(said).bookings
  const guests = all.filter((b, i) => all.findIndex(x => x.guestId === b.guestId) === i)
  const [b] = guests
  if (!b) {
    // Somebody who has a booking open and types an address probably wants to keep it.
    const open = l.booking(t.context.booking)
    const what = said.includes('@') ? 'email' : 'phone'
    return say(`Nobody here has ${said}.`, { ...(open && { choose: [{ text: `Save it for ${l.person(open)}`, ask: `booking ${open.ref}'s ${what} is ${said}` }] }), looked: ['Bookings'] })
  }
  if (guests.length === 1) return open(tell(t, b, summary(t, b)))
  return say(`${count(guests.length, 'guest')} have ${said}.`, { ...rows(guests, b => bookingRow(t, b)), looked: ['Bookings'] })
}

const HOW: Record<string, string> = { Phone: 'booked by phone', Email: 'booked by email', 'Walk-in': 'came without a booking', 'Hotel website': 'booked on the hotel website', 'Travel agent': 'booked through a travel agent' }
const GET_IN = '(check in|come|get (the|her|his|their) key|(go|get|move) (to|into|in) (the|her|his|their) room|enter (the|her|his|their) room|have (the|her|his|their) room)'
/** "Tab" and "account" are the same to whoever stands at the desk. */
const BILL = '(bill|account|balance|invoice|receipt|tab)'
const OPEN = '(show|open|find|see|search|look up|look for|search for|display|go to|take me to|bring up)'
const CHANGE = '(change|edit|update|correct|modify)'
/** What can be changed about a booking, and how to say it. */
const CHANGES: [what: string, how: (name: string) => string][] = [
  ['name', name => `${name}'s name is ...`],
  ['number of people|people|number of guests', name => `${name} is 2 people`],
  ['phone|phone number|number|mobile', name => `${name}'s phone is ...`],
  ['email|email address|mail', name => `${name}'s email is ...`],
  ['arrival|arrival time|check in|check in time', name => `${name} arrives at 5 pm`],
  ['dates|departure|departure date|last day', name => `${name} stays until Sunday`],
]

export const guestQuestions: Rule[] = [
  question(`
    how much (does|do|is|did|will) GUEST (pay|paying) [(for|per|each|every)] (night|DAY)
    what (does|do|is|did|will) GUEST (pay|paying) [(for|per|each|every)] (night|DAY)
    (what|which) (price|rate|room rate|room price) (does|do|has|have|did|is) GUEST (have|pay|get|on|paying) [(for|per|each|every)] [(night|DAY)]
    (what|how much) is OWNER (price|rate|room rate|room price|nightly rate) [(for|per|each|every)] [(night|DAY)]
    how much is OWNER (room|night) [(for|per|each|every)] [(night|DAY)]
    (what|how much) is (price|rate|room rate|room price) (of|for) GUEST [(for|per|each|every)] [(night|DAY)]
    OWNER (price|rate|room rate|room price|nightly rate)
  `, (f, t) => rate(t, f)),
  question(`
    does GUEST [still] (owe|have to pay|need to pay) [us] [money|anything|something]
    (is|are) GUEST [still] owing [us] [money|anything|something]
  `, (f, t) => bill(t, whose(f), 'has to pay')),
  question(`
    (when|how|what day|which day) (did|has) GUEST [last] (pay|paid)
    (when|how) was OWNER (bill|room|stay|booking) paid
  `, (f, t) => payments(t, whose(f))),
  question(`
    how much does GUEST [still] (owe|have to pay|need to pay|pay)
    how much did GUEST pay
    how much (is|has) GUEST (to pay|left to pay|paid)
    what does GUEST [still] (owe|have to pay|pay) [us]
    (has|have|did) GUEST [already] (paid|pay) [(his|her|their|) bill] [yet|already|everything|in full]
    (has|have|did) ${SHE} [already] (paid|pay) GUEST
    GUEST (has|have|did) not [yet] (paid|pay) [(his|her|their|) bill] [yet|anything|everything|in full]
    GUEST [has|have] paid nothing [yet|so far]
    GUEST still (owes|owe) [us] [money]
    (how much|what) is OWNER ${BILL} [now|so far|until now]
    how much (is|does) OWNER (booking|stay|reservation) [cost] [altogether|in total]
    what (is|does) [the] total (for|of) GUEST
    (how much|what) is ${BILL} (of|for) GUEST [now|so far|until now]
    is OWNER ${BILL} [already] (paid|settled|open) [yet]
    is ${BILL} (of|for) GUEST [already] (paid|settled|open) [yet]
    [is] (everything|all) paid (for|by|in) GUEST
    ${BILL} (of|for) GUEST
    what is on OWNER ${BILL}
    what (did|has) GUEST (pay|paid|buy|bought|have|order|ordered|eat|drink|consume|use)
    what (did|has) GUEST (have|had|buy|bought|take|taken|order|ordered) from (minibar|bar|restaurant|room service)
    why is OWNER ${BILL} so (high|big|large|much|expensive)
    why (does|did) GUEST (owe|pay|have to pay) [us] so much
    (why|for what|what for) does GUEST [still] (owe|have to pay) [us] [money|AMOUNT]
    (check|tell) [me] OWNER ${BILL}
    (check|tell) [me] ${BILL} (of|for) GUEST
  `, (f, t) => bill(t, whose(f), f.said(t, 'has', 'have', 'did', 'paid', 'settled') && !f.said(t, 'how', 'what', 'nothing') ? 'has paid' : undefined)),
  // Whether the hotel takes cards is nowhere written down. What can be written down is.
  question(`
    (can|could|may) GUEST pay [now|today|later] [(by|in|with|via) (cash|card|credit card|bank|bank transfer)] [now|today|later]
    how (can|could|does|will|should) GUEST pay
  `, (f, t) => {
    onlyDesk(t)
    const b = any(t, f.the('GUEST'))
    const { due } = t.look.bill(b)
    if (due <= 0) return tell(t, b, `${t.look.person(b)} has nothing to pay.`, 'bill', 'The bill')
    const choose = [['by card', 'Paid by card'], ['in cash', 'Paid in cash']].map(([way, text]) => ({ text: text!, ask: `booking ${b.ref} paid ${way}` }))
    return { ...tell(t, b, `${t.look.person(b)} owes ${t.look.money(due)}. I can write down a payment by card, in cash or by bank transfer.`, 'bill', 'The bill'), choose }
  }),
  question(`
    what (is|was|are|were) AMOUNT (on|in) OWNER ${BILL}
    what (is|was|are|were) AMOUNT (on|in) ${BILL} (of|for) GUEST
  `, (f, t) => lineOn(t, whose(f), cents(f.the('AMOUNT')))),
  question(`
    ${OPEN} [me] OWNER ${BILL}
    ${OPEN} [me] ${BILL} (of|for) GUEST
    OWNER (bill|balance|invoice|receipt)
  `, (f, t) => open(bill(t, whose(f)))),
  question(`
    print [me] OWNER ${BILL}
    print [me] ${BILL} (of|for) GUEST
    GUEST (wants|needs|asks for|would like) [(his|her|their)] (bill|invoice|receipt)
  `, (f, t) => {
    const r = bill(t, whose(f))
    // The browser asks which printer, so a person presses it.
    return { ...r, say: `Press Print below the bill to print it, or to save it as a PDF. ${r.say}` }
  }),
  question(`
    (which|what) room (is|does|has|did|was|gets) GUEST [in|have|get|staying in]
    (which|what) is OWNER room [number]
    (which|what) room is for GUEST
    (which|what) room number (is|has|does) GUEST [have|in]
    where (is|does|will) GUEST [(staying|stay|sleep|now)]
    in (which|what) room is GUEST
    does GUEST have room [yet|already]
    (which|what) floor is GUEST on
    on (which|what) floor is GUEST
    OWNER room [number]
  `, (f, t) => (onlyRoom(t, whose(f)) ? null : whereIs(t, whose(f)))),
  question('(is|are) GUEST [still|already|now] in ROOM [now]', (f, t) => {
    const b = live(t, f.the('GUEST'))
    const r = whereIs(t, f.the('GUEST'))
    return { ...r, say: `${b.status === 'in' && t.look.roomOf(b)?.id === roomIn(t, f.the('ROOM')).id ? 'Yes' : 'No'}. ${r.say}` }
  }),
  question(`
    (when|what day|which day|[at] what time) (does|is|will|do|did|must|has|should) GUEST [have to] (leave|leaving|check out|checking out|go|going|go home|depart)
    (how long|until when|for how long|how late|until what day) (does|is|will|do|can|may) GUEST [still] (stay|staying|here|stay here|leave|check out)
    when is OWNER (departure|check out|last night)
    how many nights (does|is|has) GUEST (stay|staying|booked)
  `, (f, t) => leaves(t, whose(f), f.said(t, 'time', 'late'))),
  question(`
    since when (is|has) GUEST [been] (here|staying|staying here|in house|in hotel)
    how long (has|have) GUEST been (here|staying|staying here|in house|in hotel)
    (when|what day|which day|[at] what time) (does|is|will|do|did) GUEST (arrive|arriving|come|coming|check in|checking in|get here|be here|expected)
    when is OWNER (arrival|check in)
  `, (f, t) => arrives(t, whose(f), f.said(t, 'since', 'been', 'did'))),
  question(`
    (does|do|will) GUEST [have to] (leave|check out|depart|go) [on] [DAY]
    (is|are) GUEST (leaving|checking out|departing) [on] [DAY]
  `, (f, t) => onThatDay(t, f, 'leaves')),
  question(`
    (does|do|will) GUEST (come|arrive|check in) [on] [DAY]
    (is|are) GUEST (coming|arriving|checking in|expected) [on] [DAY]
  `, (f, t) => onThatDay(t, f, 'comes')),
  question(`
    (does|do|will) GUEST [still] (stay|sleep here|be here) [on] (DAY|STAY)
    (is|are) GUEST [still] (staying|here|sleeping here) [on] (DAY|STAY)
  `, (f, t) => onThatDay(t, f, 'stays')),
  question(`
    (is|are) GUEST [already|still] (here|in house|in hotel|checked in|in|there|staying) [yet|already|now]
    (has|have) GUEST [already] (arrived|checked in|come) [yet|already]
    did GUEST [already] (arrive|check in|come) [yet|already]
  `, (f, t) => whether(t, f.the('GUEST'), 'here')),
  question('(is|are) GUEST [running] (late|overdue) [today]', (f, t) => whether(t, f.the('GUEST'), 'late')),
  question(`
    (has|have) GUEST [already] (left|gone|checked out|departed) [yet|already]
    (is|are) GUEST [already] (gone|checked out|out) [yet|already]
    did GUEST [already] (leave|check out|go) [yet|already]
  `, (f, t) => whether(t, f.the('GUEST'), 'gone')),
  question(`
    what is OWNER (phone number|phone|number|email|email address|mail|mobile|mobile number|contact|contact details|contacts|telephone)
    (give|show|tell|find) [me] OWNER (phone number|phone|number|email|email address|mail|mobile|mobile number|contact|contact details|contacts|telephone)
    what is (phone number|phone|number|email|email address|contact) (of|for) GUEST
    (give|show|tell|find) [me] (phone number|phone|number|email|email address|contact) (of|for) GUEST
    how (can|do) (i|we) (reach|call|contact|email) GUEST
    OWNER (phone number|phone|email|email address|contact|contact details)
    (does|has) GUEST (have|left) (phone number|phone|email|email address)
  `, (f, t) => contact(t, f)),
  question(`
    how many (people|guests|persons) (are|is|come|comes) (with|in) (GUEST|OWNER room)
    how many (people|guests|persons) (is|are|does|did|has) GUEST [(coming with|bringing|book for|booked for|bring|book|have|with)]
    is GUEST alone
  `, (f, t) => {
    const b = live(t, whose(f))
    return tell(t, b, `${t.by.role === 'cleaner' ? '' : `${t.look.person(b)}: `}${people(b.people)}.`)
  }),
  question(`
    is OWNER room (ready|clean|done|free) [yet|already|now]
    is ROOM (ready|clean|done|free) for GUEST [yet|already|now]
    (when|how long until) is OWNER room (ready|clean|done|free)
    (when|how long until|how soon) (can|could|will|may) GUEST ${GET_IN}
    (how long|how soon) until GUEST can ${GET_IN}
    (can|could|may) GUEST ${GET_IN} [now|yet|already|early|earlier]
    [(why|how long)] (does|do|must|will|would|has) GUEST [have to] wait [for (her|his|their|) room]
  `, (f, t) => readiness(t, f)),
  question(`
    what (is missing|is open|is left|do we need|is needed|is still missing) (for|with|from) GUEST
    why can GUEST not check in
    why (can not|can we not|can i not) check in GUEST
  `, (f, t) => missing(t, whose(f))),
  question(`
    (is|was|has) OWNER (id|passport) [been] [already] (seen|checked|ok|there|confirmed|missing) [yet|already]
    (did|has) (we|anyone|anybody|somebody|someone) [already] (see|seen|check|checked) OWNER (id|passport) [yet|already]
  `, (f, t) => {
    onlyDesk(t)
    const b = coming(t, whose(f))
    return tell(t, b, b.idSeen ? `Somebody has seen the ID of ${t.look.person(b)}.` : `Nobody has seen the ID of ${t.look.person(b)} yet.`)
  }),
  question(`
    (how|where) did GUEST book
    (where|how) (does|did) [(booking|reservation) of] GUEST (come from|find us)
    (what|which) (source|channel|website|site) did GUEST [use|book] [(on|with|through|from|via)]
  `, (f, t) => {
    const b = any(t, whose(f))
    return tell(t, b, `${t.look.person(b)} ${HOW[b.source] ?? `booked through ${b.source}`}.`)
  }),
  question(`
    when did GUEST (book|make (the|her|his|their) booking|reserve) [(the|her|his|their) room]
    when was (OWNER booking|booking of GUEST) made
  `, (f, t) => {
    onlyDesk(t)
    const b = any(t, whose(f))
    return tell(t, b, `${t.look.person(b)} booked ${onDay(t, t.look.clock(b.madeAt).day)}.`)
  }),
  question(`
    (what|which) is OWNER booking number
    (what|which) booking number (has|does|is) GUEST [have]
    (what|which) is booking number (of|for) GUEST
    OWNER booking number
  `, (f, t) => {
    onlyDesk(t)
    const b = any(t, whose(f))
    return tell(t, b, `${t.look.person(b)}: booking ${b.ref}.`)
  }),
  question(`
    (is there|do we have|have we) [any|a] (guest|guests|somebody|someone|anybody|anyone|booking|reservation|person) (called|named|for|with name|under name|under) GUEST
    do we (have|know) [a] GUEST
    is there [a] GUEST
  `, (f, t) => {
    if (f.the('GUEST').kind === 'room') return null
    onlyDesk(t)
    const b = any(t, f.the('GUEST'))
    return tell(t, b, summary(t, b))
  }),
  question(`
    what (did|does|has) WRITER (write|want|say|need|ask|ask for|written|said|asked|asked for)
    what (is|was) [last] message (of|from) WRITER
    (show|open|read) [me] [last] message (of|from) WRITER
    (did|has) WRITER (write|written|reply|replied|answer|answered) [us|yet|back]
    what is WRITER (asking|asking for|writing)
    what is (the matter|wrong|up) with WRITER
    what (problem|problems) (does|did) WRITER have
    what is OWNER (problem|complaint|question|request|wish)
  `, (f, t) => {
    // "What is wrong with 118" is about the room.
    const c = f.where('WRITER')
    return c && f.said(t, 'matter', 'wrong', 'up', 'problem', 'problems') && t.look.roomNumbered(t.raw(c.from, c.to)) ? null : written(t, f)
  }),
  question(`
    (${OPEN}|read) [me] (messages|conversation|chat|emails) (of|from|with) WRITER
    (${OPEN}|read) [me] WRITER (message|messages|conversation|chat|email|emails)
    WRITER (messages|conversation|chat|emails)
    (messages|message|conversation|chat|emails|email) (from|with|of) WRITER
  `, (f, t) => {
    const r = written(t, f)
    return r.show?.thread ? open(r) : r
  }),
  question(`
    what (did|have) (we|you|i) (write|written|say|said|tell|told|send|sent|answer|answered) [to] WRITER
    (did|have) (we|you|i|anyone|anybody|someone) [already] (write|written|reply|replied|answer|answered|tell|told|message|messaged) [to|back to] WRITER [already|yet]
    (did|have) (we|you|i|anyone|anybody|someone) [already] (send|sent) [the] (message|answer|reply) to WRITER [already|yet]
    (was|has been|is) [the] message to WRITER [been] sent [already|yet]
    (has|have|did) WRITER [already] (got|get|received|receive|had|gotten) [an|our] (answer|reply|response|message) [yet|already]
  `, (f, t) => answered(t, f)),
  ...CHANGES.map(([what, how]) => question(`
    ${CHANGE} OWNER (${what})
    ${CHANGE} (${what}) (of|for) GUEST
  `, (f, t) => {
    onlyDesk(t)
    const b = live(t, whose(f))
    return tell(t, b, isHere(b) && what.startsWith('arrival') ? `${t.look.person(b)} is already here.` : `Say it like this: ${how(first(t, b))}`)
  })),
  question(`
    ${CHANGE} GUEST
    ${CHANGE} OWNER (booking|reservation|stay|details)
    ${CHANGE} details (of|for) GUEST
  `, (f, t) => {
    onlyDesk(t)
    const who = whose(f)
    if (onlyRoom(t, who)) return null
    const b = live(t, who)
    return tell(t, b, `What should be different for ${t.look.person(b)}: the dates, the room, or how many people come?`)
  }),
  // "4629": a number that is no room can only be a booking.
  question(`
    [(${OPEN}|where is|who is)] [me] [booking] NUMBER
  `, (f, t) => {
    const ref = f.the('NUMBER')
    // "12 a" is room 12a.
    if (roomsNamed(t, f.where('NUMBER')!.from, t.words.length).length) return null
    onlyDesk(t)
    const b = t.look.bookingNumbered(ref)
    if (!b) return say(`There is no booking ${ref} here, and no room ${ref}.`)
    const r = tell(t, b, summary(t, b))
    return f.said(t, 'who', 'where') ? r : open(r)
  }),
  // Somebody calls, and the number on the telephone is all there is.
  question(`
    [(${OPEN}|who is|who has|who called from|who is calling from|who wrote from|whose is)] [number|phone number|email|email address] (PHONE|EMAIL)
    whose (number|phone|phone number|email|email address) is (PHONE|EMAIL)
  `, (f, t) => reachedBy(t, f.get('PHONE') ?? f.the('EMAIL'))),
  question(`
    [(what|which|any|are there|do we have)] [any] notes [(are there|do we have)] (for|on|about|of) GUEST
    [is there] any note (for|on|about) GUEST
    is there note (for|on|about) GUEST
    what are OWNER notes
    (does|has) GUEST [have] [any] [special] (note|notes|request|requests|wish|wishes)
    what are OWNER [special] (requests|wishes)
  `, (f, t) => notes(t, whose(f))),
  question(`
    (${OPEN}|read) [me] notes (for|on|about|of) GUEST
    (${OPEN}|read) [me] OWNER notes
    OWNER notes
  `, (f, t) => open(notes(t, whose(f)))),
  question(`
    (has|have|was|did) GUEST (been|been here|stayed|stayed here|stay|stay here|here) [before|already|earlier]
    how (often|many times) (has|was|did) GUEST (been here|stayed|stayed here|here|stay|stay here) [before]
    is GUEST (regular|regular guest|new|new guest|returning guest|known)
    when (was|did) GUEST (last here|here last|here before|here the last time|stay here last|stay last|last stay here|last stay)
    when was OWNER last (stay|visit)
  `, (f, t) => before(t, whose(f))),
  question(`
    [is there] (anything|something|what) [that] (i|we) (should|must|need to|have to) know about GUEST
    is there anything (special|important|to know) (about|for) GUEST
    is there anything (special|important) to know about GUEST
  `, (f, t) => {
    const r = notes(t, whose(f))
    return { ...r, say: `${summary(t, live(t, whose(f)))} ${r.say}` }
  }),
  // "Elena Ruiz 109": the name with the room, as it stands in many lists.
  question('GUEST [in] ROOM', (f, t) => {
    const who = whose(f)
    const room = f.the('ROOM').room
    const b = who.kind === 'name' && room ? who.bookings.find(b => isLiveNow(b) && t.look.roomOf(b)?.id === room.id) : undefined
    return b ? open(tell(t, b, summary(t, b))) : null
  }),
  question(`
    who is WRITER
    WRITER
    WRITER is (here|there|waiting)
  `, (f, t) => onlyWrote(t, f)),
  question(`
    (which|what) (room|rooms) (could|can|may|should|would|might) GUEST (have|get|take|move to|go to|use|sleep in)
    (which|what) (room|rooms) (is|are|would be) [still] (free|good|right|best|suitable|available|possible) for GUEST
    (which|what) (room|rooms) (can|could|should) (i|we) (give|give to|offer|offer to) GUEST
    where (can|could|should) (i|we) (move|put|place) GUEST [to]
    where (can|could|should) GUEST (go|move|sleep) [to]
    OWNER room is (too|very|so) (loud|noisy|small|dark|cold|hot|warm)
    OWNER room is not (nice|good|quiet|big enough|warm enough|quiet enough)
    GUEST (is|are) not (happy|satisfied|comfortable) (with|in) (her|his|their) room
    GUEST (is|are) unhappy (with|in) (her|his|their) room
    GUEST (is|are) in wrong room
    GUEST (does not like|do not like|hates|hate|complains about|complained about) (her|his|their) room
  `, (f, t) => roomsFor(t, whose(f))),
  question(`
    (which|what) (room|rooms) (is|are) [already] ready for GUEST [now|already]
    (is there|do we have|have we) (anything|something|any room|room|another room) [that is] ready [now|already] for GUEST [now|already]
    GUEST (does not want to|do not want to|can not|will not) wait [any longer|longer|anymore|any more] [for (her|his|their) room]
    GUEST (is|gets|are|get) tired of waiting
    GUEST does not like waiting
  `, (f, t) => roomsFor(t, whose(f), true)),
  question(`
    who is GUEST
    who is (guest|person) (called|named) GUEST
    (what|which) type [of room] (does|did|has) GUEST (have|book|booked)
    what (did|has) GUEST (book|booked)
    (check|tell) [me] [all] [about] GUEST
    (details|information) (of|for|about|on) GUEST
    (what|anything) about GUEST
    (what do we know|what do you know) about GUEST
    [(when|what) is] OWNER (dates|stay)
  `, (f, t) => whole(t, f)),
  question(`
    ${OPEN} [me] GUEST
    ${OPEN} [me] OWNER (booking|reservation|stay|details|page|profile|file)
    ${OPEN} [me] (booking|reservation|details|profile) (of|for) GUEST
    GUEST
    OWNER (booking|reservation|details)
  `, (f, t) => {
    const r = whole(t, f)
    return r && open(r)
  }),
]

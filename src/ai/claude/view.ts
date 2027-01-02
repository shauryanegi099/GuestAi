// The hotel in words, for Claude. Numbers of rooms and bookings, real dates, amounts as people write them. Email addresses and phone numbers are never in here: Claude hears only that there is one. Whatever people typed goes through masked(), and through quoted() when it is more than a name. Only what guests may be told goes out as it was written: the password of the wifi can be a long number too.
import { iso, sayTime, weekdayName, type Day, type Minutes } from '@/core/days'
import { jobOf } from '@/core/jobs'
import { taxesNow, taxSays } from '@/core/jobs/costs'
import { nightsOf, type Look } from '@/core/look'
import { homesOf } from '@/core/places'
import { totals, type Paid, type Report } from '@/core/report'
import { extraRate } from '@/core/tax'
import { CLEAN, ROLE, STATUS, type Booking, type Entry, type Role, type Room, type Staff, type Thread } from '@/core/types'
import { count, people, percent } from '@/core/words'
import type { Context } from '../types'
import { inQuotes, masked, quoted } from './mask'

/** "Thu 2026-12-24" */
export const date = (day: Day) => `${weekdayName(day, true)} ${iso(day)}`
const moment = (l: Look, at: number) => {
  const c = l.clock(at)
  return `${date(c.day)} ${sayTime(c.minutes)}`
}
/** The name of whoever stays. Some people write a telephone number behind it. */
const name = (l: Look, b: Booking) => masked(l.name(b), l)

const MOST = 60
export const lines = (all: readonly string[], none: string, most = MOST) => (all.length ? [...all.slice(0, most), ...(all.length > most ? [`and ${all.length - most} more. Ask for fewer days, or by name.`] : [])].join('\n') : none)

const money = (l: Look, due: number) => (due > 0 ? `${l.money(due)} to pay` : due < 0 ? `the hotel owes them ${l.money(-due)}` : 'nothing to pay')
const ready = (at: Minutes | null) => (at === null ? 'nobody knows when it is ready' : `ready at ${sayTime(at)}`)

/** One booking in one line. */
export function bookingLine(l: Look, b: Booking): string {
  const room = l.roomOf(b)
  const today = b.status === 'booked' && b.from <= l.today
  const at = room && today ? l.readyAt(room) : undefined
  const last = b.status === 'in' && b.to <= l.today
  return [
    `#${b.ref} ${name(l, b)}`, STATUS[b.status].toLowerCase(), `${date(b.from)} to ${date(b.to)}, ${count(nightsOf(b), 'night')}`, `${l.type(b.typeId).name}, ${people(b.people)}`,
    room ? `room ${room.number}` : 'no room yet',
    ...(b.status === 'booked' && b.from >= l.today ? [b.eta === null ? 'time of arrival unknown' : `arrives about ${sayTime(b.eta)}`] : []),
    ...(b.waitingSince !== null ? ['is here and waits'] : []),
    ...(last ? [b.to < l.today || l.time >= l.leavesBy(b) ? 'should have left already' : `leaves by ${sayTime(l.leavesBy(b))}`] : []),
    ...(at !== undefined ? [at === l.time ? 'room is ready' : ready(at)] : []),
    ...(b.prices.length || b.status !== 'booked' ? [money(l, l.bill(b).due)] : []),
    ...(today && !b.idSeen ? ['ID not seen'] : []),
  ].join(' | ')
}

export function bookingFull(l: Look, b: Booking): string {
  const g = l.guest(b)
  const bill = l.bill(b)
  const room = l.roomOf(b)
  const others = l.h.by('bookings', 'guest', g.id).filter(o => o.id !== b.id)
  const talk = l.h.by('threads', 'guest', g.id)
  return [
    bookingLine(l, b),
    `Booked through ${b.source || 'an unknown way'} on ${moment(l, b.madeAt)}. ${g.email ? 'There is an email address.' : 'No email address.'} ${g.phone ? 'There is a phone number.' : 'No phone number.'}`,
    ...(room ? [roomLine(l, room)] : []),
    ...(b.leaveBy !== null ? [`May leave as late as ${sayTime(b.leaveBy)}.`] : []),
    ...(b.status === 'booked' ? ['For check-in:', ...l.checklist(b).map(c => `  ${c.ok ? 'done' : 'open'}: ${c.key === 'report' ? quoted(c.text, l) : masked(c.text, l)}`)] : []),
    ...(b.bookedTo !== null && b.bookedTo !== b.to ? [`They were booked until ${date(b.bookedTo)}.`] : []),
    `Nights: ${bill.nights.map(n => `${date(n.day)} ${l.money(n.cents)}${n.used ? '' : ' (paid for, not used)'}`).join(', ') || 'none'}`,
    ...(bill.rows.length ? ['Bill:', ...bill.rows.map(({ line, gone }) => `  line ${line.id}: ${line.kind}, ${quoted(line.text, l)}, ${l.money(line.cents)}, ${moment(l, line.at)}, by ${masked(line.by, l)}${gone ? ' (taken back)' : ''}`)] : []),
    ...(bill.taxes.length ? [`Taxes and fees: ${bill.taxes.map(c => `${c.tax.name} ${l.money(c.cents)}${c.tax.included ? ' (in the prices)' : ''}`).join(', ')}`] : []),
    ...(b.taxFree ? [`Pays no taxes: ${quoted(b.taxFree, l)}`] : []),
    `Charged ${l.money(bill.charged)}, paid ${l.money(bill.paid)}, ${money(l, bill.due)}.`,
    ...l.h.by('notes', 'booking', b.id).map(n => `Note by ${masked(n.by, l)}, ${moment(l, n.at)}: ${quoted(n.text, l)}`),
    ...talk.map(t => `Conversation ${t.id}, ${t.open ? 'waits for an answer' : 'nothing open'}`),
    ...(others.length ? ['Other bookings of this guest:', ...others.slice(0, 10).map(o => `  ${bookingLine(l, o)}`)] : []),
  ].join('\n')
}

/** One room in one line, as it is now. */
export function roomLine(l: Look, r: Room): string {
  const inside = l.guestIn(r.id)
  const closed = l.stayOn(r.id, l.today)
  const cleaner = l.cleanerOf(r)
  const state = inside ? `#${inside.ref} ${name(l, inside)} is in it until ${date(inside.to)}` : closed?.bookingId === null ? `closed until ${date(closed.to)}: ${quoted(closed.reason, l)}` : 'empty'
  const at = l.readyAt(r)
  const by = l.hotel.secondLook && r.clean === 'clean' ? l.h.get('staff', r.cleanedBy) : undefined
  return [
    `Room ${r.number}`, l.type(r.typeId).name, `floor ${r.floor}`, state, CLEAN[r.clean].toLowerCase(),
    ...(cleaner ? [`on the list of ${masked(cleaner.name, l)}`] : []), ...(at !== null && at !== l.time ? [ready(at)] : []), ...(r.dnd ? ['do not disturb'] : []),
    ...(by ? [`cleaned by ${masked(by.name, l)}, somebody else has to look at it`] : []), ...(l.trouble(r.id) ? [quoted(l.troubleText(r.id), l)] : []),
  ].join(' | ')
}
export function roomFull(l: Look, r: Room): string {
  const next = l.ahead(r.id).filter(s => s.bookingId !== l.guestIn(r.id)?.id).slice(0, 12)
  return [
    roomLine(l, r),
    ...next.map(s => {
      const b = l.booking(s.bookingId)
      return `  ${date(s.from)} to ${date(s.to)}: ${b ? `#${b.ref} ${name(l, b)}` : `closed, ${quoted(s.reason, l)}`}`
    }),
    ...l.notices(r.id).map(n => `  report ${n.id}: ${n.kind}${n.text && `, ${quoted(n.text, l)}`}, by ${masked(n.by, l)}, ${moment(l, n.at)}`),
  ].join('\n')
}

/** What is free for every one of these nights. */
export function freeRooms(l: Look, from: Day, to: Day, some: { type?: string; people?: number } = {}): string {
  const n = to - from
  return lines(l.types.filter(t => (!some.type || t.id === some.type) && (!some.people || t.sleeps >= some.people)).map(t => {
    const fits = l.canSell(t.id, from, to)
    const rooms = l.freeRooms(t.id, from, to).map(r => r.number)
    const least = l.minStay(t.id, from)
    return `${t.name} (sleeps ${t.sleeps}): ${fits ? `${fits} can be booked for all nights, ${l.costs(t.id, from, to, some.people ?? null)} for ${count(n, 'night')}. Free rooms: ${rooms.slice(0, 40).join(', ')}${rooms.length > 40 ? ' and more' : ''}.` : `nothing for all nights${rooms.length ? `, because everything that is free is promised to guests who have no room yet` : ''}.`}${least > n ? ` The shortest stay from ${date(from)} is ${count(least, 'night')}.` : ''}`
  }), 'No room type fits that many people.')
}

/** Prices and what is left, night by night. */
export const nightTable = (l: Look, from: Day, to: Day) => lines(Array.from({ length: to - from }, (_, i) => from + i).map(d => `${date(d)}: ${l.types.map(t => {
  const [least, idea] = [l.minStay(t.id, d), l.priceIdea(t.id, d)]
  return `${t.name} ${l.money(l.price(t.id, d))}, ${l.left(t.id, d)} left${least > 1 ? `, at least ${count(least, 'night')}` : ''}${idea ? `, idea ${l.money(idea.price)} because ${idea.why}` : ''}`
}).join('; ')}`), 'No nights.', 92)

/** Who cleans what, in which order. */
export function cleaning(l: Look): string {
  const nobody = l.rooms.filter(r => !r.cleanerId && l.stateOf(r) === 'service')
  const work = (s: Staff) => l.plan(s.id).map(j => `  ${j.room.number}, ${j.over ? `not before cleaning ends at ${sayTime(l.hotel.cleanUntil)}` : `${sayTime(j.from)} to ${sayTime(j.to)}`}${j.service ? ', guest stays' : ''}${j.waitsFor ? `, after ${name(l, j.waitsFor)} has left${j.late ? ' (should be gone already)' : ''}` : ''}${j.room.clean === 'cleaning' ? ', being cleaned now' : ''}`)
  return [
    ...l.cleaners.map(s => [`${masked(s.name, l)}:`, ...(l.plan(s.id).length ? work(s) : ['  nothing left to do'])].join('\n')),
    ...(nobody.length ? [`Needs cleaning and nobody has it: ${nobody.map(r => r.number).join(', ')}`] : []),
    ...(l.rooms.some(r => r.dnd) ? [`Do not disturb: ${l.rooms.filter(r => r.dnd).map(r => r.number).join(', ')}`] : []),
    ...(l.hotel.secondLook && l.rooms.some(r => r.clean === 'clean') ? [`Clean, waiting for a second look: ${l.rooms.filter(r => r.clean === 'clean' && !l.guestIn(r.id)).map(r => r.number).join(', ')}`] : []),
    ...l.notices().map(n => `Report ${n.id} about ${l.room(n.roomId)?.number}: ${n.kind}${n.text && `, ${quoted(n.text, l)}`}, by ${masked(n.by, l)}`),
  ].join('\n') || 'Nobody cleans today and nothing is waiting.'
}

/** One payment, or money that was given back. */
export function paymentLine(l: Look, p: Paid): string {
  const b = l.booking(p.line.bookingId)
  return `${date(p.day)} ${sayTime(p.minutes)} | ${l.money(p.cents)} | ${p.way} | ${b ? `#${b.ref} ${name(l, b)}` : 'a booking from before'} | by ${masked(p.line.by, l)}${p.gone ? ' | taken back, does not count' : ''}`
}

const share = (x: number | null) => (x === null ? 'none' : percent(x))
export function reportText(l: Look, r: Report): string {
  const t = totals(r.days)
  const each = (cents: number | null) => (cents === null ? 'none' : l.money(cents))
  return [
    `${date(r.from)} to ${date(r.to)}, ${count(r.days.length, 'night')}`,
    `Sold ${t.sold} of ${t.rooms - t.closed} nights that could be sold (${share(t.full)}). Rooms ${l.money(t.room)}${t.unused ? ` (${l.money(t.unused)} of it for nights that were paid for and that nobody used)` : ''}, everything else on the bills ${l.money(t.other)}.${r.taxes.length ? ` Taxes ${l.money(t.taxes)}, not counted in either.` : ''} Money received ${l.money(t.received)}.`,
    `Average price of a sold night ${each(t.perSold)}, of every night that could be sold ${each(t.perRoom)}.`,
    `By where they booked: ${r.sources.map(s => `${s.key} ${count(s.nights, 'night')} ${l.money(s.cents)}`).join('; ') || 'nothing'}`,
    `By room type: ${r.types.map(s => `${l.h.get('types', s.key)?.name ?? 'removed type'} ${count(s.nights, 'night')} ${l.money(s.cents)}`).join('; ') || 'nothing'}`,
    ...(r.taxes.length ? [`Taxes and fees: ${r.taxes.map(x => `${x.name} ${x.rate}${x.fee ? ' (a fee of the hotel)' : ''}, ${count(x.times, 'time')} on ${l.money(x.on)}, ${l.money(x.cents)}`).join('; ')}${r.free.nights ? `; ${count(r.free.nights, 'night')} of guests who pay no taxes, ${l.money(r.free.cents)}` : ''}`] : []),
    `Money in and out: ${r.money.map(m => `${m.text} ${l.money(m.cents)} (${m.count} times)`).join('; ') || 'nothing'}`,
    ...(r.days.length <= 40 ? r.days.map(d => `  ${date(d.day)}: ${d.sold} sold, ${d.closed} closed, of ${d.rooms}; rooms ${l.money(d.room)}, other ${l.money(d.other)}, received ${l.money(d.received)}`) : []),
  ].join('\n')
}

const last = (l: Look, t: Thread) => l.h.by('messages', 'thread', t.id).at(-1)
export function conversations(l: Look): string {
  return lines(l.h.all('threads').filter(t => t.open).sort((a, b) => a.at - b.at).map(t => {
    const [b, m] = [t.guestId ? l.h.by('bookings', 'guest', t.guestId).at(-1) : undefined, last(l, t)]
    return `${t.id} | ${masked(t.name, l)}${b ? ` #${b.ref}` : ''} | ${t.via} | ${m ? `${moment(l, m.at)} | ${m.from === 'guest' ? 'the guest wrote' : 'the hotel wrote'} ${quoted(masked(m.text, l).slice(0, 200))}` : 'empty'}`
  }), 'Nobody waits for an answer.')
}
export function conversation(l: Look, t: Thread): string {
  const e = t.enquiry
  return [
    `Conversation ${t.id} with ${masked(t.name, l)}, through ${t.via}, ${t.open ? 'waits for an answer' : 'nothing open'}`,
    ...(e ? [`They ask for ${people(e.people)}, ${date(e.from)} to ${date(e.to)}.`] : []),
    ...l.h.by('messages', 'thread', t.id).slice(-20).map(m => `${moment(l, m.at)}, ${m.from === 'guest' ? 'the guest' : `the hotel (${masked(m.by, l)})`} wrote: ${quoted(m.text, l)}`),
  ].join('\n')
}

/** Whether somebody with this role could have done all of this, and so may also take it back. */
export const mayUndo = (e: Entry, role: Role) => e.jobs.every(j => jobOf(j)?.who.includes(role) ?? true)
const CAN: Record<Entry['undo'], string> = { yes: 'can be taken back', final: 'cannot be taken back', undone: 'already taken back', undo: 'this took something back' }
export const record = (l: Look, entries: readonly Entry[], role: Role, text = '') => lines(entries.filter(e => !text || e.lines.some(s => s.toLowerCase().includes(text.toLowerCase()))).map(e => `${e.id} | ${moment(l, e.at)} | ${masked(e.by, l)}${e.via === 'ai' ? ' with Guest AI' : ''} | ${quoted(e.lines.join('; '), l)} | ${e.undo === 'yes' && !mayUndo(e, role) ? 'only a manager can take it back' : CAN[e.undo]}`), 'Nothing like that in the newest entries of the record.', 40)

/** What somebody has to deal with now, so that nobody has to ask for it. */
function open(l: Look, cleaner: boolean): string[] {
  const some = (all: readonly string[]) => (all.length > 6 ? `${all.slice(0, 6).join(', ')} and ${all.length - 6} more` : all.join(', '))
  const [who, rooms] = [(b: Booking) => `#${b.ref} ${name(l, b)}`, l.rooms.filter(r => l.trouble(r.id)).map(r => r.number)]
  const all: [string, string[]][] = cleaner ? [] : [
    ['At the desk and waiting', l.atTheDesk().map(who)],
    ['Should have left already', [...l.leaving(), ...l.staying()].filter(b => b.to < l.today || (b.to === l.today && l.time >= l.leavesBy(b))).map(who)],
    ['Cannot get their room because somebody is still in it', l.shutOut().map(x => `${who(x.booking)} (room ${x.room.number}, ${who(x.inside)})`)],
    ['Did not arrive', l.missed().map(who)],
    ['Have left or cancelled, and the bill is not settled', l.unsettled().map(u => `${who(u.booking)} (${money(l, u.due)})`)],
    ['Conversations that wait for an answer', l.h.all('threads').filter(t => t.open).map(t => masked(t.name, l))],
  ]
  return [...all, ['Rooms with a report', rooms] as [string, string[]]].flatMap(([what, names]) => (names.length ? [`${what}: ${some(names)}`] : []))
}
/** What Claude always knows before it looks anything up. */
export function hotelNow(l: Look, by: { name: string; role: Staff['role'] }, on: Context): string {
  const [n, night, h] = [l.counts(), l.night(l.today), l.hotel]
  const cleaner = by.role === 'cleaner'
  const [b, room, thread] = [l.booking(on.booking), l.room(on.room), l.h.get('threads', on.thread)]
  const team = l.h.all('staff').filter(s => s.active)
  return [
    `${h.name}. It is ${sayTime(l.time)} on ${date(l.today)}. The day changes at ${sayTime(h.dayStarts)}, so until then it is still this day.`,
    `Check-in from ${sayTime(h.checkInFrom)}, check-out by ${sayTime(h.checkOutBy)}. Rooms are cleaned from ${sayTime(h.cleanFrom)} to ${sayTime(h.cleanUntil)}${h.serviceEvery ? `, during a stay ${h.serviceEvery === 1 ? 'every day' : `every ${h.serviceEvery} days`}` : ', during a stay only when somebody asks'}.${h.secondLook ? ' A second person looks at every clean room before a guest gets it.' : ''}${cleaner ? '' : ` All amounts are in ${h.currency}.`}`,
    ...l.types.map(t => {
      const rooms = l.rooms.filter(r => r.typeId === t.id).map(r => r.number)
      return `${t.name}: ${t.beds}, sleeps ${t.sleeps}${cleaner ? '' : `, usually ${l.money(t.price)}`}, ${count(rooms.length, 'room')}${rooms.length <= 120 ? `: ${rooms.join(', ')}` : ''}`
    }),
    ...(cleaner ? [] : [`Currency ${h.currency}, time zone ${h.timezone}. The building has ${count(h.building.floors, 'floor')}.`]),
    `Now: ${n.occupied} occupied, ${n.available} available, ${n.service} being prepared, ${n.closed} closed.${cleaner ? '' : ` Tonight ${night.sold} of ${night.total} are sold and ${night.free} are free.`}`,
    `Today: ${l.arriving().length} arriving, ${l.leaving().length} leaving, ${l.staying().length} staying.`,
    ...open(l, cleaner),
    `The team: ${team.map(s => `${masked(s.name, l)} (${ROLE[s.role].toLowerCase()}${s.awayOn === l.today ? ', not here today' : ''})`).join(', ')}.`,
    ...(cleaner ? [] : [
      taxesNow(l).length ? `Taxes and fees: ${taxesNow(l).map(t => `${taxSays(l, t)}${t.from > l.today ? `, from ${date(t.from)}` : ''}${t.until === null ? '' : `, until the night before ${date(t.until)}`}`).join('; ')}.` : 'No taxes are set up. Every price is what the guest pays.',
      h.extras.length ? `Extras: ${h.extras.map(x => `${x.name} ${extraRate(x, h.currency)}`).join('; ')}.` : 'There is no list of extras.',
    ]),
    ...(Object.keys(h.facts).length ? ['What guests may be told:', ...Object.entries(h.facts).map(([k, v]) => `  ${k}: ${inQuotes(v)}`)] : cleaner ? [] : ['Nobody has written down anything that guests may be told yet.']),
    `You talk with ${masked(by.name, l)}, ${ROLE[by.role].toLowerCase()}.`,
    ...(on.screen ? [`They are on the page ${on.screen}${on.day !== undefined ? `, at ${date(on.day)}` : ''}.`] : []),
    ...(on.nights && on.nights.to > on.nights.from ? [on.nights.to - on.nights.from === 1 ? `The page shows the night of ${date(on.nights.from)}. A question without a time means this night.` : `The page shows the nights from ${date(on.nights.from)} to ${date(on.nights.to - 1)}. A question about numbers without a time means these nights.`] : []),
    ...(b ? [`Open in front of them, or spoken about last: ${bookingLine(l, b)}`] : []),
    ...(room ? [`${b ? 'And' : 'Open in front of them, or spoken about last:'} ${roomLine(l, room)}`] : []),
    ...(thread ? [`Open in front of them: conversation ${thread.id} with ${masked(thread.name, l)}`] : []),
  ].join('\n')
}

/** Who they are together, without a name. */
export function guestKinds(l: Look, all: readonly Booking[]): string {
  const { places, parts, known, unknown } = homesOf(l, all)
  const by = new Map<string, number>()
  for (const b of all) by.set(b.source || 'unknown', (by.get(b.source || 'unknown') ?? 0) + 1)
  const line = (x: readonly { name: string; count: number }[]) => x.map(p => `${p.name} ${p.count}`).join(', ')
  return [
    `${all.length} bookings, ${all.reduce((n, b) => n + b.people, 0)} people, ${(all.reduce((n, b) => n + b.to - b.from, 0) / all.length).toFixed(1)} nights on average.`,
    `Alone ${all.filter(b => b.people < 2).length}, two together ${all.filter(b => b.people === 2).length}, three or more ${all.filter(b => b.people > 2).length}.`,
    `Booked through: ${line([...by].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count))}.`,
    known ? `Live in (bookings): ${line(places)}. By part of the country: ${line(parts)}. Not known for ${unknown}.` : 'Nobody has written down where they live. editGuest can write it down.',
  ].join('\n')
}

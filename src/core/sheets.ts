// The papers of a hotel: a guest folio, an invoice, a registration card, a confirmation, the lists of a day, and whatever else somebody writes. Every fact on them comes from the hotel as it is now. Pure, so that the browser, the server and the tests all have the same ones.
import { fullDay, partsOf, sayTime, type Day } from './days'
import type { Look } from './look'
import type { Cents } from './money'
import { onTopOf, type With } from './tax'
import { paperOf } from './paper'
import { STATUS, type Booking, type Id } from './types'
import { count, natural, people, upperFirst } from './words'

export const FOR_ONE = { folio: 'guest folio', invoice: 'invoice', card: 'registration card', confirmation: 'confirmation' } as const
export const FOR_ALL = { arrivals: 'arrivals', departures: 'departures', guests: 'guest list', cleaning: 'cleaning list', day: 'summary of the day' } as const
export type OnePaper = keyof typeof FOR_ONE
export type ListPaper = keyof typeof FOR_ALL
/** Which paper is meant. Only an own one brings its words along. */
export type SheetAsk =
  /** to: who it is made out to, when that is not the guest. */
  | { kind: OnePaper; booking: Id; to?: string }
  | { kind: ListPaper; day?: Day }
  | { kind: 'own'; title: string; about?: string; text?: string[]; head?: string[]; rows?: string[][] }

export interface Said {
  label: string
  text: string
}
export interface Sheet {
  title: string
  /** What a computer calls it when it saves it. */
  file: string
  /** Large, at the top left. */
  name: string
  under: string[]
  hotel: { name: string; lines: string[] }
  facts: Said[]
  /** right: the columns with sums. */
  table: { head: string[]; right: number[]; rows: string[][] } | null
  /** What stands in the place of an empty table. */
  none: string
  sums: { text: string; value: string; strong?: boolean }[]
  text: string[]
  /** Lines for somebody to write on. */
  write: string[]
}

const minus = (text: string) => text.replace(/^-/, '−')
const base = (l: Look, title: string, name: string): Sheet => {
  const { address = '', phone, email, taxNumber } = l.hotel.contact
  return {
    title, name, file: `${title}, ${name}, ${l.hotel.name}`, under: [], facts: [], table: null, none: '', sums: [], text: [], write: [],
    hotel: { name: l.hotel.name, lines: [...address.split('\n'), phone ?? '', email ?? '', taxNumber ? `Tax number ${taxNumber}` : ''].filter(Boolean) },
  }
}
/** "Mon 28 Dec 2026": a paper is still read in years. */
const dated = (l: Look, day: Day) => `${l.day(day)} ${partsOf(day).year}`
const reach = (l: Look, b: Booking) => [l.guest(b).email, l.guest(b).phone].filter(Boolean)
const typeOf = (l: Look, b: Booking) => l.type(l.roomOf(b)?.typeId ?? b.typeId).name
const stay = (l: Look, b: Booking): Said[] => [
  { label: 'Check-in', text: dated(l, b.from) },
  { label: 'Check-out', text: dated(l, b.to) },
  { label: 'Nights', text: String(b.to - b.from) },
  { label: 'Guests', text: String(b.people) },
  { label: 'Room', text: [l.roomOf(b)?.number, typeOf(l, b)].filter(Boolean).join(', ') },
]

interface Entry {
  day: Day
  what: string
  room: string
  charge: Cents | null
  paid: Cents | null
}
/** Everything on the bill, night by night. The taxes stand right below what they were charged on. */
export function entriesOf(l: Look, b: Booking): Entry[] {
  const bill = l.bill(b)
  const inRoom = (day: Day) => {
    const s = l.stays(b).find(s => s.from <= day && day < s.to)
    return (s ? l.room(s.roomId) : l.roomOf(b))?.number ?? ''
  }
  const withIt = (day: Day, room: string, { all, onTop }: With): Entry[] => {
    const spared = onTop - onTopOf(all)
    return [
      ...all.filter(c => !c.tax.included).map(c => ({ day, what: c.tax.name, room, charge: c.cents, paid: null })),
      ...(spared ? [{ day, what: 'Taxes in the price, not charged', room, charge: spared, paid: null }] : []),
    ]
  }
  const nights = bill.nights.flatMap((n, i): Entry[] => {
    const room = inRoom(n.day)
    return [{ day: n.day, what: n.used ? typeOf(l, b) : `${typeOf(l, b)}, not used`, room, charge: n.cents, paid: null }, ...withIt(n.day, room, l.taxesOfNight(b, i, n.cents))]
  })
  const lines = bill.rows.filter(r => !r.gone).flatMap(({ line }): Entry[] => {
    const { day } = l.clock(line.at)
    if (line.kind === 'payment' || line.kind === 'refund') return [{ day, what: line.text, room: '', charge: null, paid: -line.cents }]
    return [{ day, what: line.text, room: '', charge: line.cents, paid: null }, ...withIt(day, '', l.taxesOfLine(b, line))]
  })
  // What belongs together stays together, because sorting keeps the order within a day.
  return [...nights, ...lines].sort((x, y) => x.day - y.day)
}

function folio(l: Look, b: Booking, to = ''): Sheet {
  const { charged, paid, due } = l.bill(b)
  const money = (c: Cents | null) => (c === null ? '' : minus(l.money(c)))
  const [name, ...more] = (to.trim() || l.person(b)).split('\n')
  return {
    ...base(l, 'Guest folio', name!), under: [`Booking ${b.ref}`, ...more, ...reach(l, b)],
    facts: [...stay(l, b), { label: 'Booked on', text: dated(l, l.clock(b.madeAt).day) }, { label: 'Booked through', text: b.source }],
    table: { head: ['Date', 'Item', 'Room', 'Charge', 'Payment'], right: [3, 4], rows: entriesOf(l, b).map(e => [l.day(e.day), e.what, e.room, money(e.charge), money(e.paid)]) },
    sums: [{ text: 'Total charges', value: money(charged) }, { text: 'Total payments', value: money(paid) }, balance(l, due)],
    text: b.taxFree ? [`No taxes: ${b.taxFree}`] : [],
  }
}
const balance = (l: Look, due: Cents) => ({ text: due > 0 ? 'Still to pay' : due < 0 ? 'To give back' : 'Paid in full', value: l.money(Math.abs(due)), strong: true })

function invoice(l: Look, b: Booking, to = ''): Sheet {
  const p = paperOf(l, b)
  const money = (c: Cents) => minus(l.money(c))
  const [name, ...more] = (to.trim() || l.person(b)).split('\n')
  return {
    ...base(l, 'Invoice', name!), under: [`Invoice ${p.number}`, ...more], facts: [{ label: 'Date', text: dated(l, p.day) }, ...stay(l, b)],
    table: { head: ['Item', '', 'Amount'], right: [2], rows: p.rows.map(r => [r.text, r.more, money(r.cents)]) },
    sums: [
      ...(p.onTop.length ? [{ text: 'Together', value: money(p.sum) }, ...p.onTop.map(r => ({ text: `${r.text}, ${r.more}`, value: r.key === 'free' ? '' : money(r.cents) }))] : []),
      { text: 'Total', value: money(p.total), strong: true }, ...p.paid.map(r => ({ text: `${r.text}, ${r.more}`, value: money(r.cents) })), balance(l, p.due),
    ],
    text: p.inside.length ? [`In these prices: ${p.inside.map(r => `${r.text}, ${r.more}: ${money(r.cents)}`).join('. ')}.`] : [],
  }
}

function card(l: Look, b: Booking): Sheet {
  const { email, phone } = l.guest(b)
  const bill = l.bill(b)
  return {
    ...base(l, 'Registration card', l.person(b)), under: [`Booking ${b.ref}`, ...reach(l, b)], facts: [...stay(l, b), { label: 'Total', text: l.money(bill.charged) }, { label: 'Paid', text: l.money(bill.paid) }],
    write: ['Home address', ...(phone ? [] : ['Phone']), ...(email ? [] : ['Email']), 'ID or passport number', 'License plate', 'Date', 'Signature'],
  }
}

function confirmation(l: Look, b: Booking): Sheet {
  const { hotel } = l
  const { charged, paid, due } = l.bill(b)
  const over = b.status !== 'booked' && b.status !== 'in'
  return {
    ...base(l, 'Booking confirmation', l.person(b)), under: [`Booking ${b.ref}`, ...reach(l, b)],
    facts: [...stay(l, b), ...(over ? [{ label: 'Now', text: upperFirst(STATUS[b.status]) }] : [])],
    sums: [{ text: `${count(b.to - b.from, 'night')}, ${people(b.people)}`, value: l.money(charged) }, ...(paid ? [{ text: 'Paid', value: l.money(paid) }] : []), balance(l, due)],
    text: over ? [] : [`Your room is ready for you from ${sayTime(hotel.checkInFrom)}. Please leave it by ${sayTime(l.leavesBy(b))} on your last day.`, ...Object.values(hotel.facts).map(x => x.trim()).filter(Boolean)],
  }
}

const roomFirst = (l: Look) => (a: Booking, b: Booking) => natural(l.roomOf(a)?.number ?? '~', l.roomOf(b)?.number ?? '~') || natural(l.name(a), l.name(b))
function list(l: Look, kind: ListPaper, day = l.today): Sheet {
  const owes = (b: Booking) => minus(l.money(l.bill(b).due))
  const on = kind === 'arrivals' || kind === 'departures' ? day : l.today
  const sheet = { ...base(l, upperFirst(FOR_ALL[kind]), fullDay(on)) }
  const table = (head: string[], right: number[], rows: string[][], none: string, facts: Said[] = []): Sheet => ({ ...sheet, table: rows.length ? { head, right, rows } : null, none, facts })
  if (kind === 'arrivals') {
    const all = [...l.arriving(on)]
    return table(['Time', 'Guest', 'Room', 'Type', 'Nights', 'People', 'To pay'], [6], all.map(b => [b.eta === null ? '' : sayTime(b.eta), l.name(b), l.roomOf(b)?.number ?? 'none yet', typeOf(l, b), String(b.to - b.from), String(b.people), owes(b)]), 'Nobody arrives.', [{ label: 'Arriving', text: count(all.length, 'booking') }, { label: 'People', text: String(all.reduce((n, b) => n + b.people, 0)) }])
  }
  if (kind === 'departures') {
    const all = (on === l.today ? l.leaving() : [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].filter(b => b.to === on)).slice().sort(roomFirst(l))
    return table(['Room', 'Guest', 'Leaves by', 'People', 'To pay'], [4], all.map(b => [l.roomOf(b)?.number ?? '', l.name(b), sayTime(l.leavesBy(b)), String(b.people), owes(b)]), 'Nobody leaves.', [{ label: 'Leaving', text: count(all.length, 'booking') }])
  }
  if (kind === 'guests') {
    const all = [...l.h.by('bookings', 'status', 'in')].sort(roomFirst(l))
    return table(['Room', 'Guest', 'People', 'Since', 'Until', 'To pay'], [5], all.map(b => [l.roomOf(b)?.number ?? '', l.name(b), String(b.people), l.day(b.from), l.day(b.to), owes(b)]), 'Nobody is in the house.', [{ label: 'Rooms', text: String(all.length) }, { label: 'People', text: String(all.reduce((n, b) => n + b.people, 0)) }])
  }
  if (kind === 'cleaning') {
    const nobody = l.rooms.filter(r => !r.cleanerId && l.stateOf(r) === 'service')
    const rows = [...l.cleaners.flatMap(s => l.plan(s.id).map(j => [s.name, j.room.number, j.over ? 'after hours' : `${sayTime(j.from)} to ${sayTime(j.to)}`, j.service ? 'Guest stays' : 'Full clean', ''])), ...nobody.map(r => ['Nobody yet', r.number, '', 'Full clean', ''])]
    return table(['Who', 'Room', 'When', 'What', 'Done'], [], rows, 'Nothing has to be cleaned.')
  }
  const now = l.counts()
  const night = l.night(l.today)
  const open = [...l.leaving(), ...l.staying()].filter(b => l.bill(b).due > 0).sort(roomFirst(l))
  return {
    ...table(['Room', 'Guest', 'Leaves', 'To pay'], [3], open.map(b => [l.roomOf(b)?.number ?? '', l.name(b), l.day(b.to), owes(b)]), 'Everybody in the house has paid.', [
      { label: 'Sold tonight', text: `${night.sold} of ${night.total}` }, { label: 'Free tonight', text: String(night.free) }, { label: 'Still to arrive', text: String(l.arriving().length) }, { label: 'Still to leave', text: String(l.leaving().length) },
      { label: 'Staying', text: String(l.staying().length) }, { label: 'To be prepared', text: String(now.service) }, { label: 'Closed', text: String(now.closed) }, { label: 'Without a room', text: String(l.unplaced().length) },
    ]),
    sums: open.length ? [{ text: 'Open bills in the house', value: l.money(open.reduce((n, b) => n + l.bill(b).due, 0)), strong: true }] : [],
  }
}

const NUMBER = /^[-−+]?\p{Sc}?\s?[-−]?\d[\d.,\s]*\p{Sc}?%?$/u
/** null: the booking is not here any more. */
export function sheetOf(l: Look, ask: SheetAsk): Sheet | null {
  if (ask.kind === 'own') {
    const { head = [], rows = [], title } = ask
    const wide = Math.max(head.length, ...rows.map(r => r.length))
    const even = (r: string[]) => Array.from({ length: wide }, (_, i) => r[i] ?? '')
    const right = Array.from({ length: wide }, (_, i) => i).filter(i => i > 0 && rows.some(r => r[i]) && rows.every(r => !r[i] || NUMBER.test(r[i]!.trim())))
    return { ...base(l, ask.about ?? fullDay(l.today), title), file: `${title}, ${l.hotel.name}`, text: ask.text ?? [], table: rows.length ? { head: even(head), right, rows: rows.map(even) } : null }
  }
  if (!('booking' in ask)) return list(l, ask.kind, ask.day)
  const b = l.booking(ask.booking)
  if (!b) return null
  return ask.kind === 'folio' ? folio(l, b, ask.to) : ask.kind === 'invoice' ? invoice(l, b, ask.to) : ask.kind === 'card' ? card(l, b) : confirmation(l, b)
}

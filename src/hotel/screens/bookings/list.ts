// The list of bookings as plain data: who is in it, in which order, who comes first because they need something, and what a line says. Pure.
import { dayOf, partsOf, shortDate, weekdayName, type Day } from '@/core/days'
import { isOpen, sameTaxes, type Look } from '@/core/look'
import type { Cents } from '@/core/money'
import { STATUS, type Booking, type Id, type Line, type Tax } from '@/core/types'
import { count, natural, people } from '@/core/words'
import { BACK } from '../../parts/past'
import { isUsual, type Column, type Filter, type Time } from './filter'

/** So many of those who need something stand first. The others are one press away. */
const FEW = 5

export type Need = 'unplaced' | 'pay' | 'back'
export const NEEDS: Record<Need, string> = { unplaced: 'No room yet', pay: 'Still to pay', back: 'Money to give back' }
export type Item =
  | { kind: 'booking'; id: Id; b: Booking }
  | { kind: 'head'; id: string; text: string; n: number | null }
  /** More of them than stand here. */
  | { kind: 'more'; id: string; need: Need; n: number }
type Row = Extract<Item, { kind: 'booking' }>

// ---- money
const known = new WeakMap<Booking, { lines: readonly Line[]; taxes: readonly Tax[]; charged: Cents; due: Cents }>()
/** What a booking costs and what is open. It only changes with the booking, one of its lines or the taxes, so it is worked out once. */
export function sums(l: Look, b: Booking): { charged: Cents; due: Cents } {
  const lines = l.h.by('lines', 'booking', b.id)
  const { taxes } = l.hotel
  let now = known.get(b)
  if (now?.lines !== lines || !sameTaxes(now.taxes, taxes)) {
    const { charged, due } = l.bill(b)
    known.set(b, (now = { lines, taxes, charged, due }))
  }
  return now
}

// ---- who is in it
/** It was called off, or nobody came. */
const ended = (b: Booking) => b.status === 'cancelled' || b.status === 'noshow'
/** Still to come or here, or called off for a day that is still to come. */
const ahead = (b: Booking, today: Day) => isOpen(b) || (ended(b) && b.from >= today)

/** The list needs bookings that this browser may not have. Everybody who is open or has money open is here in any case. */
export function wantsOlder(f: Filter, today: Day): boolean {
  if (f.pay || f.status === 'unplaced' || f.status === 'booked' || f.status === 'in' || f.time === 'next') return false
  return typeof f.time === 'string' || f.time.from < today - BACK
}
/** Nobody was here before the hotel had a room. */
export const beganOn = (l: Look): Day => l.h.all('rooms').reduce((day, r) => Math.min(day, r.since), l.today)
/** The first day of the month that lies so many months before this day. 0: of its own month. */
export function monthsBefore(day: Day, many: number): Day {
  const { year, month } = partsOf(day)
  const n = year * 12 + month - 1 - many
  return dayOf(Math.floor(n / 12), (n % 12) + 1, 1)!
}

/** since: nobody who came before this day, because some of them are missing. */
function rowsFor(l: Look, f: Filter, since: Day): Row[] {
  const { today } = l
  const loose = new Set(l.unplaced())
  const open = new Set(l.unsettled().map(x => x.booking))
  const { time, status, source, pay } = f
  const rows: Row[] = []
  for (const b of l.h.all('bookings')) {
    if (source !== null && b.source !== source) continue
    if (status !== null && (status === 'unplaced' ? !loose.has(b) : b.status !== status)) continue
    if (typeof time === 'object' ? b.from > time.to || b.to < time.from : time === 'next' ? !ahead(b, today) && !open.has(b) : time === 'past' && ahead(b, today)) continue
    if (typeof time === 'string' && b.from < since && !isOpen(b) && !open.has(b)) continue
    if (!pay || sums(l, b).due > 0) rows.push({ kind: 'booking', id: b.id, b })
  }
  return rows
}

// ---- in which order
const ORDER = { in: 0, booked: 1, out: 2, cancelled: 3, noshow: 4 } as const
const KEYS: Record<Column, (l: Look, b: Booking) => string | number> = {
  guest: (l, b) => l.name(b),
  room: (l, b) => l.roomOf(b)?.number ?? '',
  arrives: (_, b) => b.from,
  leaves: (_, b) => b.to,
  status: (_, b) => ORDER[b.status],
  source: (_, b) => b.source,
  total: (l, b) => sums(l, b).charged,
  pay: (l, b) => sums(l, b).due,
}
/** By one column, and where it is the same by arrival. Whoever has nothing in this column is last, in both directions. */
function ordered(l: Look, rows: readonly Row[], { by, down }: Filter['sort']): Row[] {
  const key = KEYS[by]
  const way = down ? -1 : 1
  const none = (k: string | number) => (k === '' || (k === 0 && (by === 'total' || by === 'pay')) ? 1 : 0)
  return rows.map(r => ({ r, k: key(l, r.b) })).sort((x, y) => {
    const [a, b] = [x.k, y.k]
    const first = none(a) - none(b) || way * (typeof a === 'string' ? natural(a, b as string) : a - (b as number))
    return first || (by === 'arrives' ? way : 1) * (x.r.b.from - y.r.b.from || x.r.b.ref - y.r.b.ref)
  }).map(x => x.r)
}

/** Whoever has to be asked for money today: they leave, or they have left. */
function needOf(l: Look): (b: Booking) => Need | null {
  const need = new Map<Booking, Need>()
  for (const { booking, due } of l.unsettled()) need.set(booking, due > 0 ? 'pay' : 'back')
  for (const b of l.leaving()) if (sums(l, b).due > 0) need.set(b, 'pay')
  for (const b of l.unplaced()) need.set(b, 'unplaced')
  return b => need.get(b) ?? null
}

/** many: how many bookings. The heads do not count. */
export function listOf(l: Look, f: Filter, since: Day = -Infinity): { items: Item[]; many: number } {
  const rows = ordered(l, rowsFor(l, f, since), f.sort)
  const many = rows.length
  // Somebody who sorts by a column or asks for some of them wants exactly that.
  if (!isUsual(f) || f.pay || f.status || typeof f.time === 'object') return { items: rows, many }
  const need = needOf(l)
  const first: Item[] = []
  const placed = new Set<Row>()
  for (const which of ['unplaced', 'pay', 'back'] as const) {
    const mine = rows.filter(r => need(r.b) === which)
    if (!mine.length) continue
    const shown = which === 'back' || mine.length <= FEW + 1 ? mine : mine.slice(0, FEW)
    first.push({ kind: 'head', id: `head ${which}`, text: NEEDS[which], n: mine.length }, ...shown)
    if (shown.length < mine.length) first.push({ kind: 'more', id: `more ${which}`, need: which, n: mine.length })
    for (const r of shown) placed.add(r)
  }
  const rest = rows.filter(r => !placed.has(r))
  return { items: !first.length ? rest : rest.length ? [...first, { kind: 'head', id: 'head rest', text: 'Everyone else', n: null }, ...rest] : first, many }
}

// ---- what a line says
export interface DayText {
  /** "Sun", left out on a phone. */
  week: string
  date: string
}
export interface Words {
  name: string
  people: string
  room: string
  /** They still need one. */
  loose: boolean
  type: string
  arrives: DayText
  leaves: DayText
  nights: string
  status: string
  /** Somebody should look at it. */
  late: boolean
  /** It was called off. */
  off: boolean
  source: string
  total: string
  pay: string
  /** The guest has to pay it, not the hotel. */
  owes: boolean
  /** The whole line, for whoever goes through the list without seeing it. */
  says: string
}
export function wordsOf(l: Look, b: Booking): Words {
  const day = (d: Day): DayText => (d === l.today ? { week: '', date: 'Today' } : { week: weekdayName(d, true), date: shortDate(d, l.today) })
  const room = l.roomOf(b)
  const loose = b.status === 'booked' && !room
  const { charged, due } = sums(l, b)
  const off = ended(b)
  const missed = b.status === 'booked' && b.from < l.today
  const over = b.status === 'in' && l.tooLate(b)
  const status = missed ? 'Not here yet' : over ? 'Should have left' : STATUS[b.status]
  const name = l.name(b)
  const pay = due > 0 ? l.money(due, true) : due < 0 ? `${l.money(-due, true)} back` : ''
  const text = (t: DayText) => (t.week ? `${t.week} ${t.date}` : 'today')
  return {
    name, room: room?.number ?? '', loose, status, late: missed || over, off, source: b.source, pay, owes: due > 0,
    people: people(b.people),
    type: l.h.get('types', b.typeId)?.name ?? '',
    arrives: day(b.from), leaves: day(b.to), nights: count(b.to - b.from, 'night'),
    total: charged ? l.money(charged, true) : '',
    says: [name, room ? `room ${room.number}` : loose ? 'no room yet' : '', `${text(day(b.from))} to ${text(day(b.to))}`, status.toLowerCase(), b.source, due > 0 ? `${l.money(due, true)} to pay` : due < 0 ? `${l.money(-due, true)} to give back` : ''].filter(Boolean).join(', '),
  }
}
/** "$1,240.50" of everybody in the list. */
export const owedBy = (l: Look, items: readonly Item[]): Cents => items.reduce((n, x) => n + (x.kind === 'booking' ? Math.max(0, sums(l, x.b).due) : 0), 0)

export function titleOf(f: Filter, many: number, all: boolean): string {
  if (all) return many ? count(many, 'booking').replace(/^(\d+)(\d{3}) /, '$1,$2 ') : 'No bookings'
  return f.time === 'past' ? 'Past bookings' : f.time === 'all' ? 'All bookings' : 'Bookings'
}
/** "8 to 10 Jan", "28 Dec to 3 Jan", "Fri 8 Jan" */
export function datesOf(time: Exclude<Time, string>, today: Day): string {
  const { from, to } = time
  if (from === to) return `${weekdayName(from, true)} ${shortDate(from, today)}`
  const [a, b] = [partsOf(from), partsOf(to)]
  return `${a.year === b.year && a.month === b.month ? a.date : shortDate(from, a.year === b.year ? from : today)} to ${shortDate(to, today)}`
}

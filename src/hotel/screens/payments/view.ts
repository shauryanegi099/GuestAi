// What the page Payments says, as plain data: the money that came in, how it came, and who still owes some. Pure.
import { fromIso, iso, sayTime, shortDay, type Day } from '@/core/days'
import type { Look } from '@/core/look'
import { amountText, type Cents } from '@/core/money'
import { monthAt, monthsIn, type Paid, type Period } from '@/core/report'
import type { Booking } from '@/core/types'
import type { Params } from '../../place'
import { beginsAt, csv, datesOf, fileNamed, MOST, same } from '../reports/view'

// ---- which days
export type { Period } from '@/core/report'
export const TIMES = { today: 'Today', yesterday: 'Yesterday', last7: 'Last 7 days', month: 'This month', before: 'Last month' } as const
export type Time = keyof typeof TIMES
export interface Chosen extends Period {
  /** null: days of their own choice. */
  time: Time | null
}
export function timeOf(t: Time, today: Day): Period {
  switch (t) {
    case 'today': return { from: today, to: today + 1 }
    case 'yesterday': return { from: today - 1, to: today }
    case 'last7': return { from: today - 6, to: today + 1 }
    case 'month': return { from: monthAt(today, 0), to: monthAt(today, 1) }
    case 'before': return { from: monthAt(today, -1), to: monthAt(today, 0) }
  }
}
/** What the address asks for: ?show=yesterday, or ?from=2026-12-21&to=2026-12-27 with both days in it. */
export function readTimes(params: Readonly<Record<string, string | undefined>>, l: Look): Chosen {
  const [from, last] = [fromIso(params.from ?? ''), fromIso(params.to ?? '')]
  if (from !== null && last !== null && last >= from && last - from < MOST && from <= l.today && last >= beginsAt(l) - MOST) {
    const p = { from, to: last + 1 }
    return { ...p, time: (Object.keys(TIMES) as Time[]).find(k => same(timeOf(k, l.today), p)) ?? null }
  }
  const time = params.show && Object.hasOwn(TIMES, params.show) ? (params.show as Time) : 'today'
  return { ...timeOf(time, l.today), time }
}
export const paramsOf = (p: Period): Params => ({ from: iso(p.from), to: iso(p.to - 1) })
export const nameOf = (c: Chosen, today: Day) => (c.time ? TIMES[c.time] : datesOf(c, today))
/** Inside a sentence: "today", "in the last 7 days", "on Fri 8 Jan", "from 21 to 27 December" */
export function inWords(c: Chosen, today: Day): string {
  if (c.time === 'last7') return 'in the last 7 days'
  if (c.time) return TIMES[c.time].toLowerCase()
  const text = datesOf(c, today)
  return c.to - c.from === 1 ? `on ${text}` : monthsIn(c) === 1 ? `in ${text}` : `from ${text}`
}
/** Nobody has paid tomorrow. */
export const canGoOn = (p: Period, today: Day) => p.to <= today

// ---- what came in
export const sumOf = (all: readonly Paid[]): Cents => all.reduce((n, p) => n + p.cents, 0)
export interface Way {
  way: string
  times: number
  cents: Cents
}
const ORDER = ['Card', 'Cash', 'Bank transfer', 'Other']
/** The largest first, and what was given back at the end. */
export function waysOf(all: readonly Paid[]): Way[] {
  const ways = new Map<string, Way>()
  for (const p of all) {
    if (p.gone) continue
    const w = ways.get(p.way) ?? { way: p.way, times: 0, cents: 0 }
    ways.set(p.way, { ...w, times: w.times + 1, cents: w.cents + p.cents })
  }
  const rank = (w: Way) => (w.way === 'Given back' ? 9 : ORDER.includes(w.way) ? 0 : 1)
  return [...ways.values()].sort((a, b) => rank(a) - rank(b) || b.cents - a.cents || (a.way < b.way ? -1 : 1))
}
/** "$1,240 received today" */
export function titleOf(l: Look, all: readonly Paid[], c: Chosen): string {
  const sum = sumOf(all)
  const when = inWords(c, l.today)
  if (!all.some(p => !p.gone)) return c.to > l.today ? `No payments ${when} yet` : `No payments ${when}`
  return sum < 0 ? `${l.money(-sum, true)} given back ${when}` : `${l.money(sum, true)} received ${when}`
}
/** In the list: "Card", "Deposit by card", "Given back: broken heating" */
export function saysOf({ line, way }: Paid): string {
  const text = line.text.replace(/^((Taken|Put) back: )+/, '')
  return way === 'Given back' ? text.replace(/^Refund/, way) : /^Paid /.test(text) ? way : text
}

export type Item = { kind: 'head'; id: string; text: string; cents: Cents } | { kind: 'paid'; id: string; p: Paid; booking: Booking | null }
/** The list. A head for every day, unless there is only one. */
export function itemsOf(l: Look, all: readonly Paid[], c: Chosen): Item[] {
  const out: Item[] = []
  let day: Day | null = null
  for (const p of all) {
    if (p.day !== day && c.to - c.from > 1) {
      day = p.day
      out.push({ kind: 'head', id: `d${day}`, text: day === l.today ? 'Today' : day === l.today - 1 ? 'Yesterday' : shortDay(day, l.today), cents: sumOf(all.filter(x => x.day === p.day)) })
    }
    out.push({ kind: 'paid', id: p.line.id, p, booking: l.booking(p.line.bookingId) })
  }
  return out
}

// ---- who still owes
export interface Owes {
  b: Booking
  /** Below zero: the hotel owes it. */
  due: Cents
  why: string
}
export interface Owing {
  /** Now: they have left without paying, or they leave today. */
  now: Owes[]
  /** The hotel has to give something back. */
  back: Owes[]
  /** Everybody else in the hotel. They pay when they leave: whoever leaves first stands first, and those of one day by their rooms. */
  later: Owes[]
}
export function owingOf(l: Look): Owing {
  const over = l.unsettled().map(({ booking: b, due }) => ({ b, due, why: b.status === 'out' ? `left ${dayWord(l, b.outAt === null ? b.to : l.clock(b.outAt).day)}` : b.status === 'cancelled' ? 'cancelled' : 'did not come' }))
  const here = l.h.by('bookings', 'status', 'in').map(b => {
    const room = l.roomOf(b)
    return { b, due: l.bill(b).due, why: `${room ? `${room.number}, ` : ''}${b.to < l.today ? `should have left ${dayWord(l, b.to)}` : b.to === l.today ? 'leaves today' : `until ${l.day(b.to)}`}` }
  })
  const large = (a: Owes, b: Owes) => Math.abs(b.due) - Math.abs(a.due) || a.b.ref - b.b.ref
  const byNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })
  const leaves = (x: Owes) => x.b.to <= l.today
  return {
    now: [...over.filter(x => x.due > 0), ...here.filter(x => x.due > 0 && leaves(x)).sort(large)],
    back: [...over, ...here].filter(x => x.due < 0).sort(large),
    later: here.filter(x => x.due > 0 && !leaves(x)).sort((a, b) => a.b.to - b.b.to || byNumber(l.roomOf(a.b)?.number ?? '', l.roomOf(b.b)?.number ?? '') || a.b.ref - b.b.ref),
  }
}
const dayWord = (l: Look, day: Day) => (day === l.today ? 'today' : day === l.today - 1 ? 'yesterday' : `on ${l.day(day)}`)

// ---- for a spreadsheet
export function fileOf(l: Look, all: readonly Paid[], c: Chosen): { name: string; text: string } {
  const code = l.hotel.currency
  const rows = all.map(p => {
    const b = l.booking(p.line.bookingId)
    return [iso(p.day), sayTime(p.minutes), b?.ref ?? '', b ? l.name(b) : '', (b && l.roomOf(b)?.number) ?? '', p.way, Number(amountText(p.cents, code)), p.line.by, p.gone ? 'Taken back' : '']
  })
  return { name: fileNamed(l.hotel.name, 'Payments', { from: c.from, to: Math.min(c.to, l.today + 1) }), text: csv([['Day', 'Time', 'Booking', 'Guest', 'Room', 'How', `Amount, ${code}`, 'Written down by', 'Note'], ...rows]) }
}

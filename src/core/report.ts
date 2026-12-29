// The numbers of a hotel, day by day. The browser uses it for the last weeks, the server for longer ago.
import { clockIn, dayOf, partsOf, type Day } from './days'
import { billed, isLive, standing, type Look } from './look'
import type { Cents } from './money'
import { taxRate, type With } from './tax'
import type { Booking, Id, Line, Tax } from './types'

export interface DayNumbers {
  day: Day
  /** Rooms the hotel had that night. */
  rooms: number
  sold: number
  closed: number
  /** The price of this night on every bill, without the taxes and fees in it. */
  room: Cents
  /** What of that is for nights that were paid and that nobody used: they left early, or came late. */
  unused: Cents
  /** Everything else on the bills of that day, also the fees of the hotel, less what was taken off. */
  other: Cents
  /** Taxes on the bills of that day. What was taken off a bill takes its share of them along. */
  taxes: Cents
  /** Money that came in that day, less what was given back. */
  received: Cents
}
export interface Slice {
  key: string
  nights: number
  cents: Cents
  /** What of that is for nights that nobody used. */
  unused: Cents
}
export interface TaxSum {
  id: Id
  name: string
  /** "6%", "$2.00 a night" */
  rate: string
  fee: boolean
  /** Nights and extras that it was charged for. */
  times: number
  /** What it was charged on. */
  on: Cents
  cents: Cents
}
export interface Report {
  from: Day
  /** The day after the last one. */
  to: Day
  days: DayNumbers[]
  sources: Slice[]
  types: (Slice & { key: Id })[]
  /** "Paid by card", "Refund" */
  money: { text: string; cents: Cents; count: number }[]
  /** Every tax and fee, as an office asks for it. Empty for a hotel without any. */
  taxes: TaxSum[]
  /** Nights of guests who pay no taxes, and what they cost. */
  free: { nights: number; cents: Cents }
}
export interface Totals {
  rooms: number
  sold: number
  closed: number
  room: Cents
  unused: Cents
  other: Cents
  taxes: Cents
  received: Cents
  /** Share of the rooms that could be sold and were, from 0 to 1. null when there were none. */
  full: number | null
  /** Average price of a sold night, and of every night that could be sold. What was paid for nights that nobody used is in neither: it says nothing about the prices. */
  perSold: Cents | null
  perRoom: Cents | null
}

export function report(l: Look, from: Day, to: Day): Report {
  const n = Math.max(0, to - from)
  const inside = (d: Day) => d >= from && d < to
  const days: DayNumbers[] = Array.from({ length: n }, (_, i) => ({ day: from + i, rooms: 0, sold: 0, closed: 0, room: 0, unused: 0, other: 0, taxes: 0, received: 0 }))
  const sources = new Map<string, Slice>()
  const types = new Map<Id, Slice>()
  const into = (m: Map<string, Slice>, key: string) => m.get(key) ?? m.set(key, { key, nights: 0, cents: 0, unused: 0 }).get(key)!
  /** The type of the room that a booking had each night. */
  const slept = new Map<Id, Map<Day, Id>>()
  const sold = (b: Booking, typeId: Id, day: Day) => {
    ;(slept.get(b.id) ?? slept.set(b.id, new Map()).get(b.id)!).set(day, typeId)
    days[day - from]!.sold++
    into(sources, b.source).nights++
    into(types, typeId).nights++
  }

  // Night by night, who had which room. That is what the calendar shows too, and no room is ever sold twice in one night.
  for (const r of l.h.all('rooms')) {
    const first = Math.max(r.since, from)
    l.history(r.id, first, Math.min(r.until ?? to, to)).forEach((b, i) => {
      days[first + i - from]!.rooms++
      if (b) sold(b, l.typeOn(r, first + i), first + i)
      else if (b === null) days[first + i - from]!.closed++
    })
  }
  // Whoever still waits for a room will have one.
  for (const b of l.unplaced()) for (let day = Math.max(b.from, l.today, from); day < Math.min(b.to, to); day++) sold(b, b.typeId, day)

  const { taxes, currency } = l.hotel
  const [owed, free] = [new Map<Tax, TaxSum>(), { nights: 0, cents: 0 }]
  /** What was taken off a bill takes its share of the taxes along. */
  const shares = new Map<Id, number>()
  const shareOf = (b: Booking) => shares.get(b.id) ?? shares.set(b.id, l.taxShare(l.bill(b))).get(b.id)!
  /** Puts the taxes and fees of one price where they belong. */
  const put = (day: Day, share: number, { all }: With) => {
    const d = days[day - from]!
    for (const { tax, cents, on } of all) {
      const left = Math.round(cents * share)
      // What was taken off the bill took its share of the tax along. A fee is money of the hotel like any other.
      if (!tax.fee) d.taxes += left
      d.other += tax.fee ? cents : cents - left
      const s = owed.get(tax) ?? owed.set(tax, { id: tax.id, name: tax.name, rate: taxRate(tax, currency), fee: tax.fee, times: 0, on: 0, cents: 0 }).get(tax)!
      s.times++
      s.on += Math.round(on * share)
      s.cents += left
    }
  }
  for (const b of l.h.all('bookings')) {
    if (!isLive(b) || b.from >= to) continue
    // Somebody who left early gave the room back but paid for all nights.
    billed(b).forEach((price, i) => {
      const day = b.from + i
      if (!inside(day) || !price) return
      let cents = price
      if (taxes.length) {
        const its = l.taxesOfNight(b, i, price)
        cents -= its.inside
        put(day, shareOf(b), its)
        if (b.taxFree && l.taxesOfNight({ ...b, taxFree: '' }, i, price).all.some(c => !c.tax.fee)) {
          free.nights++
          free.cents += Math.round(cents * shareOf(b))
        }
      }
      // The money of a night belongs to the room it was slept in, whatever the guest moves to later. A night that they did not use belongs to what they booked.
      const type = slept.get(b.id)?.get(day)
      days[day - from]!.room += cents
      if (!type) days[day - from]!.unused += cents
      for (const x of [into(sources, b.source), into(types, type ?? b.typeId)]) {
        x.cents += cents
        if (!type) x.unused += cents
      }
    })
  }
  const money = new Map<string, { text: string; cents: Cents; count: number }>()
  const { timezone, clockShift, dayStarts } = l.hotel
  // Reading a clock takes a while, and most lines are from other days. This leaves out the ones that are far away.
  const [first, last] = [from * 86_400_000 - 172_800_000 - clockShift, to * 86_400_000 + 172_800_000 - clockShift]
  for (const x of l.h.all('lines')) {
    if (x.at < first || x.at > last) continue
    const c = clockIn(timezone, x.at + clockShift)
    const day = c.minutes < dayStarts ? c.day - 1 : c.day
    if (!inside(day)) continue
    if (x.kind === 'payment' || x.kind === 'refund') {
      days[day - from]!.received -= x.cents
      // What takes a payment back, or puts it back again, counts with the payment it is about.
      const text = (x.voids ? x.text.replace(/^(Taken|Put) back: /, '') : x.text).replace(/^Refund: .*/s, 'Refunds').replace('Paid by cash', 'Paid in cash')
      const back = x.kind === 'payment' ? x.cents > 0 : x.cents < 0
      const m = money.get(text) ?? { text, cents: 0, count: 0 }
      money.set(text, { text, cents: m.cents - x.cents, count: m.count + (back ? -1 : 1) })
    } else {
      days[day - from]!.other += x.cents
      const b = taxes.length && x.taxed && !x.voids && l.booking(x.bookingId)
      if (!b || standing(l.h.by('lines', 'booking', b.id)).some(r => r.gone && r.line === x)) continue
      const its = l.taxesOfLine(b, x)
      days[day - from]!.other -= its.inside
      put(day, shareOf(b), its)
    }
  }
  const some = (m: Map<string, Slice>) => [...m.values()].filter(s => s.nights || s.cents).sort((a, b) => b.cents - a.cents || b.nights - a.nights || (a.key < b.key ? -1 : 1))
  return { from, to, days, sources: some(sources), types: some(types), taxes: taxes.flatMap(t => owed.get(t) ?? []), free, money: [...money.values()].filter(m => m.cents || m.count).sort((a, b) => b.cents - a.cents || (a.text < b.text ? -1 : 1)) }
}

/** How somebody paid: "Card", "Cash", "Bank transfer", "Given back". A deposit by card is money on the card machine like any other. */
export function wayOf(line: Line): string {
  const text = line.voids ? line.text.replace(/^((Taken|Put) back: )+/, '') : line.text
  if (/^Refund\b/.test(text)) return 'Given back'
  const way = /^(?:Paid|Deposit) (?:by|in) (card|cash|bank transfer|other means)$/.exec(text)?.[1]
  return way ? { card: 'Card', cash: 'Cash', 'bank transfer': 'Bank transfer', 'other means': 'Other' }[way]! : text
}
export interface Paid {
  line: Line
  day: Day
  minutes: number
  way: string
  /** What came in with it, below zero when it went out. */
  cents: Cents
  /** It came in and was taken back within this time, so it does not count. */
  gone: boolean
}
/** Every payment from this day on and before that one, the newest first. A payment that was taken back later still counts here, and on the day of taking it back the money goes out again. */
export function paidIn(l: Look, from: Day, to: Day): Paid[] {
  const { timezone, clockShift, dayStarts } = l.hotel
  const [first, last] = [from * 86_400_000 - 172_800_000 - clockShift, to * 86_400_000 + 172_800_000 - clockShift]
  const all = new Map<Id, Paid>()
  /** What takes a payment back belongs to it, and so does what puts it back again. */
  const root = (x: Line): Line => {
    let is = x
    while (is.voids) {
      const next = l.h.get('lines', is.voids)
      if (!next) break
      is = next
    }
    return is
  }
  const lines = l.h.all('lines').filter(x => (x.kind === 'payment' || x.kind === 'refund') && x.at >= first && x.at <= last).sort((a, b) => a.at - b.at)
  for (const line of lines) {
    const c = clockIn(timezone, line.at + clockShift)
    const day = c.minutes < dayStarts ? c.day - 1 : c.day
    if (day < from || day >= to) continue
    const known = line.voids ? all.get(root(line).id) : undefined
    if (known) {
      known.cents -= line.cents
      known.gone = known.cents === 0
    } else all.set(line.id, { line, day, minutes: c.minutes, way: wayOf(line), cents: -line.cents, gone: false })
  }
  return [...all.values()].reverse()
}

export function totals(days: readonly DayNumbers[]): Totals {
  const sum = (f: (d: DayNumbers) => number) => days.reduce((n, d) => n + f(d), 0)
  const [rooms, sold, closed, room, unused] = [sum(d => d.rooms), sum(d => d.sold), sum(d => d.closed), sum(d => d.room), sum(d => d.unused)]
  const open = rooms - closed
  return { rooms, sold, closed, room, unused, other: sum(d => d.other), taxes: sum(d => d.taxes), received: sum(d => d.received), full: open > 0 ? Math.min(1, sold / open) : null, perSold: sold ? Math.round((room - unused) / sold) : null, perRoom: open > 0 ? Math.round((room - unused) / open) : null }
}

// ---- which nights
/** Nights from <= night < to. */
export interface Period {
  from: Day
  to: Day
}
/** The first day of the month so many months away. */
export const monthAt = (day: Day, by: number): Day => {
  const { year, month } = partsOf(day)
  const n = year * 12 + month - 1 + by
  return dayOf(Math.floor(n / 12), (n % 12) + 1, 1)!
}
/** Several times that lie apart, as one. */
export const taxesTogether = (all: readonly Report[]): Pick<Report, 'taxes' | 'free'> => {
  const sums = new Map<string, TaxSum>()
  for (const t of all.flatMap(r => r.taxes)) {
    const [key, is] = [`${t.id} ${t.rate}`, sums.get(`${t.id} ${t.rate}`)]
    sums.set(key, is ? { ...is, times: is.times + t.times, on: is.on + t.on, cents: is.cents + t.cents } : t)
  }
  return { taxes: [...sums.values()], free: { nights: all.reduce((n, r) => n + r.free.nights, 0), cents: all.reduce((n, r) => n + r.free.cents, 0) } }
}
/** So many whole months. 0: it does not begin and end with one. */
export function monthsIn({ from, to }: Period): number {
  const [a, b] = [partsOf(from), partsOf(to)]
  return a.date === 1 && b.date === 1 ? (b.year - a.year) * 12 + b.month - a.month : 0
}
/** The nights before these or after them, as many of them: a month before a month, a week before a week. */
export function shifted(p: Period, by: 1 | -1): Period {
  const months = monthsIn(p) * by
  if (months) return { from: monthAt(p.from, months), to: monthAt(p.to, months) }
  const n = (p.to - p.from) * by
  return { from: p.from + n, to: p.to + n }
}

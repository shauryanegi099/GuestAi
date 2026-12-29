// What the Reports page says, as plain data: the nights it is about, how full they were, what they brought, and the files for a spreadsheet. Pure.
import { dayOf, fromIso, iso, isWeekend, monthName, partsOf, shortDate, shortDay, weekday, type Day } from '@/core/days'
import type { Look } from '@/core/look'
import { amountText, money, unitOf, type Cents } from '@/core/money'
import { monthAt, monthsIn, shifted, totals, type DayNumbers, type Period, type Report, type Slice, type Totals } from '@/core/report'
import { HORIZON } from '@/core/types'
import { count, percent, whole } from '@/core/words'
import type { Params } from '../../place'
import { titleOf } from '../calendar/grid'

// ---- which nights
export { monthsIn, shifted, type Period } from '@/core/report'
export const PRESETS = {
  month: 'This month',
  before: 'Last month',
  year: 'This year',
  last7: 'Last 7 nights',
  last30: 'Last 30 nights',
  next7: 'Next 7 nights',
  next14: 'Next 14 nights',
  next30: 'Next 30 nights',
} as const
export type Preset = keyof typeof PRESETS
export const isPreset = (x: unknown): x is Preset => typeof x === 'string' && Object.hasOwn(PRESETS, x)
/** More at once would be too much for one picture, and the server says no. */
export const MOST = 400

export function periodOf(p: Preset, today: Day): Period {
  const { year } = partsOf(today)
  switch (p) {
    case 'month':
      return { from: monthAt(today, 0), to: monthAt(today, 1) }
    case 'before':
      return { from: monthAt(today, -1), to: monthAt(today, 0) }
    case 'year':
      return { from: dayOf(year, 1, 1)!, to: dayOf(year + 1, 1, 1)! }
    case 'last7':
      return { from: today - 7, to: today }
    case 'last30':
      return { from: today - 30, to: today }
    case 'next7':
      return { from: today, to: today + 7 }
    case 'next14':
      return { from: today, to: today + 14 }
    case 'next30':
      return { from: today, to: today + 30 }
  }
}
const isYear = (p: Period) => monthsIn(p) === 12 && partsOf(p.from).month === 1
/** The first night this hotel had a room. */
export const beginsAt = (l: Look): Day => l.h.all('rooms').reduce((first, r) => Math.min(first, r.since), l.today)

export interface Chosen extends Period {
  /** Null: nights of their own choice. */
  preset: Preset | null
}
/** What the address asks for: ?show=last7, or ?from=2026-12-21&to=2026-12-27 with both nights in it. Whatever makes no sense is not there. */
export function readPeriod(params: Readonly<Record<string, string | undefined>>, l: Look, saved: Preset | null): Chosen {
  const [from, last] = [fromIso(params.from ?? ''), fromIso(params.to ?? '')]
  if (from !== null && last !== null && last >= from && last - from < MOST && from <= l.today + HORIZON && last >= beginsAt(l) - MOST) {
    const p = { from, to: last + 1 }
    // Whoever goes back to the nights of today is at "This month" again.
    const preset = (Object.keys(PRESETS) as Preset[]).find(k => same(periodOf(k, l.today), p)) ?? null
    return { ...p, preset }
  }
  const preset = isPreset(params.show) ? params.show : (saved ?? 'month')
  return { ...periodOf(preset, l.today), preset }
}
export const same = (a: Period, b: Period) => a.from === b.from && a.to === b.to
export const paramsOf = (p: Period): Params => ({ from: iso(p.from), to: iso(p.to - 1) })

const yearOf = (day: Day, today: Day) => (Math.abs(day - today) > 300 ? ` ${partsOf(day).year}` : '')
/** "21 to 27 December", "December", "2026", "Fri 8 Jan" */
export function datesOf(p: Period, today: Day): string {
  if (isYear(p)) return String(partsOf(p.from).year)
  if (monthsIn(p) === 1) return monthName(p.from) + yearOf(p.from, today)
  if (p.to - p.from === 1) return shortDay(p.from, today)
  return titleOf(p.from, p.to - 1, today)
}
export const nameOf = (c: Chosen, today: Day) => (c.preset ? PRESETS[c.preset] : datesOf(c, today))
/** What the arrows say: "The month before", "7 nights on" */
export function stepText(p: Period, by: 1 | -1): string {
  const months = monthsIn(p)
  const word = isYear(p) ? 'year' : months === 1 ? 'month' : null
  if (word) return `The ${word} ${by < 0 ? 'before' : 'after'}`
  return `${months ? count(months, 'month') : count(p.to - p.from, 'night')} ${by < 0 ? 'back' : 'on'}`
}
/** Why it goes no further. null: it does. */
export function whyNot(l: Look, p: Period, by: 1 | -1): string | null {
  const next = shifted(p, by)
  if (by < 0) {
    const first = beginsAt(l)
    return next.to <= first ? `The first night here is ${l.day(first)}.` : null
  }
  return next.from > l.today + HORIZON ? 'Nobody can book any later.' : null
}
/** After a number of the time before: "in November", "in 2025", "the 7 nights before" */
export function beforeText(was: Period, today: Day): string {
  const months = monthsIn(was)
  if (months === 1 || isYear(was)) return `in ${datesOf(was, today)}`
  const n = was.to - was.from
  return months ? `the ${months} months before` : n === 1 ? 'the night before' : `the ${n} nights before`
}

// ---- the answer
/** over: all of these nights have passed. Tonight can still be sold. */
export const tenseOf = (p: Period, today: Day): 'over' | 'running' | 'ahead' => (p.to <= today ? 'over' : p.from >= today ? 'ahead' : 'running')
/** The headline, and in soft ink what it was before. */
export function answerOf(t: Totals, was: Totals | null, p: Period, today: Day): { main: string; more: string } {
  if (!t.rooms) return { main: 'No rooms yet', more: '' }
  if (t.full === null) return { main: 'All rooms closed', more: '' }
  const main = `${percent(t.full)} full`
  if (tenseOf(p, today) !== 'over') return { main: `${main} so far`, more: '' }
  if (was?.full == null) return { main, more: '' }
  const [now, then] = [percent(t.full), percent(was.full)]
  return { main, more: now === then ? ', as before' : `, ${t.full > was.full ? 'up' : 'down'} from ${then}` }
}

/** A long sum without its cents: "$29,262". A small one keeps them. */
export function sum(cents: Cents, code: string): string {
  const unit = unitOf(code)
  return money(Math.abs(cents) < 1000 * unit ? cents : Math.round(cents / unit) * unit, code, true)
}
export interface Figure {
  key: 'room' | 'perSold' | 'perRoom' | 'sold'
  value: string
  text: string
  /** The same for the time before. */
  was: string | null
  /** How the number comes about. */
  how: string
}
export function figuresOf(t: Totals, was: Totals | null, code: string): Figure[] {
  const [open, slept] = [t.rooms - t.closed, t.room - t.unused]
  const paid = t.unused ? 'Nights that were paid and not slept do not count.' : ''
  const there = was && was.full !== null
  return [
    {
      key: 'room',
      value: sum(t.room, code),
      text: 'from rooms',
      was: there ? sum(was.room, code) : null,
      how: `What these nights cost on all bills, paid or not. Extras such as breakfast ${t.taxes ? 'and taxes ' : ''}are not in it.${t.unused ? ` ${sum(t.unused, code)} of it is for nights that were paid and not slept.` : ''}`,
    },
    {
      key: 'perSold',
      value: t.perSold === null ? sum(0, code) : money(t.perSold, code),
      text: 'average per room sold',
      was: there && was.perSold !== null ? money(was.perSold, code) : null,
      how: `${sum(slept, code)} divided by ${count(t.sold, 'night')} sold. ${paid}`.trim(),
    },
    {
      key: 'perRoom',
      value: t.perRoom === null ? sum(0, code) : money(t.perRoom, code),
      text: 'average per room, sold or not',
      was: there && was.perRoom !== null ? money(was.perRoom, code) : null,
      how: `${sum(slept, code)} divided by all ${count(open, 'night')} that could be sold. ${paid}`.trim(),
    },
    {
      key: 'sold',
      value: `${whole(t.sold)} of ${whole(open)}`,
      text: 'nights sold',
      was: there ? `${whole(was.sold)} of ${whole(was.rooms - was.closed)}` : null,
      how: `One room for one night counts as one.${t.closed ? ` Closed rooms are left out: ${count(t.closed, 'night')}.` : ''}`,
    },
  ]
}

// ---- the picture
export interface Bar extends Period, Pick<Totals, 'rooms' | 'sold' | 'closed' | 'full'> {
  cents: Cents
  /** "Fri 8 Jan", "4 to 10 Jan", "January" */
  name: string
  /** Under the bar: "8", "4 Jan", "Jan" */
  label: string
  /** It is still written where there is no room for all of them. */
  marked: boolean
  /** The month, where one begins. */
  month: string
  when: 'over' | 'now' | 'ahead'
  weekend: boolean
}
export type Grain = 'night' | 'week' | 'month'
/** So many nights still are a bar each. More become weeks, and then months. */
const NIGHTS = 62
const WEEKS = 27
export const grainOf = (nights: number): Grain => (nights <= NIGHTS ? 'night' : nights <= WEEKS * 7 ? 'week' : 'month')
const begins: Record<Grain, (day: Day) => boolean> = { night: () => true, week: d => weekday(d) === 1, month: d => partsOf(d).date === 1 }

export function barsOf(days: readonly DayNumbers[], today: Day): Bar[] {
  const grain = grainOf(days.length)
  const groups: DayNumbers[][] = []
  for (const d of days) {
    if (!groups.length || begins[grain](d.day)) groups.push([])
    groups.at(-1)!.push(d)
  }
  return groups.map((g, i): Bar => {
    const [from, to] = [g[0]!.day, g.at(-1)!.day + 1]
    const t = totals(g)
    const short = shortDate(from)
    return {
      from,
      to,
      rooms: t.rooms,
      sold: t.sold,
      closed: t.closed,
      full: t.full,
      cents: t.room,
      name: grain === 'night' || to - from === 1 ? shortDay(from, today) : grain === 'week' ? titleOf(from, to - 1, today, true) : monthName(from) + yearOf(from, today),
      label: grain === 'night' ? String(partsOf(from).date) : grain === 'week' ? short : monthName(from, true),
      marked: grain === 'night' ? groups.length < 15 || partsOf(from).date === 1 || partsOf(from).date % 5 === 0 : grain === 'month' || i % 5 === 0,
      month: grain === 'night' && (i === 0 || partsOf(from).date === 1) ? monthName(from, true) : '',
      when: to <= today ? 'over' : from <= today ? 'now' : 'ahead',
      weekend: grain === 'night' && isWeekend(from),
    }
  })
}
export const isNight = (b: Period) => b.to - b.from === 1
/** Two short parts: "57% full" and "30 of 53 rooms, 3 closed, $3,252" */
export function barSays(b: Bar, code: string): { full: string; rest: string } {
  const open = b.rooms - b.closed
  const what = isNight(b) ? 'room' : 'night'
  if (!b.rooms) return { full: 'No rooms yet', rest: '' }
  if (b.full === null) return { full: 'Closed', rest: count(b.closed, what) }
  return { full: `${percent(b.full)} full`, rest: `${whole(b.sold)} of ${count(open, what)}${b.closed && isNight(b) ? `, ${b.closed} closed` : ''}, ${sum(b.cents, code)}` }
}
export const barLabel = (b: Bar, code: string) => {
  const { full, rest } = barSays(b, code)
  return `${b.name}: ${[full, rest].filter(Boolean).join(', ')}`
}
/** Nobody has pointed at one yet: then it is the fullest. */
export const fullest = (bars: readonly Bar[]): number => bars.reduce((best, b, i) => ((b.full ?? 0) > (bars[best]?.full ?? 0) ? i : best), 0)

/** One sentence about what stands out, and the night that somebody can do something about. */
export function standsOut(l: Look, days: readonly DayNumbers[], p: Period): { text: string; more: string; night: Day | null } | null {
  const open = days.map(d => ({ day: d.day, n: d.rooms - d.closed, sold: d.sold })).filter(d => d.n > 0)
  const share = (all: readonly { n: number; sold: number }[]) => all.reduce((n, d) => n + d.sold, 0) / Math.max(1, all.reduce((n, d) => n + d.n, 0))
  if (!open.some(d => d.sold)) return null
  const ahead = open.filter(d => d.day >= l.today)
  if (ahead.length > 2) {
    const low = ahead.reduce((a, b) => (b.sold / b.n < a.sold / a.n ? b : a))
    if (share(ahead) - low.sold / low.n < 0.1) return null
    return { text: `The quietest night ahead is ${low.day === l.today ? 'tonight' : l.day(low.day)}.`, more: `${low.sold} of ${count(low.n, 'room')} ${low.sold === 1 ? 'is' : 'are'} sold.`, night: low.day }
  }
  if (tenseOf(p, l.today) !== 'over') return null
  const [ends, rest] = [open.filter(d => isWeekend(d.day)), open.filter(d => !isWeekend(d.day))]
  if (ends.length > 1 && rest.length > 3 && Math.abs(share(ends) - share(rest)) >= 0.1)
    return { text: `Friday and Saturday nights were ${percent(share(ends))} full.`, more: `The other nights were ${percent(share(rest))} full.`, night: null }
  if (open.length < 3) return null
  const [top, low] = [open.reduce((a, b) => (b.sold / b.n > a.sold / a.n ? b : a)), open.reduce((a, b) => (b.sold / b.n < a.sold / a.n ? b : a))]
  if (top.sold / top.n - low.sold / low.n < 0.1) return { text: 'All nights were about as full as each other.', more: '', night: null }
  return { text: `The fullest night was ${l.day(top.day)}, ${percent(top.sold / top.n)}.`, more: `The quietest was ${l.day(low.day)}, ${percent(low.sold / low.n)}.`, night: null }
}

// ---- where it came from
export interface Part {
  key: string
  name: string
  nights: number
  cents: Cents
  average: Cents | null
  /** Of all nights sold, from 0 to 1. */
  share: number
}
/** Rooms or sources, the ones that brought most first. What was paid for nights that nobody slept is a line of its own, so that the averages are right. */
export function partsFrom(slices: readonly Slice[], name: (key: string) => string): { rows: Part[]; unused: Cents } {
  const all = slices.reduce((n, s) => n + s.nights, 0)
  const rows = slices
    .filter(s => s.nights || s.cents !== s.unused)
    .map(s => ({ key: s.key, name: name(s.key), nights: s.nights, cents: s.cents - s.unused, average: s.nights ? Math.round((s.cents - s.unused) / s.nights) : null, share: all ? s.nights / all : 0 }))
  return { rows, unused: slices.reduce((n, s) => n + s.unused, 0) }
}
export const typeName = (l: Look) => (id: string) => l.h.get('types', id)?.name ?? 'A type that is gone'

// ---- the files
type Cell = string | number
/** Whatever a spreadsheet would take for a formula gets a mark in front, so that a name can never do anything there. */
const written = (c: Cell): string => {
  if (typeof c === 'number') return String(c)
  const text = /^\s*[=+\-@＝＋－＠|%]/.test(c) || /^[\t\r]/.test(c) ? `'${c}` : c
  return /[",;\t\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
/** Every spreadsheet reads this, also the letters that English does not have. */
/** "Presque Isle Hotel, every night, 2026-12-01 to 2026-12-31.csv", without anything that a computer does not take in a name. */
export function fileNamed(hotel: string, what: string, p: Period): string {
  const name = hotel.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').trim() || 'Hotel'
  return `${name}, ${what.toLowerCase()}, ${iso(p.from)} to ${iso(p.to - 1)}.csv`
}
export const csv = (rows: readonly (readonly Cell[])[]) => `\uFEFF${rows.map(r => r.map(written).join(',')).join('\r\n')}\r\n`

export type FileKind = 'nights' | 'types' | 'sources' | 'taxes'
const FILES: readonly { key: FileKind; text: string; second: string }[] = [
  { key: 'nights', text: 'Every night', second: 'Sold, free, closed, from rooms' },
  { key: 'types', text: 'Room types', second: 'Nights, from rooms, average' },
  { key: 'sources', text: 'Where bookings came from', second: 'Nights, from rooms, average' },
  { key: 'taxes', text: 'Taxes and fees', second: 'What they were charged on, amount' },
]
/** A hotel without taxes has no file about them. */
export const filesOf = (r: Report | null) => FILES.filter(f => f.key !== 'taxes' || !!r?.taxes.length)
export function fileOf(l: Look, r: Report, kind: FileKind): { name: string; text: string } {
  const { currency: code, name } = l.hotel
  // A number stays a number: no sign, and a dot in front of the cents.
  const amount = (cents: Cents) => Number(amountText(cents, code))
  const what = FILES.find(f => f.key === kind)!.text
  const file = fileNamed(name, what, r)
  if (kind === 'nights') {
    const taxed = r.taxes.some(t => !t.fee)
    const rows = r.days.map(d => [iso(d.day), d.sold, Math.max(0, d.rooms - d.closed - d.sold), d.closed, amount(d.room), amount(d.unused), amount(d.other), ...(taxed ? [amount(d.taxes)] : []), amount(d.received)])
    return { name: file, text: csv([['Night', 'Sold', 'Free', 'Closed', `From rooms, ${code}`, `Of that paid and not slept, ${code}`, `Other on the bills, ${code}`, ...(taxed ? [`Taxes, ${code}`] : []), `Money that came in, ${code}`], ...rows]) }
  }
  if (kind === 'taxes') {
    const rows: Cell[][] = r.taxes.map(t => [t.name, t.rate, t.fee ? 'Fee' : 'Tax', t.times, amount(t.on), amount(t.cents)])
    if (r.free.nights) rows.push(['Guests who pay no taxes', '', '', r.free.nights, amount(r.free.cents), 0])
    return { name: file, text: csv([['Name', 'Rate', 'Kind', 'Times', `Charged on, ${code}`, `Amount, ${code}`], ...rows]) }
  }
  const { rows, unused } = partsFrom(kind === 'types' ? r.types : r.sources, kind === 'types' ? typeName(l) : key => key)
  const lines: Cell[][] = rows.map(p => [p.name, p.nights, amount(p.cents), p.average === null ? '' : amount(p.average)])
  if (unused) lines.push(['Paid and not slept', '', amount(unused), ''])
  return { name: file, text: csv([[kind === 'types' ? 'Room type' : 'Came from', 'Nights sold', `From rooms, ${code}`, `Average, ${code}`], ...lines]) }
}

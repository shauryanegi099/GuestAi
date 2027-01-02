// The calendar as plain data: its rows, the bars of every room, what a night costs and has left, how dates are called, and what a room says to a guest who is held over it. Pure.
import { fullDay, iso, longDay, monthName, partsOf, weekdayName, type Day } from '@/core/days'
import { isLive, isOpen, type Look } from '@/core/look'
import type { Outcome } from '@/core/run'
import { SOURCES, type Booking, type Id, type Room, type RoomType } from '@/core/types'
import { count, natural, percent } from '@/core/words'
import { noNight } from '../../parts/moving'

// ---- what one look shows
export const NIGHTS = { week: 7, two: 14, month: 30 } as const
export type View = keyof typeof NIGHTS
export const isView = (x: unknown): x is View => typeof x === 'string' && Object.hasOwn(NIGHTS, x)

/** A year stands only where nobody could guess it. */
const year = (day: Day, today: Day) => (Math.abs(day - today) > 150 ? ` ${partsOf(day).year}` : '')
/** "24 December to 6 January", from the first night on the screen to the last one. */
export function titleOf(from: Day, to: Day, today: Day, short = false): string {
  const [a, b] = [partsOf(from), partsOf(to)]
  const same = a.year === b.year && a.month === b.month
  return `${a.date}${same ? '' : ` ${monthName(from, short)}${a.year === b.year ? '' : year(from, today)}`} to ${b.date} ${monthName(to, short)}${year(to, today)}`
}

export interface Head {
  day: Day
  week: string
  date: number
  /** Only where a month begins. */
  month: string
  /** How full the hotel is that night: "71%". Nothing where nobody knows yet, or where every room is closed. */
  full: string
  /** For whoever cannot see it. */
  says: string
}
/** known: whoever stayed that night is here. Nights from long ago come a moment later. */
export function headOf(l: Look, day: Day, known = true): Head {
  const { date } = partsOf(day)
  const { free, sold, closed, total } = l.night(day)
  const over = day < l.today
  return {
    day,
    week: day === l.today ? 'Tonight' : weekdayName(day, true),
    date,
    month: date === 1 ? monthName(day, true) : '',
    full: known && total > closed ? percent(Math.min(1, sold / (total - closed))) : '',
    says: `${day === l.today ? 'Tonight, ' : ''}${longDay(day, l.today)}${!known ? '' : free > 0 ? `, ${count(free, 'room')} ${over ? 'stayed empty' : 'free'}` : `, ${over ? 'was ' : ''}full`}`,
  }
}

/** What a night of one type costs, and how many rooms are left. When it is over nobody can have it any more, so it has no price. */
export const rateOf = (l: Look, type: Id, day: Day): { price: string; left: number } => ({ price: day < l.today ? '' : l.money(l.price(type, day), true), left: l.left(type, day) })
export const leftText = (left: number) => (left > 0 ? `${left} left` : left < 0 ? `${-left} too many` : 'full')

// ---- bars
export interface Bar {
  /** Its stay, or the booking when it has no room yet. */
  key: Id
  /** null: the room is closed. */
  booking: Booking | null
  /** In days, from the middle of the day somebody comes to the middle of the day they go. */
  from: number
  to: number
  /** in: they have this room now. past: nobody will come back to it. loose: no room yet. */
  kind: 'later' | 'in' | 'past' | 'closed' | 'loose'
  /** They should have left, so it goes on until now. */
  over: boolean
  /** The guest, or why the room is closed. */
  text: string
  /** Somebody wrote something down about them. */
  noted: boolean
}
const noted = (l: Look, b: Booking | null) => !!b && l.h.by('notes', 'booking', b.id).some(n => n.text.trim())
/** Everything that stands in a room between two days, from left to right. */
export function barsOf(l: Look, room: Id, from: number, to: number): Bar[] {
  const now = l.today + l.time / 1440
  return l.h.by('stays', 'room', room).flatMap((s): Bar[] => {
    const b = l.booking(s.bookingId)
    if (s.from >= s.to || (b ? !isLive(b) : s.bookingId !== null)) return []
    const here = b?.status === 'in' && l.stayNow(b)?.id === s.id
    const over = here && b.to < l.leaveDay
    const bar: Bar = { key: s.id, booking: b, from: s.from + 0.5, to: s.to + 0.5, kind: !b ? 'closed' : here ? 'in' : b.status === 'booked' ? 'later' : 'past', over, text: b ? l.name(b) : s.reason || 'Closed', noted: noted(l, b) }
    return bar.from < to && (over ? Math.max(bar.to, now) : bar.to) > from ? [bar] : []
  }).sort((a, b) => a.from - b.from)
}
const sameBar = (a: Bar, b: Bar | undefined) => a.key === b?.key && a.booking === b.booking && a.from === b.from && a.to === b.to && a.kind === b.kind && a.over === b.over && a.text === b.text && a.noted === b.noted
/** Nothing in this row looks different, so it need not be drawn again. */
export const sameBars = (a: readonly Bar[], b: readonly Bar[]) => a === b || (a.length === b.length && a.every((x, i) => sameBar(x, b[i])))

// ---- rows
export type Row =
  /** A type and its rooms. shut: they are folded away. */
  | { kind: 'type'; key: string; type: RoomType; rooms: number; shut: boolean }
  /** Guests who still need a room of this type. first: the word for it stands here. */
  | { kind: 'loose'; key: string; type: RoomType; bars: Bar[]; first: boolean }
  /** A type without rooms. */
  | { kind: 'none'; key: string; type: RoomType }
  | { kind: 'room'; key: string; room: Room; type: RoomType | null }
  /** Rooms the hotel had earlier. */
  | { kind: 'earlier'; key: string; rooms: number }
/** So many lines of each height stand above something. */
export interface Above {
  heads: number
  loose: number
  rooms: number
}

/** Guests side by side, and one below the other where they are there at the same time. least: so many nights a name needs. */
function lanes(bars: readonly Bar[], least: number): Bar[][] {
  const all: Bar[][] = []
  for (const bar of bars) {
    const lane = all.find(x => {
      const last = x[x.length - 1]!
      return Math.max(last.to, last.from + least) <= bar.from
    })
    if (lane) lane.push(bar)
    else all.push([bar])
  }
  return all
}
const OPEN: ReadonlySet<Id> = new Set()
export function rowsOf(l: Look, least = 1, folded = OPEN): { rows: Row[]; above: Above[]; total: Above } {
  const rows: Row[] = []
  for (const type of l.types) {
    const mine = l.rooms.filter(r => r.typeId === type.id)
    const shut = mine.length > 0 && folded.has(type.id)
    rows.push({ kind: 'type', key: type.id, type, rooms: mine.length, shut })
    // Whoever still needs a room is seen in any case.
    const waiting = l.unplaced().filter(b => b.typeId === type.id).map((b): Bar => ({ key: b.id, booking: b, from: b.from + 0.5, to: b.to + 0.5, kind: 'loose', over: false, text: l.name(b), noted: noted(l, b) }))
    lanes(waiting, least).forEach((bars, i) => rows.push({ kind: 'loose', key: `${type.id} loose ${i}`, type, bars, first: i === 0 }))
    if (!mine.length) rows.push({ kind: 'none', key: `${type.id} none`, type })
    if (!shut) for (const room of mine) rows.push({ kind: 'room', key: room.id, room, type })
  }
  // What was booked in a room stays in it, also when the hotel has it no longer.
  const earlier = l.h.all('rooms').filter(r => r.retired && l.h.by('stays', 'room', r.id).some(s => s.from < s.to && s.bookingId !== null)).sort((a, b) => natural(a.number, b.number))
  if (earlier.length) rows.push({ kind: 'earlier', key: 'earlier', rooms: earlier.length })
  for (const room of earlier) rows.push({ kind: 'room', key: room.id, room, type: l.h.get('types', room.typeId) ?? null })

  const sum: Above = { heads: 0, loose: 0, rooms: 0 }
  const above = rows.map(r => {
    const mine = { ...sum }
    sum[r.kind === 'loose' ? 'loose' : r.kind === 'room' || r.kind === 'none' ? 'rooms' : 'heads']++
    return mine
  })
  return { rows, above, total: sum }
}
/** The first night the calendar can show: when the hotel began. */
export const beginning = (l: Look) => l.h.all('rooms').reduce((first, r) => Math.min(first, r.since), l.today)

// ---- only some of them
export type Only = 'all' | 'in' | 'booked' | 'owes' | `from ${string}`
export function onlyOf(l: Look): { key: Only; label: string }[] {
  const used = new Set(l.h.all('bookings').filter(isLive).map(b => b.source))
  const known: string[] = SOURCES.filter(s => used.delete(s))
  return [
    { key: 'all', label: 'Every booking' },
    { key: 'in', label: 'Staying' },
    { key: 'booked', label: 'Booked' },
    { key: 'owes', label: 'With money to pay' },
    ...[...known, ...[...used].filter(Boolean).sort(natural)].map(s => ({ key: `from ${s}` as const, label: s })),
  ]
}
export function isShown(l: Look, b: Booking, only: Only): boolean {
  switch (only) {
    case 'all': return true
    case 'in': return b.status === 'in'
    case 'booked': return b.status === 'booked'
    case 'owes': return l.bill(b).due > 0
    default: return b.source === only.slice(5)
  }
}

/** Why everybody is pale: nobody in these nights is one of them. null: somebody is. */
export function nobodyIn(l: Look, only: Only, from: Day, to: Day): string | null {
  const here = (s: { from: Day; to: Day }) => s.from < to && s.to > from && s.from < s.to
  if (only === 'all' || l.h.all('bookings').some(b => isLive(b) && isShown(l, b, only) && (l.h.by('stays', 'booking', b.id).some(here) || (b.status === 'booked' && !l.roomOf(b) && here(b))))) return null
  switch (only) {
    case 'in': return 'Nobody who is staying now has a room in these nights.'
    case 'booked': return 'Nobody has booked these nights.'
    case 'owes': return 'Nobody in these nights still has to pay.'
    default: return `Nobody in these nights matches ${only.slice(5)}.`
  }
}

// ---- nights in a row. The night of a day goes from its middle to the middle of the next one.
/** What stands in a night. */
export const barOn = (bars: readonly Bar[], night: Day) => bars.find(b => b.from <= night + 0.5 && night + 1.5 <= b.to) ?? null
/** The night under a point of the scale. In the column of today everything is tonight. */
export const nightAt = (x: number, today: Day): Day => (Math.floor(x) === today ? today : Math.floor(x - 0.5))
/** Nights that are free around this one, as [first, day after the last]. */
export function freeAround(bars: readonly Bar[], night: Day, today: Day, last: Day): [from: Day, to: Day] {
  let [from, to] = [today, last]
  for (const b of bars) {
    if (b.to <= night + 0.5) from = Math.max(from, b.to - 0.5)
    if (b.from > night) to = Math.min(to, b.from - 0.5)
  }
  return [from, to]
}
/** The next night for the arrows: a bar is one step. */
export function beside(bars: readonly Bar[], night: Day, by: 1 | -1): Day {
  const on = barOn(bars, night)
  return on ? (by > 0 ? on.to - 0.5 : on.from - 1.5) : night + by
}
/** The bars of one line, whatever it is. */
export const barsIn = (l: Look, row: Row | undefined, from: number, to: number): readonly Bar[] => (row?.kind === 'loose' ? row.bars : row?.kind === 'room' ? barsOf(l, row.room.id, from, to) : [])

/** Where the cursor of the keyboard is: in a line, on a night. null: at the number of the room, or at the name of a type. */
export interface At {
  row: string
  day: Day | null
  /** Among guests without a room, or at the name of a type, the cursor had to leave its night. In the next line it is back at this one. */
  want?: Day | null
}
/** The line with the days, above all rooms. */
export const DAYS = 'days'
/** So many lines are a page. */
const PAGE = 10
/** Where a key leads from here. null: it means nothing here. seen: the first and the last night on the screen. all: the first night there is, and the last one. */
export function walk(l: Look, rows: readonly Row[], at: At, key: string, seen: readonly [Day, Day], all: readonly [Day, Day]): At | null {
  const stops = [-1, ...rows.flatMap((r, i) => (r.kind === 'room' || r.kind === 'loose' || r.kind === 'type' ? [i] : []))]
  const i = rows.findIndex(r => r.key === at.row)
  const row = rows[i]
  const near = (day: Day) => barsIn(l, row, day - 1, day + 2)
  const within = (day: Day) => Math.min(all[1], Math.max(all[0], day))
  const down = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE }[key]
  if (down) {
    const from = stops.indexOf(i)
    const next = stops[Math.min(stops.length - 1, Math.max(0, from + down))]!
    const to = rows[next]
    const want = at.want === undefined ? at.day : at.want
    if (!to) return { row: DAYS, day: want ?? seen[0] }
    if (to.kind === 'type') return { row: to.key, day: null, want }
    if (to.kind !== 'loose') return { row: to.key, day: want }
    // Among guests without a room there is nothing between the bars.
    const day = want ?? seen[0]
    const best = to.bars.reduce((a, b) => (Math.abs(b.from - day) < Math.abs(a.from - day) ? b : a))
    return { row: to.key, day: barOn(to.bars, day) ? day : best.from - 0.5, want }
  }
  // Its nights are only there to be seen.
  if (row?.kind === 'type') return key === 'Home' || key === 'End' || key === 'ArrowLeft' || key === 'ArrowRight' ? at : null
  const by = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
  if (row?.kind === 'loose') {
    if (!by) return null
    const on = row.bars.findIndex(b => b === barOn(row.bars, at.day ?? 0))
    return { row: row.key, day: row.bars[Math.min(row.bars.length - 1, Math.max(0, on + by))]!.from - 0.5 }
  }
  if (key === 'Home') return { row: at.row, day: row ? null : l.today }
  if (key === 'End') return { row: at.row, day: seen[1] }
  if (!by) return null
  if (at.day === null) return by > 0 ? { row: at.row, day: seen[0] } : at
  return { row: at.row, day: within(row ? beside(near(at.day), at.day, by as 1 | -1) : at.day + by) }
}

/** The address of a new booking in this room, for these nights. */
export const wordOf = (from: Day, to: Day, room: Room) => `n${iso(from)}.${to - from}.${room.number}`

/** Who it is, when, and with money also what is still open. */
export function saysOf(l: Look, bar: Bar, room: Room | null, money = false): string {
  const { booking: b } = bar
  const nights = `${l.day(bar.from - 0.5)} to ${l.day(bar.to - 0.5)}`
  if (!b) return `${room?.number ?? ''} is closed, ${nights}. ${bar.text}`
  const due = money && (isOpen(b) || b.status === 'out') ? l.bill(b).due : 0
  const is = bar.kind === 'loose' ? 'no room yet' : bar.over ? 'should have left' : bar.kind === 'in' ? 'staying' : bar.kind === 'past' ? 'was here' : 'booked'
  return `${bar.text}, ${count(b.people, 'person', 'people')}, ${nights}, ${is}${due > 0 ? `, ${l.money(due)} to pay` : ''}`
}

// ---- a guest in the hand
/** Why this one stays where it is. '': it can be carried to another room, or to other nights. */
export function stays(l: Look, bar: Bar): string {
  const { booking: b } = bar
  if (!b) return 'A closed room stays closed where it is. Press it to change that.'
  if (bar.kind === 'past') return b.status === 'in' ? `${l.person(b)} has another room now.` : `${l.person(b)} has left.`
  return noNight(l, b)
}

/** The first night holds on for so many pixels at least. */
const HOLDS = 44
/** So many nights somebody was pulled to the side. days: how far the hand went. col: the width of a night. was: what it was until now.
 *  The first night holds on, so that nobody gets other nights by accident on the way to another room. After that it goes from night to night, and does not tremble between two. */
export function pulledBy(days: number, col: number, was: number): number {
  if (!was) return Math.abs(days) * col < Math.max(col * 0.75, HOLDS) ? 0 : Math.sign(days) * Math.max(1, Math.round(Math.abs(days)))
  return Math.abs(days - was) < 0.6 ? was : Math.round(days) || 0
}

// ---- what is proposed, before it is done
export interface Place {
  key: string
  room: Id
  from: number
  to: number
  text: string
}
/** Where everybody would be after an order that is not given yet, and who would no longer be where they are. */
export function proposed(o: Outcome, now: (h: Extract<Outcome, { ok: true }>['state']) => Look): { places: Place[]; leaving: ReadonlySet<Id> } {
  const leaving = new Set<Id>()
  if (!o.ok) return { places: [], leaving }
  const then = now(o.state)
  const places = o.changes.flatMap((c): Place[] => {
    if (c.t !== 'stays') return []
    const { was, now: s } = c
    // A stay that ends earlier or later is still the same guest in the same room, at least for a while.
    if (was && was.from < was.to && (!s || s.roomId !== was.roomId || s.from >= s.to)) leaving.add(was.bookingId ?? was.id)
    if (!s || s.from >= s.to || (was && was.roomId === s.roomId && was.from === s.from && s.to < was.to)) return []
    const b = then.booking(s.bookingId)
    return [{ key: s.id, room: s.roomId, from: s.from + 0.5, to: s.to + 0.5, text: b ? then.name(b) : s.reason || 'Closed' }]
  })
  return { places, leaving }
}

/** The sentence for a night that somebody looks at: "Night of Friday 8 January 2027. 43 of 56 rooms are taken, 2 are closed, 11 are free." */
export function nightSays(l: Look, day: Day): string {
  const { sold, closed, free, total } = l.night(day)
  const be = (n: number) => (day < l.today ? (n === 1 ? 'was' : 'were') : n === 1 ? 'is' : 'are')
  const part = (n: number, word: string) => (n ? `${n} ${be(n)} ${word}` : '')
  if (!total) return `${fullDay(day)}. There are no rooms yet.`
  const all = [sold ? `${sold} of ${count(total, 'room')} ${be(sold)} taken` : day < l.today ? 'Nobody was here' : 'Nobody has booked yet', part(closed, 'closed'), free > 0 ? part(free, 'free') : free < 0 ? `${count(-free, 'guest')} too many` : ''].filter(Boolean).join(', ')
  return `${day === l.today ? 'Tonight' : `Night of ${longDay(day, l.today)}`}. ${all}.`
}

/** Stays that nobody knows yet, drawn as a quiet shape between two days. A line has the same ones every time. */
export function ghostsOf(line: number, from: Day, to: Day): [number, number][] {
  const out: [number, number][] = []
  for (let week = Math.floor(from / 7); week * 7 < to; week++) {
    const n = ((line + 3) * 7919 + week * 104729) % 97
    const [a, b] = [week * 7 + 0.5 + (n % 3), Math.min(to, week * 7 + 2.5 + (n % 3) + (n % 4))]
    if (n % 5 && b - a >= 1) out.push([a, b])
  }
  return out
}

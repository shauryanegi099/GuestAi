// What the Prices page shows and says. Nothing in here draws anything.
import { isWeekend, longDay, partsOf, weekday, weekdayName, type Day } from '@/core/days'
import { JOBS, step, type Step } from '@/core/jobs'
import { rateId, type Look } from '@/core/look'
import { amountText, rounded, unitOf, type Cents } from '@/core/money'
import { readCount, readMoney, readPercent } from '@/core/read'
import { HORIZON, type Actor, type Entry, type Id, type RoomType } from '@/core/types'
import { count, list } from '@/core/words'

// ---- one night of one type
export interface Cell {
  price: Cents
  /** It is not what this type usually costs. */
  own: boolean
  /** Rooms that can still be sold. Below zero: too many are sold. */
  left: number
  total: number
  /** From 0 to 1: how much of the type is sold, and how much is closed. */
  sold: number
  closed: number
  /** Whoever arrives on this night stays at least so long. */
  stay: number
  idea: { price: Cents; why: string } | null
}
export function cellOf(l: Look, type: RoomType, day: Day): Cell {
  const n = l.nightOf(type.id, day)
  const share = (x: number) => (n?.total ? Math.min(1, x / n.total) : 0)
  const price = l.price(type.id, day)
  return { price, own: price !== type.price, left: n?.free ?? 0, total: n?.total ?? 0, sold: share(n?.sold ?? 0), closed: share(n?.closed ?? 0), stay: l.minStay(type.id, day), idea: l.priceIdea(type.id, day) }
}
export const leftText = (left: number) => (left > 0 ? `${left} left` : left < 0 ? `${-left} too many` : 'full')
/** "Tonight", "Tue 29" */
export const nightText = (day: Day, today: Day) => (day === today ? 'Tonight' : `${weekdayName(day, true)} ${partsOf(day).date}`)
/** What stands beside an idea, and why it is one. */
const suggested = (l: Look, c: Cell) => c.idea && `${l.money(c.idea.price, true)} suggested, ${c.idea.why}`

/**
 * A night of the table for whoever listens to the page. Everything that can be seen stands in it in the same order, so that somebody who speaks to the computer can say what they see.
 * next: what is just being typed, before it is saved.
 */
export function cellSays(l: Look, type: RoomType, day: Day, next: { price?: Cents | undefined; stay?: number | undefined } = {}): string {
  const c = cellOf(l, type, day)
  const over = day < l.today
  const other = next.price !== undefined
  const stay = next.stay ?? c.stay
  const idea = !other && suggested(l, c)
  return [
    `${type.name}, ${day === l.today ? 'tonight' : longDay(day, l.today)}`,
    !over && l.money(next.price ?? c.price, true),
    (stay > 1 || next.stay !== undefined) && `${stay}+ nights`,
    other && `was ${l.money(c.price, true)}`,
    c.left > 0 ? `${c.left} ${over ? 'free' : 'left'}${idea ? '' : ` of ${c.total}`}` : leftText(c.left),
    idea,
    !other && !over && c.own && `usually ${l.money(type.price, true)}`,
  ].filter(Boolean).join(', ')
}
/** The same for a night in the list on a phone. plan: the price of the idea that is open. */
export function nightSays(l: Look, type: RoomType, day: Day, plan?: Cents): string {
  const c = cellOf(l, type, day)
  return [
    nightText(day, l.today),
    leftText(c.left),
    c.stay > 1 && `${c.stay}+ nights`,
    l.money(c.price, true),
    plan !== undefined && plan !== c.price ? `${l.money(plan, true)} suggested` : suggested(l, c),
    c.own && `usually ${l.money(type.price, true)}`,
  ].filter(Boolean).join(', ')
}

// ---- which nights
export type Week = 'all' | 'weekend' | 'work' | `${0 | 1 | 2 | 3 | 4 | 5 | 6}`
/** Monday first, as people count. */
export const WEEKS: readonly { key: Week; text: string }[] = [
  { key: 'all', text: 'Every night' },
  { key: 'weekend', text: 'Fridays and Saturdays' },
  { key: 'work', text: 'Sundays to Thursdays' },
  ...([1, 2, 3, 4, 5, 6, 0] as const).map(n => ({ key: `${n}` as const, text: `${weekdayName(n + 3)}s` })),
]
/** to is the last night, and it counts. */
export interface Choice {
  types: readonly Id[]
  from: Day
  to: Day
  week: Week
}
export const isMeant = (c: Choice, day: Day) => day >= c.from && day <= c.to && (c.week === 'all' || (c.week === 'weekend' ? isWeekend(day) : c.week === 'work' ? !isWeekend(day) : weekday(day) === Number(c.week)))
/** What is left of it: nights that are over cannot change, and a type may be gone by now. */
export function meant(l: Look, c: Choice): { types: RoomType[]; days: Day[] } {
  const [from, to] = [Math.max(c.from, l.today), Math.min(c.to, l.today + HORIZON)]
  return { types: l.types.filter(t => c.types.includes(t.id)), days: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i).filter(d => isMeant(c, d)) }
}
export const isOne = (c: Choice) => c.types.length === 1 && c.from === c.to
/** From one night to another one, whichever came first, and every type between them. null: all types. */
export function between(l: Look, a: { type: Id | null; day: Day }, b: { type: Id | null; day: Day }, week: Week = 'all'): Choice {
  const at = (id: Id | null) => l.types.findIndex(t => t.id === id)
  const [i, j] = [at(a.type), at(b.type)]
  const types = i < 0 || j < 0 ? l.types : l.types.slice(Math.min(i, j), Math.max(i, j) + 1)
  return { types: types.map(t => t.id), from: Math.min(a.day, b.day), to: Math.max(a.day, b.day), week }
}
export function typesText(l: Look, ids: readonly Id[]): string {
  const names = l.types.filter(t => ids.includes(t.id)).map(t => t.name)
  return !names.length ? 'No room type' : names.length === l.types.length && names.length > 1 ? 'All room types' : names.length <= 2 ? list(names) : count(names.length, 'room type')
}
/** "Tonight", "Fri 1 Jan", "Fri 1 to Sat 30 Jan" */
export function nightsText(l: Look, from: Day, to: Day): string {
  if (from === to) return from === l.today ? 'Tonight' : l.day(from)
  const [a, b] = [partsOf(from), partsOf(to)]
  return `${a.month === b.month && a.year === b.year ? `${weekdayName(from, true)} ${a.date}` : l.day(from)} to ${l.day(to)}`
}

// ---- what should happen
export type How = 'set' | 'raise' | 'lower' | 'stay'
export const HOWS: readonly { key: How; text: string }[] = [
  { key: 'set', text: 'Set to' },
  { key: 'raise', text: 'Raise by' },
  { key: 'lower', text: 'Lower by' },
  { key: 'stay', text: 'Shortest stay' },
]
export interface Typed {
  how: How
  /** null: nobody has typed anything yet, and the field shows how it is now. */
  text: string | null
  unit: 'money' | 'percent'
}
export const FRESH: Typed = { how: 'set', text: null, unit: 'percent' }
/** What somebody has begun. It is still there when they come back from another page. */
export interface Begun {
  choice: Choice
  typed: Typed
  /** The price when they began. */
  seen: Cents | null
  /** They began with many nights, so a phone asks which ones. */
  many: boolean
  /** They pressed this price on another page, so the field is ready for them. */
  typing?: boolean
}
/** One price, ready to be typed anew. */
export const begunWith = (l: Look, type: Id, day: Day): Begun => ({ choice: { types: [type], from: day, to: day, week: 'all' }, typed: FRESH, seen: l.price(type, day), many: false, typing: true })

export interface Result {
  steps: readonly Step[]
  /** What every night would cost that gets another price, by its row in the table of rates. */
  next: ReadonlyMap<string, Cents>
  /** The same for the shortest stay. */
  stays: ReadonlyMap<string, number>
  count: number
  /** Why it cannot be done like this. */
  error: string
  /** It can be done, but it looks like a slip. */
  odd: string
  /** How it is now, and how it would be. */
  says: string
}
const NOTHING: Result = { steps: [], next: new Map(), stays: new Map(), count: 0, error: '', odd: '', says: '' }

const span = (l: Look, all: readonly Cents[]) => {
  const [lo, hi] = [all.reduce((a, b) => Math.min(a, b), Infinity), all.reduce((a, b) => Math.max(a, b), 0)]
  return lo === hi ? l.money(lo, true) : `${l.money(lo, true)} to ${l.money(hi, true)}`
}
/** All of them if they are the same, otherwise null. */
const only = <T,>(all: readonly T[]): T | null => (all.length && all.every(x => x === all[0]) ? all[0]! : null)

/** What stands in the field before anybody has typed. */
export function firstText(l: Look, c: Choice, how: How): string {
  const { types, days } = meant(l, c)
  if (how === 'stay') {
    const n = only(types.flatMap(t => days.map(d => l.minStay(t.id, d))))
    return n === null ? '' : String(n)
  }
  const cents = how === 'set' ? only(types.flatMap(t => days.map(d => l.price(t.id, d)))) : null
  return cents === null ? '' : amountText(cents, l.hotel.currency)
}
/** How it is, before anything has changed. */
function nowText(l: Look, types: readonly RoomType[], days: readonly Day[], how: How): string {
  if (how === 'stay') {
    const n = only(types.flatMap(t => days.map(d => l.minStay(t.id, d))))
    return n === null ? 'The nights have different shortest stays now.' : n === 1 ? 'Guests can stay any number of nights now.' : `Guests who arrive then stay at least ${n} nights now.`
  }
  const [type, day] = [types[0]!, days[0]!]
  if (types.length > 1 || days.length > 1) return `Now ${span(l, types.flatMap(t => days.map(d => l.price(t.id, d))))}.`
  const c = cellOf(l, type, day)
  return `${c.left > 0 ? `${c.left} of ${c.total} rooms left` : c.left < 0 ? `${-c.left} too many sold` : 'Full'}. ${c.own ? `Usually ${l.money(type.price, true)}.` : 'This is the usual price.'}`
}

export function resultOf(l: Look, me: Actor, c: Choice, t: Typed): Result {
  const { types, days } = meant(l, c)
  const no = (error: string): Result => ({ ...NOTHING, error })
  if (!types.length) return no('Choose a room type.')
  if (!days.length) return no(c.to < l.today ? (c.from === c.to ? 'That night has passed.' : 'Those nights have passed.') : 'No nights match that.')
  if (t.text === null || !t.text.trim()) return { ...NOTHING, says: nowText(l, types, days, t.how) }
  const text = t.text

  if (t.how === 'stay') {
    const n = readCount(text, 1, 30, 'The shortest stay')
    if (!n.ok) return no(n.error)
    const args = { types: types.map(x => x.id), days, nights: n.value }
    const error = JOBS.minStay.check(l, args, me)
    if (error) return no(error)
    const stays = new Map(types.flatMap(x => days.filter(d => l.minStay(x.id, d) !== n.value).map(d => [rateId(x.id, d), n.value] as const)))
    return { ...NOTHING, steps: [step('minStay', args)], stays, count: stays.size, says: n.value === 1 ? 'Guests can stay any number of nights then.' : `Guests who arrive then stay at least ${n.value} nights.` }
  }

  const code = l.hotel.currency
  const up = t.how === 'raise'
  if (/^\s*[-\u2212\u2013]/.test(text) && t.how !== 'set') return no(up ? 'Choose lower instead of a minus.' : 'It goes down already, without a minus.')
  const share = t.how !== 'set' && t.unit === 'percent'
  const read = share ? readPercent(text, up ? 500 : 99) : readMoney(text, code)
  if (!read.ok) return no(read.error)
  const by = read.value
  const [cells, next, was, will]: [{ type: Id; day: Day; cents: Cents }[], Map<string, Cents>, Cents[], Cents[]] = [[], new Map(), [], []]
  /** The one that moves furthest from what it was. */
  let far: { type: RoomType; to: Cents; times: number } | null = null
  for (const type of types)
    for (const day of days) {
      const now = l.price(type.id, day)
      const cents = t.how === 'set' ? by : share ? rounded(now * (1 + ((up ? 1 : -1) * by) / 100), code) : now + (up ? by : -by)
      if (cents < unitOf(code) && t.how === 'lower') return no(`${type.name} costs ${l.money(now, true)}, so it cannot go down by ${l.money(by, true)}.`)
      if (cents === now) continue
      cells.push({ type: type.id, day, cents })
      next.set(rateId(type.id, day), cents)
      was.push(now)
      will.push(cents)
      const times = up ? cents / now : now / cents
      if (t.how !== 'set' && times >= 1.5 && times > (far?.times ?? 0)) far = { type, to: cents, times }
    }
  if (!cells.length) return no(t.how === 'set' ? (types.length * days.length === 1 ? 'That is the price already.' : 'Those are already the prices.') : 'No price would change with that.')
  const error = JOBS.setPrice.check(l, { cells }, me)
  if (error) return no(error)
  return {
    ...NOTHING, steps: [step('setPrice', { cells })], next, count: cells.length, odd: JOBS.setPrice.unusual?.(l, { cells }) ?? '',
    says: far ? `That is a large change. ${far.type.name} goes ${up ? 'up' : 'down'} to ${l.money(far.to, true)}.` : cells.length === 1 ? `${l.money(will[0]!, true)} instead of ${l.money(was[0]!, true)}.` : `Now ${span(l, was)}, then ${span(l, will)}.`,
  }
}
/** Back to what the types usually cost. null: they have no price of their own. */
export function usualOf(l: Look, c: Choice): readonly Step[] | null {
  const { types, days } = meant(l, c)
  const cells = types.flatMap(t => days.filter(d => (l.h.get('rates', rateId(t.id, d))?.price ?? null) !== null).map(day => ({ type: t.id, day, cents: null })))
  return cells.length ? [step('setPrice', { cells })] : null
}
/** "Change 30 prices". anyway: it was asked whether that is right. */
export const doText = (r: Result, how: How, anyway: boolean) => (how === 'stay' ? 'Set the shortest stay' : anyway && r.odd ? (r.count === 1 ? 'Change it anyway' : 'Change them anyway') : r.count === 1 ? 'Change the price' : `Change ${r.count} prices`)

// ---- ideas
export interface Idea {
  type: Id
  day: Day
  cents: Cents
  why: string
}
export const ideasOf = (l: Look): Idea[] =>
  Array.from({ length: 31 }, (_, i) => l.today + i).flatMap(day =>
    l.types.flatMap(t => {
      const idea = l.priceIdea(t.id, day)
      return idea ? [{ type: t.id, day, cents: idea.price, why: idea.why }] : []
    }),
  )
export const ideaSays = (l: Look, i: Idea) => `${l.type(i.type).name} ${i.day === l.today ? 'tonight' : `on ${l.day(i.day)}`}: ${l.money(i.cents, true)} instead of ${l.money(l.price(i.type, i.day), true)}, ${i.why}.`
/** All of them at once, as if somebody had typed them. */
export function resultOfIdeas(l: Look, ideas: readonly Idea[]): Result {
  if (!ideas.length) return { ...NOTHING, error: 'There are no ideas any more. The prices fit how full the nights are.' }
  const up = ideas.filter(i => i.cents > l.price(i.type, i.day)).length
  const down = ideas.length - up
  return {
    ...NOTHING, steps: [step('setPrice', { cells: ideas.map(({ type, day, cents }) => ({ type, day, cents })) })], next: new Map(ideas.map(i => [rateId(i.type, i.day), i.cents])), count: ideas.length,
    says: [up && `${up} ${up === 1 ? 'goes' : 'go'} up where few rooms are left`, down && `${down} ${down === 1 ? 'goes' : 'go'} down where most are empty`].filter(Boolean).join(', and ') + '.',
  }
}
/** The prices somebody talks about in the box, or that Guest AI would set. */
export function proposedBy(l: Look, steps: readonly Step[] | undefined): ReadonlyMap<string, Cents> | null {
  const all = new Map<string, Cents>()
  for (const s of steps ?? []) if (s.job === 'setPrice') for (const c of (s as Step<'setPrice'>).args.cells) if (l.h.get('types', c.type)) all.set(rateId(c.type, c.day), c.cents ?? l.type(c.type).price)
  return all.size ? all : null
}

// ---- somebody else was quicker
/** seen: the price when somebody began to type. */
export function newsOf(l: Look, me: Actor, c: Choice, seen: Cents | null, entries: readonly Entry[]): string {
  if (seen === null || !isOne(c) || !l.h.get('types', c.types[0]!)) return ''
  const now = l.price(c.types[0]!, c.from)
  if (now === seen) return ''
  const last = entries.find(e => e.jobs.includes('setPrice'))
  return last?.by === me.name ? '' : `${last?.by ?? 'Somebody'} changed this to ${l.money(now, true)} a moment ago.`
}

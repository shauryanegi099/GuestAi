// How days are chosen, without anything on the screen.
import { partsOf, shortDate, shortDay, weekdayName, type Day } from '@/core/days'
import { count } from '@/core/words'

/** stay: the day they arrive and the day they leave, so the last day is not slept. span: the first and the last day, both count. day: only one. */
export type Mode = 'stay' | 'span' | 'day'
export type End = 'from' | 'to'
export interface Span {
  from: Day | null
  to: Day | null
}
export interface DayInfo {
  /** Under the number: a price, or the name of whoever has the room. A price that does not fit is not shown, a name is cut. */
  text?: string
  /** No room is left for this night: a line through it, and nobody can arrive. They can still leave on this day. */
  full?: boolean
  /** It stands back. */
  quiet?: boolean
  /** Somebody else has the room, by the id of their booking: a thin line under the day, which runs on for as long as they are there. true: nobody knows who. */
  taken?: string | boolean
  /** The same in words, for screen readers and as the reason why nobody can arrive: "no Two queens room is free" */
  says?: string
}
export interface Rules {
  mode: Mode
  today: Day
  min?: Day
  max?: Day
  info?(day: Day): DayInfo | undefined
  /** What is wrong when the last day is not after the first one. */
  order?: string
}

/** Why this day cannot be this end of the span. null: it can. */
export function whyNot(day: Day, end: End, from: Day | null, { mode, today, min, max, info, order }: Rules): string | null {
  if (end === 'to' && from !== null && (mode === 'stay' ? day <= from : day < from)) return order ?? (mode === 'stay' ? 'Leaving must be after arriving.' : 'The last day is before the first one.')
  const first = min === undefined ? undefined : end === 'to' && mode === 'stay' ? min + 1 : min
  const last = max === undefined ? undefined : end === 'from' && mode === 'stay' ? max - 1 : max
  if (first !== undefined && day < first) return day < today ? `${shortDay(day, today)} has passed.` : `The earliest day is ${shortDay(first, today)}.`
  if (last !== undefined && day > last) return `The latest day is ${shortDay(last, today)}.`
  const fact = end === 'from' ? info?.(day) : undefined
  if (fact?.full) return fact.says ? `${shortDay(day, today)}: ${fact.says}.` : `No room is free on the night of ${shortDay(day, today)}.`
  return null
}

export type Pressed = { why: string } | (Span & { why?: undefined; next: End })
/** What a press on a day means. fixed: the first day stands, because they are here already. */
export function press(day: Day, end: End, { from, to }: Span, rules: Rules, fixed = false): Pressed {
  const { mode, max } = rules
  // Before the first day there is nothing to end, so it begins again there.
  if (end === 'to' && from !== null && day < from && !fixed) return press(day, 'from', { from, to }, rules)
  const last = end === 'to' && from !== null
  const why = whyNot(day, last ? 'to' : 'from', from, rules)
  if (why) return { why }
  if (mode === 'day') return { from: day, to: day, next: 'from' }
  if (last) return { from, to: day, next: fixed ? 'to' : 'from' }
  // Somebody who comes two days later usually leaves two days later as well. A last day that was typed before any first one stays.
  if (from === null) return { from: day, to: to !== null && whyNot(to, 'to', day, rules) === null ? to : null, next: 'to' }
  return { from: day, to: to === null ? null : Math.min(day + to - from, max ?? Infinity), next: 'to' }
}

/** "Fri 8 Jan", "Fri 8 to Sun 10 Jan, 2 nights", "Thu 31 Dec to Sat 2 Jan, 2 nights" */
export function sayDays({ from, to }: Span, mode: Mode, today?: Day): string {
  if (from === null) return to === null ? '' : shortDay(to, today)
  if (to === null || mode === 'day') return shortDay(from, today)
  const long = mode === 'stay' ? count(to - from, 'night') : count(to - from + 1, 'day')
  if (from === to) return `${shortDay(from, today)}, ${long}`
  const [a, b] = [partsOf(from), partsOf(to)]
  // The month and the year stand only once where that is clear.
  const first = a.month === b.month && a.year === b.year ? `${weekdayName(from, true)} ${a.date}` : shortDay(from, a.year === b.year ? undefined : today)
  return `${first} to ${weekdayName(to, true)} ${shortDate(to, today)}, ${long}`
}

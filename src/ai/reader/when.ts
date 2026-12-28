// Days, nights and times, as people say them. Years follow from today, and a date that does not exist is said so.
import { dayOf, fromIso, partsOf, weekday, type Day, type Minutes } from '@/core/days'
import { upperFirst } from '@/core/words'
import type { Hit } from './names'
import { numberAt, type Word } from './words'

export interface OneDay {
  day: Day
  /** Why this cannot be a date, in a sentence. */
  wrong?: string
  /** It could also mean another day. */
  guess?: boolean
}
/** Nights: from <= night < to. */
export interface Span {
  from: Day
  /** null: only the first day was said. */
  to: Day | null
  /** The last day was named, as in "8 to 10 January". A price for those days counts for the last one too. */
  named: boolean
  /** A week, a month or a year of the calendar, and not days that somebody wants to stay. */
  calendar?: boolean
  /** "Tonight": one night, or the first one when a number of nights is said, too. */
  night?: boolean
  /** Only the name of a day was said, such as "Friday". 0 is Sunday. */
  weekday?: number
  wrong?: string
  guess?: boolean
}

const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const WEEK_SHORT: Record<string, number> = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, weds: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 }
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth']
const FEASTS: [string, number, number][] = [
  ['christmas eve', 12, 24], ['christmas day', 12, 25], ['christmas', 12, 25], ['xmas', 12, 25], ['boxing day', 12, 26], ['new years eve', 12, 31], ['new year eve', 12, 31], ['nye', 12, 31],
  ['new years day', 1, 1], ['new year day', 1, 1], ['new years', 1, 1], ['new year', 1, 1], ['valentines day', 2, 14], ['valentine day', 2, 14], ['valentines', 2, 14], ['halloween', 10, 31],
]
/** What is wrong with a range whose first day is all right. */
export const ORDERED = 'The last day must come after the first one.'
const capital = (m: number) => MONTHS[m - 1]!.charAt(0).toUpperCase() + MONTHS[m - 1]!.slice(1)
const weekdayOf = (w: string): number => {
  const n = WEEK.indexOf(w)
  return n >= 0 ? n : (WEEK_SHORT[w] ?? -1)
}
export const monthOf = (w: string): number => (w.length < 3 ? 0 : w === 'sept' ? 9 : MONTHS.findIndex(m => m === w || (w.length === 3 && m.startsWith(w))) + 1)
/** Every word that belongs to a date. */
export const DATE_WORDS: readonly string[] = [...WEEK, ...WEEK.map(d => d + 's'), ...Object.keys(WEEK_SHORT), ...MONTHS, ...MONTHS.map(m => m.slice(0, 3)), 'sept', ...'today tonight tomorrow yesterday week weeks weekend weekends weekday weekdays month months year years night nights day days christmas xmas eve boxing new nye halloween'.split(' ')]

const monday = (day: Day) => day - ((weekday(day) + 6) % 7)
/** The date in the year that is meant: the next one, or the last one when somebody asks about the past. */
function inYear(month: number, date: number, year: number | null, today: Day, past: boolean, after?: Day): OneDay {
  const wrong = { day: today, wrong: `There is no ${date} ${capital(month)}${year ? ' ' + year : ''}.` }
  if (year) {
    const day = dayOf(year, month, date)
    return day === null ? wrong : { day }
  }
  const now = partsOf(today).year
  // 29 February only exists in some years.
  const days = [-1, 0, 1, 2, 3, 4].flatMap(n => dayOf(now + n, month, date) ?? [])
  if (!days.length || date > 31) return wrong
  if (past) return { day: days.findLast(d => d <= today) ?? days[0]! }
  const day = days.find(d => (after === undefined ? d >= today : d > after)) ?? days[days.length - 1]!
  // "8 January to 1 January": whoever means the next year says so.
  if (after !== undefined && day - after > 300 && partsOf(day).year > partsOf(after).year) return { day, wrong: ORDERED }
  // "20 December" said on the 24th may be a slip for this year's.
  return { day, ...(after === undefined && days.some(d => d < today && d > today - 60) && { guess: true }) }
}

export interface At {
  words: readonly Word[]
  end: number
  today: Day
  /** The question is about the past: "who was in 118 on Monday". */
  past: boolean
}
const is = (s: At, i: number, ...options: string[]) => i >= 0 && i < s.end && options.includes(s.words[i]!.w)
const row = (s: At, i: number, n: number) => (i + n <= s.end ? s.words.slice(i, i + n).map(w => (w.of ? w.w + 's' : w.w)).join(' ') : '')
/** A day of the month: "8", "8th", "eighth". */
function dateAt(s: At, i: number): Hit<number> | null {
  const w = s.words[i]
  if (!w || i >= s.end) return null
  const n = /^(\d{1,2})(st|nd|rd|th)?$/.exec(w.w)
  if (n) return Number(n[1]) > 0 && Number(n[1]) <= 39 ? { to: i + 1, value: Number(n[1]) } : null
  const o = ORDER.indexOf(w.w)
  return o >= 0 ? { to: i + 1, value: o + 1 } : null
}
const yearAt = (s: At, i: number): Hit<number> | null => (i < s.end && /^20\d\d$/.test(s.words[i]!.w) ? { to: i + 1, value: Number(s.words[i]!.w) } : null)
/** "8 January", "January 8th", "8th of January 2027" */
function monthDayAt(s: At, i: number, after?: Day): Hit<OneDay> | null {
  if (i >= s.end) return null
  let month = 0
  let date = 0
  let k = i
  const first = dateAt(s, i)
  // "For 2, January 8 to 10": the comma keeps the two apart.
  if (first && !/[,;:?!]/.test(s.words[first.to - 1]!.after)) {
    k = is(s, first.to, 'of') ? first.to + 1 : first.to
    month = k < s.end ? monthOf(s.words[k]!.w) : 0
    date = first.value
    k++
  } else if ((month = monthOf(s.words[i]!.w))) {
    const second = dateAt(s, is(s, i + 1, 'the') ? i + 2 : i + 1)
    if (!second) return null
    date = second.value
    k = second.to
  }
  if (!month) return null
  const year = yearAt(s, k)
  return { to: year?.to ?? k, value: inYear(month, date, year?.value ?? null, s.today, s.past, after) }
}
/** "24, 25 and 26 December", "January 8 and 9": days that share the name of their month. */
function sharedMonthAt(s: At, i: number): Hit<OneDay[]> | null {
  const next = (k: number) => (is(s, k, 'and') ? k + 1 : s.words[k - 1]?.after === ',' ? k : 0)
  const dates: number[] = []
  let k = i
  for (let d = dateAt(s, k); d; d = dateAt(s, k)) {
    const last = monthDayAt(s, k)
    if (last) {
      if (!dates.length) return null
      const { year, month } = partsOf(last.value.day)
      const days = dates.map(date => dayOf(year, month, date))
      return days.includes(null) ? null : { to: last.to, value: [...days.map(day => ({ day: day! })), last.value] }
    }
    dates.push(d.value)
    k = next(d.to)
    if (!k) return null
  }
  const first = monthOf(s.words[i]?.w ?? '') ? monthDayAt(s, i) : null
  const found = first ? [first.value] : []
  let to = first?.to ?? i
  for (let n = first ? next(to) : 0; n; n = next(to)) {
    const d = dateAt(s, n)
    const { year, month } = partsOf(first!.value.day)
    const day = d && !monthDayAt(s, n) ? dayOf(year, month, d.value) : null
    if (!d || day === null) break
    found.push({ day })
    to = d.to
  }
  return found.length > 1 ? { to, value: found } : null
}
const LETTERS = 'Write the month as a word, such as 8 January, so nobody mixes up the day and the month.'
/** "2027-01-08", "28/1", "28.1.2027" */
function digitsAt(s: At, i: number, after?: Day): Hit<OneDay> | null {
  if (i >= s.end) return null
  const w = s.words[i]!.w
  if (/^\d{4}-\d\d-\d\d$/.test(w)) {
    const day = fromIso(w)
    return { to: i + 1, value: day === null ? { day: s.today, wrong: `There is no ${w}.` } : { day } }
  }
  // With points, the day always comes first.
  const points = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d\d)$/.exec(w)
  const m = points ?? /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d\d))?$/.exec(w)
  if (!m) return null
  const [a, b] = [Number(m[1]), Number(m[2])]
  const year = m[3] ? (m[3].length === 2 ? 2000 : 0) + Number(m[3]) : null
  if (!points && a <= 12 && b <= 12 && a !== b) return { to: i + 1, value: { day: s.today, wrong: LETTERS } }
  const [date, month] = b <= 12 ? [a, b] : [b, a]
  return month < 1 || month > 12 || date < 1 ? null : { to: i + 1, value: inYear(month, date, year, s.today, s.past, after) }
}
function weekdayAt(s: At, i: number, after?: Day): Hit<OneDay> | null {
  const lead = is(s, i, 'this', 'next', 'last', 'coming') ? s.words[i]!.w : ''
  const at = lead ? (lead === 'this' && is(s, i + 1, 'coming') ? i + 2 : i + 1) : i
  const day = at < s.end ? weekdayOf(s.words[at]!.w) : -1
  if (day < 0) return null
  const to = at + 1
  const { today } = s
  const back = today - ((weekday(today) - day + 7) % 7 || 7)
  if (lead === 'last' || (s.past && !lead)) return { to, value: { day: lead === 'last' || weekday(today) !== day ? back : today } }
  const base = after ?? today
  const soon = base + ((day - weekday(base) + 7) % 7 || 7)
  // "Next Friday" is the Friday of next week, but some people mean the one that comes first.
  if (lead === 'next' && after === undefined) {
    const later = monday(today) + 7 + ((day + 6) % 7)
    return { to, value: { day: later, ...(later !== soon && { guess: true }) } }
  }
  return { to, value: { day: soon, ...(after === undefined && !lead && soon === today + 7 && { guess: true }) } }
}
/** "in 3 days", "in a week", "2 weeks from now" */
function awayAt(s: At, i: number): Hit<OneDay> | null {
  const lead = is(s, i, 'in')
  const n = lengthAt(s, lead ? i + 1 : i)
  if (!n) return null
  if (lead) return { to: n.to, value: { day: s.today + n.value } }
  if (is(s, n.to, 'ago')) return { to: n.to + 1, value: { day: s.today - n.value } }
  return is(s, n.to, 'from') && is(s, n.to + 1, 'now', 'today') ? { to: n.to + 2, value: { day: s.today + n.value } } : null
}
/** How many nights: "3 nights", "a week", "two weeks". */
export function lengthAt(s: At, i: number): Hit<number> | null {
  const one = is(s, i, 'a', 'an')
  const n = one ? { n: 1, to: i + 1 } : numberAt(s.words.slice(0, s.end), i)
  if (!n || n.n < 1) return null
  const [each, unit] = is(s, n.to, 'night', 'nights') ? [1, 'night'] : is(s, n.to, 'day', 'days') ? [1, 'day'] : is(s, n.to, 'week', 'weeks') ? [7, 'week'] : is(s, n.to, 'month', 'months') ? [30, 'month'] : [0, '']
  return each && !s.words[n.to]!.of && !(one && unit === 'day') ? { to: n.to + 1, value: n.n * each } : null
}

/** One day, the longest way to read it. `after` is the first day of a range whose last day is wanted. */
export function dayAt(s: At, i: number, after?: Day): Hit<OneDay> | null {
  if (i >= s.end) return null
  if (is(s, i, 'the') && i + 1 < s.end) {
    const rest = row(s, i + 1, 3) === 'day after tomorrow' || row(s, i + 1, 3) === 'day before yesterday' || weekdayAt(s, i + 1) ? null : monthDayAt(s, i + 1, after) ?? feastAt(s, i + 1, after)
    if (rest) return rest
    const date = dateAt(s, i + 1)
    // "The first floor" is no day.
    if (date && is(s, date.to, 'floor', 'room', 'rooms', 'guest', 'guests', 'booking', 'person', 'time', 'one', 'bed', 'child')) return null
    if (date && /\D/.test(s.words[i + 1]!.w)) return { to: date.to, value: inMonth(s, date.value, after) }
    return dayAt(s, i + 1, after)
  }
  const { today } = s
  const say = (n: number, day: Day): Hit<OneDay> => ({ to: i + n, value: { day } })
  if (row(s, i, 3) === 'day after tomorrow') return say(3, today + 2)
  if (row(s, i, 3) === 'day before yesterday') return say(3, today - 2)
  if (row(s, i, 2) === 'last night') return say(2, today - 1)
  if (is(s, i, 'today', 'tonight')) return say(1, today)
  if (is(s, i, 'tomorrow')) return say(is(s, i + 1, 'night') ? 2 : 1, today + 1)
  if (is(s, i, 'yesterday')) return say(1, today - 1)
  if (is(s, i, 'at') && is(s, i + 1, 'the') && is(s, i + 2, 'end')) return dayAt(s, i + 2, after)
  if (row(s, i, 3) === 'last day of') return dayAt({ ...s, words: s.words.map((w, k) => (k === i + 1 ? { ...w, w: 'end' } : w)) }, i + 1, after)
  if (is(s, i, 'end') && is(s, i + 1, 'of')) {
    const k = is(s, i + 2, 'the', 'this', 'next') ? i + 3 : i + 2
    const name = k < s.end ? monthOf(s.words[k]!.w) : 0
    // The week ends on Sunday, but some people mean Friday.
    if (is(s, k, 'week')) return { to: k + 1, value: { day: monday(today) + 6 + (is(s, k - 1, 'next') ? 7 : 0), guess: true } }
    if (is(s, k, 'year')) return { to: k + 1, value: { day: dayOf(partsOf(today).year + (is(s, k - 1, 'next') ? 1 : 0), 12, 31)! } }
    if (!name && !is(s, k, 'month')) return null
    const p = partsOf(today)
    const next = name ? p.year * 12 + name + (name < p.month ? 12 : 0) : p.year * 12 + p.month + Number(is(s, k - 1, 'next'))
    return { to: k + 1, value: { day: dayOf(Math.floor(next / 12), (next % 12) + 1, 1)! - 1 } }
  }
  const week = weekdayAt(s, i, after)
  if (week) {
    // "Friday 8 January": both have to be right.
    const k = is(s, week.to, 'the') ? week.to + 1 : week.to
    const date = monthDayAt(s, k, after)
    if (!date) return is(s, week.to, 'night') ? { ...week, to: week.to + 1 } : week
    const fits = (day: Day) => weekday(day) === weekday(week.value.day)
    if (date.value.wrong || fits(date.value.day)) return date
    // On Thursday the 24th, "Wed 23 Dec" was yesterday. The next 23 December is no Wednesday.
    const before = monthDayAt({ ...s, past: true }, k)
    if (before && fits(before.value.day) && before.value.day > s.today - 60) return before
    const { date: number, month } = partsOf(date.value.day)
    return { to: date.to, value: { day: date.value.day, wrong: `${number} ${capital(month)} is a ${upperFirst(WEEK[weekday(date.value.day)]!)}.` } }
  }
  const date = dateAt(s, i)
  return monthDayAt(s, i, after) ?? digitsAt(s, i, after) ?? feastAt(s, i, after) ?? awayAt(s, i) ?? (date && /\d(st|nd|rd|th)$/.test(s.words[i]!.w) ? { to: date.to, value: inMonth(s, date.value, after) } : null)
}
/** "the 8th" */
function inMonth(s: At, date: number, after?: Day): OneDay {
  const p = partsOf(s.today)
  for (const n of s.past ? [0, -1, -2] : [0, 1, 2]) {
    const m = p.month - 1 + n
    const day = dayOf(p.year + Math.floor(m / 12), ((m % 12) + 12) % 12 + 1, date)
    if (day !== null && (s.past ? day <= s.today : after === undefined ? day >= s.today : day > after)) return { day }
  }
  return { day: s.today, wrong: `No month has ${date} days.` }
}
function feastAt(s: At, i: number, after?: Day): Hit<OneDay> | null {
  for (const [name, month, date] of FEASTS) {
    const n = name.split(' ').length
    if (row(s, i, n) === name) return { to: i + n, value: { ...inYear(month, date, null, s.today, s.past, after), guess: undefined } }
  }
  return null
}

/** "Over Christmas" or "around Christmas" */
const isOver = (s: At, i: number) => is(s, i, 'over', 'around') && !!feastAt(s, i + 1)
/** "Over Christmas" is more than one night, and "over New Year" begins on the last evening of the year. */
function feastDaysAt(s: At, i: number): Hit<Span> | null {
  const feast = isOver(s, i - 1) ? feastAt(s, i) : null
  if (!feast) return null
  const { day } = feast.value
  const { month, date } = partsOf(day)
  const to = month === 12 && date === 25 ? day + 2 : month === 1 && date === 1 ? day + 1 : null
  return to === null ? null : { to: feast.to, value: { from: s.past ? day - 1 : Math.max(s.today, day - 1), to, named: false, calendar: true, guess: true } }
}
const month = (year: number, m: number): [Day, Day] => [dayOf(year + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1, 1)!, dayOf(year + Math.floor(m / 12), (m % 12) + 1, 1)!]
/** Whole stretches of time: a weekend, a week, a month. */
function stretchAt(s: At, i: number): Hit<Span> | null {
  const { today } = s
  let k = is(s, i, 'the') ? i + 1 : i
  const lead = is(s, k, 'this', 'next', 'last', 'coming', 'whole', 'all') ? s.words[k++]!.w : ''
  // "The whole of January"
  if (lead === 'whole' && is(s, k, 'of')) return stretchAt(s, k + 1)
  const all = lead === 'whole' || lead === 'all'
  const w = k < s.end ? s.words[k]!.w : ''
  const step = lead === 'next' ? 1 : lead === 'last' ? -1 : 0
  const say = (from: Day, to: Day, more: Partial<Span> = { calendar: true }): Hit<Span> => ({ to: k + 1, value: { from, to, named: false, ...more } })
  const mon = monday(today)
  if (w === 'weekend') {
    const day = is(s, k + 1, 'of') ? dayAt(s, k + 2) : null
    if (day) return { to: day.to, value: { from: monday(day.value.day) + 4, to: monday(day.value.day) + 6, named: false, wrong: day.value.wrong } }
    if (is(s, k + 1, 'of') || (!lead && k === i)) return null
    // On Saturday, "this weekend" has begun. "Next weekend" is the one of next week.
    const friday = mon + 4 + 7 * step
    if (s.past && !step && friday <= today) return say(friday, Math.min(friday + 2, today + 1))
    return say(step ? friday : Math.max(today, friday), friday + 2, step > 0 ? { guess: true } : {})
  }
  // "All week": probably what is left of this one.
  if (w === 'week' && all && !s.past) return say(today, mon + 7, { calendar: true, guess: true })
  if (w === 'week' && lead && !all) return step || !s.past ? say(step ? mon + 7 * step : today, mon + 7 * step + 7) : say(mon, today + 1)
  const p = partsOf(today)
  if (w === 'month' && lead && !all) {
    const [from, to] = month(p.year, p.month + step)
    return say(step ? from : s.past ? from : today, step || !s.past ? to : today + 1)
  }
  if (w === 'year' && lead && !all) {
    const [from, to] = [dayOf(p.year + step, 1, 1)!, dayOf(p.year + step + 1, 1, 1)!]
    return say(step ? from : s.past ? from : today, step || !s.past ? to : today + 1)
  }
  const m = lead && !all && lead !== 'next' && lead !== 'last' ? 0 : monthOf(w)
  if (!m || (w === 'may' && !/^M/.test(s.words[k]!.raw) && !is(s, k - 1, 'in', 'of', 'for', 'next', 'last', 'and')) || dateAt(s, k + 1)?.to === k + 2 && !yearAt(s, k + 1)) return null
  const year = yearAt(s, k + 1)
  if (year) k++
  // "Last January" is over, whatever else the sentence is about.
  const gone = lead === 'last' && !year
  const y = year?.value ?? (gone ? p.year - Number(m >= p.month) : s.past ? p.year - Number(m > p.month) : p.year + Number(m < p.month || (m === p.month && lead === 'next')))
  const [from, to] = month(y, m)
  return say(s.past || year || gone ? from : Math.max(from, today), s.past ? Math.min(to, today + 1) : to)
}
/** "Until February", "until next week": until it begins. Some people mean its end, so this is a guess. */
function beginningAt(s: At, i: number, after: Day): Hit<OneDay> | null {
  const h = is(s, i - 1, 'until') ? stretchAt(s, i) : null
  return h && h.value.from > after ? { to: h.to, value: { day: h.value.from, guess: true } } : null
}

/** Nights in a row, the longest way to read them first. */
export function spansAt(s: At, i: number): Hit<Span>[] {
  if (i >= s.end) return []
  const out: Hit<Span>[] = []
  const add = (h: Hit<Span> | null) => h && !out.some(o => o.to === h.to) && out.push(h)
  const both = (a: OneDay, b: OneDay, to: number, extra: Partial<Span> = {}): Hit<Span> => {
    const wrong = a.wrong ?? b.wrong ?? (b.day <= a.day ? ORDERED : undefined)
    return { to, value: { from: a.day, to: b.day, named: true, ...(wrong && { wrong }), ...((a.guess || b.guess) && { guess: true }), ...extra } }
  }
  const lead = is(s, i, 'from', 'between', 'starting', 'beginning', 'on', 'for', 'during', 'over') || isOver(s, i) ? s.words[i]!.w : ''
  const at = lead ? i + 1 : i
  const joins = lead === 'between' ? ['and'] : ['to', 'until', 'through', 'thru', '-']
  const joint = (k: number) => (k > 0 && s.words[k - 1]!.after === '-' ? k : is(s, k, ...joins) ? k + 1 : 0)
  if (lead !== 'for') {
    // "8 to 10 January", "January 8 to 10"
    const a = dateAt(s, at)
    const k = a && joint(a.to)
    const b = k ? monthDayAt(s, k) : null
    if (a && b && monthOf(s.words[a.to]?.w ?? '') === 0 && dateAt(s, k!)) {
      const p = partsOf(b.value.day)
      const day = dayOf(p.year, p.month, a.value)
      add(both(day === null ? { day: s.today, wrong: `There is no ${a.value} ${capital(p.month)}.` } : { day, guess: b.value.guess }, b.value, b.to))
    }
    // "on 28 and 29 December": two nights in a row
    const shared = lead === 'from' || lead === 'between' ? null : sharedMonthAt(s, at)
    if (shared?.value.every((d, n) => !n || d.day === shared.value[n - 1]!.day + 1)) add(both(shared.value[0]!, { day: shared.value[shared.value.length - 1]!.day + 1 }, shared.to, { named: false }))
    const first = dayAt(s, at)
    const next = first && joint(first.to)
    if (first && next) {
      const p = partsOf(first.value.day)
      const m = !s.words[at]!.of && monthOf(s.words[at]!.w)
      const last = m ? dateAt(s, next) : null
      const single = last && monthOf(s.words[last.to]?.w ?? '') === 0 ? dayOf(p.year, p.month, last.value) : null
      if (last && single !== null) add(both(first.value, { day: single }, last.to))
      else {
        const second = dayAt(s, next, first.value.day)
        const begins = beginningAt(s, next, first.value.day)
        // "From Monday to Sunday", asked about the past on a Thursday, is last week.
        const back = s.past && second && !second.value.wrong && second.value.day <= first.value.day && weekdayOf(s.words[at]!.w) >= 0 ? 7 : 0
        if (second) add(both({ ...first.value, day: first.value.day - back }, second.value, second.to))
        if (begins) add(both(first.value, begins.value, begins.to, { named: false }))
      }
    }
    // "8 January for 2 nights", "tonight, two nights"
    if (first) {
      const nights = lengthAt(s, is(s, first.to, 'for') ? first.to + 1 : first.to)
      if (nights) add({ to: nights.to, value: { from: first.value.day, to: first.value.day + nights.value, named: false, wrong: first.value.wrong, guess: first.value.guess } })
    }
  }
  // "2 nights from Friday", "for a week", "for tonight"
  const nights = lengthAt(s, at)
  if (nights && lead !== 'between') {
    const k = is(s, nights.to, 'from', 'starting', 'beginning', 'on', 'as') ? nights.to + (is(s, nights.to, 'as') && is(s, nights.to + 1, 'of') ? 2 : 1) : nights.to
    const start = is(s, k, 'now') ? { to: k + 1, value: { day: s.today } as OneDay } : dayAt(s, k)
    if (start) add({ to: start.to, value: { from: start.value.day, to: start.value.day + nights.value, named: false, wrong: start.value.wrong, guess: start.value.guess } })
    add({ to: nights.to, value: { from: s.today, to: s.today + nights.value, named: false } })
  }
  if (is(s, i, 'until', 'to') || (lead === 'from' && is(s, at, 'now', 'today') && is(s, at + 1, 'until', 'to'))) {
    const k = lead ? at + 2 : i + 1
    const last = dayAt(s, k, s.today)
    if (last) add(both({ day: s.today }, last.value, last.to))
    const next = beginningAt(s, k, s.today)
    if (next) add(both({ day: s.today }, next.value, next.to, { named: false }))
    // "Until a week" is said when somebody asked "until when?"
    const long = is(s, i, 'until') ? lengthAt(s, k) : null
    if (long) add({ to: long.to, value: { from: s.today, to: s.today + long.value, named: false, guess: true } })
  }
  add(feastDaysAt(s, at))
  add(stretchAt(s, is(s, i, 'in') ? i + 1 : at))
  add(aheadAt(s, at))
  const day = dayAt(s, at)
  if (day) {
    const night = is(s, day.to - 1, 'tonight', 'night')
    add({ to: day.to, value: { from: day.value.day, to: night ? day.value.day + 1 : null, named: false, ...(night && { night }), ...(day.value.wrong && { wrong: day.value.wrong }), ...(day.value.guess && { guess: true }) } })
  }
  return out.sort((a, b) => b.to - a.to)
}

/** Which nights a price or a rule is for: "weekends in January except the 9th". */
export interface Nights {
  /** 0 is Sunday. null: every day of the week. */
  week: number[] | null
  spans: Span[]
  not: { week: number[]; spans: Span[] }
  /** Two times next to each other without "and", such as "tomorrow 30 December". Nobody can know which is meant. */
  clash?: boolean
  wrong?: string
}
const EVERY: Record<string, number[] | null> = { weekend: [5, 6], weekends: [5, 6], weekday: [0, 1, 2, 3, 4], weekdays: [0, 1, 2, 3, 4], midweek: [1, 2, 3, 4], 'every night': null, 'every day': null, 'all days': null, 'all nights': null }
function weekAt(s: At, i: number): Hit<number[] | null> | null {
  for (const n of [2, 1]) {
    const t = row(s, i, n)
    if (t && Object.hasOwn(EVERY, t)) return { to: is(s, i + n, 'night', 'nights') ? i + n + 1 : i + n, value: EVERY[t]! }
  }
  const every = is(s, i, 'every', 'each', 'all')
  const days: number[] = []
  let k = every ? i + 1 : i
  while (k < s.end) {
    const w = s.words[k]!.w
    const day = every || is(s, k + 1, 'night', 'nights') ? weekdayOf(w.replace(/s$/, '')) : /s$/.test(w) && !Object.hasOwn(WEEK_SHORT, w) ? weekdayOf(w.slice(0, -1)) : -1
    if (day < 0) break
    days.push(day)
    k += is(s, k + 1, 'night', 'nights') ? 2 : 1
    if (is(s, k, 'and') && k + 1 < s.end) k++
  }
  if (k > i && is(s, k - 1, 'and')) k--
  return days.length ? { to: k, value: days } : null
}
/** "the next 30 days", "the rest of January" */
function aheadAt(s: At, i: number): Hit<Span> | null {
  const k = is(s, i, 'the') ? i + 1 : i
  if (is(s, k, 'next', 'coming')) {
    const n = lengthAt(s, k + 1)
    return n ? { to: n.to, value: { from: s.today, to: s.today + n.value, named: false } } : null
  }
  if (is(s, k, 'last', 'past') && s.past) {
    const n = lengthAt(s, k + 1)
    return n ? { to: n.to, value: { from: s.today - n.value, to: s.today, named: false } } : null
  }
  if (is(s, k, 'rest') && is(s, k + 1, 'of')) {
    const at = is(s, k + 2, 'the') ? k + 3 : k + 2
    const { year, month: now } = partsOf(s.today)
    const until = (to: Day): Hit<Span> => ({ to: at + 1, value: { from: s.today, to, named: false } })
    if (is(s, at, 'week')) return until(monday(s.today) + 7)
    if (is(s, at, 'month')) return until(month(year, now)[1])
    if (is(s, at, 'year')) return until(dayOf(year + 1, 1, 1)!)
    return stretchAt(s, at)
  }
  return null
}
const EXCEPT = ['except', 'excluding', 'without', 'besides']
export function nightsAt(s: At, i: number): Hit<Nights> | null {
  const v: Nights = { week: null, spans: [], not: { week: [], spans: [] } }
  let to = i
  let not = false
  let k = i
  while (k < s.end) {
    if (is(s, k, ...EXCEPT) || (is(s, k, 'but') && is(s, k + 1, 'not')) || (is(s, k, 'apart') && is(s, k + 1, 'from'))) {
      not = true
      k += is(s, k, ...EXCEPT) ? 1 : 2
      if (is(s, k, 'for')) k++
      continue
    }
    const at = is(s, k, 'on', 'in', 'for', 'during', 'over', 'of', 'and', 'from', 'at') || isOver(s, k) || (s.words[k]!.w === 'the' && is(s, k + 1, 'weekend', 'weekends')) ? k + 1 : k
    const shared = sharedMonthAt(s, at)
    if (shared) {
      ;(not ? v.not.spans : v.spans).push(...shared.value.map(({ day, wrong, guess }) => ({ from: day, to: null, named: false, wrong, guess })))
      k = to = shared.to
      continue
    }
    // "The weekend" is the next one. "Weekends" and "the weekend prices" are all of them.
    const one = s.words[at - 1]?.w === 'the' && is(s, at, 'weekend') && !is(s, at + 1, 'price', 'prices', 'rate', 'rates')
    const week = one ? null : weekAt(s, at)
    const span = week ? null : spansAt(s, s.words[k]!.w === 'from' ? k : one && at > i ? at - 1 : at)[0] ?? aheadAt(s, at)
    const ahead = week ? null : aheadAt(s, at)
    const best = ahead && (!span || ahead.to > span.to) ? ahead : span
    if (week) {
      if (not) v.not.week.push(...(week.value ?? []))
      else v.week = [...(v.week ?? []), ...(week.value ?? [0, 1, 2, 3, 4, 5, 6])]
    } else if (best) {
      // A plain "Saturday" after "except" means every Saturday of the time that was named.
      const day = best.value.to === null && best.to - at <= 1 ? weekdayOf(s.words[best.to - 1]!.w) : -1
      if (not && day >= 0) v.not.week.push(day)
      else {
        const joined = k === i || is(s, k, 'and') || s.words[k - 1]!.after === ','
        if (!not && v.spans.length && !joined) v.clash = true
        ;(not ? v.not.spans : v.spans).push(day >= 0 ? { ...best.value, weekday: day } : best.value)
      }
      if (best.value.wrong) v.wrong ??= best.value.wrong
    } else break
    k = to = (week ?? best)!.to
    if (is(s, k, 'only')) k = to = k + 1
  }
  return to > i ? { to, value: v } : null
}
/** The nights themselves, none before `since`. Without a time, the next 30 of them. clash: two times that do not go together. */
export function nightList(parts: readonly Nights[], today: Day, since: Day = today): { days: Day[]; open: boolean; clash: boolean } {
  let spans = parts.flatMap(p => p.spans)
  let clash = parts.some(p => p.clash) || parts.filter(p => p.spans.length).length > 1
  // "Friday prices in January" are the Fridays in January.
  const [plain, long] = [spans.filter(s => s.weekday !== undefined), spans.filter(s => s.to !== null && s.to - s.from > 1)]
  const each = clash && plain.length > 0 && long.length === 1 && plain.length + 1 === spans.length ? plain.map(s => s.weekday!) : null
  if (each) [spans, clash] = [long, false]
  const open = !spans.length
  const days = new Set<Day>()
  for (const s of open ? [{ from: today, to: today + 30, named: false }] : spans) {
    const last = s.to === null ? s.from + 1 : s.named ? s.to + 1 : s.to
    for (let d = Math.max(s.from, since); d < Math.min(last, s.from + 800); d++) days.add(d)
  }
  const weeks = [...parts.flatMap(p => (p.week ? [p.week] : [])), ...(each ? [each] : [])]
  const out = new Set(parts.flatMap(p => p.not.spans).flatMap(s => Array.from({ length: Math.min(800, Math.max(1, (s.to ?? s.from + 1) - s.from + Number(s.named))) }, (_, n) => s.from + n)))
  const never = parts.flatMap(p => p.not.week)
  return { open, clash, days: [...days].filter(d => weeks.every(w => w.includes(weekday(d))) && !never.includes(weekday(d)) && !out.has(d)).sort((a, b) => a - b) }
}

export interface Clock {
  at: Minutes
  /** False for "5": it could be morning or evening. */
  sure: boolean
}
/** "5pm", "17:00", "half past 5", "noon" */
export function timeAt(s: At, i: number): Hit<Clock> | null {
  if (i >= s.end) return null
  const w = s.words[i]!.w
  if (is(s, i, 'noon', 'midday')) return { to: i + 1, value: { at: 720, sure: true } }
  if (is(s, i, 'midnight')) return { to: i + 1, value: { at: 1440, sure: true } }
  const half = is(s, i, 'half', 'quarter')
  if (half) {
    const back = is(s, i + 1, 'to')
    const hour = is(s, i + 1, 'past', 'to') ? timeAt(s, i + 2) : null
    if (!hour || hour.value.at % 60) return null
    const part = w === 'half' ? 30 : 15
    return { to: hour.to, value: { at: hour.value.at + (back ? -part : part), sure: hour.value.sure } }
  }
  const m = /^(\d{1,2})(?:[:.h](\d\d))?h?(am|pm|a\.m|p\.m)?\.?$/.exec(w)
  const spoken = m ? null : numberAt(s.words.slice(0, s.end), i)
  if (!m && !spoken) return null
  let hour = m ? Number(m[1]) : spoken!.n
  const minutes = m?.[2] ? Number(m[2]) : 0
  if (hour > 24 || minutes > 59) return null
  let to = m ? i + 1 : spoken!.to
  let half2 = m?.[3]?.replace('.', '') ?? ''
  if (is(s, to, 'oclock')) to++
  if (!half2 && is(s, to, 'am', 'pm', 'a.m', 'p.m')) half2 = s.words[to++]!.w.replace('.', '')
  if (!half2 && is(s, to, 'in') && is(s, to + 1, 'the') && is(s, to + 2, 'morning', 'afternoon', 'evening')) {
    half2 = s.words[to + 2]!.w === 'morning' ? 'am' : 'pm'
    to += 3
  } else if (!half2 && is(s, to, 'this') && is(s, to + 1, 'morning', 'afternoon', 'evening')) {
    half2 = s.words[to + 1]!.w === 'morning' ? 'am' : 'pm'
    to += 2
  } else if (!half2 && is(s, to, 'at') && is(s, to + 1, 'night')) {
    half2 = hour < 5 || hour === 12 ? 'am' : 'pm'
    to += 2
  } else if (!half2 && is(s, to, 'tonight')) {
    half2 = 'pm'
    to++
  }
  if (half2 && (hour > 12 || hour < 1)) return null
  if (half2 === 'am' && hour === 12) hour = 24
  else if (half2 === 'pm' && hour < 12) hour += 12
  const sure = !!half2 || hour >= 12 || hour === 0 || /^0\d/.test(w)
  return { to, value: { at: (hour === 0 ? 24 : hour) * 60 + minutes, sure } }
}

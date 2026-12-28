// A day or a time typed into a field: "8 jan", "friday", "+3", "24/12", "half past three". Pure. The words are the same ones that Guest AI understands.
import { dayAt, timeAt } from '@/ai/reader/when'
import { straighten, wordsOf } from '@/ai/reader/words'
import { dayOf, monthName, partsOf, type Day, type Minutes } from '@/core/days'
import type { Answer } from '@/ui/days'

const bad = (error: string) => ({ ok: false as const, error })
/** What stands in the field, short enough to say it back. */
const quote = (text: string) => `"${text.length > 24 ? `${text.slice(0, 24)}…` : text}"`

/** first: the day before the wanted one, such as the arrival when somebody types the leaving date. "+3" counts from it. */
export function readDay(text: string, today: Day, first: Day | null = null): Answer<Day> {
  const t = straighten(text).trim().replace(/[.,;]+$/, '')
  const plus = /^\+ ?(\d{1,3})(?: ?(?:n|nights?|d|days?))?$/i.exec(t)
  if (plus) return { ok: true, value: (first ?? today) + Number(plus[1]) }
  // 08/01 is the 8th of January for some, and the 1st of August for others. Nobody guesses.
  const pair = /^(\d{1,2}) ?[/.-] ?(\d{1,2})(?: ?[/.-] ?(\d{4}|\d\d))?\.?$/.exec(t)
  if (pair) {
    const [a, b] = [Number(pair[1]), Number(pair[2])]
    const year = pair[3] ? (pair[3].length === 2 ? 2000 : 0) + Number(pair[3]) : null
    const now = partsOf(today).year
    const next = (month: number, date: number): Day | null => {
      if (year !== null) return dayOf(year, month, date)
      // 29 February is not in every year.
      for (let y = now; y < now + 5; y++) {
        const day = dayOf(y, month, date)
        if (day !== null && day >= today) return day
      }
      return null
    }
    const days = [...new Set([next(b, a), next(a, b)].filter(d => d !== null))].sort((x, y) => x - y)
    // With points between them the day always comes first.
    const point = t.includes('.') ? next(b, a) : null
    if (point !== null) return { ok: true, value: point }
    return days.length === 0 ? bad('That date does not exist.') : days.length === 1 ? { ok: true, value: days[0]! } : { ask: days }
  }
  const words = wordsOf(t)
  const hit = dayAt({ words, end: words.length, today, past: false }, 0, first ?? undefined)
  if (hit && hit.to === words.length) return hit.value.wrong ? bad(missing(hit.value.wrong)) : { ok: true, value: hit.value.day }
  return bad(`${quote(t)} is not a date. Write ${example(today)}, friday or +3.`)
}
const missing = (text: string) => (/^There is no/.test(text) ? 'That date does not exist.' : text)
const example = (today: Day) => {
  const { date, month, year } = partsOf(today + 15)
  return `${date} ${monthName(dayOf(year, month, 1)!, true).toLowerCase()}`
}

/** late: the hotel day ends in the small hours, so "1 am" can be the end of it. */
export function readTime(text: string, { late = false } = {}): Answer<Minutes> {
  const t = straighten(text).trim().replace(/[.,;]+$/, '')
  // "1530" and "930" are times too, but only in a field where nothing else can be meant.
  const words = wordsOf(/^\d{3,4}$/.test(t) ? `${t.slice(0, -2)}:${t.slice(-2)}` : t)
  const hit = timeAt({ words, end: words.length, today: 0, past: false }, 0)
  if (!hit || hit.to !== words.length) return bad(/^\d/.test(t) && /[:.h]|am|pm/i.test(t) ? 'That time does not exist.' : `${quote(t)} is not a time. Write 3 pm or 15:00.`)
  const at = hit.value.at % 1440
  if (hit.value.sure) return { ok: true, value: late && at < 240 ? at + 1440 : at }
  // "7" alone can be the morning or the evening.
  return { ask: [at % 720, (at % 720) + 720] }
}

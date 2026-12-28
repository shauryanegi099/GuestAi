// A small reader of days and times, only for this page. The real one belongs to the pages of the hotel.
import { dayOf, monthName, partsOf, weekday, weekdayName, type Day, type Minutes } from '@/core/days'
import type { Answer } from '@/ui/days'

/** The day on which this page plays. */
export const TODAY = dayOf(2026, 12, 24)!

const months = Array.from({ length: 12 }, (_, i) => monthName(dayOf(2026, i + 1, 1)!, true).toLowerCase())
const week = Array.from({ length: 7 }, (_, i) => weekdayName(TODAY - weekday(TODAY) + i, true).toLowerCase())

/** The next day with this date. */
function next(month: number, date: number): Day | null {
  const year = partsOf(TODAY).year
  const day = dayOf(year, month, date)
  return day !== null && day < TODAY ? dayOf(year + 1, month, date) : day
}
export function readDay(text: string): Answer<Day> {
  const t = text.trim().toLowerCase()
  const plus = /^\+(\d{1,3})$/.exec(t)
  if (plus) return { ok: true, value: TODAY + Number(plus[1]) }
  if (t === 'today' || t === 'tomorrow') return { ok: true, value: TODAY + (t === 'today' ? 0 : 1) }
  const both = /^(\d{1,2})\/(\d{1,2})$/.exec(t)
  if (both) {
    const days = [next(Number(both[2]), Number(both[1])), next(Number(both[1]), Number(both[2]))].filter(d => d !== null)
    if (days.length === 0) return { ok: false, error: 'That date does not exist.' }
    return days.length === 1 || days[0] === days[1] ? { ok: true, value: days[0]! } : { ask: days }
  }
  const words = t.split(/[\s,]+/)
  const date = words.map(Number).find(n => n > 0 && n < 100)
  const month = months.findIndex(m => words.some(w => w.startsWith(m))) + 1
  if (month && date) {
    const day = next(month, date)
    return day === null ? { ok: false, error: 'That date does not exist.' } : { ok: true, value: day }
  }
  const name = week.findIndex(d => t.startsWith(d))
  if (name >= 0) return { ok: true, value: TODAY + ((name - weekday(TODAY) + 7) % 7) }
  return { ok: false, error: `“${text.trim()}” is not a date. Write 8 jan, friday or +3.` }
}
export function readTime(text: string): Answer<Minutes> {
  const t = text.trim().toLowerCase().replace(/^half past three/, '3:30')
  const m = /^(\d{1,2})(?::(\d\d))?\s*(am|pm)?$/.exec(t)
  const [hour, minute] = [Number(m?.[1]), Number(m?.[2] ?? 0)]
  if (!m || hour > 23 || minute > 59) return { ok: false, error: `“${text.trim()}” is not a time. Write 3 pm or 15:00.` }
  if (m[3]) return hour < 1 || hour > 12 ? { ok: false, error: 'That time does not exist.' } : { ok: true, value: ((hour % 12) + (m[3] === 'pm' ? 12 : 0)) * 60 + minute }
  if (hour > 12 || hour === 0 || m[1]!.length === 2) return { ok: true, value: hour * 60 + minute }
  return { ask: [(hour % 12) * 60 + minute, ((hour % 12) + 12) * 60 + minute] }
}
/** A name of 60 letters. */
export const LONG = 'Maximiliana Wolfeschlegelsteinhausen-Bergerdorff von Hohenfels'

// The nights or days that a question about the hotel is about.
import type { Day, Minutes } from '@/core/days'
import { count } from '@/core/words'
import type { Reply } from '../types'
import type { Fit } from './grammar'
import { onDay, say, stop } from './help'
import { catchers } from './slots'
import type { Talk } from './talk'
import { nightList, type Clock, type Nights } from './when'

export const NIGHT = '[(DAY|STAY|NIGHTS)]'
export const PAST = '[(PASTDAY|PASTNIGHTS)]'
/** How many days back bookings are here in the browser. The server knows more. */
export const BACK = 62

export interface Period {
  /** The first night, and the day after the last one. */
  from: Day
  to: Day
  days: Day[]
  /** For nights to sleep: "tonight", "from Fri 8 Jan to Sun 10 Jan". The last day is the one to leave. */
  words: string
  /** For days to count: "today", "from Mon 14 Dec to Sun 20 Dec" */
  dates: string
}
/** Whether the sentence names a time at all. */
export const hasNights = (f: Fit) => !!(f.get('DAY') ?? f.get('STAY') ?? f.get('NIGHTS') ?? f.get('PASTDAY') ?? f.get('PASTNIGHTS'))
/**
 * The nights somebody asks about. One night when nothing was said.
 * "This month" is the whole of it when they ask for money (whole), and only the rest of it when they ask what is free.
 */
export function nights(t: Talk, f: Fit, whole = false): Period {
  const seen = onScreen(t, f, whole)
  if (seen) return seen
  const l = t.look
  const past = f.get('PASTNIGHTS')
  const parts: Nights[] = past ? [past] : f.all('NIGHTS')
  const wrong = parts.find(p => p.wrong)?.wrong ?? f.get('DAY')?.wrong ?? f.get('PASTDAY')?.wrong ?? f.get('STAY')?.wrong
  if (wrong) return stop(wrong)
  const s = f.get('STAY')
  const one = f.get('PASTDAY')?.day ?? f.get('DAY')?.day ?? (s && s.to === null ? s.from : undefined)
  const listed = nightList(parts, l.today, past ? -Infinity : l.today)
  if (listed.clash) return stop('I read two different times, so I am not sure which nights you mean. Say it once more with one of them.', { lost: true })
  const c = f.where('STAY') ?? f.where('NIGHTS') ?? f.where('DAY')
  // A stay until the end of the year has no night on its last day. The money until the end of the year has.
  const last = Number(whole && !!c && t.words.slice(c.from, c.to).some(w => w.w === 'end'))
  let days = parts.length ? listed.days : s?.to ? Array.from({ length: Math.min(800, s.to + last - s.from) }, (_, i) => s.from + i) : [one ?? l.today]
  // The same words read as days that are over: "last week", or "in November" when somebody asks in December what it earned.
  const before = (c && [c.from, c.from + 1].map(i => catchers.PASTNIGHTS(t, i, c.to)[0]).find(h => h?.to === c.to)?.value) ?? null
  const over = before ? nightList([before], l.today, -Infinity).days.filter(d => d < l.today) : []
  if (whole && over.at(-1) === l.today - 1 && days[0] === l.today) days = [...over, ...days]
  else if (!days.length || (over.length && whole && days[0]! - l.today > Math.max(60, l.today - over.at(-1)!))) days = over
  return days.length ? inWords(t, days) : stop('No nights match that.')
}
/** What the page shows, when the sentence names no time. Many nights at once only answer a question about numbers: which rooms are free is asked about one night. */
export function onScreen(t: Talk, f: Fit, whole: boolean): Period | null {
  const n = t.context.nights
  if (!n || n.to <= n.from || hasNights(f) || f.said(t, 'now', 'currently', 'moment', 'present', 'presently') || (!whole && n.to - n.from > 1)) return null
  return inWords(t, Array.from({ length: Math.min(800, n.to - n.from) }, (_, i) => n.from + i))
}
export function inWords(t: Talk, days: Day[]): Period {
  const l = t.look
  const [from, to] = [days[0]!, days[days.length - 1]! + 1]
  // "on 9 nights between …" when there are gaps, as in "weekends in January"
  const gaps = to - from !== days.length && `on ${count(days.length, 'night')} between ${l.day(from)} and ${l.day(to - 1)}`
  const words = days.length === 1 ? (from === l.today ? 'tonight' : onDay(t, from)) : gaps || `from ${l.span(from, to)}`
  return { from, to, days, words, dates: days.length === 1 ? onDay(t, from) : gaps || `from ${l.span(from, to - 1)}` }
}
/** "Prices in January" are for the nights of January. A stay has a day to leave after its last night. */
export const named = (f: Fit, p: Period) => (p.days.length > 1 && (f.get('NIGHTS') || f.get('STAY')?.calendar) ? p.dates : p.words)
/** Nobody can look further back than the data that is here. */
export const tooOld = (t: Talk, p: { from: Day; to: Day }): Reply | null =>
  p.from < t.look.today - BACK ? say('That goes back more than two months. The reports show it.', { show: { screen: 'reports', from: p.from, to: p.to }, lost: true }) : null
/** "Before 2" is the afternoon when guests or rooms are meant, and "before 10" is the morning. */
export const inTheDay = (c: Clock): Minutes => (c.sure || c.at >= 9 * 60 ? c.at : c.at + 720)

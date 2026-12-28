// Questions about the bookings themselves: which ones are new, which were cancelled, and who did not come.
import type { Booking } from '@/core/types'
import { isLive } from '@/core/look'
import { count, people } from '@/core/words'
import type { Reply } from '../types'
import type { Fit } from './grammar'
import { bookingRow, onDay, onlyDesk, rows, say } from './help'
import { BACK, hasNights, nights, PAST, tooOld, type Period } from './period'
import { question, type Rule } from './rule'
import type { Talk } from './talk'

/** The days that were asked about, or everything that is known here. */
const since = (t: Talk, f: Fit): Period | null => (hasNights(f) ? nights(t, f) : null)
const looked = ['Bookings']

/** Bookings that were cancelled on these days. */
function cancelled(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = since(t, f)
  const old = p && tooOld(t, p)
  if (old) return old
  const day = (b: Booking) => l.clock(b.endedAt!).day
  const all = l.h.by('bookings', 'status', 'cancelled').filter(b => b.endedAt !== null && (p ? day(b) >= p.from && day(b) < p.to : day(b) > l.today - BACK)).sort((a, b) => b.endedAt! - a.endedAt!)
  const when = p ? ` ${p.dates}` : ' in the last two months'
  return say(all.length ? `${count(all.length, 'booking')} ${all.length === 1 ? 'was' : 'were'} cancelled${when}.` : `No booking was cancelled${when}.`, { ...rows(all, b => bookingRow(t, b, `${l.span(b.from, b.to)}, cancelled ${l.when(b.endedAt!)}`)), looked })
}
/** Guests whose first night was on these days and who did not come, whether somebody has marked them or not. Today is not over yet. */
function absent(t: Talk, f: Fit): Reply | null {
  onlyDesk(t)
  const l = t.look
  const p = since(t, f)
  const [from, to] = [p?.from ?? l.today - BACK, Math.min(p?.to ?? l.today, l.today)]
  if (from >= to) return null
  const when = !p ? 'in the last two months' : to - from === 1 ? onDay(t, from) : `from ${l.span(from, to - 1)}`
  const all = [...l.h.by('bookings', 'status', 'noshow'), ...l.missed()].filter(b => b.from >= from && b.from < to).sort((a, b) => b.from - a.from)
  return say(all.length ? `${count(all.length, 'guest')} did not come ${when}.` : `Everybody came ${when}.`, { ...rows(all, b => bookingRow(t, b)), looked })
}
/** Bookings that somebody made on these days. */
function fresh(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const since = f.said(t, 'since') && f.get('PASTDAY')
  const p = since ? { from: since.day, to: l.today + 1, dates: `since ${since.day === l.today - 1 ? 'yesterday' : l.day(since.day)}` } : nights(t, f)
  const old = tooOld(t, p)
  if (old) return old
  const day = (b: Booking) => l.clock(b.madeAt).day
  const all = l.h.all('bookings').filter(b => day(b) >= p.from && day(b) < p.to).sort((a, b) => b.madeAt - a.madeAt)
  return say(all.length ? `${count(all.length, 'booking')} came in ${p.dates}.` : `No booking came in ${p.dates}${p.to > l.today ? ' yet' : ''}.`, { ...rows(all, b => bookingRow(t, b, `${l.type(b.typeId).name}, ${l.span(b.from, b.to)}${b.status === 'cancelled' ? ', cancelled' : ''}`)), looked })
}

/** Everybody who has a night in this time. */
function during(t: Talk, f: Fit): Reply | null {
  onlyDesk(t)
  if (!hasNights(f)) return null
  const l = t.look
  const p = nights(t, f)
  const old = tooOld(t, p)
  if (old) return old
  const all = l.h.all('bookings').filter(b => isLive(b) && b.from < p.to && b.to > p.from && (p.days.length === p.to - p.from || p.days.some(d => d >= b.from && d < b.to))).sort((a, b) => a.from - b.from)
  return say(all.length ? `${count(all.length, 'booking')} ${p.words}, for ${people(all.reduce((n, b) => n + b.people, 0))}.` : `No booking ${p.words}.`, { ...rows(all, b => bookingRow(t, b, `${l.type(b.typeId).name}, ${l.span(b.from, b.to)}`)), show: { screen: 'calendar', from: p.from, to: p.to }, looked })
}
/** Guests who come with more than one room. */
function groups(t: Talk, f: Fit): Reply {
  onlyDesk(t)
  const l = t.look
  const p = since(t, f)
  const all = new Map<string, Booking[]>()
  for (const b of l.h.all('bookings')) if (isLive(b) && b.status !== 'out' && b.to > l.today && (!p || (b.from < p.to && b.to > p.from))) all.set(`${b.guestId} ${b.from}`, [...(all.get(`${b.guestId} ${b.from}`) ?? []), b])
  const large = [...all.values()].filter(x => x.length > 1).sort((a, b) => a[0]!.from - b[0]!.from)
  const when = p ? ` ${p.words}` : ' from today on'
  return say(large.length ? `${count(large.length, 'guest')} ${large.length === 1 ? 'has' : 'have'} more than one room${when}.` : `No guest has more than one room${when}.`, { ...rows(large, x => bookingRow(t, x[0]!, `${count(x.length, 'room')}, ${l.span(x[0]!.from, x[0]!.to)}`)), looked })
}

const WHO = '(who|which guests|which people)'
const SHOW = '[(show|list|give|tell) [me|us]]'
const ANY = '(any|are there [any]|were there [any]|do we have [any]|did we have [any]|did we get [any])'
export const bookingQuestions: Rule[] = [
  question(`
    [(how many|which|what|show|show me|list|are there [any]|do we have [any])] [all|any|our] (bookings|reservations) [(do we have|have we got|are there|are booked)] (for|on|in|over|during|) (NIGHTS|STAY|DAY) [(do we have|have we got|are there)]
  `, (f, t) => during(t, f)),
  question(`
    [(show|show me|list|which|what|how many|any|are there [any]|do we have [any])] [upcoming|next] [big|large|bigger] (groups|group bookings) [(do we have|have we got|are there|come|are coming)] [(NIGHTS|STAY|DAY)]
  `, (f, t) => groups(t, f)),
  question(`
    ${WHO} [has|have] cancelled [(his|her|their)] [booking|bookings|reservation|reservations] ${PAST}
    ${SHOW} [all] (cancellations|cancelled bookings|cancelled reservations) ${PAST}
    ${ANY} (cancellations|cancelled bookings) ${PAST}
    how many (cancellations|cancelled bookings) [do we have|did we have|are there|were there] ${PAST}
    how many (bookings|guests|people) [were|have|have been|are] cancelled ${PAST}
    (what|which bookings|which booking) (was|were|is|are|has been|have been) cancelled ${PAST}
  `, (f, t) => cancelled(t, f)),
  question(`
    ${WHO} did not (come|show up|arrive|appear) (PASTDAY|PASTNIGHTS)
    ${SHOW} [all] no shows (PASTDAY|PASTNIGHTS)
    ${ANY} no shows (PASTDAY|PASTNIGHTS)
    how many (no shows|guests did not come|people did not come) [do we have|did we have|are there|were there] ${PAST}
  `, (f, t) => absent(t, f)),
  question(`
    ${WHO} [has|have] booked (PASTDAY|PASTNIGHTS)
    (what|which bookings) (was|were|has been|have been) (booked|made|added) ${PAST}
    which bookings (are|is|were) new ${PAST}
    (which|what|how many) [new] (bookings|reservations) (came in|come in|have come in|arrived by phone) ${PAST}
    [any|show|show me|list] new (bookings|reservations) since PASTDAY
    ${SHOW} [all] new (bookings|reservations) ${PAST}
    ${ANY} new (bookings|reservations) ${PAST}
    how many [new] (bookings|reservations) (did we get|have we got|came in|were made|have come in) ${PAST}
    how many new (bookings|reservations) [do we have|are there] ${PAST}
    did (anybody|anyone|somebody|someone) book ${PAST}
  `, (f, t) => fresh(t, f)),
]

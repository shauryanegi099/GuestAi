// Papers: "print the invoice for Elena", "registration cards for tomorrow", "print the cleaning list". Nothing changes, so nobody has to say yes.
import type { Look } from '@/core/look'
import { FOR_ALL, FOR_ONE, type ListPaper, type OnePaper } from '@/core/sheets'
import type { Booking } from '@/core/types'
import { count } from '@/core/words'
import type { Reply } from '../types'
import type { Fit } from './grammar'
import { bookingOf, now, onlyDesk, say, whose } from './help'
import { question, type Rule } from './rule'
import type { Talk } from './talk'

const MAKE = '(print|print out|make|create|prepare|generate|download|issue)'
const GIVE = '(print|print out|make|create|prepare|generate|download|issue|show|show me|get|get me|give me|i need|open|see)'
const PAPER = '(invoice|folio|guest folio|receipt|registration card|registration form|reg card|confirmation|booking confirmation|confirmation letter)'
const PAPERS = '(invoices|folios|guest folios|bills|receipts|registration cards|registration forms|reg cards|confirmations)'
const kindIn = (f: Fit, t: Talk): OnePaper => (f.said(t, 'folio', 'folios') ? 'folio' : f.said(t, 'registration', 'reg') ? 'card' : f.said(t, 'confirmation', 'confirmations') ? 'confirmation' : 'invoice')
const SAVED = 'You can print it, or save it as a PDF.'

function forOne(f: Fit, t: Talk): Reply {
  onlyDesk(t)
  const b = bookingOf(t, whose(f)!)
  const kind = kindIn(f, t)
  return say(`Here is the ${FOR_ONE[kind]} for ${t.look.person(b)}. ${SAVED}`, { papers: [{ kind, booking: b.id }], ...now(t, b) })
}
const list = (kind: ListPaper): Rule['act'] => (f, t) => {
  if (kind !== 'cleaning') onlyDesk(t)
  const day = f.get('DAY')?.day
  // Who is in the house and what has to be cleaned is known for today only.
  if (day !== undefined && day !== t.look.today && kind !== 'arrivals' && kind !== 'departures') return say(`I can print the ${FOR_ALL[kind]} only for today.`)
  if (day !== undefined && day < t.look.today) return say('That day is over, so there is no such list any more. The page Reports has its numbers.')
  return say(`Here ${kind === 'arrivals' || kind === 'departures' ? 'are' : 'is'} the ${FOR_ALL[kind]}${day !== undefined && day !== t.look.today ? ` for ${t.look.day(day)}` : ''}. ${SAVED}`, { papers: [{ kind, ...(day !== undefined && day !== t.look.today && { day }) }] })
}
/** The same paper for everybody who comes or leaves on a day. */
function forMany(f: Fit, t: Talk, who: (l: Look, day: number) => readonly Booking[], verb: string): Reply {
  onlyDesk(t)
  const day = f.get('DAY')?.day ?? t.look.today
  const all = who(t.look, day)
  const when = day === t.look.today ? 'today' : `on ${t.look.day(day)}`
  if (!all.length) return say(`Nobody ${verb}s ${when}.`, { looked: ['Bookings'] })
  const kind = kindIn(f, t)
  return say(`Here ${all.length === 1 ? 'is' : 'are'} ${count(all.length, FOR_ONE[kind])} for everybody who ${verb}s ${when}. You can print them together.`, { papers: all.map(b => ({ kind, booking: b.id })) })
}
const EVERY = '[(all|everybody|everyone|all guests|guests)] [who]'

export const paperRules: Rule[] = [
  question(`
    ${GIVE} ${PAPER} (for|of|from) GUEST
    ${GIVE} OWNER ${PAPER}
    ${PAPER} (for|of) GUEST
    GUEST ${PAPER}
    ${MAKE} bill (for|of|from) GUEST
    ${MAKE} OWNER bill
  `, forOne),
  question(`
    [${GIVE}] ${PAPERS} for ${EVERY} (arrivals|arriving|arrive|arrives|coming|comes|is arriving) [on] [DAY]
    [${GIVE}] ${PAPERS} for [DAY] arrivals
  `, (f, t) => forMany(f, t, (l, day) => l.arriving(day), 'arrive')),
  question(`
    [${GIVE}] ${PAPERS} for ${EVERY} (departures|leaving|leave|leaves|is leaving) [on] [DAY]
    [${GIVE}] ${PAPERS} for [DAY] departures
  `, (f, t) => forMany(f, t, (l, day) => (day === l.today ? l.leaving() : [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].filter(b => b.to === day)), 'leave')),
  question(`
    ${MAKE} [DAY] (arrivals|arrival list|arrivals list|list of arrivals)
    ${MAKE} (arrivals|arrival list|arrivals list|list of arrivals) [(for|of|on)] [DAY]
  `, list('arrivals')),
  question(`
    ${MAKE} [DAY] (departures|departure list|departures list|list of departures)
    ${MAKE} (departures|departure list|departures list|list of departures) [(for|of|on)] [DAY]
  `, list('departures')),
  question(`
    ${MAKE} [DAY] (guest list|guests list|list of guests|list of all guests|house list|in house list|rooming list)
    ${MAKE} (guest list|guests list|list of guests|list of all guests|house list|in house list|rooming list) (for|of) DAY
    ${GIVE} (list|list with|list of|list of names of) (everyone|everybody|all guests|all people|guests|people|all) [who (is|are)] (here|in hotel|in house|staying here|staying in hotel|inside) [now|today|tonight]
    ${GIVE} [DAY] list of (everyone|everybody)
  `, list('guests')),
  question(`
    ${MAKE} [DAY] (cleaning list|cleaning lists|cleaning plan|housekeeping list|housekeeping lists|housekeeping report)
    ${MAKE} (cleaning list|cleaning lists|cleaning plan|housekeeping list|housekeeping lists|housekeeping report) (for|of) DAY
  `, list('cleaning')),
  question(`
    ${GIVE} [DAY] (daily report|day report|day sheet|daily summary|summary of day|summary of today|night audit)
    ${GIVE} (daily report|day report|day sheet|daily summary|summary of day|summary of today|night audit) (for|of) DAY
  `, list('day')),
]

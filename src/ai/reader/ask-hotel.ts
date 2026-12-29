// Questions about everything else: the screens, bookings without a room, messages, and what guests are told.
import { sayTime } from '@/core/days'
import { currencyNames } from '@/core/money'
import { count } from '@/core/words'
import { SCREENS, type Reply, type Screen } from '../types'
import { cleaningQuestions } from './ask-cleaning'
import { numberQuestions } from './ask-numbers'
import { freeQuestions } from './ask-free'
import { roomQuestions } from './ask-rooms'
import { bookingRow, cut, onlyDesk, open, rows, say } from './help'
import { mayDo, mayQuestions } from './may'
import { nights } from './period'
import { question, type Rule } from './rule'
import { FACT_NAMES } from './slots'
import type { Talk } from './talk'

// ---- messages and what guests are told
/** desk: they asked who waits, and that could also be somebody who stands at the front desk. */
function waiting(t: Talk, desk: boolean): Reply {
  onlyDesk(t)
  const nobody = desk ? 'Nobody is waiting at the front desk. ' : ''
  const l = t.look
  const all = [...l.h.all('threads')].filter(x => x.open).sort((a, b) => b.at - a.at)
  const waits = all.filter(x => l.h.by('messages', 'thread', x.id).at(-1)?.from === 'guest')
  if (!all.length) return say(desk ? 'Nobody is waiting.' : 'Nobody is waiting for an answer.', { show: { screen: 'messages' }, looked: ['Messages'] })
  return say(waits.length ? `${nobody}${count(waits.length, 'guest')} ${waits.length === 1 ? 'waits' : 'wait'} for an answer.` : `${nobody}Everybody has an answer.`, { ...rows(waits.length ? waits : all, x => ({ text: x.name, sub: cut(l.h.by('messages', 'thread', x.id).at(-1)?.text ?? '', 70), thread: x.id })), show: { screen: 'messages' }, looked: ['Messages'] })
}
function tellFact(t: Talk, key: string): Reply {
  onlyDesk(t)
  const text = t.look.hotel.facts[key]?.trim()
  return text ? say(text, { looked: ['What guests are told'] }) : say(`Nothing is written down about ${FACT_NAMES[key] ?? key} yet. You can say, for example: ${key === 'breakfast' ? 'breakfast is from 7 to 10 am' : key === 'pets' ? 'pets are not allowed' : `${FACT_NAMES[key] ?? key} is ...`}`, { show: { screen: 'settings' } })
}

const OPENS: Record<string, Screen> = { today: 'today', home: 'today', start: 'today', calendar: 'calendar', rooms: 'rooms', room: 'rooms', building: 'rooms', '3d': 'rooms', bookings: 'bookings', guests: 'bookings', reservations: 'bookings', housekeeping: 'housekeeping', cleaning: 'housekeeping', messages: 'messages', inbox: 'messages', conversations: 'messages', prices: 'prices', price: 'prices', rates: 'prices', payments: 'payments', reports: 'reports', report: 'reports', numbers: 'reports', statistics: 'reports', record: 'record', log: 'record', history: 'record', settings: 'settings', team: 'settings', rules: 'settings', chat: 'chat', assistant: 'chat' }
const HERE: Record<Screen, string> = { today: 'is today', calendar: 'is the calendar', rooms: 'are the rooms', bookings: 'are the bookings', housekeeping: 'is housekeeping', messages: 'are the messages', prices: 'are the prices', payments: 'are the payments', reports: 'are the reports', record: 'is the record', settings: 'are the settings', chat: 'is the chat' }
/** What people ask for that has no place of its own among the facts. */
const PLACES = 'pool|swimming pool|gym|fitness room|fitness|bar|hotel bar|sauna|spa|restaurant|kitchen|lift|elevator|laundry|laundry room|shuttle|airport shuttle|terrace|garden|beach|playground|balcony|vending machine|ice machine|wheelchair access|charging station|meeting room|conference room|night porter|room service|lounge|library|business center|smoking room|smoking area'
/** They can be asked for, too: "Ben needs a cot" is no question. */
const THINGS = 'washing machine|dryer|iron|minibar|hair dryer|hairdryer|cot|crib|baby bed|extra bed|wheelchair|charger|bike|bicycle'
const SERVICE = `(${`${PLACES}|${THINGS}`.split('|').flatMap(x => [x, `${x}s`]).join('|')})`
/** What is written down about it, or that nothing is. */
function service(t: Talk): Reply {
  const words = ` ${t.words.map(x => x.w).join(' ')} `
  const asked = `${PLACES}|${THINGS}`.split('|').filter(x => words.includes(` ${x} `) || words.includes(` ${x}s `))
  const about = new RegExp(`\\b(${[...asked.map(x => `${x}s?\\b`), ...(words.includes(' smok') ? ['smok'] : [])].join('|')})`, 'i')
  return say(Object.values(t.look.hotel.facts).find(x => about.test(x)) ?? 'Nothing about that is written down here, so I cannot say.', { looked: ['What guests are told'] })
}
const GO = '(open|show|go to|show me|take me to|switch to|bring up|see|go back to|back to)'

export const hotelQuestions: Rule[] = [
  question(`
    ${GO} [the|our|my] (${Object.keys(OPENS).join('|')}) [screen|page|view|tab|list|plan]
    (${SCREENS.join('|')}|price|cleaning) [screen|page|view|tab]
  `, (f, t) => {
    const said = Object.keys(OPENS).find(w => f.said(t, w) && !(w === 'room' && f.said(t, 'rooms')))
    // "Price", while a booking or a room is open, is a question about that one.
    if (!said || (said === 'price' && (t.context.booking || t.context.room))) return null
    const cleans = t.by.role === 'cleaner'
    // Whoever cleans begins the day with the rooms on their list.
    const screen = cleans && OPENS[said] === 'today' ? 'housekeeping' : OPENS[said]!
    if (cleans && !['housekeeping', 'rooms'].includes(screen)) onlyDesk(t)
    return open(say(`Here ${HERE[screen]}.`, { show: { screen } }))
  }),
  question(`
    ${GO} [calendar] [(for|on|in|of)] (NIGHTS|DAY)
    ${GO} (calendar|bookings|prices) [(for|on|in|of|from)] (NIGHTS|DAY|STAY)
    ${GO} (report|reports|numbers|figures|statistics) [(for|on|in|of|from)] (PASTNIGHTS|PASTDAY|NIGHTS|DAY)
    ${GO} (PASTNIGHTS|PASTDAY|NIGHTS|DAY) (in|on) (report|reports)
    ${GO} (PASTNIGHTS|PASTDAY)
  `, (f, t) => {
    // "Open on Friday" while a closed room is on the screen is about that room.
    if (f.said(t, 'open') && !f.said(t, ...Object.keys(OPENS)) && t.context.room && t.look.closure(t.context.room)) return null
    onlyDesk(t)
    // "Show me November" on the page Reports is about the numbers of it, and those of the last one say more than those of the next.
    const numbers = f.said(t, 'report', 'reports', 'numbers', 'figures', 'statistics') || (t.context.screen === 'reports' && !f.said(t, 'calendar', 'bookings', 'prices'))
    const next = nights(t, f, numbers)
    // In December nobody looks for the calendar of next November.
    const p = next.from - t.look.today > 200 ? nights(t, f, true) : next
    const screen = f.said(t, 'prices') ? 'prices' : numbers ? 'reports' : 'calendar'
    return open(say(`Here ${HERE[screen]} ${p.dates}.`, { show: { screen, from: p.from, to: p.to }, context: { ...t.context, day: p.from } }))
  }),
  ...freeQuestions,
  ...roomQuestions,
  ...cleaningQuestions,
  ...numberQuestions,

  // ---- bookings and messages
  question(`
    (who|which guests|which bookings|what bookings|which booking) (has|have|needs|need|is|are) [still] [no|a|without a] room [yet]
    [show|show me|list|any|are there any|how many] [all] (unassigned|unplaced) (bookings|guests|reservations)
    [show|show me|list|any|are there any|how many] [all] bookings (without|with no) room
    (does everyone|does everybody) have room
  `, (_, t) => {
    const l = t.look
    const all = l.unplaced()
    if (!all.length) return say('Every booking has a room.', { looked: ['Bookings'] })
    return say(`${count(all.length, 'booking')} ${all.length === 1 ? 'needs' : 'need'} a room.`, { ...rows(all, b => bookingRow(t, b, `${l.type(b.typeId).name}, ${l.span(b.from, b.to)}`)), choose: [{ text: all.length === 1 ? 'Give it a room' : 'Give them rooms', ask: 'give rooms to the unassigned bookings' }], looked: ['Bookings'] })
  }),
  question(`
    [show|show me|read|read me|open|any|are there|are there any|do we have|have we] [any|the] (new|unread|open|unanswered) (messages|message|emails|mail|mails|post|conversations)
    (do we have|have we got|is there|any) [new] (mail|post|mails|emails)
    (read|read me|check) [all|our|my] (messages|mails|emails|mail|post)
    who (wrote|has written) [to us|us] [last|today]
    who (is|are) waiting (for an answer|for us)
    who (is waiting|waits|waits for an answer|needs an answer|wants something) [now|today]
    (has|have|did) (anyone|anybody|somebody|someone) (written|write|wrote) [to us|us] [yet|today]
    is (anyone|anybody|somebody|someone) waiting [now|today]
    (any|are there any) messages
    (is|are) (anyone|anybody|there guests) waiting for (an answer|a reply|us)
    what do guests (want|ask|write|need)
  `, (f, t) => waiting(t, f.said(t, 'waiting', 'waits') && !f.said(t, 'answer', 'reply', 'us'))),

  // ---- what guests are told
  question(`
    (when|what time|where|how|how much|what|which) (is|are|does|do|has) FACT [start|end|open|close|cost|begin|finish|served|locked] [today|now]
    until when is FACT
    (is|are|do|does) [there|we|you|guests] [have|allow|offer] [any] FACT [allowed|included|free|possible|available|locked|open]
    what do (we|you) tell guests about FACT
    what (is|are) [the] (rule|rules|info|information|fact) (for|about|on) FACT
    [show|tell] [me] [about] FACT
    how (much|expensive) is FACT
    (can|may) guests (bring|have|leave|use|park|keep) FACT
    (can|may) guests bring [their] FACT
    (can|may) GUEST (bring|have|leave|use|park|keep|store) [(his|her|their|with|our)] FACT [(here|with us|at hotel|in hotel|to hotel)]
    can GUEST use [our] FACT
  `, (f, t) => tellFact(t, f.the('FACT'))),
  // A hotel can write down seven things. Another one may be named in one of them.
  question(`
    (do we have|is there|have we|does hotel have|do you have|have you got|does this hotel have) [any|our] ${SERVICE} [here|in hotel]
    (where|when|what time|until when|how much) (is|are|does|do) [the|our] ${SERVICE} [open|close|start|end|cost|opened|closed|now|today]
    (is|are) [the|our] ${SERVICE} (open|closed|free|included|heated|working|available) [now|today|tonight]
    (can|may) (guests|people|GUEST|we) (use|go to|smoke in|smoke on) [the|our] ${SERVICE} [now|today|tonight]
    (can|may) (guests|people|GUEST) smoke [(here|in room|in rooms|in hotel|on balcony)]
    is smoking allowed [(here|in room|in rooms|in hotel|on balcony)]
    (${PLACES})
  `, (_, t) => service(t)),
  question(`
    where (can|do|should|may) (guests|people|i|we|you) (park|leave car|leave their car|leave cars)
    can (guests|people|GUEST) park [(his|her|their) car] [(here|at hotel|in front of hotel)]
    how (do|can) (guests|people|i|we|you|they) (get here|get there|get to hotel|get to us|find us|find hotel)
    what is [our|the] (address|address of hotel|hotel address)
    (how|when|until when) (can|do) guests (get in|get inside|come in) [at] [(night|late|after midnight)]
  `, (f, t) => tellFact(t, f.said(t, 'park', 'car', 'cars') ? 'parking' : f.said(t, 'in') ? 'door' : 'way')),
  question(`
    (when|what time|from when|from what time) (is|does|can) [guests] (check in|checking in|check in time) [start|begin]
    (when|what time|from when) can guests check in
    (when|what time|until when|by when|till when) (is|does|must|do|can) [guests] [have to] (check out|leave|check out time) [end]
    what (is|are) [the|our] (check in|check out|check in and check out) (time|times)
  `, (f, t) => {
    const { checkInFrom, checkOutBy } = t.look.hotel
    const [a, b] = [f.said(t, 'in'), f.said(t, 'out', 'leave')]
    return say([a || !b ? `Check-in is from ${sayTime(checkInFrom)}.` : '', b || !a ? `Check-out is until ${sayTime(checkOutBy)}.` : ''].filter(Boolean).join(' '), { looked: ['Hotel settings'] })
  }),
  question(`
    (how much|what) (is|does|do we charge for|for) [a] (late check out|early check in|late departure|early arrival) [cost]
    (is|are) (late check out|early check in|late departure|early arrival) (free|possible|included|extra)
    (do|can) (we|you|guests) [charge for|offer|have|allow|get] (late check out|early check in|late departure|early arrival)
  `, (f, t) => {
    onlyDesk(t)
    const { checkInFrom, checkOutBy } = t.look.hotel
    const early = f.said(t, 'early')
    return say(`${early ? `Check-in is from ${sayTime(checkInFrom)}` : `Check-out is until ${sayTime(checkOutBy)}`}. There is no fixed price for ${early ? 'coming earlier' : 'staying longer on the last day'}, so you decide for each guest.`, { looked: ['Hotel settings'] })
  }),
  question(`
    (which|what) (rules|permissions) (are|do|did) (set|you have|there|we have|we set)
    what are [the|your|our] (rules|permissions)
    what (can|may|are) you [do|allowed to do] (alone|yourself|by yourself|on your own|at once|without asking|without yes)
    what (can|may) you not do
    what (are|is) you allowed to do
    what are you not allowed to do
    what can only (person|people|manager|i) do
    (what|which things) (needs|need|waits for|wait for) (yes|my yes|our yes|approval|permission|confirmation)
    (when|what) do you [have to|need to] ask [(me|us|first|before)]
    (are|is) you allowed to do (everything|anything)
  `, (f, t) => mayDo(t, f)),
  ...mayQuestions,
  question(`
    (what|which) (currency|money) do (we|you|they) (use|take|have|accept|work with)
    (what|which) is [our|the] currency [of hotel]
    (what|which) currency are [our|the] (prices|bills) in
  `, (_, t) => say(`Prices and bills are in ${currencyNames(t.look.hotel.currency)}.`, { looked: ['Hotel settings'] })),
  question(`
    what is [our|the] (name of hotel|hotel called|hotel name|name of our hotel)
    what is (hotel|our hotel|this hotel) called
    (what|which) hotel is this
  `, (_, t) => say(`${t.look.hotel.name}.`, { looked: ['Hotel settings'] })),
  question(`
    (what|which) (is [our|the]|do we use|are we in) time zone
    (what|which) time zone (is [this|it]|are we in|do we use|do you use) 
  `, (_, t) => say(`${t.look.hotel.timezone.replace(/_/g, ' ')}. It is ${sayTime(t.look.time)} there now.`, { looked: ['Hotel settings'] })),
  question(`
    what (day|date) is (it|today) [today]
    what is [DAY] date [today]
    what time is it
  `, (_, t) => say(`It is ${sayTime(t.look.time)} on ${t.look.day(t.look.today)}.`)),
]

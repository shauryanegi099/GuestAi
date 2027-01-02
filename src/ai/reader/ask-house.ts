// Questions about who lives here: tonight or on another night, on a floor, in a type of room, for how long, and how often before.
import type { Day } from '@/core/days'
import type { Booking } from '@/core/types'
import { count, people } from '@/core/words'
import type { Reply } from '../types'
import { kinds } from './about-rooms'
import { ANYONE, daysOf, entry, inThePast, SHOW, sumOfPeople, WHO } from './ask-people'
import type { Fit } from './grammar'
import { bookingRow, isLiveNow, onDay, onlyDesk, rows, say } from './help'
import { question, type Rule } from './rule'
import type { Talk } from './talk'

const looked = ['Guests in the house']
const until = (t: Talk) => (b: Booking) => entry(t, b, `until ${t.look.day(b.to)}`)
/** Whoever cleans hears how many people there are, and not who. */
const listed = (t: Talk, all: readonly Booking[], row = (b: Booking) => bookingRow(t, b)) => ({ ...rows(t.by.role === 'cleaner' ? [] : all, row), looked })

const heads = (all: readonly Booking[]) => all.reduce((n, b) => n + b.people, 0)

function staying(t: Talk, f: Fit): Reply {
  const l = t.look
  const d = daysOf(t, f.get('DAY'), f.get('STAY'))
  const all = l.h.all('bookings').filter(b => (b.status === 'in' || b.status === (d.from < l.today ? 'out' : d.from > l.today ? 'booked' : 'in')) && b.from < d.to && (d.from === l.today || b.to > d.from))
  const words = (is: string) => (d.from === l.today ? `${is} here now` : d.from < l.today ? `stayed here ${d.words}` : `${is} booked ${d.words}`)
  return say(all.length ? `${sumOfPeople(all)} in ${count(all.length, 'booking')} ${words('are')}.` : `Nobody ${words('is')}.`, listed(t, all))
}
/** Everybody who sleeps here on a night: who is here, and who still comes. */
function sleepers(t: Talk, night: Day): Booking[] {
  const l = t.look
  const comes = (b: Booking) => b.status === 'in' || (b.status === 'out' ? night < l.today : b.status === 'booked' && b.from >= l.today)
  return l.h.all('bookings').filter(b => b.from <= night && b.to > night && comes(b))
}
function asleep(t: Talk, f: Fit): Reply {
  const l = t.look
  const { from } = daysOf(t, f.get('DAY') ?? f.get('PASTDAY'), f.get('STAY'))
  const all = sleepers(t, from)
  const still = from >= l.today ? all.filter(b => b.status === 'booked') : []
  const [when, late] = [from === l.today ? 'tonight' : onDay(t, from), heads(still)]
  if (!all.length) return say(`Nobody ${from < l.today ? 'slept' : 'sleeps'} here ${when}.`, { looked })
  return say(`${sumOfPeople(all)} ${from < l.today ? 'slept' : 'sleep'} here ${when}, in ${count(all.length, 'booking')}.${late ? ` ${late} of them ${late === 1 ? 'is' : 'are'} still to come.` : ''}`, listed(t, all))
}
/** Whoever slept here the night before may come to breakfast. */
function breakfasts(t: Talk, f: Fit): Reply {
  const l = t.look
  const day = f.get('DAY') ? daysOf(t, f.get('DAY')).from : l.today + 1
  const all = sleepers(t, day - 1)
  if (!all.length) return say(`No breakfast is needed ${onDay(t, day)}: nobody sleeps here the night before.`, { looked })
  return say(`Up to ${people(heads(all))} for breakfast ${onDay(t, day)}: everybody who sleeps here the night before.`, f.said(t, 'who', 'which', 'what') ? listed(t, all) : { looked })
}
function longest(t: Talk, f: Fit): Reply {
  const l = t.look
  const least = f.get('LENGTH')
  const all = l.h.by('bookings', 'status', 'in').filter(b => least === undefined || (f.said(t, 'least') ? b.to - b.from >= least : b.to - b.from > least)).sort((a, b) => b.to - b.from - (a.to - a.from))
  const text = least === undefined ? (all[0] ? `The longest stay is ${l.nights(all[0])}${t.by.role === 'cleaner' ? '' : `, ${l.person(all[0])}`}.` : 'Nobody is here now.') : `${count(all.length, 'guest')} ${all.length === 1 ? 'stays' : 'stay'} ${f.said(t, 'least') ? 'at least' : 'more than'} ${count(least, 'night')}.`
  return say(text, listed(t, all, b => entry(t, b, l.nights(b), `until ${l.day(b.to)}`)))
}
/** Guests who are here or still come, and who had an earlier stay. */
function regulars(t: Talk): Reply {
  onlyDesk(t)
  const l = t.look
  const before = (b: Booking) => l.h.by('bookings', 'guest', b.guestId).filter(x => x.id !== b.id && x.status === 'out').length
  const all = l.h.all('bookings').filter(b => isLiveNow(b) && b.from <= l.today && before(b) > 0)
  return say(all.length ? `${count(all.length, 'guest')} of today ${all.length === 1 ? 'has' : 'have'} been here before.` : 'I know of nobody who has been here before. I can only see the last two months.', { ...rows(all, b => bookingRow(t, b, count(before(b), 'earlier stay'))), looked: ['Bookings'] })
}

export const houseQuestions: Rule[] = [
  question(`
    ${WHO} (is|are|stays|lives) [staying] on FLOOR [now|tonight]
    ${WHO} (is|are) [the] guests on FLOOR
    ${SHOW} [all] guests on FLOOR
    how many (guests|people) are on FLOOR [now|tonight]
  `, (f, t) => {
    const l = t.look
    const floor = f.the('FLOOR')
    const all = l.h.by('bookings', 'status', 'in').filter(b => l.roomOf(b)?.floor === floor)
    return say(all.length ? `${sumOfPeople(all)} in ${count(all.length, 'room')} on floor ${floor}.` : `Nobody is on floor ${floor}.`, { ...rows(all, until(t)), looked })
  }),
  question(`
    ${WHO} (is|are|stays|lives|sleeps) [staying] in TYPE [now|tonight]
    ${SHOW} [all] guests in TYPE
    how many (guests|people) are in TYPE [now|tonight]
  `, (f, t) => {
    const l = t.look
    const types = kinds(t, f)
    const all = l.h.by('bookings', 'status', 'in').filter(b => types.some(x => x.id === l.roomOf(b)?.typeId))
    const name = types.map(x => x.name).join(' or ')
    return say(all.length ? `${sumOfPeople(all)} in ${count(all.length, 'room')}: ${name}.` : `Nobody is in ${name} now.`, { ...rows(all, until(t)), looked })
  }),
  question(`
    how many (guests|people|persons|) (sleep|will sleep|are sleeping|sleeping|are going to sleep) here [(DAY|STAY)]
    ${WHO} (sleeps|sleep|is sleeping|are sleeping) (here|in hotel|in house) [(DAY|STAY)]
    how many (guests|people|persons) slept here [on] PASTDAY
  `, (f, t) => asleep(t, f)),
  question(`
    how many (guests|people|persons|) [(will|do we)] [(have|want|need|get|come to|come for|eat|for|expect)] (breakfast|breakfasts) [(do we need|are there|will there be|do we have)] [[(for|on)] DAY]
    how many (guests|people|) [(are there|come|do we have|do we expect)] (for|to|at) breakfast [DAY]
    ${WHO} (has|have|gets|get|eats|eat|comes to|come to|wants|want) breakfast [DAY]
  `, (f, t) => breakfasts(t, f)),
  question(`
    ${WHO} (is|are|was|were) (here|staying|staying here|in house|in hotel|in the house) [now|tonight|(DAY|STAY)]
    ${WHO} (stays|stay|stayed|sleeps) [here] [(DAY|STAY)]
    how many (guests|people|) (are here|are staying|are in house|are in hotel) [now|tonight|(DAY|STAY)]
    how many (guests|people) (do we have|stay|stayed|have we) [now|tonight|(DAY|STAY)]
    ${SHOW} [all] (guests|guest list|people) [in house|in hotel] [(DAY|STAY)]
    (show|show me|list|give me|tell me) (everyone|everybody) [who is] (here|in house|in hotel|staying here) [(DAY|STAY)]
  `, (f, t) => staying(t, inThePast(t, f))),
  question(`
    ${WHO} (stays|stay|is staying|is here|has been here) [the] longest
    ${WHO} (stays|stay|is staying|are staying|is here|are here) (longer than|more than|at least|for more than|for longer than|over) LENGTH
    what is [our|the] longest stay
  `, (f, t) => longest(t, f)),
  question(`
    ${WHO} (has|have) (been|stayed) here before
    ${WHO} (was|were) here before
    ${WHO} (is|are) [a] (regular|regulars|regular guest|regular guests)
    ${SHOW} [all] (regulars|regular guests|returning guests)
    (is|are) ${ANYONE} [of today] [a] regular [guest]
  `, (_, t) => regulars(t)),
  // What nobody writes down here cannot be known.
  question(`
    how many (children|kids|babies) (are|do we have|have we|come|arrive|stay) [here|in house|in hotel] [now|today|tonight|(DAY)]
  `, () => say('That cannot be known. A booking only says how many people come. A note can say more.')),
  question(`
    ${WHO} (has|have) birthday [(DAY|STAY)]
    when is OWNER birthday
    how old is GUEST
    (where|what country|which country) (is|does) GUEST [come] from
    what nationality (is|has) GUEST [have]
  `, () => say('That is not kept here. If it matters, write it down as a note.')),
  question(`
    (how|what) is [the] weather [like] [(DAY|STAY)]
    (will it|does it|is it going to) (rain|snow|rain or snow) [(DAY|STAY)]
    is it (raining|snowing|cold|warm|hot|sunny) [outside] [(DAY)]
  `, () => say('I do not know the weather. I only know this hotel.')),
]

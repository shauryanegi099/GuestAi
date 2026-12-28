// Small talk, help, and "what is going on today".
import { count, list, upperFirst } from '@/core/words'
import type { Reply } from '../types'
import { toClean } from './about-rooms'
import { cleaning } from './ask-cleaning'
import type { Fit } from './grammar'
import { bookingRow, onDay, onlyDesk, rows, say, stop } from './help'
import { howTo } from './ideas'
import { prepared } from './prepared'
import { regret } from './record'
import { question, type Rule } from './rule'
import { catchers } from './slots'
import type { Talk } from './talk'

/** An empty list here is filled with sentences that work in this hotel. */
const withExamples = { examples: [] as string[] }

/** The day in one or two sentences, and what is worth doing now. Whoever cleans has a list of their own. */
function today(t: Talk, next: boolean): Reply {
  const l = t.look
  const me = l.h.get('staff', t.by.id)
  if (t.by.role === 'cleaner' && me) return cleaning(t, me, next)
  const [arriving, leaving] = [l.arriving().length, l.leaving().length]
  const rooms = toClean(l).length
  const cards = prepared(l, t.by)
  const day = [arriving ? `${count(arriving, 'booking')} ${arriving === 1 ? 'arrives' : 'arrive'}` : '', leaving ? `${leaving} ${leaving === 1 ? 'leaves' : 'leave'}` : '', rooms ? `${count(rooms, 'room')} ${rooms === 1 ? 'has' : 'have'} to be cleaned` : ''].filter(Boolean)
  const words = day.length ? `Today ${list(day)}.` : 'A quiet day. Nobody arrives or leaves.'
  return say(`${words}${cards.length ? ` ${cards.length === 1 ? 'One thing needs' : `${cards.length} things need`} you.` : ' Nothing needs you right now.'}`, {
    ...(cards.length && { rows: cards.slice(0, 6).map(c => ({ text: c.title, sub: c.why, booking: c.show.booking, room: c.show.booking ? undefined : c.show.rooms?.[0], thread: c.show.thread })) }),
    looked: ['Arrivals and departures', 'Cleaning lists', 'Messages'],
  })
}

/** Another day in a few words: who comes, who leaves, how full it is, and what is still missing. */
function dayAhead(t: Talk, f: Fit): Reply | null {
  const l = t.look
  const d = f.the('DAY')
  if (d.wrong) return stop(d.wrong)
  if (d.day === l.today) return today(t, false)
  if (d.day < l.today) return null
  onlyDesk(t)
  const comes = l.arriving(d.day)
  const leaves = [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].filter(b => b.to === d.day)
  const { sold, total, closed } = l.night(d.day)
  const homeless = comes.filter(b => !l.roomOf(b))
  const when = upperFirst(onDay(t, d.day))
  const text = [
    comes.length || leaves.length ? `${when} ${list([comes.length ? `${count(comes.length, 'booking')} ${comes.length === 1 ? 'arrives' : 'arrive'}` : '', leaves.length ? `${count(leaves.length, 'booking')} ${leaves.length === 1 ? 'leaves' : 'leave'}` : ''].filter(Boolean))}.` : `${when} nobody arrives or leaves.`,
    `${sold} of ${count(total - closed, 'room')} are taken.`,
    homeless.length ? `${count(homeless.length, 'arrival')} ${homeless.length === 1 ? 'has' : 'have'} no room yet.` : '',
  ]
  return say(text.filter(Boolean).join(' '), { ...rows(homeless, b => bookingRow(t, b)), show: { from: d.day, to: d.day + 1 }, looked: ['Arrivals and departures', 'Bookings'], context: { ...t.context, day: d.day } })
}

export const mannerRules: Rule[] = [
  question(`
    what (is|happens|is happening) (planned|on|going on|happening|up|) [(on|for)] DAY
    what (do we have|have we got) [planned] [(on|for)] DAY
    how (does|will) DAY look
    (plan|overview|summary) (for|of) DAY
  `, (f, t) => dayAhead(t, f)),
  // "Today" alone opens the screen of that name.
  question('DAY', (f, t) => (f.the('DAY').day === t.look.today ? null : dayAhead(t, f))),
  question(`
    (hello|hi|hey|good morning|good afternoon|good evening|good day|hola|bonjour|hallo|ciao|salut|ola|namaste|guten tag|guten morgen|buenos dias) [there|guest ai|again|everyone|all]
  `, () => say('Hello. What can I do for you?', withExamples)),
  question(`
    [no|oh|oops|sorry] (sorry|oops|my mistake|my bad|excuse me|i am sorry|i made [a] mistake|(that|it|this) was [a|my] mistake)
    [no|oh|oops|sorry] [(that|it|this) was] wrong (guest|room|one|person|button|booking|name)
  `, (_, t) => regret(t, 10) ?? say('No problem. What can I do for you?', withExamples)),
  question('how are you [today|doing]', () => say('Ready to work. What can I do for you?', withExamples)),
  question(`
    [ok|okay|great|perfect] (thanks|thank you|thank you (very|so) much|many thanks|thanks a lot|thx|ty|cheers) [guest ai|for help|for your help]
    (great|perfect|super|cool|nice|wonderful|excellent|awesome|amazing|well done|good job|good|very good|lovely|brilliant)
  `, () => say('You are welcome.')),
  question(`
    (yes|yep|yeah|sure|ok|okay|confirm|correct|exactly|sounds good|agreed|fine)
    [yes|ok|okay|yeah] (do it|do that|do this|go ahead|go|please do)
  `, () => say('There is nothing waiting for a yes. What should I do?', withExamples)),
  question(`
    (no|nope|no way|stop|not now|wait|hold on|do not|do not do it|do not do that|stop it|stop that)
    (no|nope|stop|wait|hold on) (no|stop|wait|hold on) [no|stop|wait|hold on]
  `, (_, t) => regret(t, 3) ?? say('All right. Nothing was changed.')),
  question('cancel [(it|that|this)]', (_, t) => {
    const b = t.look.booking(t.context.booking)
    // While a booking is open, it can also mean that one.
    const choose = b?.status === 'booked' ? [{ text: `Cancel ${t.look.whose(b)} booking`, ask: `cancel booking ${b.ref}` }] : undefined
    return regret(t, 3) ?? say('All right. Nothing was changed.', { choose })
  }),
  question(`
    (never mind|nothing|nothing else|forget it|forget that|leave it|no thanks|no thank you|that is all|that is it|ignore that)
  `, (_, t) => say(regret(t, 3) ? 'All right.' : 'All right. Nothing was changed.')),
  question(`
    (help|help me|i need help|can you help [me]|commands|options|examples|show [me] examples|menu|manual)
    what (can|could|do) you do
    what can i (say|ask|do|type|tell you)
    how (does this work|do i use this|do you work|can you help [me]|can i use you)
    what (else|) can you do [for me]
  `, () => say('Say in your own words what should be done, or ask about the hotel. For example like this.', withExamples)),
  question(`
    how (do|can|should|could|would|to) [i|we|you|one] TEXT
    (show me|tell me|explain) how to TEXT
  `, (f, t) => {
    const c = f.where('TEXT')!
    const about = t.words.slice(c.from, c.to).map(x => x.w).join(' ')
    // "How do guests get in?" is a question about the hotel.
    if (/^(guests?|people|they|she|he)\b/.test(about) || catchers.GUEST(t, c.from, c.to).length) return null
    if (/\b(undo|revert|take back|mistake)\b/.test(about)) return say('Say "undo", and I take back your last change. Only a message that was sent stays sent.')
    if (/\b(colleagues?|staff|team|new cleaner|permissions?|password|rules|building)\b/.test(about)) return say('Only a manager can do that, by hand. It takes a moment in the settings.', { show: { screen: 'settings' } })
    const own = howTo(t.look, t.by, about)
    return own.length ? say('Just say it. For example like this.', { examples: own }) : null
  }),
  question(`
    [no] (you are|that is|this is|it is|that was|this was) (wrong|incorrect|not right|not correct|not true|not what i (said|meant|wanted))
    (wrong|incorrect|mistake)
    (no|not (this|that) (one|room|guest)) [i (mean|meant)] other (one|room|guest)
    [no] not (this|that) (one|room|guest)
  `, (_, t) => regret(t, 3) ?? stop('Sorry. Please tell me in other words what you need.', { lost: true })),
  question(`
    (who|what) (are you|is guest ai)
    are you [a] (real|human|robot|ai|person|bot|machine)
    what is your name
  `, () => say('I am Guest AI. I answer questions about this hotel and do the work you ask for. Money and messages always wait for your yes.', withExamples)),
  // What cleaners reported comes first. Without that, the day itself says what is wrong.
  question('[(are there|is there|do we have|have we got)] [any|other] (problems|problem|issues|trouble) [today|now|at moment]', (_, t) => (t.by.role === 'cleaner' || t.look.notices().length ? null : today(t, false))),
  question('(bye|goodbye|good night|see you|see you (later|tomorrow|soon))', () => say('Goodbye.')),
  // Nothing here can make a call, and in these cases every minute counts.
  question(`
    [help] [there is] (fire|smoke) [in ROOM|on FLOOR|in hotel|in house|in kitchen] [help]
    [help] (hotel|ROOM|kitchen|house|it) (is on fire|is burning|burns) [help]
    (call|phone|ring|get|send) (police|ambulance|doctor|fire brigade|fire department|fire service|emergency|emergency services) [for GUEST|for ROOM|to ROOM|now|quickly]
    (GUEST|guest|somebody|someone) [in ROOM] (needs|need) (doctor|ambulance|police|help now)
  `, () => say('I cannot call anybody. Please call the emergency number now and get people to safety.')),
  question('(call|phone|ring|get|order|send for) [us] (plumber|electrician|technician|locksmith|handyman|taxi|cab|repairman) [for (ROOM|GUEST)|to ROOM] [now|today|tomorrow]', () => say('I cannot make calls, so please do that yourself.')),
  question(`
    what should (i|we) do [next|now|first|today]
    what (is|are) [there] [left|still] to do [today|now]
    what (needs|need) (attention|to be done|doing|me) [today|now]
    what do (i|we) (have|need) to do [today|now|next]
    (is there|do i have|have i got|is) (anything|something) [else] (to do|urgent|important|wrong|open|i should know|i need to do) [today|now]
    (anything|what is|what else is) (to do|urgent|important|open|next|wrong|special) [today|now]
    is there anything special [today|now]
    is (everything|all|hotel) [still] (ok|okay|fine|all right|alright|good|under control|in order|on track) [today|now|so far]
    how (is|does|was) (today|day|our day|everything|it|hotel) [going|looking|look] [today|so far]
    [give me|show me] [an|the|a] (overview|summary|briefing|day|plan) [(of|for) (today|day)]
    (brief me|what is going on|what is up|what is happening|what is planned|what is on|start my shift|handover) [today|now]
    [what] now
  `, (f, t) => today(t, f.said(t, 'next', 'first', 'now'))),
]

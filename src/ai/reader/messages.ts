// Orders about writing to guests. A message can never be taken back, so every one of them waits for a yes.
import { step } from '@/core/jobs'
import { sayTime } from '@/core/days'
import type { Look } from '@/core/look'
import type { Booking, Thread } from '@/core/types'
import { count, people } from '@/core/words'
import type { Reply } from '../types'
import { answerTo, sending } from './answer'
import type { Caught, Fit } from './grammar'
import { already, bookingOf, first, isHere, isLiveNow, now, plan, say, shortly, showing, stop, unique, withText } from './help'
import { asQuestion, asWritten, hello, letter, sentence } from './letters'
import { firstName, guestsAt } from './names'
import { order, wish, type Rule } from './rule'
import { FACT_NAMES, saysNothing, stopsShort } from './slots'
import type { Talk, Who, Writer } from './talk'

const MOST = 40
const VERBS = 'tell|text|message|write to|email|inform|notify|contact|sms|whatsapp'
/** "Let Elena know", but not "let Elena sleep". */
const TELLS = (who: string) => `((${VERBS}) ${who}|let ${who} know)`
const TELL = (who: string) => `((${VERBS}|write) ${who}|let ${who} know)`

/** Writes to a few guests. The words are made for each of them. */
function write(t: Talk, bookings: readonly Booking[], words: (b: Booking) => string, more: Partial<Reply> = {}): Reply {
  if (!bookings.length) return say('Nobody fits that, so there is nobody to write to.')
  if (bookings.length > MOST) return say(`That would be ${bookings.length} messages. I can write to ${MOST} guests at once.`)
  const l = t.look
  const reachable = bookings.filter(b => l.h.by('threads', 'guest', b.guestId).length || l.guest(b).email || l.guest(b).phone)
  const missed = bookings.length - reachable.length
  const said = [bookings.length > 1 ? `${count(reachable.length, 'guest gets', 'guests get')} this message.` : '', missed && reachable.length ? `${people(missed)} left no email or phone number.` : ''].filter(Boolean).join(' ')
  return plan(t, (reachable.length ? reachable : bookings.slice(0, 1)).map(b => step('message', { booking: b.id, text: words(b) })), { say: said, ...showing(t, bookings[0]!, 'messages'), ...more })
}
const guestsIn = (f: Fit, t: Talk): Booking[] => unique((f.get('GUESTS') ?? [f.the('GUEST')]).map((w: Who) => bookingOf(t, w)))

/** What was really said is sent. If it is not true yet, the person hears about it before they send it. */
function notYet(t: Talk, bookings: readonly Booking[], text: string): string {
  if (!/\brooms?\b.*\b(is|are)\b.*\bready\b/i.test(text)) return ''
  for (const b of bookings) {
    const room = t.look.roomOf(b)
    if (b.status !== 'booked') continue
    if (!room) return `${first(t, b)} has no room yet.`
    if (t.look.checklist(b).some(c => c.key === 'clean' && !c.ok)) {
      const at = t.look.readyAt(room)
      return `${room.number} is not ready yet.${at ? ` It should be at ${sayTime(at)}.` : ''}`
    }
  }
  return ''
}
/** "Pay", "to pay the bill", "her bill": nothing but that. */
const PAY = /^((to|about|of)\s+)?(pay|paying|payment|settle|((pay|paying|settle)\s+)?(the|her|his|their)\s+(open\s+)?(bill|balance))\W*$/i
/** A reminder to pay. null: there is nothing to pay. */
function toPay(t: Talk, b: Booking): string | null {
  const { due } = t.look.bill(b)
  return due > 0 ? hello(first(t, b), `There is still ${t.look.money(due)} to pay on your bill. Please pay at the front desk before you leave.`) : null
}
/** What somebody should remember, as it was typed: "to bring the key", "the taxi comes at 8", or only "the bill". */
function reminder(t: Talk, b: Booking, text: string): string {
  const pay = PAY.test(text) && toPay(t, b)
  const [, how = '', rest = ''] = /^(to|that|about|of)\s+(.+)$/is.exec(text) ?? []
  const about = /^(about|of)$/i.test(how)
  return pay || asWritten(first(t, b), about ? `This is a reminder about ${rest}` : how ? `Please remember ${how.toLowerCase()} ${rest}` : `Please remember: ${text}`)
}
function tell(t: Talk, bookings: readonly Booking[], text: string): Reply {
  const many = bookings.length > 1
  const pay = /^to (pay|settle)\b/i.test(text) || PAY.test(text)
  const words = (b: Booking) => {
    const due = pay && toPay(t, b)
    if (due) return due
    const order = /^(not )?to\s+(.*)$/is.exec(text)
    return order ? hello(first(t, b), sentence(`please ${order[1] ? 'do not ' : ''}${order[2]!}`, many)) : letter(t, b, text, many)
  }
  return warned(t, bookings, text, write(t, bookings, words))
}
function warned(t: Talk, bookings: readonly Booking[], text: string, r: Reply): Reply {
  const warn = notYet(t, bookings, text)
  return warn ? { ...r, say: [r.say, warn].filter(Boolean).join(' ') } : r
}
/** "Tell Elena" and "tell Elena that the" do not say yet what to write. */
function askWhat(t: Talk, f: Fit, all: readonly Booking[]): Reply {
  const [b] = all
  if (!b || all.length > MOST) return write(t, all, () => '')
  const remind = f.said(t, 'remind')
  // A crowd has no names, so the words for it stay as they were said.
  const front = f.get('GUESTS') ? `${remind ? 'remind' : 'message'} ${all.map(x => `booking ${x.ref}`).join(' and ')}` : t.raw(f.from, f.to)
  const words = (x: Booking, typed: string) => (remind ? reminder(t, x, typed) : asWritten(first(t, x), typed))
  const ask = (question: string, more?: Partial<Reply>) => withText(t, question, `${front}:`, typed => warned(t, all, typed.text, write(t, all, x => words(x, typed.text))), more)
  if (all.length > 1) return ask(`${count(all.length, 'guest gets', 'guests get')} it. What should I write?`)
  const waits = t.look.h.by('threads', 'guest', b.guestId).some(x => x.open)
  const choose = [
    ...(waits && !remind ? [{ text: 'An answer to their message', ask: `answer booking ${b.ref}` }] : []),
    ...(b.status === 'booked' ? [{ text: 'The room is ready', ask: `tell booking ${b.ref} that the room is ready` }] : []),
    ...(t.look.bill(b).due > 0 && isHere(b) ? [{ text: 'A reminder to pay', ask: `remind booking ${b.ref} to pay` }] : []),
    ...(t.look.hotel.facts.door ? [{ text: 'When the door locks', ask: `tell booking ${b.ref} about the door` }] : []),
  ]
  return ask(remind ? `What should ${shortly(t, b)} remember?` : `What should I write to ${shortly(t, b)}?`, { choose, ...showing(t, b, 'messages') })
}
/** The same for somebody who only wrote, or whose message is answered. */
function askReply(t: Talk, x: Thread, more: Partial<Reply> = {}): Reply {
  const at = { show: { thread: x.id }, context: { ...t.context, thread: x.id } }
  const name = firstName(t.look.h.get('guests', x.guestId)?.name ?? x.name)
  return withText(t, `What should I write to ${name}?`, `reply to ${called(t.look, x)}:`, typed => plan(t, [step('message', { thread: x.id, text: asWritten(name, typed.text) })], at), { ...more, ...at })
}
/** Small words alone say nothing: "that she". But "we are on it" is a message. */
const tooShort = (t: Talk, c: Caught | undefined) => saysNothing(t, c) && !(c && c.to - c.from > 3 && !stopsShort(t, c))
/** What is said in the sentence itself, for some guests. When it says nothing yet, the person is asked for the rest. */
const saying = (t: Talk, f: Fit, all: readonly Booking[], words: (text: string) => Reply): Reply => (tooShort(t, f.where('TEXT')) ? askWhat(t, f, all) : words(f.the('TEXT')))
const factOf = (t: Talk, name: string) => t.look.hotel.facts[name]?.trim() || stop(`I do not know anything about ${FACT_NAMES[name] ?? name} yet. Write it down in the settings, and I can tell guests.`, { show: { screen: 'settings' } })

// ---- many guests at once
const ALL = '(everyone|everybody|all guests|guests|all people|people|all)'
const CROWD = `(${ALL} [who is|who are|that are|who] (arriving|coming|checking in|arrive|arrives|come|comes|leaving|checking out|leave|leaves|checks out) [DAY] [(after|from|before|by|until) TIME]|${ALL} [who is|who are|that are|who] (in house|in hotel|here|staying|staying here|staying tonight|in rooms)|${ALL} on floor NUMBER|${ALL} (who|that) (owes|owe|still owes|still owe|has to pay|have to pay|has not paid|have not paid) [money]|[all] [DAY] (arrivals|departures) [DAY]|${ALL})`
function crowd(f: Fit, t: Talk): Booking[] {
  const l = t.look
  const has = (...w: string[]) => f.said(t, ...w)
  const said = f.get('DAY')
  if (said?.wrong) stop(said.wrong)
  const day = said?.day ?? l.today
  const time = f.get('TIME')
  const at = time && (time.sure ? time.at : time.at < 9 * 60 ? time.at + 720 : time.at)
  const eta = (b: Booking) => b.eta ?? l.hotel.checkInFrom
  if (has('arriving', 'coming', 'checking', 'arrive', 'arrives', 'come', 'comes', 'arrivals') && !has('out')) return l.arriving(day).filter(b => at === undefined || (has('before', 'by', 'until') ? eta(b) <= at : eta(b) >= at))
  if (has('leaving', 'leave', 'leaves', 'out', 'departures')) return l.h.by('bookings', 'status', 'in').filter(b => (day === l.today ? b.to <= day : b.to === day))
  const here = l.h.by('bookings', 'status', 'in')
  const floor = f.get('NUMBER')
  if (floor !== undefined && has('floor')) return here.filter(b => l.roomOf(b)?.floor === floor)
  if (has('owes', 'owe', 'pay', 'paid')) return here.filter(b => l.bill(b).due > 0 && b.to <= l.today + 1)
  return [...here]
}

// ---- conversations
/** The name of somebody who wrote. Where two people have the same one, the number of the booking tells them apart. */
function called(l: Look, x: Thread): string {
  const b = l.writer(x) === x.name ? undefined : l.h.by('bookings', 'guest', x.guestId).at(-1)
  return b ? `booking ${b.ref}` : x.name
}
function threadOf(t: Talk, w: Writer) {
  const open = w.threads.filter(x => x.open)
  const list = [...(open.length ? open : w.threads)].sort((a, b) => b.at - a.at)
  if (!list.length) return stop(`There is no conversation with ${w.said}.`)
  if (new Set(list.map(x => x.guestId ?? x.id)).size === 1) return list[0]!
  const few = list.slice(0, 4)
  const names = few.map(x => called(t.look, x))
  // Two strangers with the same name: no sentence tells them apart, but each can be opened.
  if (new Set(names).size < few.length) return stop('Which conversation do you mean?', { rows: few.map(x => ({ text: t.look.writer(x), sub: x.via, thread: x.id })) })
  return stop('Which conversation do you mean?', { choose: few.map((x, i) => ({ text: t.look.writer(x), sub: x.via, ask: t.swap(w.from, w.to, names[i]!) })) })
}
/** Without a name it is the conversation on the screen. */
function setDone(t: Talk, f: Fit): Reply | null {
  const w = f.get('WRITER')
  const x = w ? threadOf(t, w) : t.look.h.get('threads', t.context.thread)
  if (!x) return null
  const more = { show: { thread: x.id }, context: { ...t.context, thread: x.id } }
  return x.open ? plan(t, [step('thread', { thread: x.id, open: false })], more) : already(`The conversation with ${t.look.writer(x)} is already done.`, more)
}
const threadWords = '(conversation|chat|thread|message|messages|enquiry|email|emails|request)'

/** An order that writes one sentence to some guests, made from the words that follow. */
const toGuests = (text: string, words: (text: string, f: Fit, t: Talk) => string): Rule =>
  order(text, (f, t) => {
    const all = guestsIn(f, t)
    return saying(t, f, all, text => write(t, all, b => hello(first(t, b), words(text, f, t))))
  })

/** Nobody can write to colleagues here, whoever asks for it. */
export const colleagueRules: Rule[] = [
  order(`
    (${TELL('STAFF')}|(ask|remind|thank) STAFF) [that|to] TEXT
    (text|message|email|write to|call) STAFF
  `, (f, t) => {
    const c = f.where('STAFF')!
    // A guest with the same name is meant, because only guests get messages.
    if (guestsAt(t.look, t.words, c.from, c.to).some(h => h.to === c.to && h.value.some(g => t.look.h.by('bookings', 'guest', g.id).some(isLiveNow)))) return null
    // "Tell me about Callum" is a question.
    const staff = f.the('STAFF').staff.find(s => s.id !== t.by.id)
    if (!staff) return null
    if (t.by.role === 'cleaner') return say(`I cannot write to ${staff.name}. I can only tell the front desk what is the matter with a room.`)
    return say(`I can only write to guests. ${staff.role === 'cleaner' ? `${staff.name} sees every room to clean on the housekeeping screen.` : `Please speak to ${staff.name} yourself.`}`)
  }),
]

const WIFI = '(wifi password|wifi code|wifi name|wifi|wifi details|internet password)'

export const messageRules: Rule[] = [
  order(`
    ${TELLS('GUESTS')} (about|of) FACT
    ${TELL('GUESTS')} (when|where|what time) [front] FACT [(is|are|starts|opens|closes|locks|begins|ends)]
    ${TELL('GUESTS')} how to get to hotel
    (send|give|text|email|tell) GUESTS [our] FACT
    (send|give|text|email) FACT to GUESTS
    (send|give) GUESTS [information|info|details] about FACT
  `, (f, t) => {
    const fact = factOf(t, f.get('FACT') ?? 'way')
    return write(t, guestsIn(f, t), b => hello(first(t, b), fact))
  }),
  // Somebody asks at the desk, so nobody has said yet that it should be written.
  wish(`
    GUESTS (asks|ask|asked|is asking|are asking) (for|about) [our|the] FACT
    GUESTS [has|have] (wants|want|needs|need|does not have|do not have|does not know|did not get|has not got|forgot|forgotten|lost|can not find|would like) [our|the] ${WIFI}
  `, (f, t) => {
    const fact = factOf(t, f.get('FACT') ?? 'wifi')
    return write(t, guestsIn(f, t), b => hello(first(t, b), fact))
  }),
  wish('GUESTS (should|must|needs to|need to|has to|have to|ought to) know [that|about] TEXT', (f, t) => {
    const all = guestsIn(f, t)
    return saying(t, f, all, text => tell(t, all, text))
  }),
  order(`
    ${TELL(CROWD)} (about|of) FACT
    send ${CROWD} [our] FACT
    send FACT to ${CROWD}
  `, (f, t) => {
    const fact = factOf(t, f.the('FACT'))
    return write(t, crowd(f, t), b => hello(first(t, b), fact))
  }),
  order(`
    remind ${CROWD} [(of|about) (bill|payment|money|paying)|to pay]
  `, (f, t) => tell(t, crowd(f, t).filter(b => t.look.bill(b).due > 0), 'to pay')),
  order(`
    (${VERBS}|write) ${CROWD}
    let ${CROWD} know
    send ${CROWD} message
    [send] (message|text|email|sms) to ${CROWD}
  `, (f, t) => askWhat(t, f, crowd(f, t))),
  order(`
    ${TELLS(CROWD)} [that|saying] TEXT
    send [message] to ${CROWD} [that|saying] TEXT
    send ${CROWD} message [that|saying] TEXT
  `, (f, t) => {
    const all = crowd(f, t)
    return saying(t, f, all, text => tell(t, all, text))
  }),
  order(`
    (remind|tell|ask|text|message|email) GUESTS (of|about|to settle|to pay) (bill|payment|money|open amount|her bill|his bill|their bill|balance)
    (remind|tell|ask|text|message|email) GUESTS to pay
    send GUESTS [payment] reminder
    send [payment] reminder to GUESTS
  `, (f, t) => {
    const all = guestsIn(f, t)
    const owing = all.filter(b => t.look.bill(b).due > 0)
    return owing.length ? tell(t, owing, 'to pay') : say(`${t.look.person(all[0]!)} has nothing to pay.`, now(t, all[0]))
  }),
  toGuests('(remind) GUESTS (of|about) TEXT', text => sentence(`This is a reminder about ${text}`)),
  toGuests('(remind) GUESTS to TEXT', text => sentence(`Please remember to ${text}`)),
  order('(remind) GUESTS [that] TEXT', (f, t) => {
    const all = guestsIn(f, t)
    return saying(t, f, all, text => tell(t, all, text))
  }),
  toGuests('ask GUESTS TEXT', asQuestion),
  toGuests('wish GUESTS TEXT', (_, f, t) => sentence(`We wish you ${t.raw(f.where('GUESTS')!.to, f.to)}`)),
  order(`
    thank GUESTS [for TEXT]
    say (thanks|thank you) to GUESTS [for TEXT]
  `, (f, t) => write(t, guestsIn(f, t), b => hello(first(t, b), sentence(`Thank you${saysNothing(t, f.where('TEXT')) ? '' : ` for ${f.the('TEXT')}`}`)))),
  order(`
    (apologise|apologize|say sorry) to GUESTS [(for|about) TEXT]
  `, (f, t) => write(t, guestsIn(f, t), b => hello(first(t, b), sentence(`We are sorry${saysNothing(t, f.where('TEXT')) ? '' : ` about ${f.the('TEXT').replace(/^(the|a|an)\s+/i, 'the ')}`}`)))),
  order(`
    (send|give|email|text) GUESTS [a|her|his|their] (bill|invoice|receipt)
    (send|email|text) [a|her|his|their] (bill|invoice|receipt) to GUESTS
  `, (f, t) => {
    const b = guestsIn(f, t)[0]!
    const { due } = t.look.bill(b)
    return say(due > 0 ? `I cannot send a bill, but I can write what is still to pay.` : 'I cannot send a bill. Everything on it is paid.', { ...(due > 0 && { choose: [{ text: `Remind ${first(t, b)} of ${t.look.money(due)}`, ask: `remind booking ${b.ref} to pay` }] }), ...showing(t, b, 'bill') })
  }),
  order(`
    (reply|answer|respond|write back) [to] WRITER [that|saying|with] TEXT
    (reply|answer|respond|write back) [to] ${threadWords} (of|from|with) WRITER [that|saying|with] TEXT
  `, (f, t) => {
    // "Answer Dana with our price" says what to look up, not what to write.
    if (f.said(t, 'with')) return null
    const x = threadOf(t, f.the('WRITER'))
    const name = firstName(t.look.h.get('guests', x.guestId)?.name ?? x.name)
    if (saysNothing(t, f.where('TEXT'))) return askReply(t, x)
    return plan(t, [step('message', { thread: x.id, text: hello(name, sentence(f.the('TEXT'))) })], { show: { thread: x.id }, context: { ...t.context, thread: x.id } })
  }),
  order(`
    (reply|answer|respond|write back) [to] WRITER
    (reply|answer|respond|write back) [to] ${threadWords} (of|from|with) WRITER
    (write|draft|prepare|send) (reply|answer|response) (to|for) WRITER
    (write|send|give) WRITER (reply|answer|response)
    (reply|answer|respond) [to] (this|that|it)
    what (should|can|could) (i|we|you) (answer|reply|write|write back|say|respond) [to] WRITER
    (suggest|show me) (reply|answer|response) (to|for) WRITER
  `, (f, t) => {
    const w = f.get('WRITER')
    const x = w ? threadOf(t, w) : (t.look.h.get('threads', t.context.thread) ?? stop('Which conversation do you mean?', { lost: true }))
    if (t.typed) return askReply(t, x)
    const a = answerTo(t.look, x.id)
    return plan(t, sending(x.id, a), { say: a.warn ?? '', ...(a.warn && { unsure: true }), show: { thread: x.id }, context: { ...t.context, thread: x.id } })
  }),
  order(`
    (write|draft|prepare) (reply|answer|response)
    (answer|reply to) all [open|unanswered|waiting] (messages|guests|conversations|people)
    (answer|reply to) (messages|guests|everyone|everybody|all|them all|all of them)
  `, (_, t) => {
    const open = t.look.h.all('threads').filter(x => x.open)
    if (!open.length) return say('Nobody is waiting for an answer.')
    return say(`${count(open.length, 'person is', 'people are')} waiting for an answer.`, { rows: open.slice(0, 8).map(x => ({ text: x.name, sub: x.via, thread: x.id })), show: { screen: 'messages' }, choose: open.slice(0, 4).map(x => ({ text: `Answer ${firstName(x.name)}`, ask: `reply to ${called(t.look, x)}` })) })
  }),
  order(`
    (mark|set) [${threadWords} (with|of|from)] WRITER as (done|answered|closed|finished|solved|read)
    (close|finish|archive|end) ${threadWords} (with|of|from) WRITER
    (close|finish|archive|end) WRITER ${threadWords}
    WRITER (needs|need|wants) no (answer|reply|response) [anymore]
    (no|no need to) (answer|reply|response) (to|for|needed for) WRITER
    WRITER does not need [an] (answer|reply)
    ${threadWords} (with|of|from) WRITER is (done|closed|finished|answered)
    (mark|set) [(this|that|it)] [${threadWords}] as (done|answered|closed|finished|solved|read)
    (close|finish|archive|end) (this|that) ${threadWords}
    (this|that) [${threadWords}] is (done|answered|finished|solved|dealt with)
  `, (f, t) => setDone(t, f)),
  wish(`
    (i|we) [have] [already|just] (answered|replied to|wrote to|written to|wrote back to|called|phoned|spoke to|spoke with|spoken to|talked to) WRITER [already|today]
    WRITER (is|has been) answered [already]
  `, (f, t) => setDone(t, f)),
  order(`
    (reopen|open) ${threadWords} (with|of|from) WRITER again
    reopen ${threadWords} (with|of|from) WRITER
    (mark|set) [${threadWords} (with|of|from)] WRITER as (open|waiting|unanswered|unread)
    WRITER (still needs|still waits for|still wants) (answer|reply)
  `, (f, t) => {
    const w = f.the('WRITER')
    const x = threadOf(t, { ...w, threads: w.threads.some(x => !x.open) ? w.threads.filter(x => !x.open) : w.threads })
    return plan(t, [step('thread', { thread: x.id, open: true })], { show: { thread: x.id }, context: { ...t.context, thread: x.id } })
  }),
  // Nobody can bring such a thing back, so the reader leaves it to a person.
  order(`
    (delete|erase|remove) [whole] ${threadWords} (with|of|from) WRITER
    (delete|erase|remove) WRITER ${threadWords}
  `, (f, t) => {
    const x = threadOf(t, f.the('WRITER'))
    return say(`Removing a conversation is for good, so only a manager can do it. This is the one with ${t.look.writer(x)}.`, { choose: x.open ? [{ text: 'Mark it as done', ask: `mark the conversation with ${called(t.look, x)} as done` }] : undefined, show: { thread: x.id }, context: { ...t.context, thread: x.id } })
  }),
  order(`
    (${VERBS}|write|remind) GUESTS
    let GUESTS know
    send GUESTS message
    [send] (message|text|email|sms) to GUESTS
  `, (f, t) => askWhat(t, f, guestsIn(f, t))),
  order(`
    ${TELL('GUESTS')} [that|saying] TEXT
    (send|write) GUESTS [message] [that|saying] TEXT
    ((send|write) [message]|message|text|email|sms) to GUESTS [that|saying] TEXT
  `, (f, t) => {
    const all = guestsIn(f, t)
    return saying(t, f, all, text => tell(t, all, text))
  }),
  // Somebody who only wrote, and has no booking here.
  order(`
    (${VERBS}|write) WRITER
    let WRITER know
    send WRITER message
    [send] (message|text|email|sms) to WRITER
  `, (f, t) => {
    const x = threadOf(t, f.the('WRITER'))
    return x.guestId ? null : askReply(t, x, { choose: [{ text: 'An answer to their message', ask: `answer ${called(t.look, x)}` }] })
  }),
  order(`
    ${TELLS('WRITER')} [that|saying] TEXT
    ((send|write) [message]|message|text|email|sms) to WRITER [that|saying] TEXT
  `, (f, t) => {
    const x = threadOf(t, f.the('WRITER'))
    return x.guestId ? null : plan(t, [step('message', { thread: x.id, text: hello(firstName(x.name), sentence(f.the('TEXT'))) })], { show: { thread: x.id }, context: { ...t.context, thread: x.id } })
  }),
]

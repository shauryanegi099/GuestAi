// From a sentence to a reply. The plainest way to read it is tried first. Whatever does not fit completely is never done.
import type { Context, Reply } from '../types'
import { agreedRules } from './agreed'
import { bookingQuestions } from './ask-bookings'
import { homeQuestions } from './ask-home'
import { houseQuestions } from './ask-house'
import { hotelQuestions } from './ask-hotel'
import { guestQuestions } from './ask-guest'
import { paperRules } from './papers'
import { peopleQuestions } from './ask-people'
import { billRules } from './bills'
import { bareBooking, bookingRules, nearlyBooking } from './booking'
import { costQuestions, costRules, sellRules } from './costs'
import { askedAbout, beside, doubt, misspelt, sameName, worthANote, type Again } from './doubt'
import { floorRules } from './floors'
import { follow, goesOn, goesOnInside, remember, type Kept } from './follow'
import { fits, shape, skip, type Fit } from './grammar'
import { guestRules } from './guests'
import { Instead, say } from './help'
import { hotelRules } from './hotel'
import { mannerRules } from './manners'
import { colleagueRules, messageRules } from './messages'
import { priceRules } from './prices'
import { answer, joints, parts } from './read'
import { recordRules } from './record'
import { roomRules, seenRules } from './rooms'
import type { Rule } from './rule'
import { Talk, TooMuch, type Asked } from './talk'
import { hasOddName } from './slots'
import { DATE_WORDS } from './when'

/** A cleaner hears at once that it is not for them, and not first what else would be in the way. */
const forDesk = (rules: readonly Rule[]) => rules.map((r): Rule => (r.kind === 'question' ? r : { ...r, act: (f, t) => (t.by.role !== 'cleaner' ? r.act(f, t) : isMeant(r, f, t) ? say('Only the front desk can do that.') : null) }))
/** The words can fit the shape of an order and still mean something else. Then the order says so itself. */
function isMeant(r: Rule, f: Fit, t: Talk): boolean {
  try {
    return r.act(f, t) !== null
  } catch (e) {
    if (e instanceof Instead) return true
    throw e
  }
}
/** Everything about the hotel. When two rules fit, the first one counts. */
const WORK: readonly Rule[] = [...paperRules, ...seenRules, ...forDesk([...guestRules, ...agreedRules, ...costRules, ...billRules, ...sellRules]), ...roomRules, ...floorRules, ...forDesk(priceRules), ...hotelRules, ...colleagueRules, ...forDesk([...messageRules, ...bookingRules]), ...costQuestions, ...bookingQuestions, ...homeQuestions, ...houseQuestions, ...peopleQuestions, ...guestQuestions, ...hotelQuestions, ...recordRules]
export const RULES: readonly Rule[] = [...mannerRules, ...WORK]
const QUESTIONS = RULES.filter(r => r.kind === 'question')
/** Longer than any order. A message to a guest has at most 900 letters. */
const MOST_LETTERS = 1500

// ---- what people say around an order
const starts = (words: string) => words.split('\n').map(l => l.trim().split(' ')).filter(l => l[0])
/** "Can you …" is an order, only politer. */
const PLEASE = starts(`
  can you
  could you
  would you
  will you
  i want you to
  i need you to
  i would like you to
  you should
  you can
  go ahead and
  let us
  try to
  be so kind and
`)
/** "Should we …" waits for a yes. */
const WISH = starts(`
  should we
  should i
  shall we
  shall i
  can we
  can i
  could we
  could i
  may i
  may we
  is it possible to
  would it be possible to
  is it ok to
  is it ok if
  is it okay if
  is it all right if
  is it fine if
  is it possible that
  would it be ok if
  would it be possible that
  what if
  what happens if
  what would happen if
  what if we
  what if i
  how about we
  why do not we
  i want to
  we want to
  i would like to
  we would like to
  i need to
  we need to
  i have to
  we have to
  we should
  i should
  we must
  i must
  we could
  it would be good to
  it would be nice to
  it would be better to
  note
  note that
  remember
  remember that
  remember to
  do not forget to
  do not forget that
  fyi
`)
/** What follows is a question, whatever it looks like. */
const ASK = starts(`
  can you tell me
  could you tell me
  can you show me
  could you show me
  can you check
  could you check
  can you see
  can you look up
  do you know
  do we know
  tell me
  let me know
  remind me
  i want to know
  i would like to know
  i need to know
  i wonder
  find out
  look up
  any idea
  check
  inspect
  look at
  have a look at
  take a look at
`)
/** What somebody says they did, as the order that writes it down. What they told a guest is not here: it must not be sent again. */
const DID: Record<string, string> = Object.fromEntries('refunded refund,gave give,paid pay,charged charge,cancelled cancel,canceled cancel,checked check,moved move,swapped swap,switched switch,closed close,blocked block,opened open,reopened reopen,booked book,reserved reserve,changed change,raised raise,lowered lower,reduced reduce,increased increase,set set,extended extend,shortened shorten,added add,put put,took take,removed remove,renamed rename,reimbursed refund'.split(',').map(x => x.split(' ') as [string, string]))
/** Why something is done, or that it is agreed. It changes nothing about the order. */
const REASON = [shape('(because|since) TEXT'), shape('(that|this|it) (is|will be|would be) [fine|all right|alright|no problem|good|great|perfect|agreed|approved|allowed] [(with|for|by) (me|us|him|her|them)]')]
const FEELS = 'tired|unhappy|angry|sick|ill|cold|in hurry'
const COMES_OR_GOES = 'leaving|waiting|ready|here|coming'
const ABOUT_HER = shape(`(she|he|they|it|guest|guests) (is|are) (${FEELS}|${COMES_OR_GOES})`)
const GUEST_FEELS = shape(`GUEST (is|are) (${FEELS})`)
const GUEST_COMES = shape(`GUEST (is|are) (${COMES_OR_GOES})`)
const NOT_COMING = shape('(she|he|they) (is|are) not coming [anymore|any more]')
/** Words that can turn the order around, even inside a reason. A day or an amount belongs to the order, too. */
const TURNS = new Set('but not no never except after when once until before if unless later soon wait instead first still then or and only rather sorry actually say says said maybe perhaps might could should would cash card'.split(' '))

interface Way {
  from: number
  end: number
  /** Somebody has to say yes first. */
  wish: boolean
  rules: readonly Rule[]
  reason?: Reason | null
}
/** Why something is done, at the end of the sentence. */
interface Reason {
  at: number
  /** It is something to do, too: "clean 215 first Mei is waiting". */
  news?: boolean
}
/** Every way to read the sentence, with and without the words around it. */
function ways(t: Talk): Way[] {
  const n = t.words.length
  const says = (i: number, list: string[][]) => list.filter(s => s.every((x, k) => t.words[i + k]?.w === x)).sort((a, b) => b.length - a.length)[0]
  const out: Way[] = [{ from: 0, end: n, wish: false, rules: RULES }]
  let [i, wish, rules, please] = [0, false, RULES, false]
  for (let round = 0; round < 6; round++) {
    for (let next = skip(t, i, n); next; next = skip(t, i, n)) i = next
    const ask = says(i, ASK)
    const found = ask ?? says(i, WISH) ?? says(i, PLEASE)
    if (!found) break
    // "Can you check in Priya" is an order, although "can you check" begins many questions.
    const polite = ask && says(i, PLEASE)
    if (polite && polite.length < ask.length) out.push({ from: i + polite.length, end: n, wish, rules })
    if (ask) rules = QUESTIONS
    else if (found === says(i, WISH)) wish = true
    else please = true
    i += found.length
    // "We should have moved Elena" is only a regret.
    if (wish && t.words[i]?.w === 'have' && DID[t.words[i + 1]?.w ?? '']) break
    out.push({ from: i, end: n, wish, rules })
  }
  // "Move Elena to 210?" asks whether that would be good.
  if (/\?\W*$/.test(t.text) && !please) for (const way of out) way.wish = true
  return out.map(way => ({ ...way, reason: reasonIn(t, way) }))
}
/** A harmless reason at the end of the sentence. */
function reasonIn(t: Talk, way: Way): Reason | null {
  for (let k = way.from + 2; k < way.end - 1; k++) {
    if (t.words.slice(k, way.end).some(x => TURNS.has(x.w) || DATE_WORDS.includes(x.w) || /[$€£¥₹%]/.test(x.w))) {
      if (/^(cancel|scrap)$/.test(t.words[way.from]!.w) && fits(t, NOT_COMING, k, way.end)) return { at: k }
      continue
    }
    if (REASON.some(s => fits(t, s, k, way.end))) return { at: k }
    if (fits(t, ABOUT_HER, k, way.end) || fits(t, GUEST_FEELS, k, way.end)) return { at: k }
    if (fits(t, GUEST_COMES, k, way.end)) return { at: k, news: true }
  }
  return null
}
/** "tell me if Elena has paid" asks "has Elena paid" */
function indirect(t: Talk): string | null {
  const at = t.words.findIndex(x => x.w === 'if' || x.w === 'whether')
  if (at < 1 || at > 6 || !ways(t).some(x => x.rules === QUESTIONS && x.from === at)) return null
  const verb = t.words.findIndex((x, i) => i > at + 1 && ['is', 'are', 'has', 'have', 'was', 'were', 'can', 'did', 'will'].includes(x.w))
  return verb > 0 ? `${t.raw(verb, verb + 1)} ${t.raw(at + 1, verb)} ${t.raw(verb + 1, t.words.length)}`.trim() : null
}

const STATES = ['clean', 'ready', 'dirty', 'free', 'empty', 'closed', 'here', 'gone', 'late']
const DONE = ['paid', 'left', 'arrived', 'checked in', 'checked out']
const ASKS = ['who', 'what', 'which', 'whose', 'where', 'when', 'why', 'how', 'is', 'are', 'was', 'were', 'has', 'have', 'did', 'does', 'do', 'can', 'any']
/** "Nora left?" asks "has Nora left" */
function turned(t: Talk): string | null {
  if (!/\?\W*$/.test(t.text)) return null
  const words = t.words.map(x => x.w)
  const end = ['yet', 'already', 'now'].includes(words.at(-1) ?? '') ? words.length - 1 : words.length
  const state = [words.slice(end - 2, end).join(' '), words[end - 1] ?? ''].find(s => STATES.includes(s) || DONE.includes(s))
  if (!state) return null
  let to = end - state.split(' ').length
  while (['is', 'are', 'has', 'have', 'already'].includes(words[to - 1] ?? '')) to--
  if (to < 1 || to > 4 || ASKS.includes(words[0]!)) return null
  const several = words[0] === 'all' || words.slice(0, to).includes('and')
  const verb = DONE.includes(state) ? (several ? 'have' : 'has') : several ? 'are' : 'is'
  return `${verb} ${t.raw(0, to)} ${state}`
}

/** "I moved Elena to 110" asks for "move Elena to 110", after a yes. */
function reported(t: Talk): string | null {
  if (!['i', 'we'].includes(t.words[0]?.w ?? '') || /\?\W*$/.test(t.text)) return null
  const at = t.words.findIndex((x, i) => i > 0 && !['have', 'already', 'just', 'now'].includes(x.w))
  const verb = t.words[at] && DID[t.words[at].w]
  return verb ? `${verb} ${t.raw(at + 1, t.words.length)}` : null
}

const MAY = ['can', 'could', 'may', 'is it ok for', 'is it okay for', 'is it possible for', 'would it be possible for', 'is it all right for']
const SOME_GUESTS = shape('GUESTS')
/** "Can Elena stay until Saturday?", "can Joel take 126?" The order in it, and what would happen if the guest wants it. */
function allowed(t: Talk): string[] {
  const words = t.words.map(x => x.w).join(' ')
  const from = MAY.map(m => (words.startsWith(`${m} `) ? m.split(' ').length : 0)).find(n => n > 0)
  if (!from) return []
  const end = [6, 5, 4, 3, 2, 1].map(n => from + n).find(k => k < t.words.length && fits(t, SOME_GUESTS, from, k))
  const rest = end && t.words[end]!.w === 'to' ? end + 1 : end
  const said = [t.raw(from, t.words.length), ...(end && rest && rest < t.words.length ? [`${t.raw(from, end)} wants to ${t.raw(rest, t.words.length)}`] : [])]
  return said.map(x => x.replace(/\?\W*$/, ''))
}

/** What was only guessed waits for a yes. */
const guess = <R extends Reply | null>(r: R): R => (r?.steps ? { ...r, unsure: true } : r)
/** "Message Elena: is leaking". When the words before the colon need a text, everything behind it is that text, whatever it says. */
function dictated(t: Talk, names: Talk['names'] = 'strict', implied: Talk['implied'] = false): Reply | null {
  const to = t.words.findIndex(x => x.after === ':') + 1
  if (!to || to === t.words.length || t.typed) return null
  // "Note: vegan" is about whoever is open on the screen. In "book a king for Ann Lee, note: vegan" it belongs to the booking.
  if (implied && joints(t, 0, to).length) return null
  const front = new Talk(t.raw(0, to), t)
  front.typed = { text: t.text.slice(t.words[to - 1]!.to).replace(/^[\s:]+/, ''), taken: false }
  const r = attempt(front, ways(front), names, implied)
  if (!front.typed.taken) return null
  t.textFrom = to
  return r
}
/** Reads a part of the words, with less and less certain names. */
function attempt(t: Talk, all: readonly Way[], names: Talk['names'] = 'strict', implied: Talk['implied'] = false): Reply | null {
  const written = dictated(t, names, implied)
  if (written) return written
  const now = t.next({})
  now.names = names
  now.implied = implied
  /** The parts of the sentence between these places, each read on its own. */
  const between = (way: Way, ...places: number[]): Reply | null => {
    const read = places.slice(1).map((end, i) => (places[i]! < end ? parts(now, way.rules, places[i]!, end) : null))
    const r = read.every(p => p !== null) ? answer(now, read.flat()) : null
    return r?.steps && way.wish ? { ...r, unsure: true } : r
  }
  for (const way of all) {
    const r = between(way, way.from, way.end)
    if (r?.steps || !way.reason) {
      if (r) return r
      continue
    }
    const { at, news } = way.reason
    const short = news ? between(way, way.from, at, way.end) : between(way, way.from, at)
    if (short && (!r || short.steps)) return short
    if (r) return r
  }
  return null
}

/** Whoever cleans is in a room, so "no towels" is about that one, unless another one is open on the screen. */
function whereTheyAre({ look, by, context }: Asked): Context {
  const room = by.role === 'cleaner' && !context.room ? look.rooms.find(r => r.cleanerId === by.id && r.clean === 'cleaning') : undefined
  return room ? { ...context, room: room.id } : context
}
/** Everything but the examples. Mistakes in here are not hidden, so that the tests see them. */
export function read(text: string, by: Asked): Reply {
  const { asked: before, ...context }: Kept = whereTheyAre(by)
  const asked = { ...by, context, effort: by.effort ?? { done: 0 } }
  if (text.length > MOST_LETTERS) return say('That is very long. Say it in one or two sentences, please.', { lost: true })
  const t = new Talk(text, asked)
  if (!t.words.length) return say('Say what should be done, or ask about the hotel. For example like this.', { examples: [] })
  try {
    const all = ways(t)
    // The same words are looked at from several sides. They are read only once.
    const known = new Map<string, Reply | null>()
    const again: Again = {
      part: (from, end) => again.text(t.raw(from, end)),
      text: (words, open) => {
        const key = JSON.stringify([words, open])
        if (!known.has(key)) {
          const other = new Talk(words, open ? { ...asked, context: open } : asked)
          known.set(key, attempt(other, ways(other), 'strict', open && 'open'))
        }
        return known.get(key) ?? null
      },
      orders: words => {
        const other = new Talk(words, asked)
        for (const way of ways(other)) {
          const all = parts(other, way.rules, way.from, way.end)
          if (all) return all.map(p => ({ words: other.raw(p.from, p.end), slots: p.can[0]!.fit.caught.map(c => c.slot) })).reverse()
        }
        return [{ words, slots: [] }]
      },
    }
    const turn = turned(t)
    const told = turn && again.text(turn)
    if (told && !told.lost) return told
    const reply = guess(dictated(t) ? null : dictated(t, 'strict', 'open')) ?? attempt(t, all) ?? bareBooking(t) ?? (hasOddName(t) ? attempt(t, all, 'loose') : null)
    const same = reply && sameName(t, again)
    if (same) return same
    if (reply && !reply.lost && !reply.draft) return reply
    const inside = goesOnInside(t, again) ?? reply
    if (inside) return inside
    // "And tomorrow?", "and who leaves?" An order that begins like this may have lost its first half, so somebody says yes first.
    const next = goesOn(t)
    if (next) {
      const rest = t.raw(next, t.words.length)
      return follow(t, next, before, again) ?? remember(guess(read(rest, asked)), rest)
    }
    const direct = indirect(t) ?? askedAbout(t)
    if (direct) return read(direct, asked)
    for (const wanted of allowed(t)) {
      const could = again.text(wanted)
      if (could && !could.lost) return could.steps?.length ? { ...could, unsure: true, say: `Yes, that is possible. ${could.say}`.trim() } : could
    }
    const did = reported(t)
    const order = did ? guess(again.text(did)) : null
    if (order && !order.lost) return order
    // "Check out", while Elena's booking is open, or "check out, Elena". The answer names her, and somebody says yes first.
    const meant = guess(attempt(t, all, 'strict', 'open') ?? (did ? again.text(did, t.context) : null))
    if (meant && !meant.lost) return meant
    const named = guess(beside(t, again))
    if (named) return named
    // "Cancle Callum" is a slip of the finger, not a guest called Cancle Callum.
    const typo = misspelt(t, again)
    if (typo) return typo
    // "Put flowers in 109": nobody is called Flowers. A note is better than an answer that leads nowhere.
    const orNote = (r: Reply) => (r.lost && !r.choose && worthANote(t)) || r
    const unknown = attempt(t, all, 'strangers')
    if (unknown) return orNote(unknown)
    // "Check out": without a name the answer is a question back. One that says something would have been found before.
    const nameless = guess(attempt(t, all, 'strict', 'nobody'))
    return nameless && (nameless.lost || nameless.choose || nameless.steps?.length) ? orNote(nameless) : (nearlyBooking(t) ?? doubt(t, WORK, again))
  } catch (e) {
    if (e instanceof Instead) return e.reply
    if (e instanceof TooMuch) return say('That is too much at once for me. Say it in shorter parts, please.', { lost: true })
    throw e
  }
}

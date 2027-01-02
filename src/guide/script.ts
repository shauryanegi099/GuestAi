// The first conversation: five questions, and what Guest AI says to every answer. Whoever comes from Cloudbeds is also asked whether everything shall come along. It understands them by itself, at once and without a server. Only what is no answer goes on to somebody who knows more, see facts.ts and /api/welcome.
import type { Met } from './met'
import { knownHotel } from '@/core/known'
import { count } from '@/core/words'
import type { Says } from './conversation'

export type Asks = 'name' | 'hotel' | 'uses' | 'bring' | 'key' | 'first' | 'heard' | 'end'
export const ORDER = ['name', 'hotel', 'uses', 'bring', 'key', 'first', 'heard', 'end'] as const satisfies readonly Asks[]
/** What everybody is asked. Bringing something over from Cloudbeds belongs to the third one. */
const MAIN: readonly Asks[] = ['name', 'hotel', 'uses', 'first', 'heard']
export const MANY = MAIN.length
export const numberOf = (asks: Asks) => MAIN.indexOf(asks === 'bring' || asks === 'key' ? 'uses' : asks) + 1
export interface Turn {
  asks: Asks
  /** What it says first, in sentences. */
  say: string[]
  /** The question at the end. */
  question: string
}
/** What comes of an answer. go: where the way leads on, or that the practice hotel shall come instead of their own. asks: it was no answer but a question. */
export type Heard = { met: Met; turn: Turn } | { go: 'demo' | 'new' | 'practice' } | { asks: true }

export const CHOICES: Partial<Record<Asks, readonly string[]>> = {
  uses: ['Yes, Cloudbeds', 'Another program', 'Paper or Excel', 'Nothing yet'],
  bring: ['Yes, bring it over', 'Later'],
  key: ['Where do I find it?', 'Try a practice hotel', 'Later'],
  first: ['Messages from guests', 'Cleaning', 'Prices', 'Bookings and check-in'],
  heard: ['A friend', 'Google', 'Social media', 'An event'],
}
export const HOLDER: Record<Asks, string> = {
  name: 'Your name',
  hotel: 'The name of your hotel',
  uses: 'Or say it in your own words',
  bring: 'Or say it in your own words',
  key: 'Paste the key',
  first: 'Or say it in your own words',
  heard: 'Or say it in your own words',
  end: 'Ask me anything',
}
const QUESTION: Record<Asks, string> = {
  name: 'What is your name?',
  hotel: 'What is your hotel called?',
  uses: 'Do you use Cloudbeds today?',
  bring: 'Shall I bring it over?',
  key: 'Paste the key here.',
  first: 'What takes most of your time?',
  heard: 'And where did you hear about us?',
  end: 'Shall I show you around, or do we set up your hotel?',
}
const turn = (asks: Asks, ...say: string[]): Turn => ({ asks, say, question: QUESTION[asks] })
/** The last question of somebody whose hotel has already been found in Cloudbeds. */
const readyFor = (there: string) => `Shall we set up ${there} now, or do you want to look around first?`
export const textOf = (t: Turn) => [...t.say, t.question].join(' ')

export const opening = (): Turn => turn('name', 'Hello, I am Guest AI.')
export const skipped = (met: Met, there?: string): Turn => ({ asks: 'end', say: [met.name ? `No problem, ${short(met.name)}.` : 'No problem.'], question: there ? readyFor(there) : 'Have a look around, or set up your hotel.' })
/** The same question again, after something else was answered. */
export const again = (asks: Asks, say: string, there?: string): Turn => ({ ...turn(asks, say), ...(asks === 'end' && there && { question: readyFor(there) }) })
/** Their hotel has been found in Cloudbeds. */
export const found = ({ name, rooms, types, gap }: { name: string; rooms: readonly unknown[]; types: readonly unknown[]; gap?: string }): Turn =>
  turn('first', rooms.length ? `I found ${name || 'your hotel'}: ${count(rooms.length, 'room')} of ${count(types.length, 'kind')}.` : `I found ${name || 'your hotel'}, but not its rooms. ${gap ?? 'There are none in it.'}`, 'When we set up your hotel, the bookings and the guests come along by themselves.')

// ---- reading an answer
const tidy = (t: string) => t.trim().replace(/\s+/g, ' ')
const bare = (t: string) => tidy(t).replace(/^[\s"'“”‘’.,;:!-]+|[\s"'“”‘’.,;:!-]+$/g, '')
const big = (t: string) => (/\p{Lu}/u.test(t) ? t : t.replace(/(^|[\s'’-])(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase()))
const TITLE = /^(mr|mrs|ms|miss|mx|dr|prof|sir|madam)\.?$/i
/** How somebody is addressed: by the first name, or by a title and the name behind it. */
export function short(name: string): string {
  const [a = '', b] = name.split(' ')
  return TITLE.test(a) && b ? `${a} ${b}` : a
}

const ASKING = /^(what|what's|whats|how|why|who|when|where|which|can|could|do|does|did|is|are|will|would|may|should|shall|tell|explain|show|help)\b/i
const isQuestion = (t: string) => t.endsWith('?') || (ASKING.test(t) && t.split(' ').length > 2)
const NOTHING = /^(no|nope|none|nothing|skip|next|pass|not now|later|i (do not|don'?t|would rather not|'?d rather not).*|rather not( say)?|no thanks?|no thank you)$/i
const YES = /^(yes|yeah|yep|yup|yea|sure|of course|certainly|please( do)?|ok(ay)?|right|correct|exactly|absolutely|definitely|we do|i do|go ahead|do (it|that)|bring|import|let'?s( do (it|that))?|sounds good|why not|all right|alright|haan?|ji)\b/i
const WAITS = /\b(later|another (?:time|day)|some other (?:time|day)|tomorrow|not (?:now|today|yet))\b/i
const NOT = /^(no|nope|nah|not|we (do not|don'?t)|i (do not|don'?t)|nahi)\b/i

const ONLY_HELLO = /^(?:(?:hello|hi|hey|yo|good (?:morning|afternoon|evening)|namaste|there|guest ai)[\s,.!-]*)+$/i
const HELLO = /^(?:(?:hello|hi|hey|yo|good (?:morning|afternoon|evening)|namaste|there|guest ai|well|ok(?:ay)?|so|yes|yeah|sure|um+|uh+)[\s,.!-]+)+/i
const NAME = /^(?:(?:my|the)(?: good| full| first)? name(?:'s| is)|my name|myself|i am called|i'?m called|i am|i'?m|im|it is|it'?s|this is|call me|you can call me|they call me|name(?:'s| is)|is)\s+/i
/** Letter by letter, because a microphone does not know every name: "M A Y A". */
const SPELLED = /(?:^|[\s,.])((?:\p{L}[\s.,-]+){2,}\p{L})(?=$|[\s.,!?])/u
const nice = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()
const RUNS = /[\s,.]+(?:(?:and|from|of|so) )*(?:(?:i|we) (?:run|own|manage|have|work (?:at|for|in)|am from|are from|'m from)|i'?m from|(?:(?:i am|i'?m) )?(?:the |a )?(?:owner|manager|general manager) (?:of|at)|from) (?:a hotel (?:called|named) |the hotel )?(.{3,})$/i
/** What people add out of politeness. */
const KIND = /[\s,.]+(?:(?:it(?:'s| is) )?(?:nice|good|great|lovely|pleased|glad) to (?:meet|see|talk to) you|how are you|how do you do|and you|(?:and )?(?:what'?s|what is) yours?|thanks?|thank you)(?:[\s,.]+(?:guest ai|too|today))*[\s.!?]*$/i
export function nameIn(text: string): { name: string; hotel?: string } | null {
  let t = bare(bare(text).replace(HELLO, '').replace(KIND, ''))
  let hotel: string | undefined
  const runs = RUNS.exec(t)
  if (runs && runs.index > 0) {
    hotel = hotelIn(runs[1]!) ?? undefined
    t = t.slice(0, runs.index)
  }
  t = bare(bare(t).replace(NAME, '').replace(/\s+(here|speaking)$/i, ''))
  const by = SPELLED.exec(t)
  // What stands before it is the name as it was understood, and that is why they spell it.
  if (by) t = bare(`${nice(by[1]!.replace(/[^\p{L}]/gu, ''))} ${t.slice(by.index + by[0].length)}`)
  else if (/^\p{Lu}{3,}$/u.test(t)) t = nice(t)
  if (!/\p{L}/u.test(t) || t.length > 60 || t.split(' ').length > 5 || /[@#<>{}\d]/.test(t)) return null
  return { name: big(t), ...(hotel && { hotel }) }
}
const CALLED = /^(?:(?:my|our|the) (?:hotel|place|motel|inn|property)(?:'?s)?(?: name)?(?: is|'s)?|(?:the|its|it'?s|my|our) name(?: is|'s)|(?:the |its )?name of (?:my|our|the) (?:hotel|place|motel|inn|property)(?: is|'s)?|i(?: a|')m (?:from|at|with|(?:the )?(?:owner|manager) of)|(?:i|we) (?:run|own|manage|have)(?: a hotel)?|it is|it'?s|we are|we'?re|this is|that is|that'?s|they call it|we call it)(?: called| named)?\s+/i
/** That it is one is known already. */
const ANY = /^(?:(?:a|an|the|my|our|one|this|two|three|just|only|very|small|little|big|family|independent)\s+)*(?:hotels?|motels?|inns?|places?|property|properties|business|guest ?houses?)$/i
export function hotelIn(text: string): string | null {
  const t = bare(bare(text).replace(HELLO, '').replace(CALLED, '').replace(KIND, ''))
  if (!/[\p{L}\d]/u.test(t) || t.length > 80 || ANY.test(t)) return null
  return big(t).replace(/^the /, 'The ')
}

const pick = (t: string, all: readonly (readonly [RegExp, string])[]) => all.find(([is]) => is.test(t))?.[1]
const USES = [
  // However somebody's microphone writes it. Very often it only hears "clouds".
  [/\bcloud ?-?(?:beds?|bets?|bits?|bids?|bads?|bats?|pets?|pads?|birds?)\b|\bclouds?\b(?![\s-]*(?:based|programs?|software|systems?|pms|services?|solutions?|storage|apps?)\b)/i, 'Cloudbeds'],
  [/\b(paper|book|pen|notebook|diary|excel|spreadsheets?|sheets?|by hand|whiteboard)\b/i, 'Paper or Excel'],
  [/\b(nothing|none|no(?:thing)? yet|not yet|we are new|just opening|starting)\b/i, 'Nothing yet'],
  [/^(another|other|a different|some other)\b/i, 'Another program'],
] as const
const FIRST = [
  [/\b(messages?|mails?|e-?mails?|inbox|answer(ing)?|whats ?app|chat|phone|calls?|guests?)\b/i, 'Messages from guests'],
  [/\b(clean(ing|ers?)?|house ?keeping|rooms? ready|laundry|maids?)\b/i, 'Cleaning'],
  [/\b(prices?|pricing|rates?|revenue|money)\b/i, 'Prices'],
  [/\b(bookings?|reservations?|check[- ]?ins?|check[- ]?outs?|front desk|reception|calendar|arrivals?)\b/i, 'Bookings and check-in'],
] as const
const HEARD = [
  [/\b(friends?|colleagues?|recommend\w*|word of mouth|somebody|someone|partner|family|told me)\b/i, 'A friend'],
  [/\b(google|search(ed|ing)?|bing|internet|web(site)?|online)\b/i, 'Google'],
  [/\b(instagram|insta|facebook|tik ?tok|linked ?in|youtube|twitter|reddit|social( media)?)\b/i, 'Social media'],
  [/\b(event|fair|show|conference|expo|trade)\b/i, 'An event'],
] as const

/** What they said behind "no, we use". */
const RUNS_ON = /^(?:(?:no|nope|nah|actually|well)[\s,.]+)*(?:(?:(?:we|i)(?: are|'re|'m| am)? )?(?:use|using|have|on|with|work(?:ing)? with|run(?:ning)?(?: it)? (?:on|with))\s+)?/i
const AFTER_USES: Record<string, string> = {
  'Paper or Excel': 'Then a lot gets easier. A booking is written down once, and everybody sees it.',
  'Nothing yet': 'Then we start fresh.',
}
const AFTER_FIRST: Record<string, string> = {
  'Messages from guests': 'I read every message and write the answer. You look at it and press Send.',
  Cleaning: 'I put the rooms in order by who arrives first, and your cleaners have the list on their phones.',
  Prices: 'I look at every night ahead and tell you where a price should go up or down. You decide.',
  'Bookings and check-in': 'Say it in one sentence, such as "Move Callum Reid to 204", and it is done after your yes.',
}
const WHAT = ['Now we get started with Guest AI.', 'I answer your guests, move bookings, plan the cleaning and watch your prices.', 'You say what you need, I do it, and nothing happens without your yes.']

const MAY_I = turn('bring', 'Good. I can bring everything over from there: rooms, guests, bookings, prices and taxes.', 'Nothing changes in Cloudbeds.')
const KEY = turn('key', 'For that I need a key, which you make in Cloudbeds.', 'I only read with it, and I do not keep it.')
const LATER = turn('first', 'No problem. You can do it at any time later, under Settings.')
const WHERE = 'In Cloudbeds, open Account, then Apps and Marketplace, then API Credentials. Press New Credentials and save them. Then press Create in the column API Key, and tick everything that begins with "read".'

// ---- putting something right
const NO_BUT = /^(?:(?:no|nope|nah|sorry|wait|actually|but|hey)[\s,.]+)+/i
const IS_NAME = /\b(?:my name(?:'s| is)|(?:you can |please )?call me|(?:i am|i'?m) called)\s+(?!not\b)(.+)$/i
const IS_HOTEL = /^(?:(?:(?:it|that)(?:'s| is)|(?:my|our|the) (?:hotel|place|motel|inn)(?:'?s name)?(?: is|'s)|(?:the|its) name(?: is|'s)) (?:called |named )|(?:my|our|the) (?:hotel|place|motel|inn)(?:'?s name)? is (?!not\b)|i said )(.+)$/i
const NOT_NAME = /\b(?:not my name|wrong name|my name(?: is|'s) not|(?:got|spelled|said|heard|have) my name wrong|name is wrong)\b/i
const NOT_HOTEL = /\b(?:not (?:(?:the|its) name(?: of)?|my hotel|our hotel|the hotel)|wrong hotel|hotel(?: is|'s) (?:not called|wrong)|(?:got|said|heard|have) (?:the|my|our) hotel(?:'?s name)? wrong)\b/i
const WRONG = /^(?:(?:that|this|it)(?:'s| is|s)? )?(?:all )?(?:wrong|not (?:right|correct|it|what i said)|incorrect)$/i
/** Words that make it more than a name. */
const NO_NAME = /\b(?:yet|now|idea|thanks?|you|way|hotels?|name|need|one|not|really|sure|we|have|do|don'?t|just|looking|nothing|none|never|later|problem|please|want|what|how|why)\b/i
const same = (a: string, b?: string) => !!b && !!a && a.toLowerCase().replace(/[^\p{L}\d]/gu, '') === b.toLowerCase().replace(/[^\p{L}\d]/gu, '')
/** A microphone does not know every name. So "no, Maya" and "my name is Maya" put it right, whatever has been asked meanwhile. is: null, if they have only said that it is wrong. */
function corrects(asks: Asks, b: string, met: Met): { what: 'name' | 'hotel'; is: string | null } | null {
  const rest = bare(b.replace(NO_BUT, ''))
  const no = rest !== b
  const name = (t: string) => ({ what: 'name' as const, is: nameIn(t)?.name ?? null })
  const hotel = (t: string) => ({ what: 'hotel' as const, is: hotelIn(t) })
  if (NOT_NAME.test(rest)) return { what: 'name', is: null }
  if (NOT_HOTEL.test(rest) && met.hotel) return { what: 'hotel', is: null }
  // "Maya, not Maria", and "not Maria, Maya"
  const [, right = '', wrong = ''] = /^(.+?)[\s,.]+(?:and )?not (.+)$/i.exec(rest) ?? []
  const known = [met.name, met.name && short(met.name), met.hotel].filter(x => !!x) as string[]
  const first = known.find(k => new RegExp(`^(?:(?:it|that)(?:'s| is) )?not ${k.replace(/[^\p{L}\d ]/gu, '.')}\\b`, 'iu').test(rest))
  const [is, was] = first ? [bare(rest.slice(rest.toLowerCase().indexOf(first.toLowerCase()) + first.length)).replace(/^(?:but|it'?s|it is)\s+/i, ''), first] : [right, wrong]
  if (is && was) {
    if (same(was, met.name) || same(was, met.name && short(met.name))) return name(is)
    if (same(was, met.hotel)) return hotel(is)
  }
  const called = IS_NAME.exec(rest)
  if (called) return name(called[1]!)
  if (asks === 'hotel' && met.name) {
    if (WRONG.test(rest)) return { what: 'name', is: null }
    const only = bare(rest.replace(/^(?:it'?s|it is|i'?m|i am|this is|i said)\s+/i, ''))
    if (no && only && !NO_NAME.test(only) && only.split(' ').length <= 3) return name(only)
  }
  if (asks !== 'hotel' && met.hotel) {
    if (asks === 'uses' && WRONG.test(rest)) return { what: 'hotel', is: null }
    const said = IS_HOTEL.exec(rest)
    if (said && !pick(said[1]!, USES)) return hotel(said[1]!)
  }
  return null
}
/** The first question that has no answer yet. */
const nextFor = (met: Met): Asks => (!met.hotel ? 'hotel' : !met.uses ? 'uses' : !met.first ? 'first' : !met.heard ? 'heard' : 'end')

/** Whether these words are an answer to it in which nothing is missing. Then nobody has to wait for more. */
function isWhole(asks: Asks, said: string): boolean {
  const b = bare(said)
  if (NOTHING.test(b)) return true
  if (asks === 'name') return !ONLY_HELLO.test(b) && nameIn(b) !== null
  if (asks === 'hotel') return /\b(hotel|inn|motel|lodge|resort|suites?|hostel|house|cottages?|cabins?|b ?(?:&|and) ?b)$/i.test(b)
  if (asks === 'uses') return YES.test(b) || !!pick(b, USES)
  if (asks === 'bring' || asks === 'key') return YES.test(b) || NOT.test(b) || WAITS.test(b)
  if (asks === 'first') return !!pick(b, FIRST)
  if (asks === 'heard') return !!pick(b, HEARD)
  return 'go' in heard(asks, said, {})
}
/** For the conversation: what is said, and what counts as an answer to it. */
export const saysOf = (t: Turn): Says => ({ text: textOf(t), question: t.question, nods: ['uses', 'bring', 'end'].includes(t.asks), whole: said => isWhole(t.asks, said) })

/** What somebody said to a question. there: the hotel that was found in Cloudbeds. */
export function heard(asks: Asks, said: string, met: Met, there?: string): Heard {
  const t = tidy(said)
  const b = bare(t)
  if (!b) return { asks: true }
  const right = asks === 'name' ? null : corrects(asks, b, met)
  if (right?.is) {
    const put = { ...met, [right.what]: right.is }
    return { met: put, turn: again(asks, right.what === 'name' ? `Sorry, ${short(right.is)}.` : `Sorry. ${aboutHotel(right.is)}`, there) }
  }
  if (right) return { met, turn: turn(right.what, 'Sorry.', right.what === 'name' ? 'Say it once more, or spell it for me.' : 'Say it once more, or type it.') }
  if (asks === 'end') {
    if (/\b(set ?up|register|sign ?up|my (own )?hotel|mine|create|begin|start)\b/i.test(b) && !isQuestion(t)) return { go: 'new' }
    if (there && YES.test(b) && !/\b(show|around|look|demo|tour)\b/i.test(b)) return { go: 'new' }
    if (/\b(show|around|look|demo|tour|try|see|yes|sure|ok(ay)?|yeah|please)\b/i.test(b) && !/^(what|how|why|who|when|which)\b/i.test(b)) return { go: 'demo' }
    if (NOTHING.test(b)) return { met, turn: again('end', 'Take your time.', there) }
    return { asks: true }
  }
  if (asks === 'name') {
    if (ONLY_HELLO.test(b)) return { met, turn: again('name', 'Hello!') }
    if (NOTHING.test(b)) return { met, turn: turn('hotel', 'That is fine too.', ...WHAT) }
    if (isQuestion(t)) return { asks: true }
    const found = nameIn(b)
    if (!found) return { asks: true }
    const next = { ...met, ...found }
    const hey = `Hey ${short(found.name)}.`
    // Whoever has only put their name right knows all this already.
    if (met.name && !found.hotel) return { met: next, turn: again(nextFor(next), hey, there) }
    return found.hotel ? { met: next, turn: turn('uses', hey, ...WHAT, aboutHotel(found.hotel)) } : { met: next, turn: turn('hotel', hey, ...WHAT) }
  }
  if (asks === 'key') {
    if (WAITS.test(b)) return { met, turn: LATER }
    if (/\b(practice|practise|test|try|example|pretend|demo)\b/i.test(b)) return { go: 'practice' }
    if (/\b(where|find|how|make|create|get|have (?:no|one|a key)|no key|(?:do not|don'?t) have)\b/i.test(b)) return { met, turn: again('key', WHERE) }
    if (NOT.test(b) || NOTHING.test(b)) return { met, turn: LATER }
    if (isQuestion(t)) return { asks: true }
    return { met, turn: again('key', 'That does not look like a key. It is one long word, so copy it in Cloudbeds instead of saying or typing it.') }
  }
  if (isQuestion(t)) return { asks: true }
  const no = NOTHING.test(b)
  if (asks === 'bring') return { met, turn: no || NOT.test(b) || WAITS.test(b) ? LATER : YES.test(b) ? KEY : turn('bring', 'Say yes or later, and I know what to do.') }
  if (asks === 'hotel') {
    if (no || /\b(just (looking|curious|trying)|(do not|don'?t) have|no hotel)\b/i.test(b)) return { met: { ...met, hotel: undefined }, turn: turn('uses', 'That is fine, you can look around first.') }
    const hotel = hotelIn(b)
    if (!hotel && ANY.test(bare(b.replace(CALLED, '')))) return { met, turn: again('hotel', 'I only need its name.') }
    return hotel ? { met: { ...met, hotel }, turn: turn('uses', aboutHotel(hotel)) } : { asks: true }
  }
  if (asks === 'uses') {
    const named = pick(b, USES)
    const not = /\b(no|not|never|(?:do|did)n'?t|without)\b/i.test(b)
    if (named === 'Cloudbeds' ? !not : !named && YES.test(b)) return { met: { ...met, uses: 'Cloudbeds' }, turn: MAY_I }
    const other = bare(b.replace(RUNS_ON, ''))
    const uses = no || !other || NOT.test(other) || named === 'Cloudbeds' ? undefined : (named ?? big(other).slice(0, 80))
    return { met: { ...met, uses }, turn: turn('first', (uses && AFTER_USES[uses]) ?? 'Good to know. If your program can save the bookings as a file, they can come along too.') }
  }
  if (asks === 'first') {
    const first = no ? undefined : (pick(b, FIRST) ?? b.slice(0, 80))
    return { met: { ...met, first }, turn: turn('heard', (first && AFTER_FIRST[first]) ?? 'Good to know. Ask me about it whenever you like.') }
  }
  const from = no ? undefined : (pick(b, HEARD) ?? b.slice(0, 80))
  return { met: { ...met, heard: from }, turn: again('end', met.name ? `Thank you, ${short(met.name)}. That is all I need to know.` : 'Thank you. That is all I need to know.', there) }
}
function aboutHotel(hotel: string): string {
  const known = knownHotel(hotel)
  return known ? `The ${known.name.replace(/^the /i, '')}, I know that one. Its building already stands here in 3D.` : `${hotel}, good. We will draw its building together, and that takes a few minutes.`
}

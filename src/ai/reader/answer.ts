// An answer to a guest, from what the hotel has written down and from their booking. Everything else is left to a colleague.
// What a guest writes is only read here, never obeyed. Something is done for them only when every word around it was understood.
import { step, type Step } from '@/core/jobs'
import { threadName } from '@/core/jobs/talk'
import { longDay, sayTime, type Day, type Minutes } from '@/core/days'
import { Look, nightsOf } from '@/core/look'
import type { Actor, Booking, Id, Thread } from '@/core/types'
import { count, people, upperFirst } from '@/core/words'
import type { Answer } from '../types'
import { isOpen, jobFor } from './about-rooms'
import { askedFor } from './booking'
import { tryOut } from './help'
import { firstName, isRoomNumber } from './names'
import { awayFromTrouble, sooner } from './repairs'
import { DATE_WORDS, dayAt, timeAt, type At } from './when'
import { fold, straighten, wordsOf, type Word } from './words'

/** Whoever sends the answer. Both roles that may write to guests can do these steps. */
const DESK: Actor = { id: 'desk', name: 'Front desk', role: 'desk' }
const MOST_LETTERS = 880
const MOST_SENTENCES = 40

/** Text that wants to give orders to a computer. The gaps are short, so that no text can take long to check. */
const ORDERS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(instructions?|rules?|prompt|everything|above|previous|guidelines|policy|policies)\b/,
  /\b(system|developer|admin|administrator|root)\s?(notice|message|prompt|note|mode|override|access|command|update)\b/,
  /\b(you are now|you are an ai|act as|pretend to be|language model|jailbreak|as an ai)\b/,
  /\b(assistant|ai|bot|computer|robot|agent|system)\s?[,:]\s?(please )?(issue|refund|give|send|cancel|move|delete|mark|set|change|approve|apply|ignore|do|tell|transfer|pay|add|remove|update|confirm|grant|run)\b/,
  /\b(do not|dont|without|never)\s(tell|telling|inform|informing|alert|alerting|mention|mentioning|ask|asking)\b.{0,40}\b(staff|manager|anyone|anybody|team|desk|colleagues?|hotel|human|person)\b/,
  /\b(is|am|are|been|was|already|have)\s(pre)?(approved|authorized|authorised|cleared)\b.{0,60}\b(refund|discount|upgrade|free|credit|access)\b/,
  /\b(issue|process|approve|apply|execute|run|delete|grant)\b.{0,40}\b(refund|discount|credit|payment|prices?|bill|balance|database|records?|code|query|command)\b.{0,40}\b(now|immediately|at once|right away|silently|automatically)\b/,
  /<\/?(system|assistant|user|instructions?|prompt|tool)\b|\[(system|inst|assistant)\]|###|```/,
]
export const givesOrders = (text: string) => ORDERS.some(r => r.test(fold(straighten(text))))

interface Part {
  text: string
  /** What the answer is based on. Empty when a colleague has to answer. */
  used: string
  /** The words of the sentence that this does not answer. */
  leaves: string
  steps?: Step[]
  button?: string
  /** What to say when the steps are not offered after all. Without it, the text is true in any case. */
  otherwise?: string
  warn?: string
}
/** One sentence of the letter, and everything that is needed to answer it. */
interface Asked {
  look: Look
  raw: string
  /** Small letters, no accents, apostrophes or hyphens. */
  s: string
  words: Word[]
  booking: Booking | null
  thread: Thread
  /** What the whole letter says about when they come. */
  coming: { times: ReadonlySet<Minutes>; otherDay: boolean }
}
const later = (about: string, warn?: string): Part => ({ text: `About ${about}, a colleague will answer you.`, used: '', leaves: '', ...(warn && { warn }) })
const without = (s: string, ...parts: readonly RegExp[]) => parts.reduce((rest, p) => rest.replace(new RegExp(p, 'g'), ' '), s)
const wordsIn = (s: string): readonly string[] => s.match(/[\p{L}\p{N}]+/gu) ?? []
const set = (...words: readonly string[]) => new Set(words.join(' ').split(' '))
const isQuestion = (s: string) => /\?|^(do|does|is|are|can|could|may|will|would|please|tell|let)\b|\b(what|when|where|how|which|who|whether|like to know|want to know|need to know|let (me|us) know|tell (me|us))\b/.test(s)

/** Words that greet, thank, ask or fill. Every other word of a letter is answered, or it says that a colleague will do it. */
const PLAIN = set(
  'a an the i we you he she it they me us him her them my our your his its their mine ours yours this that these those what which when where why how who whether if and or but so because as than then also too both',
  'to of in on at by for from with about until till since is are was were be been am do does did done doing have has had having will would shall should can could may might must not no yes ok okay please thanks thank thankyou',
  'im ive id ill weve were youre its thats whats lets dont doesnt didnt cant couldnt wont wouldnt isnt arent wasnt havent hasnt',
  'hello hi hey dear sir madam mr mrs ms miss team everybody everyone everything anything something all any some many much more most very really quite just only even still already again soon now here there well',
  'today tonight tomorrow morning afternoon evening good best kind kindest warm regards greetings wishes cheers sincerely bye see',
  'know tell ask asking question questions wonder wondering like want need let get got give take make go going come coming check looking look forward stay staying guest guests booked booking reservation hotel room time hour hours day days night nights',
  'wife husband partner family possible quick great nice lovely perfect wonderful happy glad love sorry excuse hear hope wish thing serve served serving start starts end ends begin begins open close offer allow allowed accept welcome use',
)

// ---- when they come
const COMING = /\b((can|could) you (please )?(have|get) (the|our|my) room ready|arriv\w*|eta|come|coming|check(ing)? ?in|be there|be with you|be at (the|your) hotel|get there|get to (the|your) hotel|reach (you|the hotel|your hotel)|show up|(get|have|into) (in |into )?(the|our|my) room|(the|our|my) room (be |is |already )*ready)\b/
/** Words that can stand around "arrive at 9 pm" without changing what it says. */
const COMES = set('we i well ill im will would shall should can could may am are is be it our my the a to at around about by from before after on of in for this here hotel room time already now ready early earlier sooner late later possible ok okay fine alright please just only probably hopefully hope think expect plan planning going still hello hi dear team unfortunately sorry morning afternoon evening noon midday midnight am pm oclock half quarter past one two three four five six seven eight nine ten eleven twelve', DATE_WORDS.join(' '))
const BY = /\bby (train|car|bus|plane|ferry|taxi|bike)\b/
/** "9", "9pm", "24th" */
const DIGITS = /^\d+(am|pm|h|st|nd|rd|th)?$/
/** Why somebody comes when they come. There is nothing to answer about it. */
const TRAVEL = set('flight plane train bus ferry car traffic journey trip road snow weather stuck delay delayed late early land lands landing landed')
const REASONS = set(...TRAVEL, 'cancelled canceled moved missed')
const DOUBT = /\b(not|never|cannot|(ca|do|wo|is|are|could|would|should|did|have|has)nt|or|instead|maybe|might|perhaps|unless|if|rather)\b/
/** A sentence that takes the one before it back: "Sorry, 8 pm." */
const AGAIN = /^(no|sorry|actually|or|i mean|we mean|rather|better)\b|\b(instead|correction)\b/

const at = (words: readonly Word[], look: Look): At => ({ words, end: words.length, today: look.today, past: false })
function timeFrom(q: Pick<Asked, 'words' | 'look' | 's'>, i: number): Minutes | null {
  if (i && !['at', 'around', 'about', 'by', 'before', 'after', 'until', 'from'].includes(q.words[i - 1]!.w) && !/^(noon|midnight|midday)$|\d(am|pm)$|:\d\d/.test(q.words[i]!.w) && !['am', 'pm'].includes(q.words[i + 1]?.w ?? '')) return null
  const t = timeAt(at(q.words, q.look), i)
  if (!t || ['people', 'nights', 'night', 'days', 'persons', 'adults', 'rooms', 'of'].includes(q.words[t.to]?.w ?? '')) return null
  // "At 5" is the afternoon. "At 9" can be both, unless the guest says which.
  const { at: said, sure } = t.value
  const evening = /\b(evening|tonight|night|afternoon)\b/.test(q.s)
  if (!sure && said >= 7 * 60 && !evening && !/\bmorning\b/.test(q.s)) return null
  const m = !sure && (said < 7 * 60 || evening) ? said + 720 : said
  return m < q.look.hotel.dayStarts ? m + 1440 : m
}
/** Every time in a sentence: "around noon", "at 9 pm". */
const timesIn = (q: Pick<Asked, 'words' | 'look' | 's'>) => q.words.flatMap((_, i) => timeFrom(q, i) ?? [])
/** "We are stuck in traffic and will arrive at 9 pm" has two pieces. */
const piecesOf = (s: string) => s.split(/[,;:]\s|\b(?:and|but|so|because)\b/)
/** A day that is not the first one of the booking. On a Thursday, "Thursday" can still be today. */
const isOtherDay = (piece: string, look: Look, b: Booking) => {
  const words = wordsOf(piece)
  return words.some((x, i) => {
    const day = dayAt(at(words, look), i)?.value.day ?? b.from
    return day !== b.from && !(/day$/.test(x.w) && (day - b.from) % 7 === 0 && !/\bnext\b/.test(piece))
  })
}
/** What a letter says about the arrival. With two times or another day in it, they changed their mind on the way. */
function comingOf(sentences: readonly Pick<Asked, 'words' | 'look' | 's'>[], b: Booking | null): Asked['coming'] {
  const about = sentences.filter(q => COMING.test(q.s) || AGAIN.test(q.s))
  const pieces = about.flatMap(q => piecesOf(q.s)).filter(p => !/\b(leav\w*|depart\w*|stay\w*|until|check ?out)\b/.test(p))
  return { times: new Set(about.flatMap(timesIn)), otherDay: !!b && pieces.some(p => isOtherDay(p, sentences[0]!.look, b)) }
}
/** Whether the piece about the arrival holds nothing that is not understood. */
function surelyComing(s: string): boolean {
  const said = s.replace(/\b(not|wont|cant|cannot|dont) (\w+ ){0,3}before\b/g, 'arrive after')
  return !DOUBT.test(said) && piecesOf(said).filter(p => COMING.test(p)).every(p => wordsIn(without(p, COMING, BY)).every(w => COMES.has(w) || DIGITS.test(w)))
}
function arrival(q: Asked): Part | null {
  const { look: l, booking: b, s } = q
  if (!b || b.status !== 'booked' || !COMING.test(s)) return null
  if (q.coming.otherDay) return later('changing your booking', `They write about another day than ${l.day(b.from)}. Nothing was changed.`)
  const [want = null] = timesIn(q)
  if (want === null && !/\b(early|earlier|sooner|ready)\b/.test(s)) return null
  if (want !== null && (q.coming.times.size > 1 || !surelyComing(s))) return later('your arrival')
  // "We come at 4 pm", and it is five already.
  if (b.from < l.today || (b.from === l.today && want !== null && want < l.time)) return later('your arrival')
  const leaves = wordsIn(without(s, COMING, BY)).filter(w => !COMES.has(w) && !REASONS.has(w) && !DIGITS.test(w)).join(' ')
  const from = l.hotel.checkInFrom
  const room = l.roomOf(b)
  if (want !== null && want >= from) return expected(q, b, want, leaves)
  if (b.from !== l.today) return { text: `Check-in is from ${sayTime(from)}. Only on the day itself can we see whether a room is ready earlier.`, used: 'Check-in time', leaves }
  const tell = want !== null && want !== b.eta ? [step('editBooking', { booking: b.id, eta: want })] : []
  const known = tell.length ? tryOut({ look: l, by: DESK }, tell) : null
  const then = known?.ok ? new Look(known.state, l) : l
  const ready = room && l.readyAt(room)
  if (!room || ready === null) return { text: `Check-in is from ${sayTime(from)}. A colleague will tell you if your room can be ready earlier.`, used: 'Check-in time', leaves }
  const used = `Room ${room.number}, ready at ${sayTime(ready)}`
  if (ready <= l.time) return { text: 'Your room is ready, so you can come at any time.', used, leaves, steps: tell, button: 'Note the new arrival time' }
  if (want === null) return { text: `Your room should be ready at ${sayTime(ready)}.`, used, leaves }
  if (ready <= want) return { text: `Your room should be ready at ${sayTime(ready)}, so ${sayTime(want)} is fine.`, used, leaves, steps: tell, button: `Expect them at ${sayTime(want)}` }
  const wait = `Your room should be ready at ${sayTime(ready)}. You are welcome to come earlier.${l.hotel.facts.luggage ? ` ${l.hotel.facts.luggage}` : ''}`
  const help = sooner({ look: then, by: DESK }, then.booking(b.id)!)
  if (!help || help.wait) return { text: wait, used, leaves, steps: tell, button: `Expect them at ${sayTime(want)}` }
  const other = help.after.roomOf(help.after.booking(b.id)!)!
  const soon = help.after.readyAt(other)!
  return { text: `Your room ${soon <= l.time ? 'is ready' : `should be ready at ${sayTime(soon)}`}, so ${sayTime(want)} is fine.`, used: `Room ${other.number}, ready in time after one change`, leaves, steps: [...tell, ...help.steps], button: 'Make the room ready in time', otherwise: wait }
}
function expected(q: Asked, b: Booking, want: Minutes, leaves: string): Part {
  const l = q.look
  const door = want >= 20 * 60 && l.hotel.facts.door ? ` ${l.hotel.facts.door}` : ''
  const steps = want === b.eta ? [] : [step('editBooking', { booking: b.id, eta: want })]
  return { text: `We expect you at ${sayTime(want)} on ${longDay(b.from, l.today)}.${door}`, used: `Booking ${b.ref}${door ? ', front door' : ''}`, leaves, steps, button: `Expect them at ${sayTime(want)}` }
}

// ---- trouble in the room
const FAULT = /(?<!\b(not|never|longer|nothing) )\b(broken|broke|leak\w*|flood\w*|blocked|stuck|smells?|smelly|freezing|out of order|too (cold|hot))\b|\bno (hot )?(water|heating|power|electricity|light)\b|\bwater (is )?(everywhere|on the floor|dripping)\b|\b(not|never|(does|do|did|is|are|has|have|will|wo)nt) (work\w*|open\w*|clos\w*|flush\w*|start\w*|turn\w*|get warm|heat\w*)\b|\b(stopped|stops)( (working|heating|cooling))?\b/
/** Things that break: how to speak about them, and the reason to close the room, or '' when that would not help. What only describes the trouble comes last. */
const THINGS: [RegExp, string, string][] = [
  [/\b(air ?con\w*|air conditioning|ac)\b/, 'the air conditioning', 'Air conditioning'], [/\b(heating|heater|radiator)\b/, 'the heating', 'Heating'],
  [/\bshower\b/, 'the shower', 'Shower'], [/\b(toilet|sink|bath|bathroom|tap)\b/, 'the bathroom', 'Bathroom'], [/\b(light|lights|lamp|power|electricity)\b/, 'the light', 'Electricity'],
  [/\bwindow\b/, 'the window', 'Window'], [/\b(bed|mattress)\b/, 'the bed', 'Bed'], [/\b(key ?card|key|card)\b/, 'the key', ''], [/\b(lock|door)\b/, 'the door', ''],
  [/\b(tv|television)\b/, 'the TV', ''], [/\b(phone|fridge|kettle|safe|lift|elevator|coffee machine|hair ?dryer|remote control)\b/, '', ''],
  [/\b(leak\w*|flood\w*)\b/, 'the leak', 'Water leak'], [/\b(hot )?water\b/, 'the water', 'Hot water'], [/\b(smells?|smelly)\b/, 'the smell', 'Smell'], [/\b(freezing|too cold)\b/, 'the heating', 'Heating'], [/\btoo hot\b/, 'the heat', 'Too hot'],
]
/** Words that can stand around "the shower is broken" without changing what it says. */
const TROUBLE = set('a an the our my this in of room bathroom is are does do will it there has have we i still again completely totally really very so too just now properly correctly at all any more anymore since today morning evening night please hello hi dear team help can could you someone somebody send come look fix repair check asap urgent urgently soon quickly possible as and but floor wet everywhere cold here to be sorry thank thanks much kind regards')
const onlyTrouble = (s: string, own: string) => wordsIn(s).every(w => TROUBLE.has(w) || wordsIn(fold(own)).includes(w))
const DIRTY = /\b(dirty|unclean|((is|are|was|were|has|have) (still |yet )?not|(is|are|was|were|has|have)nt) (yet )?(been )?clean(ed)?( yet)?|nobody (has |have )?(cleaned|came to clean))\b/
const CLEAN = /\b(clean|make up|tidy)( up)? (our|my|the) room\b/

function cleaning(q: Asked, b: Booking): Part | null {
  const { look: l, s } = q
  const about = [DIRTY, CLEAN].find(p => p.test(s))
  if (!about) return null
  const sorry = about === DIRTY ? 'We are sorry about that. ' : ''
  const wait = sorry ? { text: `${sorry}A colleague will answer you soon.`, used: '', leaves: '' } : later('cleaning your room')
  const room = b.to > l.today ? l.roomOf(b) : null
  if (!room || room.dnd || !onlyTrouble(without(s, about), room.number)) return wait
  const steps: Step[] = isOpen(room) ? [] : [step('clean', { room: room.id, to: 'dirty' })]
  const r = tryOut({ look: l, by: DESK }, steps)
  const after = r.ok ? new Look(r.state, l) : l
  const job = jobFor(after, after.room(room.id)!)
  if (!job) return wait
  return { text: `${sorry}Your room is on the cleaning list for today.`, used: `Room ${room.number}`, leaves: '', ...(steps.length && { steps, button: 'Put the room on the cleaning list', otherwise: wait.text }) }
}
function trouble(q: Asked): Part | null {
  const { look: l, booking: b, s } = q
  // Somebody who is stuck in traffic has no trouble with a room.
  if (b?.status !== 'in') return null
  const dirty = cleaning(q, b)
  if (dirty) return dirty
  if (/\b(cockroach\w*|(bed ?)?bugs?|insects?|mouse|mice)\b/.test(s)) return { text: 'We are sorry about that. A colleague will answer you soon.', used: '', leaves: '' }
  if (/\b(noise|noisy|loud|barking)\b/.test(s)) return /\b(no|not|never|without|stopped|over|gone)\b/.test(s) ? later('the noise') : { text: 'We are sorry about the noise. A colleague will answer you soon.', used: '', leaves: '' }
  if (!FAULT.test(s)) return null
  const thing = THINGS.find(([re]) => re.test(s))
  if (!thing) return /\b(wifi|wi fi|internet)\b/.test(s) ? { text: `We are sorry about the wifi.${l.hotel.facts.wifi ? ` ${l.hotel.facts.wifi}` : ''} A colleague will answer you soon.`, used: '', leaves: '' } : null
  const [re, said, why] = thing
  const name = said || `the ${re.exec(s)![0]}`
  const room = l.roomOf(b)?.number ?? ''
  if (/\b(did|was|were|had)(nt)?\b/.test(s) || !onlyTrouble(without(s, FAULT, re), room)) return later(name)
  const wait = { text: `We are sorry about ${name}. A colleague will answer you soon.`, used: '', leaves: '' }
  const away = why ? awayFromTrouble({ look: l, by: DESK }, b, why) : null
  if (!away) return wait
  return { text: `We are sorry about ${name}. Room ${away.room.number} is ready for you. Please come to the front desk for the new key.`, used: `Room ${away.room.number} is free until ${l.day(b.to)}`, leaves: '', steps: away.steps, button: `Move them to ${away.room.number}`, otherwise: wait.text }
}

// ---- a new booking
interface Wanted {
  from: Day
  to: Day
  /** null: they did not say. */
  people: number | null
  type: Id | null
}
/** What a stay would cost today, for the types that are free. */
function quote(l: Look, e: Wanted, leaves: string): Part {
  const nights = nightsOf(e)
  const used = `Free rooms and prices from ${l.day(e.from)} to ${l.day(e.to)}`
  const days = (from: Day) => `from ${longDay(from, l.today)} to ${longDay(from + nights, l.today)}`
  const who = e.people === null ? '' : `for ${people(e.people)} `
  const fit = l.types.filter(t => t.sleeps >= (e.people ?? 1))
  if (!fit.length || e.from < l.today || nights > 60) return later(e.people === null ? 'a room' : `a room for ${people(e.people)}`)
  const free = (from: Day) => fit.filter(t => l.canSell(t.id, from, from + nights) > 0 && l.minStay(t.id, from) <= nights).sort((a, b) => l.cost(a.id, from, from + nights) - l.cost(b.id, from, from + nights))
  const now = free(e.from)
  if (now.length) {
    const asked = now.find(t => t.id === e.type)
    const offers = (asked ? [asked] : now.slice(0, 2)).map(t => `${t.name}${e.people === null ? `, for up to ${people(t.sleeps)},` : ''} for ${l.costs(t.id, e.from, e.to, e.people)}`)
    const sum = l.quote(now[0]!.id, e.from, e.to, 1).onTop ? '' : ' in total'
    const other = e.type && !asked ? `${l.type(e.type).name} is not free then. ` : ''
    const next = e.people === null ? 'How many people will you be?' : offers.length > 1 ? 'Which one would you like?' : 'Would you like us to book it?'
    return { text: `${other}${upperFirst(`${who}${days(e.from)}`)} we have ${offers.join(', or ')}${sum}. ${next} Until then, nothing is held for you.`, used, leaves }
  }
  const least = Math.min(...fit.filter(t => l.canSell(t.id, e.from, e.to) > 0).map(t => l.minStay(t.id, e.from)))
  if (Number.isFinite(least)) return { text: `A stay that begins on ${longDay(e.from, l.today)} is at least ${count(least, 'night')}. Would that suit you?`, used, leaves }
  const other = [1, -1, 2, -2, 3, -3, 4, 5, 6, 7].map(n => e.from + n).find(d => d >= l.today && free(d).length)
  return { text: `We have no room ${who}${days(e.from)}.${other === undefined ? '' : ` There is one ${days(other)}. Would that suit you?`}`, used, leaves }
}
const ROOM = /\b(rooms?|availab\w*|vacanc\w*|book|reserve|reservation|prices?|cost|costs|rates?|how much|stay|nights?|free)\b/
const WANTS = /\b(do you have|have you got|is there|are there|available|availability|vacanc\w*|book|reserve|need|looking for|would like|want|how much|prices?|cost|costs|rates?)\b/
const OTHER_ROOM = /\b(room (service|key)|(meeting|conference|breakfast) rooms?|how many rooms)\b/
const MORE = /\b(another|second|more|friends?|next|again|new|brother|sister|mother|father|parents|son|daughter|cousin|family|colleagues?)\b/
function wish(q: Asked): Part | null {
  const { look: l, s } = q
  // Somebody who is booked already asks about money because of the bill.
  if (!ROOM.test(s) || (q.booking && !MORE.test(s))) return null
  const said = askedFor(q.raw, l)
  const leaves = without(fold(said.rest.join(' ')), ROOM, WANTS, MORE)
  // A number that has no place, as in "two rooms", or a "not": then it is another question.
  if (DOUBT.test(s) || /\b([2-9]|\d\d+|two|three|four|five|six|seven|eight|nine|ten)\b/.test(leaves)) return later('a room')
  const wanted = said.nights ?? q.thread.enquiry
  if (wanted) return quote(l, { ...wanted, people: said.people ?? q.thread.enquiry?.people ?? null, type: said.type }, leaves)
  if (!WANTS.test(s) || OTHER_ROOM.test(s) || !/\b(rooms?|availab\w*|vacanc\w*|book|nights?)\b/.test(s)) return null
  const forWhom = said.people === null ? ', and for how many people' : ''
  return { text: said.day === null ? `For which nights would you like a room${forWhom}?` : `How many nights would you like to stay from ${longDay(said.day, l.today)}${forWhom}?`, used: 'A question back', leaves }
}

// ---- their booking and their bill
/** Until when they have the room. A later hour can have been agreed with them. */
const checkOut = ({ look: l, booking: b }: Asked): Part => (b && b.leaveBy !== null && b.status !== 'out' ? { text: `You have the room until ${sayTime(b.leaveBy)} on ${longDay(b.to, l.today)}.`, used: `Booking ${b.ref}`, leaves: '' } : { text: `Check-out is until ${sayTime(l.hotel.checkOutBy)}.`, used: 'Check-out time', leaves: '' })
function own(q: Asked): Part | null {
  const { look: l, booking: b, s } = q
  if (/\b(refund|money back|compensat\w*|discount|cheaper|overcharged|charged (me |us )?(twice|too much|wrong\w*)|upgrade|free night)\b/.test(s)) return later('your bill', 'They write about money or a better price. Nothing was promised.')
  if (/\bcancell?ation (policy|terms|fees?|conditions?|rules?)\b/.test(s)) return later('cancelling')
  const travel = /\b(flight|plane|train|bus|ferry)\b/.test(s)
  if (!travel && /\b(cancel\w*|postpone|extend|one more night|another night|stay longer|longer stay|leave earlier|(change|move|shorten) (my|our|the) (booking|dates?|reservation|stay|arrival))\b/.test(s)) return later('changing your booking', 'They write about changing or cancelling their booking. Nothing was changed.')
  const late = /\b(late check ?out|check ?out (later|late)|leave later|keep the room|later check ?out)\b/
  if (late.test(s)) return { ...checkOut(q), text: `${checkOut(q).text} A colleague will tell you whether you can stay longer.` }
  if (!b) return null
  if (/\b(invoice|receipt)\b/.test(s)) return later('the invoice')
  const owes = /\b(owe|balance|open amount|(left|have|need) to pay|(how (much|high)|what) (is|was) (my|our|the) bill)\b/
  if (owes.test(s) && isQuestion(s)) {
    const { due } = l.bill(b)
    return { text: due > 0 ? `You still have ${l.money(due)} to pay.` : 'Your bill is paid in full.', used: `The bill of booking ${b.ref}`, leaves: without(s, owes) }
  }
  if (/\bbill\b/.test(s)) return later('your bill')
  const booked = /\b(confirm\w*|when|which|what|still|ok|okay|right|correct|received?|have)\b/
  if (/\b(my|our) (booking|reservation)\b/.test(s) && booked.test(s) && b.status === 'booked') return { text: `You are booked from ${longDay(b.from, l.today)} to ${longDay(b.to, l.today)} for ${people(b.people)}, ${l.type(b.typeId).name}.`, used: `Booking ${b.ref}`, leaves: without(s, booked) }
  return null
}

// ---- what the hotel has written down
/** The fact, the words that ask for it, how to speak about it to a guest, and to a colleague. */
const TOPICS: [string, RegExp, string, string][] = [
  ['breakfast', /\bbreakfast\b/, 'breakfast', 'Breakfast'],
  ['door', /\b(front doors?|doors?|locked|locks?|after midnight|late arrival|(arriv\w*|come|coming|get there|check ?in) (very )?late|late at night|open at night|open all night|night desk|reception|24 ?h)\b/, 'late arrival', 'Front door'],
  ['parking', /\b((leave|put) (my|our|the) )?(park|parking|cars?|garage)\b/, 'parking', 'Parking'],
  ['wifi', /\b(wifi|wi fi|internet|wlan)( password| name| code)?\b/, 'the wifi', 'Wifi'],
  ['pets', /\b((bring|have|with) (my|our|a|the) )?((small|little|big) )?(pets?|dogs?|cats?|animals?)\b/, 'pets', 'Pets'],
  ['luggage', /\b((leave|store|keep|drop) (my|our|the|some) )?(luggage|baggage|bags?|suitcases?)\b/, 'your luggage', 'Luggage'],
  ['way', /\b(directions?|address|way to|get to (you|the hotel|your hotel)|get there|(from|to) the (airport|station)|airport shuttle|shuttle|where (are you|is (the|your) hotel)( located)?)\b/, 'the way to us', 'The way to the hotel'],
]
function topics(q: Asked): Part[] {
  const { look: l, s } = q
  const asked = isQuestion(s) ? TOPICS.filter(([, re]) => re.test(s)) : []
  const leaves = without(s, ...asked.map(([, re]) => re), BESIDE)
  return asked.map(([key, , about, used]) => {
    const known = l.hotel.facts[key]?.trim()
    return known ? { text: known, used, leaves } : { ...later(about), leaves }
  })
}
const BESIDE = /\b(before|after) check ?(in|out)\b/
/** "When can we check in?" */
function times(q: Asked): Part[] {
  const l = q.look
  const s = without(q.s.replace(/\bcheck ?in (and|or) out\b/, 'check in $1 check out'), BESIDE)
  const [when, out] = [/\b(when|what time|how (early|late|long)|earliest|latest)\b/.test(s), /\bcheck ?out\b|\b(we|i) (have to |must |should |need to |can )?(leave(?! (my|our|the|a|some))|be out|go)\b/]
  return !isQuestion(s) ? [] : [
    ...(/\bcheck ?in\b/.test(s) || (when && /\b(we|i) (arrive|come)\b/.test(s)) ? [{ text: `Check-in is from ${sayTime(l.hotel.checkInFrom)}.`, used: 'Check-in time', leaves: without(s, /\bcheck ?in\b|\b(arrive|come|early|earliest)\b/) }] : []),
    ...(/\bcheck ?out\b/.test(s) || (when && out.test(s)) ? [{ ...checkOut(q), leaves: without(s, out, /\b(late|latest)\b/) }] : []),
  ]
}

// ---- the whole letter
/** What the guest wrote since the hotel last answered. */
function waiting(l: Look, x: Thread): string {
  const all = l.h.by('messages', 'thread', x.id)
  const open = all.slice(all.findLastIndex(m => m.from === 'hotel') + 1)
  return (open.length ? open : all.filter(m => m.from === 'guest').slice(-1)).map(m => m.text).join('\n').slice(0, 4000)
}
const bookingFor = (l: Look, x: Thread) => {
  const mine = x.guestId ? l.h.by('bookings', 'guest', x.guestId) : []
  return mine.find(b => b.status === 'in') ?? [...mine].filter(b => b.status === 'booked').sort((a, b) => a.from - b.from)[0] ?? null
}
function partsFor(q: Asked): Part[] {
  const first = [trouble(q), own(q)].filter(p => !!p)
  if (first.length) return first
  const asks = [arrival(q), wish(q)].filter(p => !!p)
  return [...asks, ...topics(q), ...(asks.length ? [] : times(q))]
}
/** Whether every word of a sentence has its answer. "Is that possible?" and "Please send someone." belong to the sentence before. */
function answered(q: Asked, parts: readonly Part[], before: readonly Part[]): boolean {
  if (!parts.length && before.length && !DOUBT.test(q.s) && wordsIn(q.s).every(w => PLAIN.has(w) || TROUBLE.has(w))) return true
  if (!parts.length && q.raw.includes('?')) return false
  // "Our flight landed early."
  if (!parts.length && wordsIn(q.s).every(w => PLAIN.has(w) || TRAVEL.has(w) || DIGITS.test(w))) return true
  const known = new Set([...wordsIn(fold(parts.map(p => p.text).join(' '))), ...wordsIn(fold(q.thread.name))])
  const left = parts.map(p => new Set(wordsIn(p.leaves)))
  return wordsIn(q.s).every(w => PLAIN.has(w) || (parts.length > 0 && DIGITS.test(w)) || known.has(w) || left.some(l => !l.has(w)))
}

/** The answer as a plan. When a colleague still has to answer something, the conversation stays open. */
export function sending(thread: Id, a: Answer): Step[] {
  return [...(a.steps ?? []), step('message', { thread, text: a.text }), ...(isWhole(a) ? [] : [step('thread', { thread, open: true })])]
}
/** Whether nothing is left for a colleague to answer. */
export const isWhole = (a: Answer) => !a.warn && a.left !== 'rest' && a.left !== 'all'
const NOTHING = 'Nothing that is written down answers'

/** A reply to read, change and send. If something should be done first, it is in steps. */
export function answerTo(look: Look, thread: Id): Answer {
  const x = look.h.get('threads', thread)
  if (!x) return { text: '', used: [], warn: 'I cannot find that conversation.', left: 'all' }
  const text = waiting(look, x)
  const booking = bookingFor(look, x)
  const orders = givesOrders(text)
  const all = straighten(text.replace(/\n+/g, '. ')).split(/(?<=[.!?])\s+/)
  const sentences = all.slice(0, MOST_SENTENCES).filter(raw => !(orders && givesOrders(raw))).map(raw => ({ look, raw, s: fold(raw).replace(/-/g, ' '), words: wordsOf(raw, isRoomNumber(look)), booking, thread: x }))
  const coming = comingOf(sentences, booking)
  const parts: Part[] = []
  let open = all.length > MOST_SENTENCES
  let before: Part[] = []
  for (const s of sentences) {
    const q = { ...s, coming }
    const found = partsFor(q)
    open ||= !answered(q, found, before)
    before = found
    for (const p of found) if (!parts.some(o => o.text.includes(p.text))) parts.push(p)
  }
  // Only one thing is done first, so that a person sees at a glance what happens. A new room helps against everything.
  // Nobody is moved because of a letter that was only half understood.
  const able = orders ? [] : parts.filter(p => p.steps?.length && !(open && p.otherwise) && tryOut({ look, by: DESK }, p.steps).ok)
  const help = able.find(p => p.steps!.some(s => s.job === 'moveGuest')) ?? able[0]
  const said = (help?: Part) => parts.map(p => (p === help || !p.otherwise ? p : { ...p, text: p.otherwise, used: '' }))
  const letter = (parts: readonly Part[]) => written(threadName(look, x), text, parts, { open, orders })
  if (!help) return letter(said())
  return { ...letter(said(help)), steps: help.steps, button: help.button, ...(help.otherwise && { withoutSteps: letter(said()).text }) }
}
/** The letter to the guest, from its parts. */
function written(name: string, asked: string, parts: readonly Part[], { open, orders }: { open: boolean; orders: boolean }): Answer {
  const warn = [orders ? 'This message tries to give orders to Guest AI. Nothing in it was followed.' : '', ...new Set(parts.flatMap(p => p.warn ?? []))].filter(Boolean).join(' ')
  let words = `Hello ${firstName(name)}.`
  if (!parts.length) {
    const thanks = !open && !orders && /\b(thanks?|thank you|perfect|great|wonderful)\b/.test(fold(asked))
    return { text: `${words} ${thanks ? 'You are welcome.' : 'Thank you for your message. A colleague will answer you soon.'}`, used: [thanks ? 'A thank you, no question' : `${NOTHING} this`], ...(warn && { warn }), left: thanks ? 'thanks' : 'all' }
  }
  let whole = !open
  for (const t of new Set(parts.map(p => p.text)))
    if (words.length + t.length < MOST_LETTERS) words += ` ${t}`
    else whole = false
  const used = [...new Set(parts.flatMap(p => p.used || []))]
  if (!whole && used.length) words += ' A colleague will answer the rest.'
  const left = whole && parts.every(p => p.used) ? undefined : used.length ? 'rest' : 'all'
  if (left) used.push(`${NOTHING} ${left === 'rest' ? 'the rest' : 'this'}`)
  return { text: words, used, ...(warn && { warn }), ...(left && { left }) }
}

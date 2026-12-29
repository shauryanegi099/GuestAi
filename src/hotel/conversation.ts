// The conversation with Guest AI, without any screen: what a sentence does at once, what waits for a yes, and what became of it.
//
//   typed or spoken ──► the reader ──► an answer, or a plan
//                          └─ not understood ──► Claude, if it is connected
//   a plan ──► done at once, if every rule of the hotel allows it ──► can be undone
//          └─► shown first, worked out again whenever the hotel changes ──► yes or no
import { buttonFor } from '@/ai/button'
import type { Attached } from '@/ai/list'
import type { Choice, Context, Reply, Show } from '@/ai/types'
import type { Step } from '@/core/jobs'
import type { Look } from '@/core/look'
import { sentences } from '@/core/run'
import type { Actor, Entry, Id } from '@/core/types'
import { count, plain } from '@/core/words'
import type { askClaude, Heard, Progress } from './ask'
import type { SavedTurn } from './chats'
import { removed, steady, type HotelStore } from './store'
import { stageFor, stageOf, type Stage } from './scene'

export interface Plan {
  steps: Step[]
  /** Or an entry of the record that is taken back. */
  undo?: Id
  /** What would happen, one sentence for each step. A second line says why somebody should look twice. The server gets exactly this to compare. */
  says: string[]
  button: string
  /** Not what the person read before, because the hotel changed in the meantime. */
  changed: boolean
  /** Why it does not work any more, or empty. */
  error: string
  /** The server has said these words when this browser knew this version of the hotel. They count until it knows a newer one. */
  told?: number
}
/** One sentence of the person, and what became of it. */
export interface Exchange {
  id: number
  asked: string
  /** What was attached to it. */
  file?: Attached | undefined
  /** When it was asked, or when it began to wait for a yes. */
  at: number
  /** line: waits for the one before it. thinking: Claude works on it. plan: waits for a yes. no: left alone. */
  state: 'line' | 'thinking' | 'answer' | 'plan' | 'done' | 'no' | 'failed' | 'stopped'
  reply: Reply | null
  progress: (Progress & { since: number }) | null
  plan: Plan | null
  /** What was done, one sentence for each step. */
  did: string[]
  /** The server has it, and this is where it stands in the record. */
  saved: boolean
  entries: Id[]
  /** Why it did not work. Nothing was changed then. */
  error: string
  /** The person has it, or had it, on the screen. */
  seen: boolean
  /** Claude had a hand in it, so nothing of it happens without a yes. */
  careful: boolean
  /** What was on the screen when it was asked. Read once more, "her" has to mean the same guest. */
  from: Context
  /** The answer is exactly what the reader in this browser says to the sentence, so it can be read again when the hotel has changed. */
  fresh: boolean
  /** The line of the answer that was opened last. When the answer comes back, the cursor is on it. */
  line: number | null
}
export interface TalkNow {
  /** Oldest first. */
  list: readonly Exchange[]
  /** The one on the screen. */
  open: number | null
  /** The nights that the page shows. */
  nights: Context['nights']
}
/** What a line above the box would do. The first one is what Enter does. */
export interface Hint {
  key: string
  /** open: shows something. now: does it at once. asks: shows first what would happen. answer: only says something. */
  kind: 'open' | 'now' | 'asks' | 'answer' | 'ask'
  text: string
  sub: string
  show?: Show
  /** What the hotel shows meanwhile. */
  stage?: Stage
}
export type Read = (text: string, x: { look: Look; by: Actor; context: Context; entries: readonly Entry[]; file?: Attached }) => Reply
export interface Parts {
  store: HotelStore
  read: Read
  /** Left out in tests that are not about it. */
  claude?: typeof askClaude
}

/** So many letters can be said at once. */
export const LONGEST = 8000
/** What a file without a word beside it means. */
const BOOK_THEM = 'Book the guests in this list'
/** While somebody types, nothing longer than this is read. */
const TYPED = 200
/** So many exchanges are kept on the screen. What was done stands in the record. */
export const KEPT = 60
const NO_FILE = 'The file itself is not kept with the chat. Attach it once more.'

// ---- short answers to a question
//
// Somebody types while Guest AI has asked something. Is that the answer, or something new? In this order:
//   1. A stop word alone always stops, and a yes alone agrees.
//   2. Then what was asked for decides: a text takes the whole sentence as it was typed, an amount, a day or a choice takes what fits.
//   3. Only what cannot be the answer is something new.
// means() decides it once. ask() does what it says and hints() shows it, so the line in the box promises exactly what Enter does.

const YES = 'yes|yep|yeah|yup|sure|ok|okay|alright|all right|do it|do that|do this|do so|go ahead|go|confirm|confirmed|please do|send it|send|sounds good|agreed|perfect|that is right|correct|of course|absolutely'
/** Only about something that still waits. What was done stays done. */
const LEAVE = 'never mind|nevermind|leave it|leave that|forget it|forget that|forget about it|better not|rather not|no need|no longer needed|not needed|not now|not yet|nothing|none of (?:them|these|those)'
const NO = `${LEAVE}|no(?! show)|nope|no way|do not (?:${YES})|stop (?:it|that|this)|cancel (?:it|that|this)|wait|hold on|halt`
/** "Stop, wrong room" is no more than the stop: the wrong thing was said or done. */
const WRONG = 'oops|my (?:mistake|bad)|(?:(?:that|it|this) (?:is|was) )?(?:(?:the|a|my) )?(?:mistake|wrong(?: (?:one|room|guest|person|booking|name|day|date|button))?|not (?:right|correct|what i (?:meant|wanted|said)))|(?:not that|the other) (?:one|room|guest|person|booking)'
const only = (words: string) => new RegExp(`^(?:(?:${words})(?: |$))+$`)
const [ALL_YES, ALL_LEAVE, ALL_NO] = [only(YES), only(LEAVE), only(`${NO}|${WRONG}|do not|stop|cancel`)]
const BOTH = only(`${YES}|${NO}|${WRONG}|do not|stop|cancel`)
/** "No that is too late", without a mark. What begins with stop or cancel is an order when it goes on for longer. */
const NO_AND = new RegExp(`^(?:(?!nothing)(?:${NO}) |(?:stop|cancel|do not)(?: [^ ]+){1,3}$)`)
/** "Yes, please do it!" and "yes do it" are the same. */
const short = (text: string) =>
  plain(text)
    .replace(/[’`]/g, "'")
    .replace(/\bdon'?t\b/g, 'do not')
    .replace(/\b(that|it)'s\b/g, '$1 is')
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\bno +(?:thanks|thank you)(?: a lot| (?:very|so) much)?\b/g, 'no need')
    .replace(/\b(?:please|thanks a lot|many thanks|thank you (?:very|so) much|thanks|thank you|then|now that|just|sorry|actually|a moment|a second|a minute|guest ai)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
export function yesOrNo(text: string, steps: readonly Step[] = []): 'yes' | 'no' | 'unclear' | null {
  // Nobody needs more words for it.
  if (text.length > 100) return null
  const t = short(text)
  if (ALL_YES.test(t)) return 'yes'
  if (!BOTH.test(t)) return null
  // With "Cancel the booking" on the button, "cancel it" can mean either. "Do not cancel it" cannot.
  if (/\bcancel\b/.test(t) && !/\bdo not\b/.test(t) && steps.some(s => s.job === 'cancel')) return 'unclear'
  // "Ok, wait."
  return ALL_NO.test(t) ? 'no' : 'unclear'
}
/** The word in front of "no, cash" and "yes, in cash", and what stands behind it. An empty rest: there is nothing more. */
interface Front {
  word: 'yes' | 'no'
  rest: string
}
/** Without a mark the whole sentence counts as the rest of a no, because "no breakfast for 118" does not ask for breakfast. */
function inFront(text: string): Front | null {
  const all = yesOrNo(text)
  if (all === 'yes' || all === 'no') return { word: all, rest: '' }
  // "No. 118" is a room.
  if (/^\s*no\.\s*\d/i.test(text)) return null
  const [, first = '', rest = ''] = /^(.+?)(?:[,.;:!?\n]+|\s[-–—]\s)\s*(.+)$/s.exec(text) ?? []
  const word = yesOrNo(first)
  if (rest && (word === 'yes' || word === 'no')) {
    // "No, wait, cash"
    const more = inFront(rest)
    return more?.word === word ? more : { word, rest }
  }
  if (NO_AND.test(short(text))) return { word: 'no', rest: text }
  const [, after] = /^\s*(?:yes|yep|yeah|yup|ok|okay|sure)\s+(.+)$/is.exec(text) ?? []
  return after ? { word: 'yes', rest: after } : null
}
/** All stop words in four that the reader knows. */
const simply = (text: string) => {
  const t = short(text)
  return ALL_LEAVE.test(t) ? 'never mind' : new RegExp(`\\b(?:${WRONG})\\b`).test(t) ? 'oops' : /\bcancel\b/.test(t) ? 'cancel' : 'stop'
}

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const NUMBER = `(?:\\d+|${NUMBERS.join('|')})`
const COUNTED = '(?:nights?|days?|weeks?|persons?|people)'
/** Words around an answer that do not tell one button from another. */
const FILLER = new Set('the one ones in who is with room number i mean it that this booking guest to for on at a an of name named called and he she they them her him we by until till from be will would like want take give make let us say only rather instead pay pays paid now please'.split(' '))
/** Words that measure. They count as they are and are never taken for a part of something else. */
const MEASURE = new RegExp(`^(?:${NUMBERS.slice(1).join('|')}|nights?|days?|weeks?|months?|today|tonight|tomorrow|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)$`)
/**
 * What an answer and a button are compared by. A number is one word with what it counts: "$20", "20%", "2 nights" and "floor 2" are four
 * different things, while "$5.00" is "$5", "two more nights" are "2 nights" and "Mon 28 Dec" is "28 Dec".
 */
function words(text: string): string[] {
  const all = plain(text)
    .replace(/[’`]/g, "'")
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/(\d)[.:]00(?!\d)/g, '$1')
    .replace(/(\d) ?(?:%|per ?cent\b)/g, '$1%')
    .replace(/(\d) ?([ap])\.?m\b/g, '$1$2m')
    .replace(/(\p{Sc}) (?=\d)/gu, '$1')
    .replace(/(\d+(?:\.\d+)?)(\p{Sc})/gu, '$2$1')
    .replace(/\b(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)? (?=\d)/g, '')
    .replace(new RegExp(`\\b(${NUMBER}) (?:more )?(night|day|week|person|people)s?\\b`, 'g'), (_, n: string, of: string) => `${NUMBERS.indexOf(n) + 1 || n}${of.replace('people', 'person')}`)
    .replace(/\bfloor (?=\d)/g, 'floor')
    .match(/(?:\p{Sc}?\d+(?:[.:]\d+)*%?|[\p{L}'])+/gu)
  return (all ?? []).filter(w => !FILLER.has(w))
}
const sameWord = (said: string, shown: string) => shown === said || `${shown}s` === said || (said.length > 2 && /^\p{L}/u.test(said) && shown.startsWith(said))
/** A sum may be typed without its sign. */
const sameSum = (said: string, shown: string) => /^\d/.test(said) && said === shown.replace(/^\p{Sc}/u, '')
/** Buttons that offer a number of something: "5%", "$20.00 off the bill", "1:00 pm", "3 nights", "Two nights from today". */
const OFFERS = new RegExp(`^(?:\\p{Sc}\\d|\\d+(?:%|:|$)|${NUMBER} (?:more )?${COUNTED})`, 'iu')
const PLACES = ['first', 'second', 'third', 'fourth']
/** "1 more night", "2 more nights": then "4" means 4 more nights. */
function withUnit(choose: readonly Choice[], text: string): string {
  const units = choose.map(c => (/^\d+ (\p{L}[\p{L} ]*)$/u.exec(c.text)?.[1] ?? '').replace(/^person$/, 'people'))
  const unit = units.at(-1)
  const [, count] = new RegExp(`^\\s*(?:(?:for|only|just)\\s+)*(${NUMBER})(?:\\s+more)?\\s*$`, 'i').exec(text) ?? []
  return unit && count && units.every(u => u === unit || `${u}s` === unit) ? `${count} ${unit}` : text
}
/** A question of their own, "and 118" that goes on with the last order, or "undo": no amount, no day and no name begins like this. "How about Friday" does. */
const ASKS = /^\W*(?:who|whose|what|when|where|which|why|how|is|are|does|did|and|undo)\b(?! about\b)/i
const one = <T>(all: readonly T[]): T | null => (all.length === 1 ? all[0]! : null)
/** The button with exactly these words on it, or below it. */
function named(choose: readonly Choice[], text: string): Choice | null {
  const said = words(withUnit(choose, text))
  const is = (shown: string) => {
    const all = words(shown)
    return !!said.length && all.length === said.length && all.every((x, i) => x === said[i] || sameSum(said[i]!, x))
  }
  const on = choose.filter(c => is(c.text))
  return one(on.length ? on : choose.filter(c => c.sub?.split(/, | to /).some(is)))
}
/**
 * The button that says the same as what was typed: "Park", "in cash", "121", "the second one". null: none does, or more than one.
 * Names may be shortened. Numbers, days and what they count may not, so "$50" never presses "$96.50", and "today" never "Two nights from today".
 * places: a number alone may be the place in the list.
 */
export function pick(choose: readonly Choice[], text: string, places = true): Choice | null {
  const same = named(choose, text)
  if (same || ASKS.test(text)) return same
  const [, nth, n] = /^\W*(?:the )?(?:(first|second|third|fourth|last)|([1-4])(?:st|nd|rd|th)?)(?: one)?\W*$/i.exec(text) ?? []
  if (nth) return (nth.toLowerCase() === 'last' ? choose.at(-1) : choose[PLACES.indexOf(nth.toLowerCase())]) ?? null
  // "4" can be the fourth of four names. Behind "1 night", "2 nights", "3 nights" and "7 nights" it is a number.
  if (n) return (places && !choose.some(c => OFFERS.test(c.text)) && choose[Number(n) - 1]) || null
  const said = words(text)
  if (!said.length || said.some(w => /^\P{L}/u.test(w) || MEASURE.test(w))) return null
  const has = (shown: (c: Choice) => string) =>
    choose.filter(c => {
      const all = words(shown(c))
      return said.every(w => all.some(x => sameWord(w, x)))
    })
  return one(has(c => c.text)) ?? one(has(c => `${c.text} ${c.sub ?? ''}`))
}
/** The words of a sentence. A date is one of them: "Mon 28 Dec". */
const pieces = (text: string): string[] => text.match(/(?:\p{Lu}\p{Ll}{2} )?\d{1,2} \p{Lu}\p{Ll}{2}(?!\p{L})(?: \d{4})?\S*|\S+/gu) ?? []
/** "Close 109 until" and "until friday", or "leaves by" and "at 2", need one such word and not two. "Raise it by" and "to $130" need both. */
const join = (front: string, text: string) => {
  const [first = '', ...rest] = text.split(' ')
  const [a, b] = [front.split(' ').at(-1)!, first].map(w => w.toLowerCase().replace(/^till$/, 'until').replace(/^at$/, 'by'))
  return [front, ...(a === b && rest.length ? rest : [text])].join(' ')
}
/** The sentences that a short answer completes: "close 109 until Monday" is offered, "friday" is said. */
export function completed(asked: string, choose: readonly Choice[], said: string): string[] {
  const text = withUnit(choose, said)
  const all = choose.map(c => pieces(c.ask))
  const mine = pieces(asked)
  const [first] = all
  const out: string[] = []
  if (first && all.length > 1) {
    const least = Math.min(...all.map(a => a.length))
    let from = 0
    while (from < least && all.every(a => a[from] === first[from])) from++
    let end = 0
    // Only what was said stays behind it. "Two queens" and "three queens" are offered, but nobody has said "queens".
    while (end < least - from && all.every(a => a.at(-1 - end) === mine.at(-1 - end))) end++
    if (from || end) out.push([join(first.slice(0, from).join(' '), text).trim(), ...first.slice(first.length - end)].join(' '))
  }
  out.push(join(asked.replace(/[\s.!?]+$/, ''), text))
  return [...new Set(out)]
}
/** Words around an answer that add nothing: "make it $5", "only until Monday", "let's say 101". */
const AROUND = /^(?:(?:only|just|but|then|make (?:it|that)|let(?:'|’)?s say|let us say|say|it(?:(?:'|’)s| is)|i (?:mean|meant)|rather|better|actually|well|hm+|um+)[,:]?\s+)+/i
/** Orders that set something. Said once more about the same guest or room, only the last one counts. */
const REPLACES: ReadonlySet<string> = new Set<Step['job']>(['moveGuest', 'changeDates', 'clean', 'block'])
/** How much, how many, until when: then a number is itself. In all other lists it can be the place. */
const COUNTS = /\b(?:how|when|nights|time)\b/i
/**
 * It needs nothing in front of it. "Show 118" wants to see something, while "cleaning" can also be what the money is for. "Book Bo Ek
 * tomorrow" and a second name begin a booking of their own, while "Bo Ek, king" goes on with "book a room".
 */
const isOrder = (r: Reply, said: string, was: Reply | null) =>
  !!r.steps?.length || !!r.undo || !!r.text || (!!r.go && /^\W*(?:go|open|show|see)\b/i.test(said)) || (!!was?.draft && !!r.draft && (/^\W*(?:please )?(?:new|another|add|book|reserve)\b/i.test(said) || (!!r.draft.name && !!was.draft.name)))
/** What is asked, and what is known about a new booking until now. */
const question = (r: Reply | null) => JSON.stringify([r?.choose?.map(c => c.text) ?? r?.say])
const soFar = (r: Reply | null) => JSON.stringify([r?.draft, question(r)])
/** It ends with a question back. */
const asks = (r: Reply | null) => !!r && (!!r.choose?.length || /\?$/.test(r.say))
/** What a careful answer becomes: nothing without a yes. "Taking back: ..." is no question, so then the record has to say what it is. */
const asking = (r: Reply, careful: boolean): Reply => (careful && !r.unsure ? { ...r, unsure: true, say: r.undo ? '' : r.say } : r)
/** "Yes, send it now" and "yes, by card" say only what waits already. "Yes, 4 nights" does not, when it waits for 2 nights and 4 people. */
const repeats = (plan: Plan, said: string) => {
  const [all, shown] = [words(said), words([plan.button, ...plan.says].join(' '))]
  return !!all.length && all.every(w => shown.some(x => sameWord(w, x) || sameSum(w, x)))
}

/** Bookings and conversations that an answer is about. They may be from long ago and not in the browser yet. */
function mentioned(r: Reply): Id[] {
  const ids: (Id | null | undefined)[] = [r.show?.booking, r.show?.thread, r.context?.booking, r.context?.thread, ...(r.rows ?? []).flatMap(x => [x.booking, x.thread]), ...(r.papers ?? []).map(p => ('booking' in p ? p.booking : null))]
  for (const s of r.steps ?? []) {
    const a = s.args as Record<string, unknown>
    for (const k of ['booking', 'a', 'b', 'thread'] as const) if (typeof a[k] === 'string' && (k.length > 1 || s.job === 'swapRooms')) ids.push(a[k])
  }
  return [...new Set(ids.filter((x): x is Id => !!x && !x.startsWith('#')))]
}
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])
const UNCLEAR = 'Say "yes" to do it, or "no" to leave it as it is.'
const tooLong = (text: string) => `This is too long to read at once: ${count(text.length, 'letter')}. Send it in parts of up to ${count(LONGEST, 'letter')}.`
const firstLine = (p: Plan) => p.says[0]?.split('\n')[0] ?? ''
const isBusy = (x: Exchange) => x.state === 'thinking' || x.state === 'line'
/** Nobody waits for anything in it any more. */
const isOver = (x: Exchange) => !isBusy(x) && x.state !== 'plan' && (x.state !== 'done' || x.saved)
/** What a sentence says next to a question that is on the screen. */
interface Begin {
  asked: string
  file?: Attached | undefined
  /** What the reader says to it. */
  reply?: Reply
  /** The exchange that goes on with it. */
  id?: number
  careful?: boolean
  /** Something else stays on the screen. */
  aside?: boolean
  /** The reply says nothing that the reader would not say again. */
  fresh?: boolean
}
type Meaning =
  /** unclear: it could be a yes or a no. show: it waits behind something else and comes back first. */
  | { is: 'yes' | 'no' | 'unclear' | 'show'; x: Exchange }
  /** next: what is said behind the stop word. */
  | { is: 'stop'; x: Exchange; next?: Begin }
  /** leaves: a no was said to this first. also: is done before, or answered beside it. heard: a stop word in it counts, so nothing is only opened. */
  | { is: 'say'; next: Begin; leaves?: Exchange; also?: Begin; heard?: boolean }
/** What Claude is told about an earlier exchange. */
export function outcome(x: Exchange): string {
  const r = x.reply
  const rows = (r?.rows ?? []).slice(0, 8).map((w, i) => `${i + 1}. ${w.text}${w.sub ? `, ${w.sub}` : ''}`)
  const choose = (r?.choose ?? []).map(c => c.text)
  const answer = [r?.say ?? '', ...rows, choose.length ? `Offered: ${choose.join(', ')}` : '', r?.papers?.length ? `Papers on the screen: ${r.papers.slice(0, 8).map(p => (p.kind === 'own' ? p.title : p.kind)).join(', ')}` : ''].filter(Boolean).join('\n')
  const plan = x.plan?.says.length ? x.plan.says.join('\n') : answer
  if (x.state === 'done') return `Done:\n${x.did.join('\n') || answer}`
  if (x.state === 'plan') return `Shown, not answered yet:\n${plan}`
  if (x.state === 'no') return `Shown, and they said no:\n${plan}`
  if (x.state === 'failed') return `Not done: ${x.error}`
  if (x.state === 'stopped') return 'They stopped it before there was an answer.'
  return answer
}

export class Conversation {
  readonly state = steady<TalkNow>(() => ({ list: [], open: null, nights: undefined }))
  private context: Context = {}
  private running: { id: number; stop: AbortController } | null = null
  private last = 0
  /** What comes from an earlier chat counts down from here, so that it stands before everything that was said since. */
  private first = 0

  constructor(private readonly parts: Parts) {}
  /** Keeps what waits for a yes true. Call the result to stop. */
  open(): () => void {
    const off = this.parts.store.state.subscribe((now, was) => {
      if (now.look === was.look) return
      const about = removed(was.look.h, now.look.h)
      if (about) this.forget(about)
      this.workOutAgain()
      this.readAgain()
    })
    return () => {
      off()
      if (this.running) this.stop(this.running.id)
    }
  }

  // ---- the list
  private get now() {
    return this.state.getState()
  }
  get(id: number | null): Exchange | undefined {
    return this.now.list.find(x => x.id === id)
  }
  private set(id: number, news: Partial<Exchange>) {
    this.state.setState(({ list, open }) => ({ list: list.map(x => (x.id === id ? { ...x, ...news, ...(open === id && { seen: true }) } : x)) }))
  }
  /** What waits for a yes: the question on the screen, or else the oldest one. */
  get waiting(): Exchange | undefined {
    const all = this.now.list.filter(x => x.state === 'plan')
    return all.find(x => x.id === this.now.open) ?? all[0]
  }
  /** What "stop" means: what is being thought about on the screen, or else the newest one. */
  private get busy(): Exchange | undefined {
    const all = this.now.list.filter(isBusy)
    return all.find(x => x.id === this.now.open) ?? all.at(-1)
  }
  /** Puts one on the screen, or none. Nothing is lost: what waits goes on waiting. */
  show(id: number | null) {
    this.state.setState(({ list }) => ({ open: list.some(x => x.id === id) ? id : null, list: list.map(x => (x.id === id && !x.seen ? { ...x, seen: true } : x)) }))
    this.see(this.get(id)?.reply?.context ?? {})
    this.readAgain()
  }
  /** Begins again with an empty page. What is still on its way to the server stays until it is there. */
  clear() {
    for (const x of this.now.list) this.stop(x.id)
    this.state.setState(({ list }) => ({ list: list.filter(x => x.state === 'done' && !x.saved), open: null }))
    this.context = {}
  }
  /** An earlier chat comes back, in front of what was said here since. Returns it as it stands in the list. Its answers say what was true then, so they are not read again. */
  restore(turns: readonly SavedTurn[]): Exchange[] {
    this.first -= turns.length
    const all = turns.map((t, i): Exchange => ({ id: this.first + i, asked: t.asked, file: t.file ? { name: t.file } : undefined, at: t.at, state: t.state, reply: t.reply, progress: null, plan: null, did: t.did, saved: true, entries: [], error: t.error, seen: true, careful: t.careful, from: {}, fresh: false, line: null }))
    this.state.setState(({ list }) => ({ list: [...all, ...list] }))
    // The newest answers can be about guests from long ago. Without them their lines cannot be opened, and their papers not be printed.
    const { store } = this.parts
    const far = [...new Set(all.toReversed().flatMap(x => (x.reply ? mentioned(x.reply) : [])))].filter(x => !store.look.booking(x) && !store.look.h.get('threads', x))
    for (const x of far.slice(0, 30)) void store.bring(x).catch(() => {})
    return all
  }
  /** Something opens from a line of an answer. */
  follows(id: number, line: number) {
    this.set(id, { line })
  }
  /** What the person is looking at, so that "her" and "it" mean something. */
  see(context: Context) {
    this.context = { ...this.context, ...Object.fromEntries(Object.entries(context).filter(([, v]) => v !== undefined)) }
  }
  /** Which nights the page shows, as long as it shows them. */
  shows(nights: Context['nights']) {
    this.state.setState({ nights })
  }
  /** Personal details were removed. What was said here about these people goes too, also when Claude still thinks about it. */
  private forget(about: (x: unknown) => boolean) {
    const gone = this.now.list.filter(x => (x.state !== 'done' || x.saved) && about([x.asked, x.reply, x.plan, x.did]))
    for (const x of gone) this.stop(x.id)
    this.state.setState(({ list, open }) => ({ list: list.filter(x => !gone.some(y => y.id === x.id)), open: gone.some(x => x.id === open) ? null : open }))
  }

  // ---- asking
  private read(text: string, context = this.context, file?: Attached): Reply {
    const { store } = this.parts
    const { look, entries } = store.state.getState()
    const r = this.parts.read(text, { look, by: store.me, context: { ...context, nights: this.now.nights }, entries, ...(file && { file }) })
    // Nobody has got it yet, and it can be on its way at any moment. So it is stopped without a question.
    return store.unsent(r.undo) ? { ...r, unsure: false, say: '' } : r
  }
  /** file: a list of guests, or a picture of one. Then the sentence says what to do with it. */
  ask(text: string, file?: Attached): void {
    const said = text.trim()
    if (file) return this.begin({ asked: said || BOOK_THEM, file })
    if (!said) return
    const x = this.get(this.now.open)
    // "On floor 2, please": the list stays, and what is said about it changes.
    if (x?.file?.text && x.state === 'plan' && !yesOrNo(said) && this.read(said).lost) {
      // What is said last counts first.
      const asked = x.asked === BOOK_THEM ? said : `${said}\n${x.asked}`
      const reply = this.read(asked, this.context, x.file)
      if (this.claude || (reply.steps && !reply.lost)) return this.begin({ asked, file: x.file, id: x.id })
    }
    const m = this.means(said)
    switch (m.is) {
      case 'yes':
        return this.yes(m.x.id)
      case 'no':
        return this.leave(m.x)
      case 'unclear':
        return this.set(m.x.id, { reply: { ...m.x.reply!, say: UNCLEAR } })
      case 'show':
        return this.show(m.x.id)
      case 'stop':
        this.stop(m.x.id)
        // That it was stopped stays on the screen until there is an answer to the rest.
        this.show(m.x.id)
        return m.next && this.begin(m.next)
      case 'say':
    }
    if (m.leaves) this.leave(m.leaves)
    if (m.also && !m.also.aside) this.begin(m.also)
    this.begin(m.next)
    if (m.also?.aside) this.begin(m.also)
    // Another order instead of an answer. Two questions at once would make "yes" mean two things.
    if (x?.state === 'plan' && this.now.open !== x.id && this.get(this.now.open)?.state === 'plan') this.no(x.id)
  }
  /** What a sentence means now. It only looks, so that a line above the box can say it before anybody presses Enter. See "short answers" above. */
  private means(said: string): Meaning {
    const x = this.get(this.now.open)
    const open = x && (x.state === 'plan' || (x.state === 'answer' && asks(x.reply))) ? x : null
    const front = inFront(said)
    const word = yesOrNo(said, open?.plan?.steps)
    if (open) {
      if (open.plan && (word === 'yes' || (front?.word === 'yes' && repeats(open.plan, front.rest)))) return { is: 'yes', x: open }
      if (word && word !== 'yes') return { is: word === 'unclear' && open.plan ? 'unclear' : 'no', x: open }
      const next = this.answerTo(open, said, front)
      if (next) return { is: 'say', next }
      // "No, Elena"
      if (front?.word === 'no' && front.rest !== said) return { is: 'say', next: { asked: front.rest }, leaves: open, heard: true }
    } else if (word ? word !== 'yes' : front?.word === 'no') {
      const stop = this.stops(said, word ? '' : front!.rest)
      if (stop) return stop
    }
    const { waiting } = this
    // Only what is on the screen can be agreed to.
    return waiting && waiting !== open && yesOrNo(said, waiting.plan?.steps) ? { is: 'show', x: waiting } : { is: 'say', next: { asked: said } }
  }
  /**
   * A stop word while nothing is asked on the screen. It is about the newest thing: what is thought about, what waits for a yes, or what was done
   * a moment ago. What stands behind it is a sentence of its own. null: it is no stop, but an order that begins like one.
   */
  private stops(said: string, rest: string): Meaning | null {
    const { busy, waiting } = this
    const next = rest ? this.read(rest) : null
    const clear = !!next && !next.lost
    // "Cancel Elena" is an order.
    if (rest === said && clear && (next.steps?.length || next.choose?.length || next.rows?.length || next.draft || next.show || next.go)) return null
    const word = simply(rest ? said.slice(0, said.length - rest.length) : said)
    // Every stop word is about a message that still waits to be sent. Otherwise "do not move Elena" and "never mind" take nothing back.
    const [newest] = this.parts.store.state.getState().entries
    const unsent = this.parts.store.unsent(newest?.id)
    const done = rest === said || (word === 'never mind' && !unsent) ? null : this.justDone(unsent ? 'undo' : word)
    const at = (y: { at: number } | null | undefined) => y?.at ?? -Infinity
    if (busy && (busy.id === this.now.open || at(busy) >= Math.max(at(waiting), at(done))))
      return { is: 'stop', x: busy, ...(next && (clear || this.claude) && { next: { asked: rest, reply: next, aside: !clear, careful: !!next.undo } }) }
    if (rest === said) return null
    const also = clear ? { asked: rest, reply: next, aside: !next.steps?.length } : undefined
    // "Stop, undo" says it already, and "no, move her to 110" replaces it.
    if (done && at(done) >= at(waiting) && !next?.undo && next?.say !== done.reply.say && !(done.reply.undo && this.replaces(next, done.entry))) return { is: 'say', next: { asked: said, reply: done.reply }, also, heard: true }
    if (also) return { is: 'say', next: { ...also, aside: false }, heard: true }
    if (rest) return null
    return waiting ? { is: 'show', x: waiting } : { is: 'say', next: { asked: said, reply: this.read(word) }, heard: true }
  }
  /** What this person did last, if that was a moment ago. The reader says how long a moment is, and whether it can be taken back. */
  private justDone(word: string): { at: number; entry: Entry; reply: Reply } | null {
    const { entries } = this.parts.store.state.getState()
    const reply = this.read(word)
    const entry = entries.find(e => (reply.undo ? e.id === reply.undo : reply.show?.screen === 'record' && e.by === this.parts.store.me.name && e.undo !== 'undone'))
    return entry ? { at: entry.at, entry, reply } : null
  }
  /** "No, 102 is clean" after "102 is dirty". A second payment would replace nothing. */
  private replaces(r: Reply | null, was: Entry): boolean {
    const { look } = this.parts.store
    const loose = (text: string) => ` ${plain(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `
    return !!r?.steps?.length && r.steps.every(s => {
      const { booking, room } = s.args as { booking?: Id; room?: Id }
      const b = booking && look.booking(booking)
      const name = b ? look.name(b) : room && look.room(room)?.number
      return REPLACES.has(s.job) && was.jobs.includes(s.job) && !!name && loose(was.lines.join(' ')).includes(loose(name))
    })
  }
  /** The sentence that goes on when this is the answer to what is asked on the screen. null: it cannot be the answer. */
  private answerTo(x: Exchange, said: string, front: Front | null): Begin | null {
    const { id, careful, reply: was } = x
    const choose = was?.choose ?? []
    const on = (asked: string) => ({ asked, id, careful, reply: this.chosen(choose, asked) ?? this.read(asked), fresh: true })
    // "Elena has only paid $193.00." Then the question stays.
    const still = (why: string) => {
      const next = on(x.asked)
      return asks(next.reply) ? { ...next, fresh: false, reply: { ...next.reply, say: `${why} ${next.reply.say}` } } : null
    }
    const button = named(choose, said)
    if (button) return on(button.ask)
    // Something for somebody to read stands behind a colon.
    if (was?.text?.endsWith(':') && x.state === 'answer' && !/^\W*undo(?: (?:it|that|this))?\W*$/i.test(said)) {
      const next = on(`${was.text} ${said}`)
      return next.reply.steps?.length || asks(next.reply) ? next : still(next.reply.say)
    }
    const rest = front?.rest || said
    const all = [...new Set([rest, rest.replace(AROUND, '')])]
    const same = all.map(t => pick(choose, t, false)).find(c => c)
    if (same) return on(same.ask)
    // "Yes" does not say which one, so the question stays. Claude gets it as an answer.
    if (yesOrNo(said) === 'yes' && (choose.length || !careful)) return choose.length === 1 ? on(choose[0]!.ask) : { asked: x.asked, id, careful, reply: was! }
    // In a plan that offers nothing else, nothing is missing.
    if ((x.state === 'plan' && !choose.length) || ASKS.test(rest)) return null
    // The sentences that this completes, as far as the reader understands them.
    const alone = this.read(rest)
    const known = all
      .flatMap(t => completed(x.asked, choose, t))
      .map(asked => on(asked))
      // What the money is for can sound like an order for the guest who is meant: "late check-out until 3".
      .filter(({ reply: r }) => !r.lost && !isOrder(r.steps?.every(s => s.job === 'charge') ? this.read(rest, {}) : alone, rest, was))
    // Another way to do what waits for a yes, or why it does not go that way. Words that mean something of their own are no answer to it.
    if (x.state === 'plan') return known.find(y => y.reply.steps?.length && y.reply.steps.at(-1)!.job === x.plan!.steps.at(-1)?.job) ?? (alone.lost ? known.find(y => !y.reply.steps?.length && (asks(y.reply) || y.reply.say)) : undefined) ?? null
    const goesOn = known.find(y => y.reply.steps?.length || (asks(y.reply) && question(y.reply) !== question(was)))
    if (goesOn) return goesOn
    const isRoom = choose.some(c => /^room /i.test(c.text)) && this.parts.store.look.roomNumbered(rest)
    const place = COUNTS.test(was!.say) || isRoom ? null : pick(choose, rest)
    if (place) return on(place.ask)
    // A booking knows more now, although the same is still asked.
    const more = known.find(y => y.reply.draft && soFar(y.reply) !== soFar(was))
    if (more) return more
    // A question that lacked only a name is answered now. An order that is refused for a reason stays asked.
    const why = known.find(y => !y.reply.draft && (was!.lost || !y.reply.rows?.length) && !asks(y.reply))
    if (why) return was!.lost ? why : still(why.reply.say)
    // Claude has asked, so a few words are for Claude, even when they are the name of a guest.
    return careful && !choose.length && short(rest).split(' ').length < 5 ? { asked: rest, careful, reply: { ...alone, lost: true } } : null
  }
  private leave(x: Exchange) {
    return x.state === 'plan' ? this.no(x.id) : this.set(x.id, { state: 'no' })
  }
  /** Only what is still offered. The second half of a double click does nothing. */
  choose(id: number, c: Choice) {
    const x = this.get(id)
    if ((x?.state === 'answer' || x?.state === 'plan') && x.reply?.choose?.some(y => y.ask === c.ask)) this.begin({ asked: c.ask, id, careful: x.careful })
  }
  /** The same sentence once more. */
  again(id: number) {
    const x = this.get(id)
    if (x?.file && !x.file.text && !x.file.data) return this.set(id, { state: 'failed', error: NO_FILE })
    if (x && (x.state === 'failed' || x.state === 'stopped' || x.state === 'no')) this.begin({ asked: x.asked, file: x.file, id, careful: x.careful })
  }
  /** What Claude has offered goes back to Claude. The reader here could understand only half of such a sentence. */
  private chosen(offered: readonly Choice[], asked: string): Reply | null {
    return this.claude && offered.some(c => c.claude && c.ask === asked) ? { say: '', lost: true } : null
  }
  private get claude() {
    return this.parts.store.claude ? this.parts.claude : undefined
  }
  private begin({ asked, file, reply, id = ++this.last, careful = false, aside = false, fresh = !reply }: Begin) {
    const from = { ...this.context, nights: this.now.nights }
    const offered = this.get(id)?.reply?.choose ?? []
    const x: Exchange = { id, asked, file, at: this.parts.store.now(), state: 'answer', reply: null, progress: null, plan: null, did: [], saved: false, entries: [], error: '', seen: !aside, careful, from, fresh, line: null }
    this.state.setState(({ list, open }) => {
      const all = list.some(y => y.id === id) ? list.map(y => (y.id === id ? x : y)) : [...list, x]
      // The oldest ones go, but never one that somebody still waits for.
      let many = all.length - KEPT
      return { open: aside ? open : id, list: many > 0 ? all.filter(y => y.id === id || y.id === open || !isOver(y) || many-- <= 0) : all }
    })
    // Half of a list would be worse than nothing, so nobody cuts it.
    if (asked.length > LONGEST) return this.set(id, { state: 'failed', error: tooLong(asked) })
    const r = reply ?? this.chosen(offered, asked) ?? this.read(asked, this.context, file)
    if (!r.lost || !this.claude) return this.settle(id, asking(r, careful))
    // If Claude cannot be reached, this is still better than nothing.
    this.set(id, { state: 'line', reply: r })
    this.nextInLine()
  }

  // ---- Claude
  private nextInLine() {
    const x = this.now.list.find(y => y.state === 'line')
    if (x && !this.running) void this.think(x)
  }
  private async think(x: Exchange) {
    const { store } = this.parts
    const stop = new AbortController()
    this.running = { id: x.id, stop }
    const since = store.now()
    this.set(x.id, { state: 'thinking', progress: { doing: '', text: '', since }, careful: true })
    const before = this.now.list.filter(y => y.id < x.id && !isBusy(y)).slice(-12).map(y => ({ asked: y.asked.slice(0, 2000), said: outcome(y).slice(0, 4000) }))
    let heard: Heard
    try {
      heard = await this.claude!({ text: x.asked, file: x.file, context: { ...this.context, nights: this.now.nights }, before, demo: store.me.demo, me: store.me }, now => stop.signal.aborted || this.set(x.id, { progress: { ...now, since } }), stop.signal)
    } catch {
      heard = { error: 'Something went wrong on our side. Nothing was changed.' }
    }
    this.running = null
    // Whoever stopped it has said so already.
    if (!stop.signal.aborted) {
      if ('reply' in heard) this.settle(x.id, { ...heard.reply, unsure: true })
      else {
        this.set(x.id, { state: 'failed', error: heard.error, progress: null, seen: this.now.open === x.id })
        if (heard.signedOut) void store.refresh().catch(() => {})
      }
    }
    this.nextInLine()
  }
  /** Stops it wherever it is. Nothing was changed until then. */
  stop(id: number) {
    const x = this.get(id)
    if (x?.state !== 'line' && x?.state !== 'thinking') return
    this.set(id, { state: 'stopped', progress: null })
    if (this.running?.id === id) this.running.stop.abort()
  }

  // ---- the answer is there
  private settle(id: number, r: Reply) {
    const { store } = this.parts
    const far = mentioned(r).filter(x => !store.look.booking(x) && !store.look.h.get('threads', x))
    if (!far.length) return this.arrive(id, r)
    // It can still be stopped, and then nobody waits for it any more.
    const progress = { since: store.now(), text: '', ...this.get(id)?.progress, doing: 'Looking further back' }
    this.set(id, { state: 'thinking', progress })
    const here = () => this.get(id)?.progress === progress
    void Promise.all(far.map(x => store.bring(x))).then(
      () => here() && this.arrive(id, r),
      () => here() && this.set(id, { state: 'failed', error: 'The server cannot be reached. Nothing was changed.', progress: null }),
    )
  }
  private arrive(id: number, r: Reply) {
    const seen = this.now.open === id
    // Something that arrives behind another page does not change who "her" is.
    if (seen) this.see(r.context ?? {})
    const base = { reply: r, progress: null, seen }
    if (!r.steps?.length && !r.undo) return this.set(id, { ...base, state: 'answer' })
    const { asks, ...plan } = this.workOut(r)
    if (plan.error) return this.set(id, { ...base, state: 'failed', error: plan.error })
    if (asks) return this.set(id, { ...base, state: 'plan', plan, at: this.parts.store.now() })
    this.set(id, base)
    this.act(id, plan, false)
  }
  /** Tries it on the hotel as it is now. asks: a person has to say yes first. */
  private workOut(r: Reply): Plan & { asks: boolean } {
    const { store } = this.parts
    const asks = !!r.unsure
    if (r.undo) {
      const e = store.state.getState().entries.find(x => x.id === r.undo)
      const says = r.say ? [] : (e?.lines ?? []).map(line => `Take back: ${line}`)
      const error = e?.undo === 'undone' ? 'That was already taken back.' : !e && !r.say ? 'That is not in the record any more.' : ''
      return { steps: [], undo: r.undo, says, button: 'Take it back', changed: false, error, asks }
    }
    const steps = r.steps!
    const o = store.preview(steps, 'ai')
    const base = { steps, button: buttonFor(store.look, steps), changed: false }
    return o.ok ? { ...base, says: sentences(o.done), error: '', asks: asks || o.done.some(d => d.asks) } : { ...base, says: [], error: o.error, asks: true }
  }
  /** The hotel changed. What waits for a yes may mean something else now, or nothing. */
  private workOutAgain() {
    const { version } = this.parts.store.look.h
    for (const { id, state, plan: was, reply } of this.now.list) {
      if (state !== 'plan' || !was || !reply || was.told === version) continue
      const { asks: _, ...is } = this.workOut(reply)
      if (was.error === is.error && (is.error || same(was.says, is.says))) continue
      this.set(id, { plan: is.error ? { ...was, error: is.error } : { ...is, changed: was.changed || !same(was.says, is.says) } })
    }
  }

  /** An answer on the screen stays true: whoever has paid leaves the list. Claude is not asked again for it, and a question never turns into an order by itself. */
  private readAgain() {
    const x = this.get(this.now.open)
    if (x?.state !== 'answer' || !x.fresh || x.careful || !x.reply || x.reply.lost) return
    const { store } = this.parts
    const { look, entries } = store.state.getState()
    const r = this.parts.read(x.asked, { look, by: store.me, context: x.from, entries, ...(x.file && { file: x.file }) })
    if (r.lost || r.steps?.length || r.undo || JSON.stringify(r) === JSON.stringify(x.reply)) return
    this.set(x.id, { reply: r })
  }

  // ---- yes and no
  yes(id = this.waiting?.id ?? 0) {
    const shown = this.get(id)?.plan
    if (this.get(id)?.state !== 'plan' || !shown) return
    this.workOutAgain()
    const { plan } = this.get(id)!
    // They have not read this yet.
    if (!plan || plan.error || !same(plan.says, shown.says)) return
    this.act(id, plan, true)
  }
  no(id = this.waiting?.id ?? 0) {
    if (this.get(id)?.state !== 'plan') return
    this.set(id, { state: 'no' })
    if (this.now.open === id) this.show(null)
  }
  /** It shows at once. If the server says no after all, the exchange says so. */
  private act(id: number, plan: Plan, yes: boolean) {
    const { store } = this.parts
    const { asked } = this.get(id)!
    const first = plan.undo ? null : store.preview(plan.steps, 'ai')
    const undone = plan.undo && store.state.getState().entries.find(e => e.id === plan.undo)
    this.set(id, { state: 'done', plan, saved: false, did: first?.ok ? first.done.map(d => d.past) : undone ? undone.lines.map(s => `Undone: ${s}`) : [] })
    // The line above the box says it from here on. The answer only stays when there is more to say.
    if (this.now.open === id && (plan.undo || !this.get(id)!.reply?.say)) this.show(null)
    const going = plan.undo ? store.undo(plan.undo, { tells: true }) : store.do(plan.steps, { via: 'ai', asked, yes, expect: plan.says, tells: true })
    void going.then(r => {
      const x = this.get(id)
      if (x?.state !== 'done') return
      if (r.ok) return this.set(id, { saved: true, entries: r.entries.map(e => e.id), ...(r.entries.length && { did: r.entries.flatMap(e => e.lines) }) })
      const seen = this.now.open === id
      if (!r.ask) return this.set(id, { state: 'failed', did: [], seen, error: r.error || 'That could not be saved. Nothing was changed.' })
      // Somebody was faster, or it was said too long ago. So the person has to look again.
      this.set(id, { state: 'plan', did: [], seen, at: store.now(), plan: { ...plan, says: r.ask, changed: !r.old, told: store.look.h.version }, ...(r.old && { reply: { ...x.reply!, say: r.error } }) })
    })
  }

  // ---- while somebody types
  /** What Enter would do comes first. */
  hints(text: string, most = 5, file?: Attached): Hint[] {
    const said = text.trim()
    // To work it out for a hundred guests takes too long for every letter that is typed.
    if (file) return [{ key: 'file', kind: 'asks', text: `${file.text ? 'Book the guests in' : 'Read'} ${file.name}`, sub: '' }]
    if (!said) return []
    // The cut can go through the middle of a picture.
    if (said.length > TYPED) return [{ key: 'ask', kind: 'ask', text: said.length > LONGEST ? tooLong(said) : 'Ask Guest AI', sub: `${said.slice(0, 80).replace(/\p{Surrogate}/u, '')}…` }]
    const m = this.means(said)
    const stop = (x: Exchange): Hint[] => [{ key: 'stop', kind: 'now', text: 'Stop', sub: x.asked }]
    switch (m.is) {
      case 'yes':
        return [m.x.plan!.error ? { key: 'say', kind: 'answer', text: m.x.plan!.error, sub: '' } : { key: 'yes', kind: 'now', text: m.x.plan!.button, sub: '' }]
      case 'no':
        return [{ key: 'no', kind: 'answer', text: 'Leave it as it is', sub: '' }]
      case 'unclear':
        return [{ key: 'no', kind: 'answer', text: UNCLEAR, sub: '' }]
      case 'show':
        return [{ key: 'waits', kind: 'asks', text: firstLine(m.x.plan!) || m.x.reply!.say, sub: '' }]
      case 'stop':
        return !m.next || m.next.aside ? stop(m.x) : [this.lineFor(m.next)]
      case 'say':
    }
    const { reply = this.read(m.next.asked) } = m.next
    const [line, also] = [this.lineFor({ ...m.next, reply }), m.also && this.lineFor(m.also)]
    if (also) return m.also!.aside ? [{ ...line, sub: `and answers: ${m.also!.asked}` }, also] : [{ ...also, sub: `and asks: ${line.text}` }, line]
    // Only to open the page of Elena would leave the "no" of "no, Elena" unheard.
    if (m.heard) return [line]
    const { look } = this.parts.store
    const found = look.find(said, most)
    const opens: Hint[] = [
      ...found.rooms.map((x): Hint => ({ key: x.id, kind: 'open', text: `Room ${x.number}`, sub: look.type(x.typeId).name, show: { rooms: [x.id] }, stage: { only: [x.id], move: null } })),
      ...found.bookings.map((b): Hint => ({ key: b.id, kind: 'open', text: look.name(b), sub: [look.roomOf(b)?.number, look.span(b.from, b.to)].filter(Boolean).join(', '), show: { booking: b.id }, stage: stageFor(look, { booking: b.id }) })),
      ...found.threads.map((t): Hint => ({ key: t.id, kind: 'open', text: t.name, sub: 'Conversation', show: { thread: t.id } })),
    ]
    // Whom the reader means comes first. "Find Elena" is not Lena Finch.
    const meant = (h: Hint) => !!reply.go && (h.show!.booking ? h.show!.booking === reply.show?.booking : !!h.show!.rooms && h.show!.rooms[0] === reply.show?.rooms?.[0])
    opens.sort((a, b) => Number(meant(b)) - Number(meant(a)))
    // A name only finds somebody. "Move Elena" does more, also when somebody else is called Lena Moreau. "Park" can be the answer to "Which
    // guest do you mean?", and "yes" is not Mr Reyes.
    const finds = reply.lost || (reply.go ? opens.some(meant) : reply.choose?.length && this.read(reply.choose[0]!.ask).go)
    return finds && !m.next.reply && !yesOrNo(said) ? [...opens.slice(0, most - 1), line] : [line, ...opens].slice(0, most)
  }
  /** What would come of it, in one line. */
  private lineFor({ asked, careful = false, reply }: Begin): Hint {
    const { look } = this.parts.store
    const r = asking(reply ?? this.read(asked), careful)
    const plan = r.steps?.length || r.undo ? this.workOut(r) : null
    if (plan?.error) return { key: 'say', kind: 'answer', text: plan.error, sub: '' }
    if (plan) return { key: 'do', kind: plan.asks ? 'asks' : 'now', text: firstLine(plan) || r.say, sub: plan.says.length > 1 ? `and ${plan.says.length - 1} more` : '', stage: stageOf(look, plan.steps) }
    return r.lost || !r.say ? { key: 'ask', kind: 'ask', text: 'Ask Guest AI', sub: asked } : { key: 'say', kind: 'answer', text: r.say, sub: '', stage: stageFor(look, r.show) }
  }
}

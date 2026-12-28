// What goes on with the words before: "and tomorrow?" after "who arrives today?", or "Priya comes at 4 pm and Hannah at 5 pm".
// Those words are read once more, with the new things in the places of the old ones. Whatever comes out of that waits for a yes.
import type { JobName, Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { Context, Reply } from '../types'
import { wavers, type Again, type Order } from './doubt'
import { begins, shape, skip } from './grammar'
import { tryOut, works } from './help'
import { joints } from './read'
import { catchers, type Slots } from './slots'
import { Talk } from './talk'

/** What a reply hands on to the next sentence. The app keeps all of it, so the last sentence that was understood travels with it. */
export interface Kept extends Context {
  asked?: string
}

/** This sentence was understood, so the next one may go on with it. */
export const remember = (r: Reply, asked: string): Reply => (r.lost ? r : { ...r, context: { asked, ...r.context } as Kept })

const LEADS = shape('[and|or|but|then|plus] [then] [(what|how) about|same (for|with)]')
/** The place where something new begins, after "and" or "what about". 0: the sentence stands on its own. */
export function goesOn(t: Talk): number {
  const n = t.words.length
  let next = 0
  for (let led = begins(t, LEADS, 0, n); led; led = begins(t, LEADS, next, n)) next = led.to
  for (let i = next && skip(t, next, n); i; i = skip(t, next, n)) next = i
  return next < n ? next : 0
}

// ---- new things in old words
type Kind = keyof Slots
/** One of these takes the place of another one of its kind. */
const KINDS: readonly Kind[] = ['PASTNIGHTS', 'NIGHTS', 'STAY', 'DAY', 'GUESTS', 'OWNER', 'ROOMS', 'TYPES', 'STAFF', 'FLOOR', 'PEOPLE', 'SOURCE', 'PERCENT']
/** "And 4" can be many things. Only when it is no room and nobody here is it a time or a number like the one before. */
const PLAIN: readonly Kind[] = ['TIME', 'AMOUNT']
const TIMES: readonly Kind[] = ['NIGHTS', 'STAY', 'DAY', 'LENGTH']
/** "What is Elena's number? And Nora?", "Who cleans 118? And floor 2?" */
const INSTEAD_OF: Partial<Record<Kind, Kind>> = { GUESTS: 'OWNER', FLOOR: 'ROOMS' }
/** They stand before a thing and say nothing about it. */
const SMALL = ['on', 'for', 'in', 'from', 'of', 'with', 'at', 'to', 'by']

const hits = (t: Talk, kind: Kind, from: number) => catchers[kind](t, from, t.words.length)
/** What the words from here to there can be. */
function kindsOf(t: Talk, from: number, to: number): readonly Kind[] {
  const is = (kind: Kind) => hits(t, kind, from).some(h => h.to === to)
  // "For 3 nights" says nothing about the first one.
  if (is('LENGTH')) return ['LENGTH']
  const some = KINDS.filter(is)
  return some.length ? some : PLAIN.filter(is)
}
/** When something is: the first words about it. */
const whenIn = (t: Talk, from = 0) => t.words.flatMap((_, i) => (i < from ? [] : TIMES.flatMap(k => hits(t, k, i).map(h => t.raw(i, h.to)))))[0]
/** Where the new things begin, or the end when there are none. "A" and "on" say nothing about them, and "too" neither. */
function begin(t: Talk, from: number): number {
  const n = t.words.length
  let i = from
  for (let next = skip(t, i, n); next; next = skip(t, i, n)) i = next
  // "Until Friday" is a time of its own, "until 2 pm" is not.
  const small = i + 1 < n && (SMALL.includes(t.words[i]!.w) || (t.words[i]!.w === 'until' && !hits(t, 'STAY', i).length))
  return small ? begin(t, i + 1) : i
}

/** The old words, and what is new in them so far. */
interface Old extends Omit<Order, 'words'> {
  t: Talk
  kinds: readonly Kind[]
  things: readonly string[]
}
/** The orders before, the last one first. After "check out Nora and charge Elena 20" that is the charge. */
const orders = (words: string, again: Again, t: Talk): Old[] => again.orders(words).map(o => ({ t: new Talk(o.words, t), slots: o.slots, kinds: [], things: [] }))
/** Where the first thing of this kind stands. What was only just put in stays. */
function place({ t, slots, things }: Old, kind: Kind): { from: number; to: number } | undefined {
  const all = t.words.map((_, from) => ({ from, to: Math.max(0, ...hits(t, kind, from).map(h => h.to)) })).filter(p => p.to && !things.includes(t.raw(p.from, p.to)))
  if (!PLAIN.includes(kind)) return all[0]
  // "Two" in "two queens" is no number, and "25" in "25 December" neither. A price can look like the number of a room.
  const free = all.filter(p => !(['TYPES', 'DAY', 'STAY'] as const).some(k => hits(t, k, p.from).some(h => h.to > p.to)))
  const plain = free.find(p => !t.look.roomNumbered(t.raw(p.from, p.to))) ?? (slots.some(s => s === kind || s === 'MONEY') ? free[0] : undefined)
  // "And 204 for 3" after "close 118 for 2 days"
  return plain ?? all.find(p => hits(t, 'LENGTH', p.from).length)
}
/** The old words with the new things in the places of their kinds, one after the other: "Hannah at 5 pm" after "Priya comes at 4 pm". */
function* renewed(before: Old, t: Talk, from: number): Generator<string> {
  const n = t.words.length
  const start = begin(t, from)
  const kinds = (to: number) => kindsOf(t, start, to).filter(k => !before.kinds.includes(k))
  for (let to = n; to > start; to--) {
    const thing = t.raw(start, to)
    for (const kind of kinds(to))
      for (const k of [kind, INSTEAD_OF[kind]]) {
        const p = k && place(before, k)
        if (!p) continue
        const text = before.t.swap(p.from, p.to, k === 'OWNER' && kind !== k ? `${thing}'s` : thing)
        if (begin(t, to) === n) yield text
        else if (before.kinds.length < 8) yield* renewed({ ...before, t: new Talk(text, t), kinds: [...before.kinds, kind, k], things: [...before.things, thing] }, t, to)
      }
  }
  // "And 30 for lunch" after "charge Elena 20 for the bar": the amount and everything after it are new. Only a day is never dropped like that.
  for (let to = n - 1; to > start; to--)
    for (const kind of kinds(to)) {
      const p = place(before, kind)
      if (!p) continue
      const text = before.t.swap(p.from, before.t.words.length, t.raw(start, n))
      const when = whenIn(before.t, p.to)
      yield when && !whenIn(t, start) ? `${text} ${when}` : text
    }
}

// ---- after the last sentence
/** Nobody goes on with a whole letter, and reading it again and again would take long. */
const LONGEST = 200
const COMES_OR_GOES = /^(arrives?|arrived|leaves?|left)$/i
/** Reads the sentence before once more for what is new in this one, or null when there is nothing to go on with. */
export function follow(t: Talk, next: number, asked: string | undefined, again: Again): Reply | null {
  if (!asked || asked.length > LONGEST) return null
  const thing = t.raw(next, t.words.length)
  // An order is only meant once more after "and", not after "or" or "what about".
  const adds = !/\b(or|but|about)\b/i.test(t.raw(0, next))
  for (const before of orders(asked, again, t)) {
    // "Who arrives on Friday? And leaves?"
    const verb = COMES_OR_GOES.test(thing) ? before.t.words.findIndex(w => COMES_OR_GOES.test(w.w)) : -1
    const turned = verb < 0 ? [] : [before.t.swap(verb, verb + 1, thing)]
    // "Who arrives?" had no day yet.
    const longer = `${before.t.raw(0, before.t.words.length)} ${thing}`
    for (const text of new Set([...turned, ...renewed(before, t, next), longer])) {
      const r = again.text(text)
      if (!r || r.lost || r.draft || r.undo || (r.steps && (!adds || text === longer))) continue
      return remember(r.steps ? { ...r, unsure: true } : r, text)
    }
  }
  return null
}

// ---- inside one sentence
/** These do something more every time they are given. */
const MORE: readonly JobName[] = ['charge', 'pay', 'refund', 'discount', 'note', 'notice', 'message', 'newBooking']
/** Whether it does all of it: "move Elena to 110 and 112" would move her twice, so what was said first has to hold at the end, too. And no part may be read as the free words of another one. */
function holds(t: Talk, steps: readonly Step[]): boolean {
  const done = tryOut(t, steps)
  if (!done.ok || JSON.stringify(steps).includes(AND)) return false
  const after = { look: new Look(done.state, t.look), by: t.by }
  return steps.every(s => MORE.includes(s.job) || !works(after, [s]))
}
/** What is said once at the end and is meant for every part: "kings cost 100 and queens 120 tomorrow", "refund Elena 20 and Tomas 30 for the noise". */
function tailOf(t: Talk): { words: string; isIn: (x: Talk) => boolean } | null {
  const n = t.words.length
  const when = t.words.findIndex((_, i) => TIMES.some(k => hits(t, k, i).some(h => h.to === n)))
  if (when > 0) return { words: t.raw(when, n), isIn: x => !!whenIn(x) }
  const isWhy = (x: { w: string }) => ['for', 'because', 'due'].includes(x.w)
  const why = t.words.findLastIndex(isWhy)
  return why > 0 ? { words: t.raw(why, n), isIn: x => x.words.some(isWhy) } : null
}
const AND = ', and '
/** More parts than this are not read like that. */
const MOST = 6
/** "Priya comes at 4 pm and Hannah at 5 pm": a part that only says what is new goes on with the part before it. */
export function goesOnInside(t: Talk, again: Again): Reply | null {
  const n = t.words.length
  const ends = [...joints(t, 0, n, 'but', 'while'), [n, n] as const].reverse()
  if (ends.length < 2 || ends.length > MOST || t.text.length > LONGEST || wavers(t)) return null
  const tail = tailOf(t)
  /** The parts so far, with every word in them, and what they do together. */
  let parts: readonly string[] = []
  let reply: Reply | null = null
  let refused: Reply | null = null
  let from = 0
  const go = (all: readonly string[], r: Reply, next: number) => {
    ;[parts, reply, from] = [all, { ...r, unsure: true }, next]
    return true
  }
  /** The longest part that can stand here: "104 and 118 until Friday" is one. */
  const goOn = (): boolean => {
    const before = parts.length ? orders(parts.at(-1)!, again, t)[0] : undefined
    for (const [stop, next] of ends) {
      if (stop <= from || (!before && stop === n)) continue
      const part = new Talk(t.raw(from, stop), t)
      const can = [...new Set([part.text, ...(before ? renewed(before, part, 0) : [])])].flatMap(x => (tail && !tail.isIn(new Talk(x, t)) ? [`${x} ${tail.words}`, x] : [x]))
      let first: { all: readonly string[]; r: Reply } | undefined
      for (const text of can) {
        const all = [...parts, text]
        const r = again.text(all.join(AND))
        if (!r || r.lost || r.draft || r.undo || (r.steps && before && !holds(t, r.steps))) continue
        first ??= { all, r }
        if (r.steps) return go(all, r, next)
      }
      if (!first) continue
      // "114 is clean, 115 too": the first room may be clean already.
      if (stop < n && !first.r.choose) return go(first.all, first.r, next)
      // All of it is understood, and the hotel says no to a part of it. A name or a number alone could mean anything.
      if (stop === n && part.words.length > 1) refused ??= remember(first.r, first.all.join(AND))
    }
    return false
  }
  while (from < n && goOn());
  return from === n && reply ? remember(reply, parts.join(AND)) : refused
}

// From words to rules: the whole sentence first, then its parts. Whatever does not fit completely is not done.
import type { Step } from '@/core/jobs'
import { Look } from '@/core/look'
import type { Room } from '@/core/types'
import type { Context, Reply, Show } from '../types'
import { fits, possible, type Caught, type Fit, type Shape } from './grammar'
import { Instead, plan, tryOut, usesPreview } from './help'
import type { Rule } from './rule'
import { stopsShort } from './slots'
import type { Place, Talk, Who } from './talk'
import { VOCABULARY } from './words'

interface Reading {
  rule: Rule
  fit: Fit
}
interface Entry {
  rule: Rule
  shape: Shape
}
/** The shapes of a list of rules, by the words they need. There are thousands of them, and a sentence is read in many ways. */
interface Index {
  all: readonly Entry[]
  by: ReadonlyMap<string, readonly number[]>
  /** They need no word at all, or only one that is not said when nobody is named. */
  always: readonly number[]
  implied: readonly number[]
}
const indexes = new WeakMap<readonly Rule[], Index>()
function indexOf(rules: readonly Rule[]): Index {
  const known = indexes.get(rules)
  if (known) return known
  const all = rules.flatMap(rule => rule.shapes.map(shape => ({ rule, shape })))
  const by = new Map<string, number[]>()
  all.forEach(({ shape }, i) => shape.needs?.forEach(w => (by.has(w) ? by.get(w)!.push(i) : by.set(w, [i]))))
  const when = (isSo: (s: Shape) => boolean) => all.flatMap(({ shape }, i) => (isSo(shape) ? [i] : []))
  const made = { all, by, always: when(s => !s.needs), implied: when(s => !possible(new Set())(s) && possible(new Set(), true)(s)) }
  indexes.set(rules, made)
  return made
}
/** Every rule that these words fit completely, in the order of the list. */
function readings(t: Talk, rules: readonly Rule[], from: number, end: number): Reading[] {
  if (from >= end) return []
  const { all, by, always, implied } = indexOf(rules)
  const can = new Set([...always, ...(t.implied ? implied : [])])
  for (const { w } of t.words.slice(from, end)) by.get(w)?.forEach(i => can.add(i))
  const out: Reading[] = []
  for (const i of [...can].sort((a, b) => a - b)) {
    const { rule, shape } = all[i]!
    // The first shape of a rule that fits is enough.
    const fit = out.at(-1)?.rule === rule ? null : fits(t, shape, from, end)
    if (fit) out.push({ rule, fit })
  }
  return out
}

const JOINTS = ['and', 'then', 'also', 'plus', '&']
/** Places where a new part of the sentence can begin: [the part before ends here, the next one begins here]. */
export function joints(t: Talk, from: number, end: number, ...more: readonly string[]): [number, number][] {
  const out: [number, number][] = []
  for (let i = from + 1; i < end; i++) {
    let k = i
    while (k < end && [...JOINTS, ...more].includes(t.words[k]!.w)) k++
    if (k > i ? k < end : /[.,;:!?-]/.test(t.words[i - 1]!.after)) out.push([i, k])
    if (k > i) i = k
  }
  return out
}
/** Words that may be anything: a message, a note, a name. */
const freeIn = (f: Fit) => f.caught.find(c => c.slot === 'TEXT' || c.slot === 'NAME')
/** Words that begin an order, so that "… and tell Joel to clean 118" is not part of a message. */
const begins = (t: Talk, i: number) => VOCABULARY.has(t.words[i]!.w)

export interface Part {
  /** Every rule that fits these words, the best one first. */
  can: readonly Reading[]
  from: number
  end: number
  /** It could also have been a piece of the free words before it. */
  loose?: boolean
}
/** More orders than this in one sentence are not read. */
const MOST = 9
/** Splits the words into orders that each fit completely. null when that is not possible. */
export function parts(t: Talk, rules: readonly Rule[], from: number, end: number): Part[] | null {
  // Everything is read only once, also when a long row of orders can be split in many ways.
  const known = new Map<string, unknown>()
  const once = <T>(key: string, find: () => T): T => {
    if (!known.has(key)) known.set(key, find())
    return known.get(key) as T
  }
  const read = (from: number, to: number) => once(`${from} to ${to}`, () => readings(t, rules, from, to))
  const split = (from: number, most: number): readonly Part[] | null => once(`${from} in ${most}`, () => {
    const whole = read(from, end)
    const best = whole[0]
    const free = best && !best.rule.whole && freeIn(best.fit)
    if (best && !free) return [{ can: whole, from, end }]
    if (most > 1) for (const [stop, next] of joints(t, from, end)) {
      // Inside a message, only a clear order for somebody or something here is cut off. "Tell Elena and close 104" has no message at all.
      if (free && (stop < free.from || (stop === free.from && next === stop) || !begins(t, next))) continue
      const first = read(from, stop)
      if (first[0]?.rule.kind !== 'order') continue
      const rest = split(next, most - 1)
      if (!rest || rest.some(p => p.can[0]!.rule.kind === 'question')) continue
      // Two orders without a free word in the first one are clearer than one with many. Otherwise the second one has to stand on its own.
      if (free && freeIn(first[0].fit) && !isAbout(rest[0]!.can[0]!.fit, first[0].fit) && !booksTwice(t, from, stop, next)) continue
      return [{ can: first, from, end: stop }, ...rest.map((p, i) => (free && !i ? { ...p, loose: true } : p))]
    }
    return best ? [{ can: whole, from, end }] : null
  })
  return split(from, MOST)?.slice() ?? null
}
const named = (f: Fit) => f.caught.filter(c => ['GUEST', 'GUESTS', 'ROOM', 'ROOMS', 'STAFF', 'OWNER', 'MOVES'].includes(c.slot))
/** "her", "they" */
const isPronoun = (c: Caught) => ['GUEST', 'GUESTS', 'OWNER'].includes(c.slot) && [c.value as Who | Who[]].flat().every(w => w.kind === 'pronoun')
/** The order says itself who or what it is about. "Her" only does that when somebody was named before: "book a king for Ann Lee, note: she has a dog" is one order. */
const isAbout = (f: Fit, before: Fit) => named(f).some(c => !isPronoun(c) || named(before).length > 0)

/** "Book a king for Ann Lee tonight and book 204 for Ben Ode tonight" */
const booksTwice = (t: Talk, from: number, stop: number, next: number) => [from, next].every(i => ['book', 'reserve'].includes(t.words[i]!.w)) && !t.words.slice(from, stop).some(w => /^notes?$/.test(w.w))

/** A choice for one part of a sentence. The other parts are still wanted, so they stay in it. */
function whole(t: Talk, p: Part, ask: string): string {
  const before = t.text.slice(0, t.words[p.from]!.from)
  const after = t.text.slice(t.words[p.end - 1]!.to)
  if (ask.startsWith(before.trimStart()) && ask.endsWith(after.trimEnd())) return ask
  // "Check out Nora Hannah is here" had nothing between its parts.
  const [open, close] = [/\p{L}\s*$/u.test(before) && !JOINTS.includes(t.words[p.from - 1]!.w), /^\s*\p{L}/u.test(after) && !JOINTS.includes(t.words[p.end]!.w)]
  return (open ? `${before.trimEnd()}, and ` : before) + ask + (close ? `, and ${after.trimStart()}` : after)
}
/** What an earlier part of the sentence makes has no lasting id yet. "#1" stands for what the first step makes, and only a new booking can be for the guest of another one. */
const linked = (steps: readonly Step[], made: ReadonlyMap<string, string>) =>
  steps.map(s => ({ ...s, args: Object.fromEntries(Object.entries(s.args).map(([k, v]) => [k, typeof v === 'string' && (k !== 'guest' || s.job === 'newBooking') ? (made.get(v) ?? v) : v])) }) as Step)
/** Without the ids of things that were only made on a copy of the hotel. */
const lasting = <T extends Show | Context>(x: T | undefined) => x && (Object.fromEntries(Object.entries(x).filter(([, v]) => !String(v).startsWith('preview'))) as T)

/** "It", "the room", or no word at all: the room that was spoken of last. */
const pointsAtRoom = (p: Part) => p.can[0]!.fit.caught.some(c => c.slot.startsWith('ROOM') && [c.value as Place | Place[]].flat().some(x => !x.of && /^(it|(the|this|that) (room|one)|)$/i.test(x.said)))
/** The room that somebody leaves with these steps. */
const roomLeft = (look: Look, steps: readonly Step[]) => {
  const b = steps.map(s => (s.job === 'moveGuest' ? look.booking(s.args.booking) : null)).find(b => b?.status === 'in')
  return b && look.roomOf(b)
}

/**
 * Works the parts out one after the other, each on the hotel as the ones before it leave it.
 * Nothing is done unless all of them work. null: the words cannot mean what the rules thought.
 */
export function answer(t: Talk, list: readonly Part[]): Reply | null {
  if (list.length === 1) {
    const r = one(t, list[0]!)
    return r?.steps && !r.steps.length ? { ...r, steps: undefined } : r
  }
  let look = t.look
  let context = t.context
  const steps: Step[] = []
  const made = new Map<string, string>()
  const says: string[] = []
  let unsure = false
  let left: Room | null | undefined
  let show: Reply['show']
  for (const p of list) {
    const now = t.next({ look, context })
    now.names = t.names
    now.implied = t.implied
    // A text behind the colon belongs to the words right before it.
    const last = p === list.at(-1)
    if (!last) now.typed = null
    // Rooms and bookings are looked up again, because the part before may have changed them.
    const again = readings(now, p.can.map(c => c.rule), p.from, p.end)
    const r = one(now, { ...p, can: again.length ? again : p.can })
    // One part needs an answer first. Whoever asked for several things should know that none of them is done. A question stays at the end, so that the next words answer it.
    if (!r?.steps) return r && { ...r, say: r.say.endsWith('?') ? `Nothing was done yet. ${r.say}` : `${r.say} Nothing was done yet.`, show: lasting(r.show), context: lasting(r.context), text: r.text && last ? whole(t, p, r.text).replace(/[\s.,;!?]+$/, '') : undefined, ...(r.choose && { choose: r.choose.map(c => ({ ...c, ask: whole(t, p, c.ask) })) }) }
    // "No reason was given" is worth saying once.
    says.push(...r.say.split(/(?<=[.?!]) (?=\p{Lu})/u).filter(s => s && !says.includes(s)))
    unsure ||= !!r.unsure || !!p.loose
    // Understood, and already so. "Elena is here, one more night" goes on with her.
    if (!r.steps.length) {
      context = { ...context, ...r.context }
      continue
    }
    const done = tryOut({ look, by: t.by }, r.steps)
    if (!done.ok) return { ...r, steps: undefined, say: `${done.error} Nothing was done yet.` }
    const first = steps.length + 1
    steps.push(...linked(r.steps, made))
    done.done.forEach((d, i) => {
      for (const id of [d.made, done.state.get('bookings', d.made)?.guestId]) if (id?.startsWith('preview')) made.set(id, `#${first + i}`)
    })
    unsure ||= !!left && pointsAtRoom(p)
    show ??= r.show
    // "Book a king for Ann Lee tonight and move her to 110"
    const born = done.done.findLast(d => d.job === 'newBooking')?.made
    // "Move Elena to 110 and close it": hardly the room that she just got.
    left = roomLeft(look, r.steps)
    context = { ...context, ...r.context, ...(born && { booking: born }), ...(left && { room: left.id }) }
    look = new Look(done.state, look)
  }
  const more = { say: says.join(' '), show: lasting(show), context: lasting(context) }
  if (!steps.length) return more
  // A new guest can only be changed once the booking is there.
  if (usesPreview(steps)) return { say: 'One after the other, please. Say the first part, and then the rest.' }
  return plan(t, steps, { ...more, ...(unsure && { unsure }) })
}
function one(t: Talk, p: Part): Reply | null {
  for (const { rule, fit } of p.can) {
    t.guessed = false
    try {
      const r = rule.act(fit, t)
      if (r) return r.steps && (rule.wish || t.guessed || stopsShort(t, fit.caught.at(-1))) ? { ...r, unsure: true } : r
    } catch (e) {
      if (e instanceof Instead) return e.reply
      throw e
    }
  }
  return null
}

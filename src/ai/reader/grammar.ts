// Shapes of sentences. A shape names every word that may be said, so a sentence that fits one completely was understood completely.
//
//   (move|put) GUEST [from ROOM] to ROOM
//
// small letters: these words. CAPITALS: something of this hotel, see slots.ts. (a|b): one of these. [a]: may be there.
import { catchers, isStrange, meant, type Slots } from './slots'
import type { Talk } from './talk'
import { VOCABULARY } from './words'

type Node = { word: string } | { slot: keyof Slots } | { any: Node[][]; may: boolean }

export interface Shape {
  text: string
  nodes: Node[]
  /** The sentence needs one of these words, or the shape is not even tried. */
  needs: string[] | null
}

/** The first words of a branch, or null when it can begin with something of the hotel. */
function firstWords(nodes: readonly Node[]): string[] | null {
  for (const n of nodes) {
    if ('word' in n) return [n.word]
    if ('slot' in n) return null
    if (n.may) continue
    const each = n.any.map(firstWords)
    return each.every(w => w !== null) ? each.flat() : null
  }
  return null
}

export function shape(text: string): Shape {
  const parts = text.match(/[()[\]|]|[^\s()[\]|]+/g) ?? []
  let i = 0
  const row = (): Node[] => {
    const nodes: Node[] = []
    while (i < parts.length && !')]|'.includes(parts[i]!)) {
      const p = parts[i++]!
      if (p === '(' || p === '[') {
        const any = [row()]
        while (parts[i] === '|') {
          i++
          any.push(row())
        }
        if (parts[i++] !== (p === '(' ? ')' : ']')) throw new Error(`Brackets do not match in "${text}"`)
        nodes.push({ any, may: p === '[' })
      } else if (/^[A-Z]+$/.test(p)) {
        if (!Object.hasOwn(catchers, p)) throw new Error(`Unknown ${p} in "${text}"`)
        nodes.push({ slot: p as keyof Slots })
      } else {
        VOCABULARY.add(p)
        nodes.push({ word: p })
      }
    }
    return nodes
  }
  const nodes = row()
  if (i < parts.length) throw new Error(`Brackets do not match in "${text}"`)
  const needs = nodes.flatMap(n => {
    const w = 'any' in n && n.may ? null : firstWords([n])
    return w ? [w] : []
  }).sort((a, b) => Number(isLead(a)) - Number(isLead(b)) || a.length - b.length)
  return { text, nodes, needs: needs[0] ?? null }
}
// What leads to a guest or a room: "for Elena". When nobody is named, it is not said either.
const LEADS = new Set('for to of from by on onto with in into at about'.split(' '))
const isLead = (words: readonly string[]) => words.every(w => LEADS.has(w))

export interface Caught {
  slot: keyof Slots
  value: Slots[keyof Slots]
  from: number
  to: number
}
/** A sentence that fits a shape. */
export class Fit {
  constructor(
    readonly shape: Shape,
    readonly caught: readonly Caught[],
    readonly from: number,
    readonly to: number,
  ) {}
  /** The nth of its kind, or undefined when it was not said. */
  get<K extends keyof Slots>(slot: K, n = 0): Slots[K] | undefined {
    return this.caught.filter(c => c.slot === slot)[n]?.value as Slots[K] | undefined
  }
  /** One that the shape always has. */
  the<K extends keyof Slots>(slot: K, n = 0): Slots[K] {
    return this.get(slot, n)!
  }
  all<K extends keyof Slots>(slot: K): Slots[K][] {
    return this.caught.filter(c => c.slot === slot).map(c => c.value as Slots[K])
  }
  where(slot: keyof Slots, n = 0): Caught | undefined {
    return this.caught.filter(c => c.slot === slot)[n]
  }
  /** The same sentence, but something in it means another thing. */
  with(caught: readonly Caught[]): Fit {
    return new Fit(this.shape, caught, this.from, this.to)
  }
  /** The words outside of the things that were caught, with a space around each. */
  around(t: Talk): string {
    const out = t.words.slice(this.from, this.to).filter((_, i) => !this.caught.some(c => c.from <= this.from + i && this.from + i < c.to))
    return ` ${out.map(w => w.w).join(' ')} `
  }
  /** Whether one of these words was said outside of the things that were caught. */
  said(t: Talk, ...words: string[]) {
    const around = this.around(t)
    return words.some(w => around.includes(` ${w} `))
  }
}

// Words that change nothing, wherever they stand.
const FILLERS = new Set('please kindly just the a an now currently presently so ok okay also too quickly asap immediately thanks mr mrs ms miss dr sir madam hi hello hey oh well'.split(' '))
const PHRASES = ['right now', 'at moment', 'at present', 'right away', 'straight away', 'at once', 'as well', 'for me', 'for us', 'thank you', 'guest ai', 'good morning', 'good evening', 'good afternoon']
export const isFiller = (word: string) => FILLERS.has(word)
/** The place after a word that changes nothing, or 0. */
export function skip(t: Talk, i: number, end: number): number {
  if (i >= end) return 0
  const w = t.words[i]!.w
  if (i + 2 < end && w === 'at' && t.words[i + 1]!.w === 'the' && t.words[i + 2]!.w === 'moment') return i + 3
  if (i + 1 < end && PHRASES.includes(`${w} ${t.words[i + 1]!.w}`)) return i + 2
  return FILLERS.has(w) ? i + 1 : 0
}
/** Only words that change nothing are left. */
function restIsPolite(t: Talk, i: number, end: number): boolean {
  while (i < end) {
    const next = skip(t, i, end)
    if (!next) return false
    i = next
  }
  return true
}

/** The first word of a node that only leads to the next one, or nothing. */
const leadOf = (n: Node): string => ('word' in n ? (LEADS.has(n.word) ? n.word : '') : 'any' in n && n.any.every(row => row.length === 1 && leadOf(row[0]!)) ? leadOf(n.any[0]![0]!) : '')
/** The place before this one, without the words that change nothing. */
function back(t: Talk, i: number): number {
  while (i > 0 && isFiller(t.words[i - 1]!.w)) i--
  return i - 1
}
/** "Check out", while Elena's booking is open: she fills the first place that was left empty. */
function unsaid(t: Talk, nodes: readonly Node[], k: number, i: number, caught: readonly Caught[]): { next: number; caught: Caught[] } | null {
  if (!t.implied || caught.some(c => c.from === c.to)) return null
  // "Note for the dog": after "for" somebody was named, only not a guest.
  if (k > 0 && leadOf(nodes[k - 1]!) && /^(for|to|of|from|with|about)$/.test(t.words[back(t, i)]?.w ?? '')) return null
  const lead = leadOf(nodes[k]!)
  const at = lead ? k + 1 : k
  const n = nodes[at]
  if (!n || !('slot' in n)) return null
  // "Move 109": which room it should be is still open. It is not the one on the screen.
  if (n.slot.startsWith('ROOM') && caught.some(c => /^(GUEST|OWNER|ROOM)/.test(c.slot))) return null
  const value = meant(t, n.slot, i, lead)
  return value ? { next: at + 1, caught: [...caught, { slot: n.slot, value, from: i, to: i }] } : null
}
/** Every way in which the words from `from` on fit the shape. `done` gets the place where it ends and may return true to stop. */
function walk(t: Talk, nodes: readonly Node[], k: number, i: number, end: number, caught: Caught[], done: (to: number, caught: Caught[]) => boolean): boolean {
  t.count()
  if (k === nodes.length) return done(i, caught)
  const n = nodes[k]!
  if ('word' in n) {
    if (i < end && t.words[i]!.w === n.word && !t.words[i]!.of && walk(t, nodes, k + 1, i + 1, end, caught, done)) return true
  } else if ('slot' in n) {
    for (const h of catchers[n.slot](t, i, end)) if (walk(t, nodes, k + 1, h.to, end, [...caught, { slot: n.slot, value: h.value, from: i, to: h.to }], done)) return true
  } else {
    for (const option of n.any) if (walk(t, option, 0, i, end, caught, (to, c) => walk(t, nodes, k + 1, to, end, c, done))) return true
    if (n.may && walk(t, nodes, k + 1, i, end, caught, done)) return true
  }
  const left = unsaid(t, nodes, k, i, caught)
  if (left && walk(t, nodes, left.next, i, end, left.caught, done)) return true
  if ('any' in n) return false
  const next = skip(t, i, end)
  return next > 0 && walk(t, nodes, k, next, end, caught, done)
}

/** "Ask if she needs anything", "tell to come down" */
const beginsText = (t: Talk, i: number) => ['if', 'whether', 'when', 'what', 'how', 'where'].includes(t.words[i]!.w) || (t.words[i]!.w === 'to' && !!t.words[i + 1] && !isStrange(t.words[i + 1]!.w) && !/\d/.test(t.words[i + 1]!.w))
/**
 * Whether the free words say who is meant, although nobody was named where it belongs. "Tell the plumber to come", "note for smith vegan",
 * "charge Elena" and "refund 20 for Smith" are not about the guest who is open on the screen. "Note: vegan" is.
 */
function namesOther(t: Talk, caught: readonly Caught[]): boolean {
  const gap = caught.find(c => c.from === c.to)
  return !!gap && caught.some(c => {
    const [before, first] = [t.words[back(t, c.from)], t.words[c.from]]
    if (c.slot !== 'TEXT' || !first || before?.after) return false
    // "Minibar 12": nothing stands before it that would need a name.
    if (before && back(t, c.from) === back(t, gap.from) && !beginsText(t, c.from) && (LEADS.has(first.w) || !['note', 'message'].includes(before.w))) return true
    if (catchers.GUEST(t, c.from, c.to).some(h => h.value.kind === 'name')) return true
    // "For smith" is somebody, however it is written.
    const led = LEADS.has(first.w) || LEADS.has(before?.w ?? '')
    return t.words.slice(c.from, c.to).every((x, k) => (LEADS.has(x.w) && !k) || (isStrange(x.w) && (led || /^\p{Lu}\p{Ll}/u.test(x.raw))))
  })
}
/** Nobody is added to an amount or a day alone, to words that name somebody else, and to "…, no Amira", which takes something back. */
function isTooLittle(t: Talk, from: number, end: number, caught: readonly Caught[]): boolean {
  const says = t.words.slice(from, end).some((x, i) => !isFiller(x.w) && !caught.some(c => c.from <= from + i && from + i < c.to))
  return !says || namesOther(t, caught) || (from > 0 && t.words[from]!.w === 'no')
}
/** The first way in which all words from `from` to `end` fit the shape. */
export function fits(t: Talk, s: Shape, from: number, end: number): Fit | null {
  let found: Fit | null = null
  walk(t, s.nodes, 0, from, end, [], (to, caught) => {
    if ((to !== end && !restIsPolite(t, to, end)) || (t.implied && isTooLittle(t, from, end, caught))) return false
    found = new Fit(s, caught, from, end)
    return true
  })
  return found
}
/** The longest beginning that fits the shape, or null. */
export function begins(t: Talk, s: Shape, from: number, end: number): Fit | null {
  let best: Fit | null = null
  walk(t, s.nodes, 0, from, end, [], (to, caught) => {
    if (to > from && (!best || to > best.to)) best = new Fit(s, caught, from, to)
    return to === end
  })
  return best
}
/** Shapes whose words are there at all. "From" is not there either when nobody was named: "$50 cash". */
export const possible = (words: ReadonlySet<string>, implied = false) => (s: Shape) => !s.needs || (implied && isLead(s.needs)) || s.needs.some(w => words.has(w))

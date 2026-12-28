// Finding the people, rooms and room types of this hotel in a row of words. Nothing here knows how a certain hotel numbers its rooms or what it calls them.
import type { Look } from '@/core/look'
import type { Guest, Id, Room, RoomType } from '@/core/types'
import { fold, type Word } from './words'

/** Something found in the words: it ends before `to`. */
export interface Hit<T> {
  to: number
  value: T
}

const cut = (name: string) => fold(name.replace(/-/g, ' ')).replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean)

/** Which things have this word in their name. */
class Index<T extends { id: Id }> {
  private byWord = new Map<string, T[]>()
  constructor(list: readonly T[], words: (x: T) => readonly string[]) {
    for (const x of list)
      for (const w of new Set(words(x))) {
        const l = this.byWord.get(w)
        if (l) l.push(x)
        else this.byWord.set(w, [x])
      }
  }
  has(word: string) {
    return this.byWord.has(word)
  }
  /** Everything that has all of these words in its name. */
  all(words: readonly string[]): T[] {
    const [first, ...rest] = words.map(w => this.byWord.get(w) ?? [])
    return rest.reduce((l, more) => l.filter(x => more.includes(x)), first ?? [])
  }
  words() {
    return this.byWord.keys()
  }
}

// The lists of a Look are new objects only when something in them changed, so an index is made once per change.
const cutNames = new WeakMap<object, readonly string[]>()
const wordsIn = (x: { name: string }) => {
  let l = cutNames.get(x)
  if (!l) cutNames.set(x, (l = cut(x.name)))
  return l
}
const made = new WeakMap<object, unknown>()
function once<T>(list: object, make: () => T): T {
  let v = made.get(list) as T | undefined
  if (v === undefined) made.set(list, (v = make()))
  return v
}
// Somebody whose personal details were removed has no name any more.
const guests = (l: Look) => once(l.h.all('guests'), () => new Index(l.h.all('guests').filter(g => !g.forgotten), wordsIn))
const staff = (l: Look) => once(l.h.all('staff'), () => new Index(l.h.all('staff'), wordsIn))
const threads = (l: Look) => once(l.h.all('threads'), () => new Index(l.h.all('threads').filter(x => !x.forgotten), wordsIn))
interface Numbers {
  rooms: Map<string, Room>
  /** The most words one number has, as in "Villa 3". */
  most: number
  /** What stands in front of the digits here: "villa". */
  before: ReadonlySet<string>
}
const numbers = (l: Look) => once(l.h.all('rooms'), (): Numbers => {
  const list = l.rooms.map(r => [fold(r.number), r] as const)
  return {
    rooms: new Map([...list.map(([n, r]) => [n.replace(/[\s-]/g, ''), r] as const), ...list]),
    most: Math.max(1, ...list.map(([n]) => n.split(/[\s-]/).length)),
    before: new Set(list.flatMap(([n]) => /^(\p{L}+)[\s-]\d/u.exec(n)?.[1] ?? [])),
  }
})

/** "elenas" is what people type for "elena's". */
const bare = (word: Word, known: (w: string) => boolean): { w: string; of: boolean } => (word.of || known(word.w) || !/..s$/.test(word.w) || !known(word.w.slice(0, -1)) ? { w: word.w, of: word.of } : { w: word.w.slice(0, -1), of: true })

/** These can stand in a name and after one: "Anna and Tom Lee". */
const LINKS = new Set('and or & in of from to for with at on is'.split(' '))
/** The longest name that starts here. A shorter one only when the next word may lead on to something else. */
function named<T extends { id: Id }>(index: Index<T>, words: readonly Word[], i: number, end: number): (Hit<T[]> & { of: boolean })[] {
  const out: (Hit<T[]> & { of: boolean })[] = []
  const said: string[] = []
  for (let k = i; k < end; k++) {
    const { w, of } = bare(words[k]!, w => index.has(w))
    said.push(w)
    const value = index.all(said)
    if (!value.length) break
    out.unshift({ to: k + 1, value, of })
    if (of || words[k]!.after) break
  }
  return out.filter((h, n) => n === 0 || LINKS.has(words[h.to]!.w))
}
/** "The Nairs", "the Ruizes": a last name for all of them. */
export function familyAt(l: Look, { w, of }: Word): Guest[] {
  if (of || !w.endsWith('s') || guests(l).has(w)) return []
  return [w.slice(0, -1), ...(/(s|z|x|ch|sh)es$/.test(w) ? [w.slice(0, -2)] : [])].flatMap(name => guests(l).all([name]).filter(g => wordsIn(g).length > 1 && wordsIn(g).at(-1) === name))
}
export const guestsAt = (l: Look, words: readonly Word[], i: number, end: number) => named(guests(l), words, i, end)
export const staffAt = (l: Look, words: readonly Word[], i: number, end: number) => named(staff(l), words, i, end)
export const threadsAt = (l: Look, words: readonly Word[], i: number, end: number) => named(threads(l), words, i, end)

export function roomAt(l: Look, words: readonly Word[], i: number, end: number): Hit<Room> | null {
  const { rooms, most } = numbers(l)
  let said = ''
  let found: Hit<Room> | null = null
  for (let k = i; k < Math.min(end, i + most); k++) {
    said += (said && ' ') + words[k]!.w
    const room = rooms.get(said) ?? rooms.get(said.replace(/ /g, ''))
    if (room) found = { to: k + 1, value: room }
  }
  return found
}
/** "Villa", where rooms are called "Villa 3". */
export const isRoomWord = (l: Look, word: string) => numbers(l).before.has(word)
export const isRoomNumber = (l: Look) => {
  const { rooms } = numbers(l)
  return (n: string) => rooms.has(n)
}

const single = (w: string) => (/(ss|us|is)$/.test(w) || w.length < 4 ? w : w.replace(/(sh|ch|x)es$/, '$1').replace(/ies$/, 'y').replace(/s$/, ''))
const COUNTS = 'one two three four five six seven eight'.split(' ')
/** "Two queens" and "2 queens" are the same thing. */
const partOfType = (w: string) => (COUNTS.includes(w) ? String(COUNTS.indexOf(w) + 1) : single(w))
/** Words that say nothing about which type is meant. */
const GENERAL = new Set('room bed and with the a of for or 1 2 3 4 5 6 7 8'.split(' '))
interface TypeWords {
  type: RoomType
  name: string[]
  beds: string[]
}
const typeWords = (l: Look) => once(l.types, () => l.types.map((type): TypeWords => ({ type, name: cut(type.name).map(partOfType), beds: cut(type.beds).map(partOfType) })))
/** A word that belongs to the kinds of rooms here: "queen", where there are rooms with two queens. */
export const isOfType = (l: Look, word: string) => !GENERAL.has(partOfType(word)) && typeWords(l).some(x => [...x.name, ...x.beds].includes(partOfType(word)))
const contains = (whole: readonly string[], part: readonly string[]) => whole.some((_, i) => part.every((w, k) => whole[i + k] === w))
/** The types that a row of words can mean: the full name first, then a part of it, then the beds. */
export function typesAt(l: Look, words: readonly Word[], i: number, end: number): Hit<RoomType[]>[] {
  const all = typeWords(l)
  const out: Hit<RoomType[]>[] = []
  const said: string[] = []
  for (let k = i; k < Math.min(end, i + 8); k++) {
    said.push(...cut(words[k]!.w).map(partOfType))
    if (GENERAL.has(said[0]!) && !all.some(t => t.name[0] === said[0])) break
    // "queen bedroom" and "double room" are the same thing as "queen" and "double".
    const core = said.filter((w, n) => n === 0 || !/^(bed)?room$/.test(w))
    const full = all.filter(t => t.name.length === core.length && contains(t.name, core))
    const strong = core.some(w => !GENERAL.has(w) && !/^\d+$/.test(w))
    const part = full.length || !strong ? [] : all.filter(t => contains(t.name, core))
    const beds = full.length || part.length || !strong ? [] : all.filter(t => contains(t.beds, core))
    const value = full.length ? full : part.length ? part : beds
    if (value.length) out.unshift({ to: k + 1, value: value.map(t => t.type) })
    if (words[k]!.after || words[k]!.of) break
  }
  return out
}

/** One slip of the finger: a letter too many, missing, wrong, or two the wrong way round. */
export function slip(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
}
/** Names of guests who are here or still come, and who could be meant by these words. The most likely one first. */
export function similar(l: Look, words: readonly string[]): string[] {
  const live = [...l.h.by('bookings', 'status', 'in'), ...l.h.by('bookings', 'status', 'booked')].map(b => l.guest(b))
  const alike = new Map(live.map(g => [g.name, wordsIn(g).filter(w => words.some(x => x === w || slip(w, x))).length]))
  return [...alike].filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([name]) => name)
}
export { firstName } from '../button'
/** Said before a name. They are no part of it when somebody is looked for. */
export const TITLES = ['mr', 'mrs', 'ms', 'miss', 'dr', 'prof']

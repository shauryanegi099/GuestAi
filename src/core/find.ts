// Finding a guest, a room or a booking by what somebody typed.
import type { Look } from './look'
import { CALLED, glance, slips, typed } from './read'
import type { Booking, Guest, Room, Thread } from './types'
import { searchKey } from './words'

/** "Mary-Ann O’Brien" becomes "mary ann obrien". Most names have only plain letters, and there are thousands of them. */
const spelled = (text: string) =>
  /^(?:[a-z]+(?: [a-z]+)*)?$/i.test(text) ? text.toLowerCase() : searchKey(text.normalize('NFKD').replace(/[^\p{L}\p{M}\p{N}'‘’ʻʼ`´\u200c\u200d]+/gu, ' '))
const wordsIn = (text: string) => spelled(text).split(' ').filter(Boolean)
// Who has no ü on the keyboard writes ue, and so do many booking sites.
const WIDE: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', å: 'aa', ø: 'oe' }
/** Empty when none of these letters is there. */
const wide = (text: string) => {
  const small = /[\u0080-\uffff]/.test(text) ? text.normalize('NFC').toLowerCase() : ''
  return /[äöüåø]/.test(small) ? small.replace(/[äöüåø]/g, c => WIDE[c]!) : ''
}

/** Works something out once for each row. A row never changes, so it stays true. */
const once = <R extends object, V>(f: (row: R) => V) => {
  const known = new WeakMap<R, V>()
  return (row: R): V => {
    let v = known.get(row)
    if (v === undefined) known.set(row, (v = f(row)))
    return v
  }
}
/** Everything somebody can be found by, parted by |: the words of the name, the same with ue for ü, the email address, the phone number without the zeros in front. The server keeps the same text for people from long ago. */
export const searchText = once((who: { name: string; email?: string; phone?: string }) =>
  ` ${spelled(who.name)} | ${spelled(wide(who.name))} | ${(who.email ?? '').toLowerCase()} | ${(who.phone ?? '').replace(/^[^1-9]+|\D/g, '')} `)

// What people write around a name, and what a name is found without.
const TITLES = new Set('mr mrs ms miss mx dr prof sir madam herr frau fam family familie monsieur madame mme mlle senor senora sr sra signor signora guest and'.split(' '))
export interface Sought {
  /** One line, as a field would read it. Empty: nothing to look for. */
  said: string
  /** How searchText() begins for somebody with exactly this name. */
  name: string
  /** Each of them has to be there, in one of its spellings, or as words that were typed in one piece, and then from the beginning of the first: "vanderberg" finds van der Berg. PostgreSQL reads this pattern too. */
  words: { ways: string[]; joined: RegExp | null }[]
  /** Or one of these: the end of a telephone number, with or without the code of the country in front of it. */
  phone: string[]
  /** Or a booking number that begins like this. */
  ref: string
}
/** What was typed, ready to compare with searchText(). Nobody types more than a hundred letters to find somebody. */
export function searchWords(text: string): Sought {
  const said = typed(text.slice(0, 1000)).slice(0, 100)
  const ref = /^(?:(?:booking|reservation|ref(?:erence)?|number|no|nr)(?!\p{L})[\s.:]*|#\s*)*(\d+)[^\p{L}\p{N}]*$/iu.exec(said)?.[1] ?? ''
  const called = said.replace(CALLED, '').replace(/ ?ext\. ?\d+$/, '')
  const digits = /^[\d\s()+./-]+$/.test(called) ? called.replace(/\D/g, '') : ''
  // The zeros in front depend on where somebody calls from. "0113" is the end of a number, or how it begins.
  const bare = digits.replace(/^0+/, '')
  const all = !/[\p{L}@]/u.test(said) ? [] : said.split(' ').flatMap((t): Sought['words'] => {
    if (t.includes('@')) return [{ ways: [t.toLowerCase().replace(/^(?:mailto:|["'(<])+|[>"'),;.]+$/g, '')], joined: null }]
    const other = wordsIn(wide(t))
    return wordsIn(t).map((w, i) => {
      const ways = [...new Set([w, other[i] ?? w])]
      return { ways, joined: RegExp(ways.map(x => ` ${[...x].join(' ?')}`).join('|')) }
    })
  })
  const names = all.filter(w => !TITLES.has(w.ways[0]!))
  return {
    said,
    name: all.length ? ` ${all.map(w => w.ways[0]).join(' ')} |` : '',
    words: (names.length ? names : all).slice(0, 8),
    phone: digits.length < 4 ? [] : bare.length < 4 ? [digits, ...(bare.length > 2 ? [` ${bare}`] : [])] : [bare.slice(-9), ...(bare.length > 8 ? [` ${bare.slice(-8)} `] : [])],
    ref,
  }
}
/** 0: the whole name. 1: whole words. 2: words begin like this. 3: it is somewhere inside, or a name in one piece. null: this is somebody else. */
function fit(t: string, { name, words, phone }: Sought): number | null {
  if (name && t.startsWith(name)) return 0
  const all = (before: string, after: string) => words.every(w => w.ways.some(x => t.includes(before + x + after)))
  if (words.length && words.every(w => w.ways.some(x => t.includes(x)) || w.joined?.test(t))) return all(' ', ' ') ? 1 : all(' ', '') ? 2 : 3
  return phone.some(x => t.includes(x)) ? 3 : null
}

/** Whether one of the words of the name in this text is like that. */
const some = (t: string, like: (word: string) => boolean) => {
  for (let from = 1; t[from] !== '|'; ) {
    const to = t.indexOf(' ', from)
    if (like(t.slice(from, to))) return true
    from = to + 1
  }
  return false
}
/** The letters of a word, one bit for each. */
const letters = (w: string) => {
  let bits = 0
  for (let i = 0; i < w.length; i++) bits |= 1 << (w.charCodeAt(i) & 31)
  return bits
}
/** One slip of the finger, or two in a long word. */
const near = (w: string) => {
  const most = w.length > 7 ? 2 : 1
  const mine = letters(w)
  return (p: string) => {
    if (p.startsWith(w)) return true
    if (w.length < 4 || w.length > 24 || p.length < w.length - most) return false
    // One slip can bring in one letter that is not in the name. This is quick, and it is enough for nearly every name.
    let strange = mine & ~letters(p)
    for (let n = 0; n < most; n++) strange &= strange - 1
    if (strange) return false
    // The name may go on where they stopped typing.
    return slips(w, p.slice(0, w.length)) <= most || (p.length > w.length && p.length <= w.length + most && slips(w, p) <= most)
  }
}

const seen = once((r: Room) => ({ number: r.number.toLowerCase(), glance: glance(r.number), words: wordsIn(r.number) }))
const FRONT = /^(?:(?:rooms?|rm|zimmer|number|no|nr)(?:[.:]\s*|\s+|(?=[\d#]))|#\s*)/i
/** The room that is called like this, and those with these words in their name: "loft" finds The Loft. begun: also when the last word is not finished. */
function roomsIn(l: Look, said: string, begun = false): Room[] {
  // "room NR7" can be the room NR7, and then the room 7.
  const names = [said.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '')]
  while (FRONT.test(names.at(-1)!)) names.push(names.at(-1)!.replace(FRONT, ''))
  const asked = names.at(-1)!
  // The blank is easily forgotten: "roomloft".
  const exact = [...names, asked.replace(/^room(?=\p{L}.)/iu, '')].flatMap(n => l.rooms.find(r => seen(r).number === n.toLowerCase()) ?? l.rooms.find(r => seen(r).glance === glance(n)) ?? [])[0]
  const words = wordsIn(asked)
  const last = begun && asked.length > 1 && /\p{L}/u.test(asked) ? words.pop() : undefined
  if (!words.length && !last) return exact ? [exact] : []
  return [...(exact ? [exact] : []), ...l.rooms.filter(r => r !== exact && words.every(w => seen(r).words.includes(w)) && (!last || seen(r).words.some(w => w.startsWith(last))))]
}

/** Rooms, bookings and people who wrote that match what was typed, best first. When nobody has it as a word of their name, one slip of the finger is forgiven. */
export function findIn(l: Look, text: string, most = 8): { rooms: Room[]; bookings: Booking[]; threads: Thread[] } {
  const s = searchWords(text)
  if (!s.said) return { rooms: [], bookings: [], threads: [] }
  const all = l.h.all('bookings')
  const alone = l.h.all('threads').filter(t => t.guestId === null && !t.forgotten)
  const like = (n: string) => (!s.ref || !n.startsWith(s.ref) ? null : n === s.ref ? 0 : 2)
  // A guest who has booked in the program from before has the number of that one in their letter.
  const number = (b: Booking) => like(String(b.ref)) ?? (b.outside && s.ref.length > 3 ? like(b.outside.slice(b.outside.lastIndexOf(' ') + 1)) : null)
  // How well each of them fits, as fit() says it.
  const [bookings, threads] = [new Map<Booking, number>(), new Map<Thread, number>()]
  /** Adds those who are not found yet. */
  const look = (how: (who: Guest | Thread) => number | null) => {
    for (const b of all) {
      const n = bookings.has(b) ? null : (number(b) ?? how(l.guest(b)))
      if (n !== null) bookings.set(b, n)
    }
    for (const t of alone) {
      const n = threads.has(t) ? null : how(t)
      if (n !== null) threads.set(t, n)
    }
  }
  look(who => fit(searchText(who), s))
  let rooms = roomsIn(l, s.said)
  const sure = () => rooms.length > 0 || [bookings, threads].some(found => [...found.values()].some(n => n < 3))
  if (!sure()) rooms = roomsIn(l, s.said, true)
  if (!sure() && s.said.length > 3 && !/\d/.test(s.said)) {
    const words = s.words.map(w => near(w.ways[0]!))
    look(who => (words.every(like => some(searchText(who), like)) ? 4 : null))
  }
  // Rooms leave space for people who are called the same.
  rooms = rooms.slice(0, bookings.size || threads.size ? Math.ceil(most / 2) : most)
  const rank = (b: Booking) => (b.status === 'in' ? 0 : b.status === 'booked' ? 1 : b.status === 'out' ? 2 : 3)
  return {
    rooms,
    bookings: [...bookings].sort(([a, x], [b, y]) => x - y || rank(a) - rank(b) || Math.abs(a.from - l.today) - Math.abs(b.from - l.today) || a.ref - b.ref).slice(0, Math.max(0, most - rooms.length)).map(([b]) => b),
    threads: [...threads].sort(([a, x], [b, y]) => x - y || b.at - a.at).slice(0, most).map(([t]) => t),
  }
}

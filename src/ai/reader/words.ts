// From a typed or spoken sentence to words that can be compared. Every word knows where it stood, so names and messages can be taken exactly as they were typed.
import { tidy } from '@/core/read'

export interface Word {
  /** For comparing: small letters, no accents, no apostrophes. */
  w: string
  /** As it was typed. */
  raw: string
  /** Where it stands in the text. */
  from: number
  to: number
  /** The mark that follows directly, such as a comma. Empty when there is only a space. */
  after: string
  /** "Elena's", "guests'" */
  of: boolean
}

/** Every word that a shape of a sentence uses. None of them is a stranger's name. */
export const VOCABULARY = new Set<string>()

const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' }
/** Digits of other scripts. Full-width ones are repaired by normalize. */
const digit = (c: string) => {
  const n = c.codePointAt(0)! & 15
  return String(/[०-९০-৯]/.test(c) ? n - 6 : n)
}
/** "Łukasz O’Brien" becomes "lukasz obrien". Nobody has every key on their keyboard. */
export function fold(text: string): string {
  const t = text.toLowerCase()
  if (/^[a-z0-9 ]*$/.test(t)) return t
  return t.normalize('NFKD').replace(/[\u0300-\u036f'‘’`´]/g, '').replace(/[øłđðþßæœı]/g, c => LETTERS[c]!).replace(/[٠-٩۰-۹०-९০-৯]/g, digit)
}

/** The text as people read it: one line, straight quotes and dashes. Every character keeps its place afterwards. */
export const straighten = (text: string) => tidy(text).replace(/[‘’`´′]/g, "'").replace(/[“”„«»]/g, '"').replace(/[‐-―−]/g, '-')

// Two words in one. Without the apostrophe only those that mean nothing else.
const NOT = 'do does did is are was were has have had would could should must need'.split(' ')
const SHORT: Record<string, string> = {
  "can't": 'can not', cant: 'can not', cannot: 'can not', "won't": 'will not', wont: 'will not', "shan't": 'shall not', "ain't": 'is not', aint: 'is not',
  "i'm": 'i am', im: 'i am', "let's": 'let us', lets: 'let us', "we're": 'we are', "you're": 'you are', youre: 'you are', "they're": 'they are', theyre: 'they are',
  "i'll": 'i will', "we'll": 'we will', "you'll": 'you will', "she'll": 'she will', "he'll": 'he will', "they'll": 'they will', "it'll": 'it will',
  "i'd": 'i would', "we'd": 'we would', "she'd": 'she would', "he'd": 'he would', "they'd": 'they would',
  "i've": 'i have', ive: 'i have', "we've": 'we have', weve: 'we have', "they've": 'they have', theyve: 'they have',
  checkin: 'check in', checkout: 'check out', checkins: 'check in', checkouts: 'check out', noshow: 'no show', dnd: 'do not disturb', walkin: 'walk in', 'wi-fi': 'wifi', 'e-mail': 'email', 'a/c': 'ac', aircon: 'ac', airco: 'ac', aircondition: 'ac',
  pls: 'please', plz: 'please', u: 'you', 'o.k': 'ok', '&': 'and', wanna: 'want to', gonna: 'going to', gotta: 'have to', tmrw: 'tomorrow', tmr: 'tomorrow', tomorow: 'tomorrow', tommorow: 'tomorrow', tommorrow: 'tomorrow', tonite: 'tonight', till: 'until', til: 'until', "'til": 'until',
  ...Object.fromEntries(NOT.flatMap(v => [[`${v}n't`, `${v} not`], [`${v}nt`, `${v} not`]])),
  ...Object.fromEntries('what who where when how why that there here she he'.split(' ').flatMap(v => [[`${v}'s`, `${v} is`], [`${v}s`, `${v} is`]])),
  "it's": 'it is',
}
const MONTH_STUCK = /^(\d{1,2})(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*$/
const NUMBER = /^\d+([.,]\d+)*$/

const ARROW = /^(?:[-=]{1,3}>|[→⇒➔➜])$/
const ARROW_OR_WORD = /[-=]{1,3}>|[→⇒➔➜]|(?:(?![-=]{1,3}>|[→⇒➔➜])\S)+/g
/** Nobody means these twice: "until until Friday". It happens when somebody types in a hurry, or answers "until when?" with "until Friday". */
const TWICE = new Set('until to for from by at on in of with the a an'.split(' '))
/** Splits a text into words. isRoom tells which of them are room numbers, because "12-A" is one and "8-10" is two. */
export function wordsOf(text: string, isRoom: (number: string) => boolean = () => false): Word[] {
  const out: Word[] = []
  const add = (w: string, from: number, to: number, after = '', of = false) => out.push({ w, raw: text.slice(from, to), from, to, after, of })
  const chunk = (raw: string, from: number, after: string) => {
    const low = raw.toLowerCase()
    const long = Object.hasOwn(SHORT, low) ? SHORT[low]! : null
    const to = from + raw.length
    if (long) {
      const parts = long.split(' ')
      parts.forEach((w, i) => add(w, from, to, i === parts.length - 1 ? after : ''))
      return
    }
    // Everything that must stay in one piece.
    if (raw.includes('@') || isRoom(fold(raw)) || /^\d{4}-\d\d-\d\d$/.test(raw)) return void add(fold(raw), from, to, after)
    const pieces = (marks: RegExp, mark: string) => {
      let at = from
      const list = raw.split(marks)
      list.forEach((p, i) => {
        if (p) chunk(p, at, i === list.length - 1 ? after : mark)
        else if (i === list.length - 1 && out.length) out[out.length - 1]!.after ||= after
        at += p.length + 1
      })
    }
    // "118,126" and "118/126" are two rooms, "1,500" is one number.
    if (/[,/+]/.test(raw) && raw.split(/[,/+]/).every(p => isRoom(fold(p)))) return pieces(/[,/+]/, ',')
    if (/[^\d\s],|,[^\d\s]/.test(raw)) return pieces(/,/, ',')
    // "note for Elena:vegan"
    if (/[\p{L}\p{N}]:\p{L}/u.test(raw)) return pieces(/:/, ':')
    if (/^[\d.:]+-[\d.:]/.test(raw) || /[\p{L}\p{N}]-[\p{L}\p{N}]/u.test(raw)) return pieces(/-/, /\d$/.test(raw.split('-')[0]!) ? '-' : '')
    const w = fold(raw)
    const stuck = MONTH_STUCK.exec(w) ?? /^(room|rm|nr|no|#)(\d.*)$/.exec(w)
    if (stuck && raw.length === w.length) {
      const cut = from + stuck[1]!.length
      add(stuck[1]!, from, cut)
      return void add(w.slice(stuck[1]!.length), cut, to, after)
    }
    // "today's arrivals" is often typed without the apostrophe.
    const day = /^(today|tomorrow|yesterday|tonight)s$/.exec(w)
    const of = !!day || /'s$|s'$/i.test(raw)
    add(day ? day[1]! : of ? fold(raw.replace(/'s$/i, '').replace(/'$/, '')) : w, from, to, after, of)
  }
  for (const m of text.matchAll(ARROW_OR_WORD)) {
    // "109 -> 110"
    if (out.length && ARROW.test(m[0])) {
      add('to', m.index, m.index + m[0].length)
      continue
    }
    const lead = /^["'([{<]+/.exec(m[0])?.[0].length ?? 0
    const inner = m[0].slice(lead)
    const tail = /[\])}>".,;:!?…]+$/.exec(inner)?.[0] ?? ''
    let raw = inner.slice(0, inner.length - tail.length)
    // The apostrophe at the end of "'quoted'" is not a possessive one.
    if (raw.endsWith("'") && (lead || !/s'$/i.test(raw))) raw = raw.slice(0, -1)
    const after = [...'?!.;:,'].find(c => tail.includes(c)) ?? ''
    // "+1 night", "+ 2 nights"
    const at = m.index + lead
    if (/^\+\d{0,2}$/.test(raw) && /^\s*(\d+\s+)?(night|day|week)/i.test(text.slice(m.index + m[0].length))) {
      add('plus', at, at + 1)
      if (raw.length > 1) add(raw.slice(1), at + 1, at + raw.length)
      continue
    }
    if (raw && /[\p{L}\p{N}$€£¥₹%&]/u.test(raw)) chunk(raw, at, after)
    else if (out.length) out[out.length - 1]!.after = after || (/^-+$/.test(raw) ? '-' : out[out.length - 1]!.after)
  }
  return out.filter((x, i) => !(TWICE.has(x.w) && out[i - 1]?.w === x.w && !out[i - 1]!.after))
}

const SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
/** "3", "three", "twenty five". Whole numbers only. */
export function numberAt(words: readonly Word[], i: number): { n: number; to: number } | null {
  const w = words[i]?.w
  if (w === undefined) return null
  if (/^\d{1,9}$/.test(w)) return { n: Number(w), to: i + 1 }
  const small = SMALL.indexOf(w)
  if (small >= 0) return { n: small, to: i + 1 }
  const tens = TENS.indexOf(w)
  if (tens < 0) return null
  const one = words[i]!.after ? -1 : SMALL.indexOf(words[i + 1]?.w ?? '')
  return one > 0 && one < 10 ? { n: tens * 10 + 20 + one, to: i + 2 } : { n: tens * 10 + 20, to: i + 1 }
}
/** Digits with points or commas, as in an amount. */
export const isNumber = (w: string) => NUMBER.test(w)
/** What was typed between two words, without the marks around it. */
export const between = (text: string, words: readonly Word[], from: number, to: number) => (from < to ? text.slice(words[from]!.from, words[to - 1]!.to) : '')
